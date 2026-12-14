import React, { useState } from 'react';
import { Clock, ExternalLink, ShieldCheck, Tv } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { formatCompactNumber, formatDateShort } from '../lib/formatters';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { ImageLightbox } from '../components/ui/ImageLightbox';

export function ChannelPage() {
  const {
    status,
    diagnostics,
    channel,
    syncResult,
    syncTelemetry,
    loading,
    connecting,
    syncing,
    error,
    connectYouTube,
    syncChannelAndVideos,
    disconnectYouTube,
  } = useWorkspace();
  const [avatarOpen, setAvatarOpen] = useState(false);

  const channelUrl = channel?.customUrl
    ? `https://www.youtube.com/${channel.customUrl.startsWith('@') ? channel.customUrl : `@${channel.customUrl}`}`
    : channel?.youtubeChannelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(channel.youtubeChannelId)}`
      : null;

  return (
    <AppShell
      title={channel ? channel.channelTitle : 'Connected Channel'}
      subtitle="Inspect YouTube OAuth scopes, channel identity, background auto-sync telemetry, and live links."
      actions={
        channelUrl ? (
          <a
            href={channelUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
          >
            <span>Visit My Channel</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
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

        {loading ? (
          <DeveluvLoader context="sync" title="Checking YouTube connection status" />
        ) : channel ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6">
              <div className="flex items-start gap-4">
                {channel.channelThumbnailUrl ? (
                  <button
                    type="button"
                    onClick={() => setAvatarOpen(true)}
                    aria-label="Preview channel avatar"
                    className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--accent-red)]/50"
                  >
                    <img
                      src={channel.channelThumbnailUrl}
                      alt={channel.channelTitle}
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-full border border-[var(--accent-red)]/50 object-cover transition-transform hover:scale-105"
                    />
                  </button>
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-elevated)]">
                    <Tv className="h-7 w-7 text-[var(--ink-secondary)]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent-red)]" aria-hidden="true" />
                    <h2 className="font-display text-xl font-medium text-[var(--ink)]">
                      {channel.channelTitle}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {channel.customUrl || channel.youtubeChannelId} · Status:{' '}
                    <span className="font-medium text-[var(--ink)]">{channel.connectionStatus}</span>
                  </p>
                  {channel.uploadsPlaylistId && (
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                      Uploads playlist:{' '}
                      <span className="text-[var(--ink-secondary)]">{channel.uploadsPlaylistId}</span>
                    </p>
                  )}
                  <p className="mt-3 whitespace-pre-line text-sm font-light leading-relaxed text-[var(--ink-muted)]">
                    {channel.channelDescription || 'No channel description recorded.'}
                  </p>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-3 gap-3 border-t border-[var(--border-hairline)] pt-5">
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Subscribers</p>
                  <p className="mt-1 font-mono text-lg font-medium text-[var(--ink)] tabular-nums">
                    {formatCompactNumber(channel.subscriberCount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Channel Videos</p>
                  <p className="mt-1 font-mono text-lg font-medium text-[var(--ink)] tabular-nums">
                    {formatCompactNumber(channel.videoCount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Lifetime Views</p>
                  <p className="mt-1 font-mono text-lg font-medium text-[var(--ink)] tabular-nums">
                    {formatCompactNumber(channel.viewCount)}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              {/* Auto-Sync Scheduler Status */}
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-3">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[var(--accent-red)]" />
                  <h3 className="font-display text-base font-medium text-[var(--ink)]">
                    Automatic Sync Telemetry
                  </h3>
                </div>
                <div className="space-y-1.5 text-xs text-[var(--ink-muted)]">
                  <p>
                    State:{' '}
                    <span className="font-mono font-medium text-[var(--ink)]">
                      {syncTelemetry?.syncStatus || channel.syncStatus || 'synced'}
                    </span>
                  </p>
                  <p>
                    Last synced:{' '}
                    <span className="text-[var(--ink)]">
                      {syncTelemetry?.lastSyncedAt
                        ? formatDateShort(syncTelemetry.lastSyncedAt)
                        : formatDateShort(channel.lastSyncedAt)}
                    </span>
                  </p>
                  {syncTelemetry?.nextAutoSyncAt && (
                    <p>
                      Next scheduled sync:{' '}
                      <span className="font-mono text-[var(--ink)]">
                        {new Date(syncTelemetry.nextAutoSyncAt).toLocaleTimeString()}
                      </span>
                    </p>
                  )}
                  {syncTelemetry?.lastSyncMessage && (
                    <p className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5 text-[11px] text-[var(--ink-secondary)]">
                      {syncTelemetry.lastSyncMessage}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--status-good)]" />
                  <h3 className="font-display text-base font-medium text-[var(--ink)]">
                    Granted Scopes &amp; Security
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                  OAuth access and refresh tokens are encrypted at rest with AES-256-GCM on the
                  server and are never exposed to client storage or Firestore.
                </p>
                <div className="space-y-2 text-xs">
                  <p className="text-[var(--ink-muted)]">Active scopes:</p>
                  {status?.scopes && status.scopes.length > 0 ? (
                    <ul className="space-y-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                      {status.scopes.map((s) => (
                        <li
                          key={s}
                          className="truncate rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5"
                        >
                          {s}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--ink-muted)]">None active on server</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 text-center">
            <Tv className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h3 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              No channel connected yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm font-light text-[var(--ink-muted)]">
              Connect your YouTube channel above to sync channel details, uploads, and Analytics v2
              reporting.
            </p>
          </div>
        )}
      </div>

      <ImageLightbox
        open={avatarOpen}
        src={channel?.channelThumbnailUrl || ''}
        alt={channel?.channelTitle || 'Channel avatar'}
        caption={channel ? `${channel.channelTitle} (${channel.customUrl || channel.youtubeChannelId})` : undefined}
        onClose={() => setAvatarOpen(false)}
      />
    </AppShell>
  );
}
