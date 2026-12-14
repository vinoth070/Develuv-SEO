import { listConnectedTokenUserIds } from './tokenStore.ts';
import { fetchAuthorizedChannel, fetchAuthorizedVideos, YouTubeServiceError } from './youtubeApi.ts';

export type ServerSyncState =
  | 'synced'
  | 'synchronizing'
  | 'waiting'
  | 'needs_attention'
  | 'failed';

export interface UserSyncTelemetry {
  uid: string;
  syncStatus: ServerSyncState;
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

export const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;
const SCHEDULER_TICK_MS = 60 * 1000;

const globalSync = globalThis as typeof globalThis & {
  __develuvSyncState?: Map<string, UserSyncTelemetry>;
  __develuvKnownVideos?: Map<string, Set<string>>;
  __develuvSyncBackoffUntil?: Map<string, number>;
  __develuvSyncTimer?: ReturnType<typeof setInterval>;
};

const syncStateMap = (globalSync.__develuvSyncState ??= new Map<string, UserSyncTelemetry>());
const knownVideosMap = (globalSync.__develuvKnownVideos ??= new Map<string, Set<string>>());
const backoffMap = (globalSync.__develuvSyncBackoffUntil ??= new Map<string, number>());

function getOrInitTelemetry(uid: string): UserSyncTelemetry {
  let state = syncStateMap.get(uid);
  if (!state) {
    state = {
      uid,
      syncStatus: 'waiting',
      lastSyncedAt: null,
      nextAutoSyncAt: new Date(Date.now() + AUTO_SYNC_INTERVAL_MS).toISOString(),
      lastSyncMessage: 'Waiting for initial sync.',
      syncedVideoCount: 0,
      lastSyncNewCount: 0,
      lastSyncUpdatedCount: 0,
      consecutiveFailures: 0,
      recentEvents: [],
    };
    syncStateMap.set(uid, state);
  }
  return state;
}

function pushEvent(
  state: UserSyncTelemetry,
  title: string,
  message: string,
  severity: 'info' | 'success' | 'warning' | 'error',
) {
  state.recentEvents = [
    {
      id: `sync_evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      message,
      severity,
      timestamp: new Date().toISOString(),
    },
    ...state.recentEvents,
  ].slice(0, 15);
}

export function getUserSyncTelemetry(uid: string): UserSyncTelemetry {
  return { ...getOrInitTelemetry(uid) };
}

export async function runUserYouTubeSync(
  uid: string,
  trigger: 'manual' | 'auto' = 'manual',
) {
  const state = getOrInitTelemetry(uid);
  if (state.syncStatus === 'synchronizing') {
    return { telemetry: state, channel: null, videos: [] };
  }

  state.syncStatus = 'synchronizing';
  state.lastSyncMessage =
    trigger === 'auto' ? 'Running scheduled background channel sync...' : 'Synchronizing channel and videos...';

  try {
    const channel = await fetchAuthorizedChannel(uid);
    const videosRes = await fetchAuthorizedVideos(uid, undefined, 50, 3);
    const prevSet = knownVideosMap.get(uid) ?? new Set<string>();
    let newCount = 0;
    let updatedCount = 0;
    const nextSet = new Set<string>(prevSet);

    for (const v of videosRes.items) {
      if (prevSet.has(v.youtubeVideoId)) {
        updatedCount += 1;
      } else {
        newCount += 1;
        nextSet.add(v.youtubeVideoId);
      }
    }
    knownVideosMap.set(uid, nextSet);
    backoffMap.delete(uid);

    const nowIso = new Date().toISOString();
    const nextAutoIso = new Date(Date.now() + AUTO_SYNC_INTERVAL_MS).toISOString();
    state.syncStatus = 'synced';
    state.lastSyncedAt = nowIso;
    state.nextAutoSyncAt = nextAutoIso;
    state.syncedVideoCount = videosRes.items.length;
    state.lastSyncNewCount = newCount;
    state.lastSyncUpdatedCount = updatedCount;
    state.consecutiveFailures = 0;
    state.lastSyncMessage = `Synced "${channel.channelTitle}" (${videosRes.items.length} videos checked: ${newCount} new, ${updatedCount} refreshed).`;

    if (newCount > 0 || trigger === 'manual') {
      pushEvent(
        state,
        trigger === 'auto' ? 'Auto-sync completed' : 'Channel sync completed',
        state.lastSyncMessage,
        'success',
      );
    }

    return {
      telemetry: { ...state },
      channel,
      videos: videosRes.items,
      pagesFetched: videosRes.pagesFetched,
      nextPageToken: videosRes.nextPageToken,
      newCount,
      updatedCount,
    };
  } catch (err) {
    state.consecutiveFailures += 1;
    const isAuthIssue =
      err instanceof YouTubeServiceError &&
      (err.code === 'YOUTUBE_TOKEN_EXPIRED' ||
        err.code === 'YOUTUBE_TOKEN_REVOKED' ||
        err.code === 'INSUFFICIENT_PERMISSIONS' ||
        err.code === 'YOUTUBE_NOT_CONNECTED');

    const msg = err instanceof Error ? err.message : 'Background sync failed.';
    const backoffMinutes = Math.min(30, 2 * Math.pow(2, Math.min(4, state.consecutiveFailures - 1)));
    const nextAttemptAt = Date.now() + backoffMinutes * 60_000;
    backoffMap.set(uid, nextAttemptAt);

    state.syncStatus = isAuthIssue ? 'needs_attention' : 'failed';
    state.nextAutoSyncAt = new Date(nextAttemptAt).toISOString();
    state.lastSyncMessage = msg;
    pushEvent(
      state,
      isAuthIssue ? 'YouTube authorization needs attention' : 'Channel sync failed',
      msg,
      isAuthIssue ? 'warning' : 'error',
    );
    throw err;
  }
}

export function startBackgroundSyncScheduler(): void {
  if (globalSync.__develuvSyncTimer) return;
  globalSync.__develuvSyncTimer = setInterval(() => {
    const uids = listConnectedTokenUserIds();
    const now = Date.now();
    for (const uid of uids) {
      const state = getOrInitTelemetry(uid);
      if (state.syncStatus === 'synchronizing') continue;
      const backoffUntil = backoffMap.get(uid) ?? 0;
      if (now < backoffUntil) continue;
      const nextDue = state.nextAutoSyncAt ? Date.parse(state.nextAutoSyncAt) : 0;
      if (!state.lastSyncedAt || now >= nextDue) {
        void runUserYouTubeSync(uid, 'auto').catch(() => {
          // Recorded inside telemetry state
        });
      }
    }
  }, SCHEDULER_TICK_MS);
}
