import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  useYouTubeConnection,
  type YouTubeDiagnosticsState,
  type YouTubeStatusState,
  type YouTubeSyncResult,
} from '../hooks/useYouTubeConnection';
import { authFetch } from '../lib/firebase';
import {
  createNotification,
  listNotifications,
  listSeoDrafts,
  listUserVideos,
  markAllNotificationsRead,
  markNotificationRead,
  updateChannelSyncTelemetry,
} from '../lib/firestoreRepo';
import type {
  ApiEnvelope,
  ConnectedChannel,
  SeoDraft,
  VideoRecord,
  WorkspaceNotification,
} from '../types/develuv';

export interface ServerSyncTelemetry {
  syncStatus: 'synced' | 'synchronizing' | 'waiting' | 'needs_attention' | 'failed';
  lastSyncedAt: string | null;
  nextAutoSyncAt: string | null;
  lastSyncMessage: string;
  syncedVideoCount: number;
  lastSyncNewCount: number;
  lastSyncUpdatedCount: number;
  consecutiveFailures: number;
  recentEvents: Array<{
    id: string;
    title: string;
    message: string;
    severity: 'info' | 'success' | 'warning' | 'error';
    timestamp: string;
  }>;
}

export interface PersistentSeoStudioState {
  sourceType: 'existing_video' | 'new_idea';
  selectedVideoId: string;
  topic: string;
  summary: string;
  language: string;
  audience: string;
  format: 'shorts' | 'long_form';
  tone: string;
  targetKeyword: string;
  importantPhrases: string;
  includeHashtags: boolean;
  title: string;
  description: string;
  tagsText: string;
  hashtagsText: string;
  primaryKeyword: string;
  supportingKeywordsText: string;
}

interface WorkspaceContextValue {
  status: YouTubeStatusState | null;
  diagnostics: YouTubeDiagnosticsState | null;
  channel: ConnectedChannel | null;
  syncResult: YouTubeSyncResult | null;
  syncTelemetry: ServerSyncTelemetry | null;
  videos: VideoRecord[];
  drafts: SeoDraft[];
  notifications: WorkspaceNotification[];
  unreadCount: number;
  loading: boolean;
  connecting: boolean;
  syncing: boolean;
  error: string | null;
  connectYouTube: (writeAccess?: boolean) => Promise<void>;
  disconnectYouTube: () => Promise<void>;
  syncChannelAndVideos: () => Promise<ConnectedChannel | null>;
  refreshWorkspaceData: () => Promise<void>;
  markNotifRead: (id: string) => Promise<void>;
  markAllNotifsRead: () => Promise<void>;
  pushWorkspaceNotification: (
    n: Omit<WorkspaceNotification, 'id' | 'userId' | 'createdAt' | 'read'>,
  ) => Promise<void>;
  searchOpen: boolean;
  setSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  seoFormState: PersistentSeoStudioState | null;
  setSeoFormState: React.Dispatch<React.SetStateAction<PersistentSeoStudioState | null>>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const yt = useYouTubeConnection();
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [drafts, setDrafts] = useState<SeoDraft[]>([]);
  const [notifications, setNotifications] = useState<WorkspaceNotification[]>([]);
  const [syncTelemetry, setSyncTelemetry] = useState<ServerSyncTelemetry | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [seoFormState, setSeoFormState] = useState<PersistentSeoStudioState | null>(null);

  const refreshWorkspaceData = useCallback(async () => {
    if (!user) {
      setVideos([]);
      setDrafts([]);
      setNotifications([]);
      setSyncTelemetry(null);
      return;
    }

    const [vidRes, draftRes, notifRes, syncRes] = await Promise.allSettled([
      listUserVideos(user.uid, 120),
      listSeoDrafts(user.uid, 60),
      listNotifications(user.uid, 40),
      authFetch('/api/youtube/sync-status'),
    ]);

    if (vidRes.status === 'fulfilled') setVideos(vidRes.value);
    if (draftRes.status === 'fulfilled') setDrafts(draftRes.value);
    if (notifRes.status === 'fulfilled') setNotifications(notifRes.value);
    if (syncRes.status === 'fulfilled' && syncRes.value.ok) {
      try {
        const json = (await syncRes.value.json()) as ApiEnvelope<ServerSyncTelemetry>;
        if (json.success && json.data) {
          setSyncTelemetry(json.data);
        }
      } catch {
        // Ignore parse error
      }
    }
  }, [user]);

  useEffect(() => {
    void refreshWorkspaceData();
  }, [refreshWorkspaceData, yt.channel?.id, yt.syncResult?.syncedAt]);

  // Global Cmd+K / Ctrl+K shortcut for workspace search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Poll sync-status lightly every 90s while workspace is open & channel is connected
  useEffect(() => {
    if (!user || !yt.status?.connected) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await authFetch('/api/youtube/sync-status');
        if (res.ok) {
          const json = (await res.json()) as ApiEnvelope<ServerSyncTelemetry>;
          if (json.success && json.data) {
            setSyncTelemetry(json.data);
          }
        }
      } catch {
        // Ignore transient offline poll
      }
    }, 90_000);
    return () => window.clearInterval(timer);
  }, [user, yt.status?.connected]);

  const syncChannelAndVideos = useCallback(async () => {
    const updated = await yt.syncChannelAndVideos();
    if (user && updated) {
      try {
        const nextAuto = new Date(Date.now() + 10 * 60 * 1000).toISOString();
        await updateChannelSyncTelemetry(updated.id, {
          syncStatus: yt.error ? 'needs_attention' : 'synced',
          lastSyncMessage: yt.error
            ? yt.error
            : `Synced ${updated.channelTitle} cleanly.`,
          syncedVideoCount: updated.videoCount,
          nextAutoSyncAt: nextAuto,
        });
        await createNotification(user.uid, {
          title: 'Channel sync completed',
          message: `Updated "${updated.channelTitle}" profile and synced recent video records.`,
          category: 'sync',
          severity: 'success',
          actionUrl: '/videos',
        });
      } catch {
        // Non-fatal notification write
      }
    }
    await refreshWorkspaceData();
    return updated;
  }, [yt, user, refreshWorkspaceData]);

  const markNotifRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await markNotificationRead(id, true);
  }, []);

  const markAllNotifsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await markAllNotificationsRead(notifications);
  }, [notifications]);

  const pushWorkspaceNotification = useCallback(
    async (n: Omit<WorkspaceNotification, 'id' | 'userId' | 'createdAt' | 'read'>) => {
      if (!user) return;
      await createNotification(user.uid, n);
      const latest = await listNotifications(user.uid, 40);
      setNotifications(latest);
    },
    [user],
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <WorkspaceContext.Provider
      value={{
        status: yt.status,
        diagnostics: yt.diagnostics,
        channel: yt.channel,
        syncResult: yt.syncResult,
        syncTelemetry,
        videos,
        drafts,
        notifications,
        unreadCount,
        loading: yt.loading,
        connecting: yt.connecting,
        syncing: yt.syncing,
        error: yt.error,
        connectYouTube: yt.connectYouTube,
        disconnectYouTube: yt.disconnectYouTube,
        syncChannelAndVideos,
        refreshWorkspaceData,
        markNotifRead,
        markAllNotifsRead,
        pushWorkspaceNotification,
        searchOpen,
        setSearchOpen,
        seoFormState,
        setSeoFormState,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
