import React, { useCallback, useEffect, useState } from 'react';
import {
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { appendAuditLog } from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import type { ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

interface CommentReplyItem {
  commentId: string;
  authorDisplayName: string;
  textDisplay: string;
  publishedAt: string;
}

interface CommentThreadItem {
  threadId: string;
  topCommentId: string;
  videoId: string;
  authorDisplayName: string;
  authorProfileImageUrl: string;
  textDisplay: string;
  likeCount: number;
  publishedAt: string;
  totalReplyCount: number;
  canReply: boolean;
  replies: CommentReplyItem[];
}

interface CommentsResponse {
  items: CommentThreadItem[];
  nextPageToken: string | null;
  hasWriteScope: boolean;
}

export function CommentsPage() {
  const { user } = useAuth();
  const {
    status,
    diagnostics,
    channel,
    syncResult,
    videos,
    connecting,
    syncing,
    error,
    connectYouTube,
    syncChannelAndVideos,
    disconnectYouTube,
    pushWorkspaceNotification,
  } = useWorkspace();
  const { pushToast } = useToast();

  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [threads, setThreads] = useState<CommentThreadItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [hasWriteScope, setHasWriteScope] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Reply composer & AI draft state
  const [activeThread, setActiveThread] = useState<CommentThreadItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyLanguage, setReplyLanguage] = useState<'auto' | 'english' | 'tamil' | 'tanglish'>(
    'auto',
  );
  const [draftingReply, setDraftingReply] = useState(false);
  const [draftOptions, setDraftOptions] = useState<Array<{ style: string; text: string }>>([]);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [postingReply, setPostingReply] = useState(false);

  const loadComments = useCallback(
    async (pageToken?: string, append = false) => {
      if (!status?.connected) return;
      setLoading(true);
      setApiError(null);
      try {
        const qs = new URLSearchParams({ maxResults: '25' });
        if (selectedVideoId) qs.set('videoId', selectedVideoId);
        if (pageToken) qs.set('pageToken', pageToken);
        const res = await authFetch(`/api/youtube/comments?${qs.toString()}`);
        const json = (await res.json()) as ApiEnvelope<CommentsResponse>;
        if (!res.ok || !json.success || !json.data) {
          throw new Error(json.error?.message || 'Unable to load comment threads.');
        }
        setThreads((prev) => (append ? [...prev, ...json.data!.items] : json.data!.items));
        setNextPageToken(json.data.nextPageToken);
        setHasWriteScope(json.data.hasWriteScope);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Unable to fetch comments.');
      } finally {
        setLoading(false);
      }
    },
    [status?.connected, selectedVideoId],
  );

  useEffect(() => {
    if (status?.connected) {
      void loadComments(undefined, false);
    }
  }, [status?.connected, loadComments]);

  const handleOpenReply = (thread: CommentThreadItem) => {
    setActiveThread(thread);
    setReplyText('');
    setDraftOptions([]);
  };

  const handleGenerateReplyDrafts = async () => {
    if (!activeThread) return;
    setDraftingReply(true);
    try {
      const videoTitle =
        videos.find((v) => v.youtubeVideoId === activeThread.videoId)?.title || '';
      const res = await authFetch('/api/comments/draft-reply', {
        method: 'POST',
        body: JSON.stringify({
          commentText: activeThread.textDisplay,
          authorName: activeThread.authorDisplayName,
          videoTitle,
          replyLanguage,
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        languageMode: string;
        drafts: Array<{ style: string; text: string }>;
      }>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to draft comment reply.');
      }
      setDraftOptions(json.data.drafts);
      if (json.data.drafts[0]) {
        setReplyText(json.data.drafts[0].text);
      }
    } catch (err) {
      pushToast({
        title: 'AI draft failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setDraftingReply(false);
    }
  };

  const handlePublishReply = async () => {
    if (!user || !activeThread || !replyText.trim()) return;
    setPostingReply(true);
    try {
      const res = await authFetch('/api/youtube/comments/reply', {
        method: 'POST',
        body: JSON.stringify({
          parentCommentId: activeThread.topCommentId,
          textOriginal: replyText.trim(),
          confirmExplicitApproval: true,
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        commentId: string;
        parentId: string;
        textDisplay: string;
        publishedAt: string;
      }>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to post reply to YouTube.');
      }

      const posted = json.data;
      setThreads((prev) =>
        prev.map((t) =>
          t.threadId === activeThread.threadId
            ? {
                ...t,
                totalReplyCount: t.totalReplyCount + 1,
                replies: [
                  ...t.replies,
                  {
                    commentId: posted.commentId,
                    authorDisplayName: channel?.channelTitle || 'Channel Owner',
                    textDisplay: posted.textDisplay,
                    publishedAt: posted.publishedAt,
                  },
                ],
              }
            : t,
        ),
      );

      await appendAuditLog(user.uid, {
        actionType: 'comment_reply',
        channelDocId: channel?.id || '',
        videoDocId: '',
        youtubeVideoId: activeThread.videoId,
        draftId: '',
        summary: `Replied to ${activeThread.authorDisplayName} on video ${activeThread.videoId}.`,
        changedFields: ['commentReply'],
        previousValues: {},
        newValues: { commentId: posted.commentId, text: posted.textDisplay },
        operationStatus: 'success',
      });

      await pushWorkspaceNotification({
        title: 'Comment reply published',
        message: `Posted reply to ${activeThread.authorDisplayName}.`,
        category: 'system',
        severity: 'success',
        actionUrl: '/comments',
      });

      setConfirmModalOpen(false);
      setActiveThread(null);
      setReplyText('');
      pushToast({ title: 'Reply posted to YouTube', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Comment reply failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setPostingReply(false);
    }
  };

  return (
    <AppShell
      title="Comment Intelligence & Replies"
      subtitle="Read channel comment threads, draft authentic English/Tamil/Tanglish replies with Develuv AI, and publish only with explicit approval."
      actions={
        status?.connected ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadComments(undefined, false)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Comments</span>
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <YouTubeConnectBanner
          status={status}
          diagnostics={diagnostics}
          channel={channel}
          syncResult={syncResult}
          connecting={connecting}
          syncing={syncing}
          error={error}
          onConnect={(w) => void connectYouTube(w)}
          onSync={() => void syncChannelAndVideos()}
          onDisconnect={() => void disconnectYouTube()}
        />

        {status?.connected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4">
            <div className="flex items-center gap-3 min-w-0">
              <label htmlFor="cmt-video-filter" className="text-xs font-medium text-[var(--ink-secondary)] shrink-0">
                Filter by video:
              </label>
              <select
                id="cmt-video-filter"
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="max-w-xs sm:max-w-md rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-1.5 text-xs text-[var(--ink)]"
              >
                <option value="">All recent channel comment threads</option>
                {videos.map((v) => (
                  <option key={v.id} value={v.youtubeVideoId}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>
            {!hasWriteScope && (
              <button
                type="button"
                onClick={() => void connectYouTube(true)}
                className="text-xs font-medium text-[var(--accent-red)] hover:underline"
              >
                Enable write scope to post replies
              </button>
            )}
          </div>
        )}

        {apiError && (
          <div
            role="alert"
            className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] p-4 text-xs text-[var(--status-bad)]"
          >
            {apiError}
          </div>
        )}

        {!status?.connected ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
            <MessageSquare className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              Connect YouTube to manage comments
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--ink-muted)]">
              Read real comment threads from your channel and draft multi-language responses.
            </p>
          </div>
        ) : loading && threads.length === 0 ? (
          <DeveluvLoader context="comments" />
        ) : threads.length === 0 ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center text-xs text-[var(--ink-muted)]">
            No public comment threads returned for this selection.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="lg:col-span-7 space-y-3">
              {threads.map((t) => {
                const isSelected = activeThread?.threadId === t.threadId;
                const videoTitle =
                  videos.find((v) => v.youtubeVideoId === t.videoId)?.title || t.videoId;
                return (
                  <article
                    key={t.threadId}
                    className={`rounded-md border p-4 space-y-3 transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-red)] bg-[var(--surface-card)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-card)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {t.authorProfileImageUrl ? (
                          <img
                            src={t.authorProfileImageUrl}
                            alt={t.authorDisplayName}
                            referrerPolicy="no-referrer"
                            className="h-8 w-8 shrink-0 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-xs font-medium text-[var(--ink)]">
                            {t.authorDisplayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[var(--ink)]">
                            {t.authorDisplayName}
                          </p>
                          <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                            {formatDateShort(t.publishedAt)} · {videoTitle}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <ThumbsUp className="h-3 w-3" />
                        {t.likeCount}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {t.textDisplay}
                    </p>

                    {t.replies.length > 0 && (
                      <div className="space-y-2 border-l-2 border-[var(--border-hairline)] pl-3">
                        {t.replies.map((r) => (
                          <div key={r.commentId} className="text-[11px]">
                            <span className="font-medium text-[var(--ink)]">
                              {r.authorDisplayName}:{' '}
                            </span>
                            <span className="text-[var(--ink-muted)]">{r.textDisplay}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex justify-end border-t border-[var(--border-hairline)] pt-2.5">
                      <button
                        type="button"
                        disabled={!t.canReply}
                        onClick={() => handleOpenReply(t)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)] disabled:opacity-45"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--accent-red)]" />
                        <span>Draft / Reply</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              {nextPageToken && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadComments(nextPageToken, true)}
                  className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] py-2.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)] disabled:opacity-50"
                >
                  {loading ? 'Loading more...' : 'Load More Comments'}
                </button>
              )}
            </section>

            {/* Right: AI Reply Studio */}
            <aside className="lg:col-span-5">
              <div className="sticky top-20 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
                <h2 className="font-display text-base font-medium text-[var(--ink)]">
                  Reply Composer &amp; AI Drafts
                </h2>

                {!activeThread ? (
                  <p className="py-8 text-center text-xs text-[var(--ink-muted)]">
                    Select “Draft / Reply” on any comment thread to compose or generate reply
                    options.
                  </p>
                ) : (
                  <>
                    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs space-y-1">
                      <p className="font-medium text-[var(--ink)]">
                        Replying to {activeThread.authorDisplayName}
                      </p>
                      <p className="line-clamp-3 text-[var(--ink-muted)]">
                        {activeThread.textDisplay}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Reply draft language"
                        value={replyLanguage}
                        onChange={(e) =>
                          setReplyLanguage(e.target.value as typeof replyLanguage)
                        }
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                      >
                        <option value="auto">Auto Language</option>
                        <option value="english">English</option>
                        <option value="tamil">தமிழ் (Tamil)</option>
                        <option value="tanglish">Tanglish</option>
                      </select>

                      <button
                        type="button"
                        disabled={draftingReply}
                        onClick={() => void handleGenerateReplyDrafts()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--accent-red)]" />
                        <span>{draftingReply ? 'Drafting...' : 'Draft 3 AI Replies'}</span>
                      </button>
                    </div>

                    {draftingReply && <DeveluvLoader context="ai" compact />}

                    {draftOptions.length > 0 && (
                      <div className="space-y-2">
                        {draftOptions.map((opt, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setReplyText(opt.text)}
                            className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5 text-left text-xs transition-colors hover:border-[var(--accent-red)]"
                          >
                            <span className="font-mono text-[10px] uppercase text-[var(--accent-red)]">
                              {opt.style.replace(/_/g, ' ')}
                            </span>
                            <p className="mt-1 text-[var(--ink)]">{opt.text}</p>
                          </button>
                        ))}
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="cmt-reply-box"
                        className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
                      >
                        Final reply text
                      </label>
                      <textarea
                        id="cmt-reply-box"
                        rows={4}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write or refine your reply..."
                        className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!hasWriteScope || !replyText.trim()}
                      onClick={() => setConfirmModalOpen(true)}
                      className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {hasWriteScope
                          ? 'Review & Publish Reply'
                          : 'Write Permission Required to Publish'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Explicit Approval Modal */}
      {confirmModalOpen && activeThread && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm comment reply"
          onClick={() => !postingReply && setConfirmModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-[var(--border-hairline)] pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-red)]">
                  Explicit Approval Required
                </p>
                <h2 className="mt-1 font-display text-lg font-medium text-[var(--ink)]">
                  Post Public YouTube Reply
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !postingReply && setConfirmModalOpen(false)}
                className="rounded-full p-1 text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--ink-muted)]">
              Replying to <strong className="text-[var(--ink)]">{activeThread.authorDisplayName}</strong>:
            </p>
            <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink)]">
              {replyText}
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={postingReply}
                onClick={() => setConfirmModalOpen(false)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={postingReply}
                onClick={() => void handlePublishReply()}
                className="rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
              >
                {postingReply ? 'Posting...' : 'Confirm & Post Reply'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
