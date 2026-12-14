import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, RefreshCw, Search, Sparkles, Video } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { upsertSyncedVideos } from '../lib/firestoreRepo';
import { formatCompactNumber, formatDateShort, formatDurationIso } from '../lib/formatters';
import type { ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { useToast } from '../components/ui/ToastProvider';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { ImageLightbox } from '../components/ui/ImageLightbox';

export function VideosPage() {
  const { user } = useAuth();
  const {
    status,
    channel,
    videos,
    syncResult,
    loading,
    syncing,
    error,
    syncChannelAndVideos,
    connectYouTube,
    refreshWorkspaceData,
  } = useWorkspace();
  const { pushToast } = useToast();

  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'short_candidate' | 'long_form' | 'unknown'>('all');
  const [privacyFilter, setPrivacyFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'views'>('newest');
  const [lightboxVideo, setLightboxVideo] = useState<{ src: string; alt: string } | null>(null);

  const handleSyncVideos = async () => {
    const updated = await syncChannelAndVideos();
    if (updated) {
      pushToast({
        title: `Synced uploads for ${updated.channelTitle}`,
        tone: 'success',
      });
    } else if (error) {
      pushToast({
        title: 'Sync Videos failed',
        description: error,
        tone: 'error',
      });
    }
  };

  const handleLoadNextPageFromYouTube = async () => {
    if (!user || !channel) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({ maxResults: '50' });
      if (nextPageToken) qs.set('pageToken', nextPageToken);
      const res = await authFetch(`/api/youtube/videos?${qs.toString()}`);
      const json = (await res.json()) as ApiEnvelope<{
        items: Array<{
          youtubeVideoId: string;
          title: string;
          description: string;
          thumbnailUrl: string;
          publishedAt: string;
          duration: string;
          formatClassification: 'short_candidate' | 'long_form' | 'unknown';
          privacyStatus: string;
          tags: string[];
          categoryId: string;
          viewCount: number | null;
          likeCount: number | null;
          commentCount: number | null;
        }>;
        nextPageToken: string | null;
      }>;

      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to load videos from YouTube.');
      }
      let savedCount = 0;
      if (json.data.items.length > 0) {
        const persisted = await upsertSyncedVideos(user.uid, channel.id, json.data.items);
        savedCount = persisted.savedCount;
      }
      setNextPageToken(json.data.nextPageToken);
      await refreshWorkspaceData();
      pushToast({
        title: `Fetched ${json.data.items.length} videos (${savedCount} saved)`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Failed to fetch more videos',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos
      .filter((v) => {
        if (formatFilter !== 'all' && v.formatClassification !== formatFilter) return false;
        if (privacyFilter !== 'all' && v.privacyStatus !== privacyFilter) return false;
        if (q && !v.title.toLowerCase().includes(q) && !v.description.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'views') {
          return (b.viewCount ?? -1) - (a.viewCount ?? -1);
        }
        return b.publishedAt.localeCompare(a.publishedAt);
      });
  }, [videos, search, formatFilter, privacyFilter, sortBy]);

  return (
    <AppShell
      title="Video Library"
      subtitle={
        status?.connected && channel
          ? `${channel.channelTitle} · Search synced uploads, inspect post-publish telemetry, and open any video in SEO Studio.`
          : 'Search synced uploads, inspect packaging health, and open any video in SEO Studio.'
      }
      actions={
        status?.connected ? (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncVideos()}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Videos'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void connectYouTube(false)}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)]"
          >
            <span>Connect YouTube</span>
          </button>
        )
      }
    >
      <div className="space-y-5">
        {status?.connected && channel && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              {channel.channelThumbnailUrl ? (
                <img
                  src={channel.channelThumbnailUrl}
                  alt={channel.channelTitle}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full border border-[var(--accent-red)]/50 object-cover"
                />
              ) : null}
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-red)]" aria-hidden="true" />
              <span className="font-medium text-[var(--ink)]">{channel.channelTitle}</span>
              <span className="text-[var(--ink-muted)]">
                · {videos.length} indexed in workspace
                {channel.videoCount !== null && channel.videoCount !== undefined
                  ? ` (${formatCompactNumber(channel.videoCount)} reported on channel)`
                  : ''}
              </span>
            </div>
            {syncResult ? (
              <span className="font-mono text-[11px] text-[var(--status-good)]">
                Last sync: {syncResult.savedCount} saved ({syncResult.pagesFetched} page(s))
              </span>
            ) : null}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-4 py-3 text-xs text-[var(--status-bad)]"
          >
            {error}
          </div>
        )}

        {/* Search & Filter Controls */}
        <div className="grid gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 sm:grid-cols-12">
          <div className="relative sm:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles or descriptions..."
              aria-label="Search synced videos"
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] py-2 pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              aria-label="Filter by format classification"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as typeof formatFilter)}
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
            >
              <option value="all">All formats</option>
              <option value="short_candidate">Short candidate (&lt;= 60s)</option>
              <option value="long_form">Long-form (&gt; 60s)</option>
              <option value="unknown">Unknown duration</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <select
              aria-label="Filter by privacy"
              value={privacyFilter}
              onChange={(e) => setPrivacyFilter(e.target.value)}
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
            >
              <option value="all">All privacy</option>
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <select
              aria-label="Sort videos"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'views')}
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
            >
              <option value="newest">Newest first</option>
              <option value="views">Most views</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-[var(--ink-muted)]">
          Duration heuristic: videos &lt;= 60s are labeled{' '}
          <span className="text-[var(--ink-secondary)]">Short candidate</span> because YouTube Data API
          does not return a dedicated Shorts flag.
        </p>

        {loading || syncing ? (
          <DeveluvLoader context="sync" title={syncing ? 'Syncing videos from YouTube' : 'Loading video library'} />
        ) : filtered.length === 0 ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
            <Video className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              {videos.length === 0 ? 'No synced videos yet' : 'No videos match your filters'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm font-light text-[var(--ink-muted)]">
              {videos.length === 0
                ? 'Connect your YouTube channel or click Sync Videos to import uploads, or switch directly to SEO Studio to draft for a new video idea.'
                : 'Clear your search query or format filter to see synced uploads.'}
            </p>
            <Link
              to="/seo-studio"
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Open SEO Studio</span>
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((video) => (
              <article
                key={video.id}
                className="flex flex-col justify-between overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] transition-colors hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="relative aspect-video bg-[var(--surface-elevated)] group">
                    <Link to={`/videos/${video.id}`} className="block h-full w-full">
                      {video.thumbnailUrl ? (
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-[var(--ink-muted)]">
                          No thumbnail
                        </div>
                      )}
                    </Link>
                    {video.thumbnailUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxVideo({ src: video.thumbnailUrl, alt: video.title })
                        }
                        aria-label={`Preview thumbnail for ${video.title}`}
                        className="absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span className="absolute bottom-2 right-2 rounded bg-black/80 px-2 py-0.5 font-mono text-[11px] text-white tabular-nums">
                      {formatDurationIso(video.duration)}
                    </span>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[var(--ink-muted)]">
                      <span>
                        {video.formatClassification === 'short_candidate'
                          ? 'SHORT CANDIDATE'
                          : video.formatClassification === 'long_form'
                            ? 'LONG-FORM'
                            : 'UNKNOWN'}
                      </span>
                      <span className="uppercase">{video.privacyStatus}</span>
                    </div>
                    <Link
                      to={`/videos/${video.id}`}
                      className="mt-1.5 line-clamp-2 font-display text-base font-medium text-[var(--ink)] hover:text-[var(--accent-red)]"
                    >
                      {video.title}
                    </Link>
                    <p className="mt-2 font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                      {formatCompactNumber(video.viewCount)} views · {formatDateShort(video.publishedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] px-4 py-3">
                  <Link
                    to={`/videos/${video.id}`}
                    className="flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-2 text-center text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
                  >
                    Inspect
                  </Link>
                  <Link
                    to={`/seo-studio?videoId=${encodeURIComponent(video.id)}`}
                    className="flex-1 rounded-md bg-[var(--ink)] py-2 text-center text-xs font-medium text-[var(--bg-primary)] hover:opacity-90"
                  >
                    SEO Studio
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}

        {status?.connected && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void handleLoadNextPageFromYouTube()}
              className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-5 py-2.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/50 disabled:opacity-50"
            >
              {loadingMore
                ? 'Fetching from YouTube...'
                : nextPageToken
                  ? 'Load older uploads from YouTube'
                  : 'Fetch latest 50 uploads from YouTube'}
            </button>
          </div>
        )}
      </div>

      <ImageLightbox
        open={Boolean(lightboxVideo)}
        src={lightboxVideo?.src || ''}
        alt={lightboxVideo?.alt || 'Video thumbnail'}
        caption={lightboxVideo?.alt}
        onClose={() => setLightboxVideo(null)}
      />
    </AppShell>
  );
}
