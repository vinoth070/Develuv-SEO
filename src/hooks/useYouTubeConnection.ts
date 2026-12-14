import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { authFetch } from '../lib/firebase';
import {
  appendAuditLog,
  getConnectedChannels,
  markChannelDisconnected,
  upsertConnectedChannel,
  upsertSyncedVideos,
} from '../lib/firestoreRepo';
import type { ApiEnvelope, ConnectedChannel } from '../types/develuv';

export interface YouTubeLastAttempt {
  correlationId: string;
  stage: string;
  outcome: 'pending' | 'success' | 'failed';
  code: string;
  message: string;
  cookiePresent: boolean;
  redirectUri: string;
  timestamp: string;
}

export interface YouTubeStatusState {
  connected: boolean;
  hasWriteScope: boolean;
  youtubeChannelId: string | null;
  channelTitle?: string | null;
  oauthConfigured: boolean;
  redirectUri: string;
  scopes: string[];
  lastAttempt?: YouTubeLastAttempt | null;
}

export interface YouTubeDiagnosticsState {
  googleClientIdConfigured: boolean;
  googleClientSecretConfigured: boolean;
  youtubeApiKeyConfigured: boolean;
  geminiApiKeyConfigured: boolean;
  tokenEncryption: {
    configured: boolean;
    keyMode: string;
    diskFileExists: boolean;
    unreadableOnBootCount: number;
  };
  appUrl: string;
  redirectUri: string;
  callbackRouteHealthy: boolean;
  storedConnection: {
    connected: boolean;
    youtubeChannelId: string | null;
    channelTitle: string | null;
    hasWriteScope: boolean;
    hasRefreshToken: boolean;
    scopes: string[];
    expiresAt: number | null;
    updatedAt: number | null;
  };
  lastAttempt: YouTubeLastAttempt | null;
}

export interface YouTubeSyncResult {
  retrievedCount: number;
  savedCount: number;
  pagesFetched: number;
  nextPageToken: string | null;
  syncedAt: string;
}

interface CallbackChannelPayload {
  youtubeChannelId: string;
  channelTitle: string;
  channelDescription: string;
  channelThumbnailUrl: string;
  customUrl: string;
  uploadsPlaylistId?: string;
  subscriberCount: number | null;
  videoCount: number | null;
  viewCount: number | null;
  hasWriteScope: boolean;
}

