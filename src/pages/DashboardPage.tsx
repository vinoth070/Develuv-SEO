import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CalendarDays,
  DollarSign,
  ExternalLink,
  FileText,
  Flame,
  History,
  LineChart,
  MessageSquare,
  Sparkles,
  TrendingUp,
  Tv,
  Users,
  Video,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { listAnalyticsSnapshots, listAuditLogs } from '../lib/firestoreRepo';
import { formatCompactNumber, formatDateShort, formatDurationIso } from '../lib/formatters';
import type { AnalyticsSnapshot, MetadataAuditLog } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { ImageLightbox } from '../components/ui/ImageLightbox';

export function DashboardPage() {
  const { user, profile } = useAuth();
  const {
    status,
    diagnostics,
    channel,
    syncResult,
    syncTelemetry,
    videos,
    drafts,
    connecting,
    syncing,
    error,
    connectYouTube,
    syncChannelAndVideos,
    disconnectYouTube,
  } = useWorkspace();

  const [logs, setLogs] = useState<MetadataAuditLog[]>([]);
  const [latestSnapshot, setLatestSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      setLoadingData(true);
      try {
        const [l, snaps] = await Promise.all([
          listAuditLogs(user.uid, 8),
          listAnalyticsSnapshots(user.uid, 1),
        ]);
        if (!active) return;
        setLogs(l);
        setLatestSnapshot(snaps[0] || null);
      } catch (err) {
        console.error('Dashboard load error:', err);
      } finally {
        if (active) setLoadingData(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user, channel?.lastSyncedAt]);

  const isConnected = Boolean(status?.connected && channel);
  const channelExternalUrl = channel?.customUrl
    ? `https://www.youtube.com/${channel.customUrl.startsWith('@') ? channel.customUrl : `@${channel.customUrl}`}`
    : channel?.youtubeChannelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(channel.youtubeChannelId)}`
      : null;

  return (
    <AppShell
      title={
        isConnected && channel
          ? channel.channelTitle
          : `Welcome back, ${profile?.displayName || 'Creator'}`
      }
      subtitle={
        isConnected && channel
          ? `${channel.customUrl || channel.youtubeChannelId} · Command center for SEO packaging, analytics, growth intelligence, and upload scheduling.`
          : 'YouTube Creator Command Center for SEO packaging, analytics, and upload planning.'
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {channelExternalUrl && (
            <a
              href={channelExternalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
            >
              <span>Visit My Channel</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <Link
            to="/agent"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
          >
            <Bot className="h-4 w-4 text-[var(--accent-red)]" />
            <span>Ask AI Agent</span>
          </Link>
          <Link
            to="/seo-studio"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)]"
          >
            <Sparkles className="h-4 w-4" />
            <span>Open SEO Studio</span>
          </Link>
        </div>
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

        {/* Editorial Key Metrics Strip */}
        <section
          aria-label="Workspace overview metrics"
          className="grid divide-y divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x"
        >
          <div className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Channel Subscribers</span>
              <Tv className="h-4 w-4 text-[var(--ink-secondary)]" />
            </div>
            <p className="mt-2.5 font-mono text-2xl font-medium text-[var(--ink)] tabular-nums">
              {channel ? formatCompactNumber(channel.subscriberCount) : 'Not connected'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {channel ? 'Live from YouTube Data API v3' : 'Connect channel to inspect'}
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Indexed Videos</span>
              <Video className="h-4 w-4 text-[var(--ink-secondary)]" />
            </div>
            <p className="mt-2.5 font-mono text-2xl font-medium text-[var(--ink)] tabular-nums">
              {videos.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {channel?.videoCount !== null && channel?.videoCount !== undefined
                ? `${formatCompactNumber(channel.videoCount)} total on channel`
                : 'Synced workspace library'}
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Saved SEO Drafts</span>
              <FileText className="h-4 w-4 text-[var(--status-good)]" />
            </div>
            <p className="mt-2.5 font-mono text-2xl font-medium text-[var(--ink)] tabular-nums">
              {drafts.length}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {syncTelemetry?.nextAutoSyncAt
                ? `Auto-sync active (${syncTelemetry.syncStatus})`
                : 'Versioned drafts in Firestore'}
            </p>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Cached Analytics Views</span>
              <LineChart className="h-4 w-4 text-[var(--accent-red)]" />
            </div>
            <p className="mt-2.5 font-mono text-2xl font-medium text-[var(--ink)] tabular-nums">
              {latestSnapshot
                ? formatCompactNumber(latestSnapshot.metrics.summary.views)
                : 'No snapshot'}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {latestSnapshot
                ? `${latestSnapshot.periodStart} to ${latestSnapshot.periodEnd} (UTC)`
                : 'Open Analytics to load v2 metrics'}
            </p>
          </div>
        </section>

        {/* Quick Command Center Launchers */}
        <section aria-label="Creator command center shortcuts" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              to: '/subscriber-growth',
              title: 'Subscriber Monitor',
              desc: 'Gained vs lost trends and net conversion pace.',
              icon: Users,
            },
            {
              to: '/growth-advisor',
              title: 'Channel Growth Advisor',
              desc: 'Audit format mix, cadence, and next high-fit angles.',
              icon: TrendingUp,
            },
            {
              to: '/trending',
              title: 'Trending Content Radar',
              desc: 'Inspect live regional YouTube charts and save concepts.',
              icon: Flame,
            },
            {
              to: '/comments',
              title: 'Comment Intelligence',
              desc: 'Filter viewer questions and draft multilingual replies.',
              icon: MessageSquare,
            },
            {
              to: '/calendar',
              title: 'Upload Scheduler (1–20/day)',
              desc: 'Batch-schedule long-form and Shorts upload queues.',
              icon: CalendarDays,
            },
            {
              to: '/monetization',
              title: 'Monetization Tracker',
              desc: 'Track Tier 1 Fan Funding and Tier 2 Ad thresholds.',
              icon: DollarSign,
            },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="group flex items-start gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 transition-colors hover:border-[var(--accent-red)]/50"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--accent-red)]">
                <item.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--ink)] group-hover:text-[var(--accent-red)]">
                  {item.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{item.desc}</p>
              </div>
            </Link>
          ))}
        </section>

        {/* Recent Synced Videos & Recent Activity */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3.5">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Recent Synced Videos
              </h2>
              <Link
                to="/videos"
                className="inline-flex items-center gap-1 text-xs font-normal text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              >
                <span>View library</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {syncing ? (
              <div className="py-4">
                <DeveluvLoader context="sync" />
              </div>
            ) : videos.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-[var(--ink-muted)]">
                  No videos synced yet. Connect your channel to pull recent uploads, or draft a new
                  concept directly in SEO Studio.
                </p>
                <Link
                  to="/seo-studio"
                  className="mt-4 inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/50"
                >
                  <span>Draft in New Idea Mode</span>
                </Link>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[var(--border-hairline)]">
                {videos.slice(0, 5).map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {v.thumbnailUrl ? (
                        <img
                          src={v.thumbnailUrl}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          className="h-12 w-20 shrink-0 rounded border border-[var(--border-hairline)] object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded bg-[var(--surface-elevated)] text-xs text-[var(--ink-muted)]">
                          Video
                        </div>
                      )}
                      <div className="min-w-0">
                        <Link
                          to={`/videos/${v.id}`}
                          className="block truncate text-sm font-medium text-[var(--ink)] hover:text-[var(--accent-red)]"
                        >
                          {v.title}
                        </Link>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
                          {formatDateShort(v.publishedAt)} · {formatDurationIso(v.duration)} ·{' '}
                          {formatCompactNumber(v.viewCount)} views
                        </p>
                      </div>
                    </div>
                    <Link
                      to={`/seo-studio?videoId=${encodeURIComponent(v.id)}`}
                      className="shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent-red)]/60"
                    >
                      Optimize
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3.5">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Recent Activity
              </h2>
              <Link
                to="/history"
                className="inline-flex items-center gap-1 text-xs font-normal text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              >
                <span>Full history</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {loadingData ? (
              <div className="py-4">
                <DeveluvLoader compact context="workspace" title="Loading audit timeline" />
              </div>
            ) : logs.length === 0 ? (
              <div className="py-8 text-center text-sm text-[var(--ink-muted)]">
                <History className="mx-auto mb-2 h-5 w-5 text-[var(--ink-muted)]" />
                No actions recorded yet. Generate an SEO draft or connect a channel to start your
                audit log.
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {logs.slice(0, 6).map((log) => (
                  <li
                    key={log.id}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3"
                  >
                    <p className="text-xs font-normal text-[var(--ink)]">{log.summary}</p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                      {log.actionType.replace(/_/g, ' ')} · {formatDateShort(log.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <ImageLightbox
        open={lightboxOpen}
        src={channel?.channelThumbnailUrl || ''}
        alt={channel?.channelTitle || 'Channel avatar'}
        onClose={() => setLightboxOpen(false)}
      />
    </AppShell>
  );
}
