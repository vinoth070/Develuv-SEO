import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { formatDateShort } from '../lib/formatters';
import type { ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';

interface CopyrightAuditItem {
  youtubeVideoId: string;
  title: string;
  publishedAt: string;
  privacyStatus: string;
  license: string;
  licensedContent: boolean;
  madeForKids: boolean | null;
  regionRestricted: boolean;
  hasAttributionNotes: boolean;
  hasDisclosureNotes: boolean;
  flags: string[];
}

interface CopyrightAuditResponse {
  source: string;
  checkedVideos: number;
  auditItems: CopyrightAuditItem[];
  studioOnlyNotice: string;
}

export function CopyrightPolicyPage() {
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
  } = useWorkspace();

  const [data, setData] = useState<CopyrightAuditResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'flagged'>('all');

  const runAudit = useCallback(async () => {
    if (!status?.connected) return;
    setLoading(true);
    setApiError(null);
    try {
      const res = await authFetch('/api/youtube/copyright-audit');
      const json = (await res.json()) as ApiEnvelope<CopyrightAuditResponse>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to run policy metadata audit.');
      }
      setData(json.data);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Policy audit failed.');
    } finally {
      setLoading(false);
    }
  }, [status?.connected]);

  useEffect(() => {
    if (status?.connected) {
      void runAudit();
    }
  }, [status?.connected, runAudit]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    if (filterMode === 'flagged') {
      return data.auditItems.filter((item) => item.flags.length > 0);
    }
    return data.auditItems;
  }, [data, filterMode]);

  const flaggedCount = data ? data.auditItems.filter((i) => i.flags.length > 0).length : 0;

  return (
    <AppShell
      title="Copyright & Policy Metadata Audit"
      subtitle="Inspect licensing flags, attribution notes, disclosure text, audience settings, and region restrictions across synced uploads."
      actions={
        status?.connected ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void runAudit()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Auditing...' : 'Run Metadata Audit'}</span>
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
            <ShieldAlert className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              Connect YouTube to audit upload policy metadata
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--ink-muted)]">
              Inspect video license type, attribution wording, COPPA audience status, and region
              blocks directly from YouTube Data API v3.
            </p>
          </div>
        ) : loading && !data ? (
          <DeveluvLoader context="sync" title="Auditing video policy & licensing flags" />
        ) : data ? (
          <>
            {/* Honest Studio-only Boundary Notice */}
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
              <div className="flex items-start gap-2.5 max-w-3xl">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]" />
                <div className="space-y-1">
                  <p className="font-medium text-[var(--ink)]">YouTube API Scope Boundary</p>
                  <p className="text-[var(--ink-secondary)] leading-relaxed">
                    {data.studioOnlyNotice}
                  </p>
                </div>
              </div>
              <a
                href="https://studio.youtube.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
              >
                <span>Open YouTube Studio</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {/* Summary Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4">
              <div className="flex items-center gap-4 text-xs">
                <span className="text-[var(--ink-secondary)]">
                  Checked <strong className="font-mono text-[var(--ink)]">{data.checkedVideos}</strong>{' '}
                  videos
                </span>
                <span className="text-[var(--ink-secondary)]">
                  Needs review:{' '}
                  <strong className="font-mono text-[var(--status-warn)]">{flaggedCount}</strong>
                </span>
              </div>

              <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`rounded px-3 py-1 ${
                    filterMode === 'all'
                      ? 'bg-[var(--accent-red)] text-white'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  All ({data.auditItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('flagged')}
                  className={`rounded px-3 py-1 ${
                    filterMode === 'flagged'
                      ? 'bg-[var(--accent-red)] text-white'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  Flagged ({flaggedCount})
                </button>
              </div>
            </div>

            {/* Audit Rows */}
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const matchedDoc = videos.find((v) => v.youtubeVideoId === item.youtubeVideoId);
                return (
                  <article
                    key={item.youtubeVideoId}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {item.flags.length === 0 ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-good)]" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-warn)]" />
                          )}
                          <h3 className="truncate font-display text-sm font-medium text-[var(--ink)]">
                            {item.title}
                          </h3>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                          {formatDateShort(item.publishedAt)} · License: {item.license} · Visibility:{' '}
                          {item.privacyStatus} · Kids:{' '}
                          {item.madeForKids === null ? 'Unspecified' : item.madeForKids ? 'Yes' : 'No'}
                        </p>
                      </div>

                      {matchedDoc && (
                        <Link
                          to={`/videos/${matchedDoc.id}`}
                          className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                        >
                          Inspect Video
                        </Link>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`rounded border px-2 py-0.5 ${
                          item.hasAttributionNotes
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-[var(--status-good)]'
                            : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {item.hasAttributionNotes ? 'Attribution notes found' : 'No attribution text'}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 ${
                          item.hasDisclosureNotes
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-[var(--status-good)]'
                            : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {item.hasDisclosureNotes ? 'Disclosure keyword found' : 'No sponsor/AI disclosure'}
                      </span>
                      {item.flags.map((f) => (
                        <span
                          key={f}
                          className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[var(--status-warn)]"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