export function useYouTubeConnection() {
  const { user } = useAuth();
  const [status, setStatus] = useState<YouTubeStatusState | null>(null);
  const [diagnostics, setDiagnostics] = useState<YouTubeDiagnosticsState | null>(null);
  const [channel, setChannel] = useState<ConnectedChannel | null>(null);
  const [syncResult, setSyncResult] = useState<YouTubeSyncResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadLocalAndServerStatus = useCallback(async () => {
    if (!user) {
      setStatus(null);
      setDiagnostics(null);
      setChannel(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [channels, statusRes, diagRes] = await Promise.all([
        getConnectedChannels(user.uid),
        authFetch('/api/youtube/status'),
        authFetch('/api/youtube/diagnostics'),
      ]);

      let activeChannel =
        channels.find((c) => c.connectionStatus === 'connected') || channels[0] || null;
      setChannel(activeChannel);

      if (statusRes.ok) {
        const json = (await statusRes.json()) as ApiEnvelope<YouTubeStatusState>;
        if (json.success && json.data) {
          setStatus(json.data);
          // Reconcile missing local Firestore channel record if server token is already active
          if (json.data.connected && (!activeChannel || activeChannel.connectionStatus !== 'connected')) {
            try {
              const chRes = await authFetch('/api/youtube/channel');
              const chJson = (await chRes.json()) as ApiEnvelope<CallbackChannelPayload>;
              if (chRes.ok && chJson.success && chJson.data) {
                await upsertConnectedChannel(user.uid, {
                  ...chJson.data,
                  connectionStatus: 'connected',
                });
                const refreshed = await getConnectedChannels(user.uid);
                activeChannel =
                  refreshed.find((c) => c.connectionStatus === 'connected') || refreshed[0] || null;
                setChannel(activeChannel);
              }
            } catch {
              // Non-fatal auto-reconcile attempt; user can retry sync explicitly
            }
          }
        }
      }

      if (diagRes.ok) {
        const dJson = (await diagRes.json()) as ApiEnvelope<YouTubeDiagnosticsState>;
        if (dJson.success && dJson.data) {
          setDiagnostics(dJson.data);
        }
      }
    } catch (err) {
      console.error('Failed to check YouTube status:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  const syncChannelAndVideos = useCallback(
    async (fallbackChannel?: CallbackChannelPayload | null): Promise<ConnectedChannel | null> => {
      if (!user) return null;
      setSyncing(true);
      setError(null);
      try {
        // Step 1: Fetch latest channel identity directly from YouTube Data API v3 so uploadsPlaylistId & artwork are fresh.
        let ch: CallbackChannelPayload | null = fallbackChannel ?? null;
        const chRes = await authFetch('/api/youtube/channel');
        const chJson = (await chRes.json()) as ApiEnvelope<CallbackChannelPayload>;
        if (chRes.ok && chJson.success && chJson.data) {
          ch = chJson.data;
        } else if (!ch) {
          throw new Error(chJson.error?.message || 'Failed to read connected YouTube channel.');
        }

        const channelDocId = await upsertConnectedChannel(user.uid, {
          ...ch,
          connectionStatus: 'connected',
        });

        // Step 2: Sync recent uploads across up to 3 pages (max 150 videos per sync pass) with deduplication.
        let retrievedCount = 0;
        let savedCount = 0;
        let pagesFetched = 0;
        let nextPageToken: string | null = null;
        let videoSyncWarning: string | null = null;
        try {
          const vidRes = await authFetch('/api/youtube/videos?maxResults=50&maxPages=3');
          const vidJson = (await vidRes.json()) as ApiEnvelope<{
            channel: CallbackChannelPayload;
            nextPageToken?: string | null;
            pagesFetched?: number;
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
          }>;

          if (!vidRes.ok || !vidJson.success || !vidJson.data) {
            videoSyncWarning =
              vidJson.error?.message || 'Channel connected, but recent video library sync failed.';
          } else {
            retrievedCount = vidJson.data.items.length;
            pagesFetched = vidJson.data.pagesFetched ?? 1;
            nextPageToken = vidJson.data.nextPageToken ?? null;
            if (retrievedCount > 0) {
              const persistRes = await upsertSyncedVideos(user.uid, channelDocId, vidJson.data.items);
              savedCount = persistRes.savedCount;
            }
          }
        } catch (vidErr) {
          videoSyncWarning =
            vidErr instanceof Error
              ? vidErr.message
              : 'Channel connected, but videos could not be fetched or persisted right now.';
        }

        setSyncResult({
          retrievedCount,
          savedCount,
          pagesFetched,
          nextPageToken,
          syncedAt: new Date().toISOString(),
        });

        await appendAuditLog(user.uid, {
          actionType: 'channel_connected',
          channelDocId,
          videoDocId: '',
          youtubeVideoId: '',
          draftId: '',
          summary: `Synced YouTube channel "${ch.channelTitle}" (${savedCount} videos indexed).`,
          changedFields: ['channel', 'videos'],
          previousValues: {},
          newValues: { youtubeChannelId: ch.youtubeChannelId, videoCount: savedCount },
          operationStatus: videoSyncWarning ? 'failed' : 'success',
        });

        if (videoSyncWarning) {
          setError(videoSyncWarning);
        }

        await loadLocalAndServerStatus();
        const updated =
          (await getConnectedChannels(user.uid)).find((c) => c.id === channelDocId) || null;
        return updated;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to sync YouTube channel.';
        setError(msg);
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [user, loadLocalAndServerStatus],
  );

  useEffect(() => {
    void loadLocalAndServerStatus();
  }, [loadLocalAndServerStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        const channelPayload = (event.data.channel ?? null) as CallbackChannelPayload | null;
        void syncChannelAndVideos(channelPayload);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(String(event.data.error || 'YouTube authorization was not completed.'));
        void loadLocalAndServerStatus();
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [stopPolling, syncChannelAndVideos, loadLocalAndServerStatus]);

  const connectYouTube = useCallback(
    async (writeAccess = false) => {
      if (!user) return;
      setError(null);
      setConnecting(true);
      try {
        const res = await authFetch(
          `/api/youtube/connect?writeAccess=${writeAccess ? 'true' : 'false'}`,
        );
        const json = (await res.json()) as ApiEnvelope<{
          url: string;
          oauthConfigured: boolean;
          redirectUri: string;
        }>;

        if (!json.success || !json.data?.url) {
          setConnecting(false);
          setError(
            json.error?.message ||
              'YouTube OAuth is not configured on the server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets.',
          );
          return;
        }

        const expectedOrigin = new URL(json.data.redirectUri).origin;
        if (expectedOrigin !== window.location.origin) {
          console.warn(
            `YouTube OAuth APP_URL origin (${expectedOrigin}) differs from browser origin (${window.location.origin}). Polling /api/youtube/status on popup close will complete sync.`,
          );
        }

        const popup = window.open(json.data.url, 'develuv_yt_oauth', 'width=620,height=720');
        if (!popup) {
          setConnecting(false);
          setError('Popup blocked by your browser. Please allow popups for this site and try again.');
          return;
        }

        popupRef.current = popup;
        stopPolling();
        pollTimerRef.current = window.setInterval(async () => {
          if (!popup.closed) return;
          stopPolling();
          popupRef.current = null;
          setConnecting(false);
          try {
            const checkRes = await authFetch('/api/youtube/status');
            if (checkRes.ok) {
              const checkJson = (await checkRes.json()) as ApiEnvelope<YouTubeStatusState>;
              if (checkJson.success && checkJson.data?.connected) {
                await syncChannelAndVideos();
                return;
              }
              if (
                checkJson.success &&
                checkJson.data?.lastAttempt?.outcome === 'failed' &&
                checkJson.data.lastAttempt.message
              ) {
                setError(checkJson.data.lastAttempt.message);
              }
            }
            await loadLocalAndServerStatus();
          } catch {
            // Ignore transient polling check error
          }
        }, 500);
      } catch (err) {
        setConnecting(false);
        setError(err instanceof Error ? err.message : 'Unable to start YouTube connection.');
      }
    },
    [user, stopPolling, syncChannelAndVideos, loadLocalAndServerStatus],
  );

  const disconnectYouTube = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await authFetch('/api/youtube/disconnect', { method: 'POST' });
      if (!res.ok) {
        throw new Error('Failed to disconnect YouTube credentials.');
      }
      if (channel) {
        await markChannelDisconnected(channel.id);
        await appendAuditLog(user.uid, {
          actionType: 'channel_disconnected',
          channelDocId: channel.id,
          videoDocId: '',
          youtubeVideoId: '',
          draftId: '',
          summary: `Disconnected YouTube channel "${channel.channelTitle}" and revoked server tokens.`,
          changedFields: ['connectionStatus'],
          previousValues: { connectionStatus: 'connected' },
          newValues: { connectionStatus: 'disconnected' },
          operationStatus: 'success',
        });
      }
      await loadLocalAndServerStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect YouTube.');
    }
  }, [user, channel, loadLocalAndServerStatus]);

  return {
    status,
    diagnostics,
    channel,
    syncResult,
    loading,
    connecting,
    syncing,
    error,
    connectYouTube,
    disconnectYouTube,
    syncChannelAndVideos,
    refreshStatus: loadLocalAndServerStatus,
  };
}
