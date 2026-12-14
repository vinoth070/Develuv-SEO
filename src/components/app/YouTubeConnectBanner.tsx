import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  RefreshCw,
  Shield,
  Unplug,
  Wrench,
} from 'lucide-react';
import type { ConnectedChannel } from '../../types/develuv';
import type {
  YouTubeDiagnosticsState,
  YouTubeStatusState,
  YouTubeSyncResult,
} from '../../hooks/useYouTubeConnection';
import { ImageLightbox } from '../ui/ImageLightbox';

interface YouTubeConnectBannerProps {
  status: YouTubeStatusState | null;
  diagnostics?: YouTubeDiagnosticsState | null;
  channel: ConnectedChannel | null;
  syncResult?: YouTubeSyncResult | null;
  connecting: boolean;
  syncing: boolean;
  error: string | null;
  onConnect: (writeAccess: boolean) => void;
  onSync: () => void;
  onDisconnect: () => void;
}

export function YouTubeConnectBanner({
  status,
  diagnostics,
  channel,
  syncResult,
  connecting,
  syncing,
  error,
  onConnect,
  onSync,
  onDisconnect,
}: YouTubeConnectBannerProps) {
  const [diagOpen, setDiagOpen] = useState(false);
  const [avatarPreviewOpen, setAvatarPreviewOpen] = useState(false);

  const isConnected = Boolean(status?.connected);
  const oauthConfigured = status?.oauthConfigured ?? true;
  const callbackUrl =
    diagnostics?.redirectUri ||
    status?.redirectUri ||
    `${window.location.origin}/api/youtube/callback`;

  const originMismatch = useMemo(() => {
    try {
      return new URL(callbackUrl).origin !== window.location.origin;
    } catch {
      return false;
    }
  }, [callbackUrl]);

  const lastAttempt = diagnostics?.lastAttempt || status?.lastAttempt || null;
  const channelUrl = channel?.customUrl
    ? `https://www.youtube.com/${channel.customUrl.startsWith('@') ? channel.customUrl : `@${channel.customUrl}`}`
    : channel?.youtubeChannelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(channel.youtubeChannelId)}`
      : null;

  return (
    <>
      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3.5">
            {isConnected && channel?.channelThumbnailUrl ? (
              <button
                type="button"
                onClick={() => setAvatarPreviewOpen(true)}
                aria-label="Preview channel avatar"
                className="mt-0.5 shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--accent-red)]/50"
              >
                <img
                  src={channel.channelThumbnailUrl}
                  alt={channel.channelTitle}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-full border border-[var(--accent-red)]/50 object-cover transition-transform hover:scale-105"
                />
              </button>
            ) : null}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {isConnected ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--accent-red)]" aria-hidden="true" />
                    <CheckCircle2 className="h-4 w-4 text-[var(--status-good)]" />
                  </span>
                ) : (
                  <Lock className="h-4 w-4 text-[var(--ink-secondary)]" />
                )}
                <h2 className="font-display text-base font-medium text-[var(--ink)]">
                  {isConnected
                    ? `Connected to ${channel?.channelTitle || status?.channelTitle || 'YouTube Channel'}`
                    : 'YouTube Channel Connection'}
                </h2>
                {isConnected && channel?.customUrl ? (
                  <span className="font-mono text-xs text-[var(--ink-muted)]">{channel.customUrl}</span>
                ) : null}
                {isConnected && channelUrl ? (
                  <a
                    href={channelUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                  >
                    <span>Visit channel</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : null}
              </div>
              <p className="max-w-2xl text-sm text-[var(--ink-muted)]">
                {isConnected
                  ? status?.hasWriteScope
                    ? 'Read + Metadata Write permissions active. Develuv can sync uploads, query YouTube Analytics v2, reply to comments, and apply explicitly confirmed snippet updates.'
                    : 'Connected in Read-only mode. Sync videos, inspect Analytics v2, and draft metadata freely. Enable Write scope later only when ready to publish approved updates.'
                  : 'Connect your YouTube channel via Google OAuth to sync uploads, read YouTube Analytics v2 metrics, and apply explicitly approved snippet changes.'}
              </p>
              {syncResult && (
                <p className="font-mono text-[11px] text-[var(--status-good)]">
                  Sync complete: saved {syncResult.savedCount} of {syncResult.retrievedCount} retrieved video(s) across {syncResult.pagesFetched} page(s).
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isConnected ? (
              <>
                <button
                  type="button"
                  disabled={connecting || !oauthConfigured}
                  onClick={() => onConnect(false)}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{connecting ? 'Waiting for Google...' : 'Connect Read-Only'}</span>
                </button>
                <button
                  type="button"
                  disabled={connecting || !oauthConfigured}
                  onClick={() => onConnect(true)}
                  className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent-red)]/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <Shield className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                  <span>Connect with Write Scope</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={onSync}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent-red)]/60 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-[var(--accent-red)]' : ''}`} />
                  <span>{syncing ? 'Syncing...' : 'Sync channel & videos'}</span>
                </button>
                {!status?.hasWriteScope && (
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => onConnect(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>Enable Write Scope</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] transition-colors hover:bg-[var(--accent-red)]/20 whitespace-nowrap"
                >
                  <Unplug className="h-3.5 w-3.5 text-[var(--accent-red)]" />
                  <span>Disconnect</span>
                </button>
              </>
            )}
          </div>
        </div>

        {!oauthConfigured && (
          <div className="mt-4 rounded-md border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-[var(--ink)]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]" />
              <div className="space-y-1.5">
                <p className="font-medium text-[var(--status-warn)]">
                  YouTube OAuth Client Credentials Not Configured Yet
                </p>
                <p className="leading-relaxed text-[var(--ink-secondary)]">
                  Add <code className="font-mono text-[var(--ink)]">GOOGLE_CLIENT_ID</code> and{' '}
                  <code className="font-mono text-[var(--ink)]">GOOGLE_CLIENT_SECRET</code> in your
                  environment Secrets panel, enable the YouTube Data API v3 and YouTube Analytics API
                  in Google Cloud Console, and register this Authorized Redirect URI:
                </p>
                <p className="break-all rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-1.5 font-mono text-[11px] text-[var(--ink)]">
                  {callbackUrl}
                </p>
              </div>
            </div>
          </div>
        )}

        {originMismatch && (
          <div className="mt-4 rounded-md border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-[var(--status-warn)]">
            Callback origin notice: <code className="font-mono">{callbackUrl}</code> differs from the
            current browser origin (<code className="font-mono">{window.location.origin}</code>).
            Google OAuth must have the exact callback URI above registered; Develuv falls back to
            polling on popup close when cross-origin framing blocks direct messages.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-4 py-3 text-xs text-[var(--status-bad)]"
          >
            {error}
          </div>
        )}

        {/* Diagnostics Disclosure */}
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={() => setDiagOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
          >
            <Wrench className="h-3 w-3" />
            <span>OAuth &amp; API Diagnostics</span>
            {diagOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          {diagOpen && (
            <div className="mt-3 grid gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 text-xs sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Server Readiness
                </p>
                <ul className="space-y-1 text-[var(--ink-secondary)]">
                  <li>
                    OAuth Client ID:{' '}
                    <span className="font-mono text-[var(--ink)]">
                      {diagnostics?.googleClientIdConfigured ? 'Configured' : 'Missing'}
                    </span>
                  </li>
                  <li>
                    OAuth Client Secret:{' '}
                    <span className="font-mono text-[var(--ink)]">
                      {diagnostics?.googleClientSecretConfigured ? 'Configured' : 'Missing'}
                    </span>
                  </li>
                  <li>
                    Token Encryption:{' '}
                    <span className="font-mono text-[var(--ink)]">
                      {diagnostics?.tokenEncryption?.keyMode ?? 'unknown'}
                    </span>
                  </li>
                  <li>
                    Gemini Key:{' '}
                    <span className="font-mono text-[var(--ink)]">
                      {diagnostics?.geminiApiKeyConfigured ? 'Configured' : 'Missing'}
                    </span>
                  </li>
                  {diagnostics?.tokenEncryption?.unreadableOnBootCount ? (
                    <li className="text-[var(--status-warn)]">
                      {diagnostics.tokenEncryption.unreadableOnBootCount} stored token envelope(s) were
                      preserved from a prior key; reconnect YouTube to re-encrypt under the active
                      key.
                    </li>
                  ) : null}
                </ul>
              </div>

              <div className="space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Callback &amp; Last Attempt
                </p>
                <p className="break-all font-mono text-[11px] text-[var(--ink)]">{callbackUrl}</p>
                {lastAttempt ? (
                  <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] p-2.5 text-[11px] text-[var(--ink-muted)]">
                    <p>
                      Stage: <span className="font-mono text-[var(--ink)]">{lastAttempt.stage}</span> ·{' '}
                      Outcome:{' '}
                      <span
                        className={`font-mono ${
                          lastAttempt.outcome === 'failed'
                            ? 'text-[var(--status-bad)]'
                            : 'text-[var(--status-good)]'
                        }`}
                      >
                        {lastAttempt.outcome}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[var(--ink-secondary)]">{lastAttempt.message}</p>
                    <p className="mt-0.5 font-mono text-[10px]">
                      Ref {lastAttempt.correlationId} · Cookie{' '}
                      {lastAttempt.cookiePresent ? 'present' : 'omitted (server state fallback)'}
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    No OAuth handshake recorded in this process yet.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ImageLightbox
        open={avatarPreviewOpen}
        src={channel?.channelThumbnailUrl || ''}
        alt={channel?.channelTitle || 'Channel artwork'}
        caption={
          channel
            ? `${channel.channelTitle} · ${channel.customUrl || channel.youtubeChannelId}`
            : undefined
        }
        onClose={() => setAvatarPreviewOpen(false)}
      />
    </>
  );
}
