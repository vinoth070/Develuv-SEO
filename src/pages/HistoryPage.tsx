import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitCompare, History, RotateCcw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  appendAuditLog,
  createSeoDraft,
  listAuditLogs,
  listSeoDrafts,
} from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import type { MetadataAuditLog, SeoDraft } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

export function HistoryPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [logs, setLogs] = useState<MetadataAuditLog[]>([]);
  const [drafts, setDrafts] = useState<SeoDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [l, d] = await Promise.all([
        listAuditLogs(user.uid, 80),
        listSeoDrafts(user.uid, 60),
      ]);
      setLogs(l);
      setDrafts(d);
      if (d.length >= 2) {
        setCompareLeftId((prev) => prev || d[1].id);
        setCompareRightId((prev) => prev || d[0].id);
      } else if (d.length === 1) {
        setCompareLeftId(d[0].id);
        setCompareRightId(d[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredLogs = useMemo(() => {
    if (actionFilter === 'all') return logs;
    return logs.filter((l) => l.actionType === actionFilter);
  }, [logs, actionFilter]);

  const leftDraft = drafts.find((d) => d.id === compareLeftId) || null;
  const rightDraft = drafts.find((d) => d.id === compareRightId) || null;

  const handleRestoreAsNewVersion = async (draft: SeoDraft) => {
    if (!user) return;
    setRestoringId(draft.id);
    try {
      const maxVer = drafts.reduce((m, d) => Math.max(m, d.version), 0);
      const nextVersion = maxVer + 1;
      const newId = await createSeoDraft(user.uid, {
        videoDocId: draft.videoDocId,
        youtubeVideoId: draft.youtubeVideoId,
        sourceType: draft.sourceType,
        title: draft.title,
        description: draft.description,
        tags: draft.tags,
        hashtags: draft.hashtags,
        primaryKeyword: draft.primaryKeyword,
        supportingKeywords: draft.supportingKeywords,
        thumbnailDirection: draft.thumbnailDirection,
        titleOptions: draft.titleOptions,
        checklist: draft.checklist,
        checklistScore: draft.checklistScore,
        inputContext: draft.inputContext,
        caveats: draft.caveats,
        version: nextVersion,
        status: 'draft',
      });

      await appendAuditLog(user.uid, {
        actionType: 'draft_restored',
        channelDocId: '',
        videoDocId: draft.videoDocId,
        youtubeVideoId: draft.youtubeVideoId,
        draftId: newId,
        summary: `Restored draft v${draft.version} ("${draft.title}") as new draft v${nextVersion}.`,
        changedFields: ['title', 'description', 'tags'],
        previousValues: { restoredFromVersion: draft.version },
        newValues: { version: nextVersion },
        operationStatus: 'success',
      });

      await loadAll();
      pushToast({ title: `Restored as draft v${nextVersion}`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to restore draft',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <AppShell
      title="Draft History & Audit Log"
      subtitle="Compare versioned SEO drafts side by side, restore earlier versions, and inspect every channel action."
    >
      <div className="space-y-6">
        {/* Draft Version Comparison */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-[var(--accent-red)]" />
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Compare Draft Versions
              </h2>
            </div>
            <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
              {drafts.length} saved draft version(s)
            </span>
          </div>

          {drafts.length === 0 ? (
            <p className="text-sm font-light text-[var(--ink-muted)]">
              No draft versions saved yet. Generate and save drafts in SEO Studio to compare
              iterations here.
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cmp-left" className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                    Baseline version
                  </label>
                  <select
                    id="cmp-left"
                    value={compareLeftId}
                    onChange={(e) => setCompareLeftId(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                  >
                    {drafts.map((d) => (
                      <option key={d.id} value={d.id}>
                        v{d.version} · {d.title} ({d.checklistScore}/100 est.)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="cmp-right" className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                    Comparison version
                  </label>
                  <select
                    id="cmp-right"
                    value={compareRightId}
                    onChange={(e) => setCompareRightId(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                  >
                    {drafts.map((d) => (
                      <option key={d.id} value={d.id}>
                        v{d.version} · {d.title} ({d.checklistScore}/100 est.)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {[leftDraft, rightDraft].map((d, idx) =>
                  d ? (
                    <div
                      key={`${idx}_${d.id}`}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-[var(--ink-secondary)]">
                          v{d.version} · {d.status.toUpperCase()}
                        </span>
                        <span className="font-mono text-xs text-[var(--status-good)] tabular-nums">
                          {d.checklistScore}/100 (Develuv est.)
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[var(--ink)]">{d.title}</p>
                      <p className="max-h-32 overflow-y-auto whitespace-pre-wrap text-xs text-[var(--ink-muted)]">
                        {d.description}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        Tags: {d.tags.join(', ') || 'None'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-2.5">
                        <Link
                          to={`/seo-studio?draftId=${encodeURIComponent(d.id)}`}
                          className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                        >
                          Open in Studio
                        </Link>
                        <button
                          type="button"
                          disabled={restoringId === d.id}
                          onClick={() => void handleRestoreAsNewVersion(d)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>
                            {restoringId === d.id ? 'Restoring...' : 'Restore as New Version'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : null,
                )}
              </div>
            </>
          )}
        </section>

        {/* Audit Log Timeline */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[var(--ink-secondary)]" />
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Workspace Audit Timeline
              </h2>
            </div>

            <select
              aria-label="Filter audit timeline"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-1.5 text-xs text-[var(--ink)]"
            >
              <option value="all">All events</option>
              <option value="ai_generate">AI generation</option>
              <option value="draft_saved">Draft saved</option>
              <option value="draft_restored">Draft restored</option>
              <option value="youtube_apply">YouTube metadata applied</option>
              <option value="thumbnail_set">Thumbnail updated</option>
              <option value="comment_reply">Comment reply posted</option>
              <option value="schedule_updated">Schedule updated</option>
              <option value="storage_export">Storage export</option>
              <option value="report_created">Report saved</option>
              <option value="auto_sync">Auto sync</option>
              <option value="channel_connected">Channel connected</option>
              <option value="channel_disconnected">Channel disconnected</option>
            </select>
          </div>

          {loading ? (
            <DeveluvLoader context="workspace" />
          ) : filteredLogs.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--ink-muted)]">
              No audit log entries match this filter.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {filteredLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-normal text-[var(--ink)]">{log.summary}</p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                      {log.actionType.toUpperCase()}
                      {log.youtubeVideoId ? ` · Video ${log.youtubeVideoId}` : ''}
                      {log.changedFields.length > 0
                        ? ` · Fields: ${log.changedFields.join(', ')}`
                        : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-[var(--ink-muted)]">
                    {formatDateShort(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
