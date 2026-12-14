import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AiConversation,
  AnalyticsSnapshot,
  ChannelSyncStatus,
  ConnectedChannel,
  ContentCalendarItem,
  ContentIdea,
  KeywordIdea,
  MetadataAuditLog,
  SeoDraft,
  SeoReport,
  StorageItem,
  ThumbnailReview,
  UserProfile,
  VideoRecord,
  WorkspaceNotification,
} from '../types/develuv';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function finiteOrNull(val: number | null | undefined): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function isFirestoreTimestamp(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  const obj = val as { toMillis?: unknown; seconds?: unknown };
  return typeof obj.toMillis === 'function' || typeof obj.seconds === 'number';
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof val === 'object') {
    const obj = val as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

const CONNECTED_CHANNEL_ALLOWED_KEYS = new Set([
  'userId',
  'youtubeChannelId',
  'channelTitle',
  'channelDescription',
  'channelThumbnailUrl',
  'customUrl',
  'uploadsPlaylistId',
  'subscriberCount',
  'videoCount',
  'viewCount',
  'connectionStatus',
  'hasWriteScope',
  'syncStatus',
  'lastSyncMessage',
  'syncedVideoCount',
  'lastSyncNewCount',
  'lastSyncUpdatedCount',
  'nextAutoSyncAt',
  'lastSyncedAt',
  'createdAt',
  'updatedAt',
]);

const VIDEO_ALLOWED_KEYS = new Set([
  'userId',
  'channelDocId',
  'youtubeVideoId',
  'title',
  'description',
  'thumbnailUrl',
  'publishedAt',
  'duration',
  'formatClassification',
  'privacyStatus',
  'tags',
  'categoryId',
  'viewCount',
  'likeCount',
  'commentCount',
  'lastSyncedAt',
  'createdAt',
  'updatedAt',
]);

function hasOnlyAllowedKeys(data: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(data).every((k) => allowed.has(k));
}

export async function getOrCreateUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const newProfile: UserProfile = {
      uid: user.uid,
      email: (user.email || 'creator@unknown.local').slice(0, 320),
      displayName: (user.displayName || user.email?.split('@')[0] || 'Creator').slice(0, 120),
      avatarUrl: (user.photoURL || '').slice(0, 500),
      preferredLanguage: 'English',
      preferredFormat: 'both',
      preferredTone: 'Clear & analytical',
      onboardingCompleted: false,
      aiIncludeHashtags: true,
      aiConservativeClaims: true,
      theme: 'dark',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() as UserProfile) ?? newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'preferredLanguage'
      | 'preferredFormat'
      | 'preferredTone'
      | 'onboardingCompleted'
      | 'aiIncludeHashtags'
      | 'aiConservativeClaims'
      | 'theme'
    >
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getConnectedChannels(uid: string): Promise<ConnectedChannel[]> {
  try {
    const q = query(
      collection(db, 'connectedChannels'),
      where('userId', '==', uid),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConnectedChannel, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'connectedChannels');
  }
}

export async function upsertConnectedChannel(
  uid: string,
  channel: {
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
    connectionStatus?: 'connected' | 'disconnected' | 'revoked';
    syncStatus?: ChannelSyncStatus;
    lastSyncMessage?: string;
    syncedVideoCount?: number | null;
    lastSyncNewCount?: number | null;
    lastSyncUpdatedCount?: number | null;
    nextAutoSyncAt?: string;
  },
): Promise<string> {
  // Keep uid verbatim so isOwnerPrefixedId(channelDocId) strictly matches ^uid_
  const docId = `${uid}_${sanitizeId(channel.youtubeChannelId)}`;
  const path = `connectedChannels/${docId}`;
  try {
    const ref = doc(db, 'connectedChannels', docId);
    const existing = await getDoc(ref);

    const mutableFields: Record<string, unknown> = {
      channelTitle: (channel.channelTitle || 'Untitled channel').slice(0, 195),
      channelDescription: (channel.channelDescription || '').slice(0, 4800),
      channelThumbnailUrl: (channel.channelThumbnailUrl || '').slice(0, 480),
      customUrl: (channel.customUrl || '').slice(0, 195),
      uploadsPlaylistId: (channel.uploadsPlaylistId || '').slice(0, 125),
      subscriberCount: finiteOrNull(channel.subscriberCount),
      videoCount: finiteOrNull(channel.videoCount),
      viewCount: finiteOrNull(channel.viewCount),
      connectionStatus: channel.connectionStatus ?? 'connected',
      hasWriteScope: Boolean(channel.hasWriteScope),
      lastSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (channel.syncStatus) {
      mutableFields['syncStatus'] = channel.syncStatus;
    }
    if (channel.lastSyncMessage !== undefined) {
      mutableFields['lastSyncMessage'] = String(channel.lastSyncMessage).slice(0, 480);
    }
    if (channel.syncedVideoCount !== undefined) {
      mutableFields['syncedVideoCount'] = finiteOrNull(channel.syncedVideoCount);
    }
    if (channel.lastSyncNewCount !== undefined) {
      mutableFields['lastSyncNewCount'] = finiteOrNull(channel.lastSyncNewCount);
    }
    if (channel.lastSyncUpdatedCount !== undefined) {
      mutableFields['lastSyncUpdatedCount'] = finiteOrNull(channel.lastSyncUpdatedCount);
    }
    if (channel.nextAutoSyncAt !== undefined) {
      mutableFields['nextAutoSyncAt'] = String(channel.nextAutoSyncAt).slice(0, 64);
    }

    const freshDoc = {
      userId: uid,
      youtubeChannelId: channel.youtubeChannelId,
      ...mutableFields,
      createdAt: serverTimestamp(),
    };

    if (existing.exists()) {
      const existingData = existing.data() as Record<string, unknown>;
      const validLegacy =
        existingData['userId'] === uid &&
        existingData['youtubeChannelId'] === channel.youtubeChannelId &&
        isFirestoreTimestamp(existingData['createdAt']) &&
        hasOnlyAllowedKeys(existingData, CONNECTED_CHANNEL_ALLOWED_KEYS);

      if (validLegacy) {
        try {
          await updateDoc(ref, mutableFields);
          return docId;
        } catch {
          // Self-heal legacy or rule-mismatched document cleanly
          await deleteDoc(ref);
          await setDoc(ref, freshDoc);
          return docId;
        }
      } else {
        await deleteDoc(ref);
        await setDoc(ref, freshDoc);
        return docId;
      }
    } else {
      await setDoc(ref, freshDoc);
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateChannelSyncTelemetry(
  channelDocId: string,
  telemetry: {
    syncStatus: ChannelSyncStatus;
    lastSyncMessage?: string;
    syncedVideoCount?: number | null;
    lastSyncNewCount?: number | null;
    lastSyncUpdatedCount?: number | null;
    nextAutoSyncAt?: string;
  },
): Promise<void> {
  const path = `connectedChannels/${channelDocId}`;
  try {
    const payload: Record<string, unknown> = {
      syncStatus: telemetry.syncStatus,
      updatedAt: serverTimestamp(),
    };
    if (telemetry.lastSyncMessage !== undefined) {
      payload['lastSyncMessage'] = telemetry.lastSyncMessage.slice(0, 480);
    }
    if (telemetry.syncedVideoCount !== undefined) {
      payload['syncedVideoCount'] = finiteOrNull(telemetry.syncedVideoCount);
    }
    if (telemetry.lastSyncNewCount !== undefined) {
      payload['lastSyncNewCount'] = finiteOrNull(telemetry.lastSyncNewCount);
    }
    if (telemetry.lastSyncUpdatedCount !== undefined) {
      payload['lastSyncUpdatedCount'] = finiteOrNull(telemetry.lastSyncUpdatedCount);
    }
    if (telemetry.nextAutoSyncAt !== undefined) {
      payload['nextAutoSyncAt'] = telemetry.nextAutoSyncAt.slice(0, 64);
    }
    await updateDoc(doc(db, 'connectedChannels', channelDocId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markChannelDisconnected(channelDocId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'connectedChannels', channelDocId), {
      connectionStatus: 'disconnected',
      hasWriteScope: false,
      syncStatus: 'waiting',
      lastSyncMessage: 'Disconnected from YouTube OAuth.',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `connectedChannels/${channelDocId}`);
  }
}

export async function upsertSyncedVideos(
  uid: string,
  channelDocId: string,
  videos: Array<{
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
  }>,
): Promise<{ savedCount: number; newCount: number; updatedCount: number }> {
  try {
    const uniqueByVideoId = new Map<string, (typeof videos)[number]>();
    for (const v of videos) {
      if (v.youtubeVideoId) {
        uniqueByVideoId.set(v.youtubeVideoId, v);
      }
    }
    const deduped = Array.from(uniqueByVideoId.values());
    if (deduped.length === 0) {
      return { savedCount: 0, newCount: 0, updatedCount: 0 };
    }

    // Fetch existing video records for this user in one single-field query (no composite index needed)
    const existingSnap = await getDocs(
      query(collection(db, 'videos'), where('userId', '==', uid), limit(1000)),
    );
    const existingDocsMap = new Map<string, Record<string, unknown>>();
    for (const d of existingSnap.docs) {
      existingDocsMap.set(d.id, d.data() as Record<string, unknown>);
    }

    let newCount = 0;
    let updatedCount = 0;

    for (let i = 0; i < deduped.length; i += 25) {
      const slice = deduped.slice(i, i + 25);
      const batch = writeBatch(db);
      const sliceMutations: Array<{
        videoDocId: string;
        isExisting: boolean;
        mutableFields: Record<string, unknown>;
        freshDoc: Record<string, unknown>;
      }> = [];

      for (const v of slice) {
        const videoDocId = `${uid}_${sanitizeId(v.youtubeVideoId)}`;
        const ref = doc(db, 'videos', videoDocId);
        const cleanTags = (v.tags || [])
          .map((t) => String(t).trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 40);

        const mutableFields = {
          title: (v.title || 'Untitled video').slice(0, 290),
          description: (v.description || '').slice(0, 9500),
          thumbnailUrl: (v.thumbnailUrl || '').slice(0, 480),
          publishedAt: (v.publishedAt || '').slice(0, 64),
          duration: (v.duration || '').slice(0, 32),
          formatClassification: v.formatClassification,
          privacyStatus: (v.privacyStatus || 'unknown').slice(0, 32),
          tags: cleanTags,
          categoryId: (v.categoryId || '').slice(0, 32),
          viewCount: finiteOrNull(v.viewCount),
          likeCount: finiteOrNull(v.likeCount),
          commentCount: finiteOrNull(v.commentCount),
          lastSyncedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const freshDoc = {
          userId: uid,
          channelDocId,
          youtubeVideoId: v.youtubeVideoId,
          ...mutableFields,
          createdAt: serverTimestamp(),
        };

        const existingData = existingDocsMap.get(videoDocId);
        const canCleanlyUpdate =
          existingData &&
          existingData['userId'] === uid &&
          existingData['channelDocId'] === channelDocId &&
          existingData['youtubeVideoId'] === v.youtubeVideoId &&
          isFirestoreTimestamp(existingData['createdAt']) &&
          hasOnlyAllowedKeys(existingData, VIDEO_ALLOWED_KEYS);

        if (canCleanlyUpdate) {
          batch.update(ref, mutableFields);
          updatedCount += 1;
          sliceMutations.push({ videoDocId, isExisting: true, mutableFields, freshDoc });
        } else if (existingData) {
          // Repair legacy/malformed video record before writing
          await deleteDoc(ref);
          batch.set(ref, freshDoc);
          existingDocsMap.set(videoDocId, freshDoc);
          updatedCount += 1;
          sliceMutations.push({ videoDocId, isExisting: true, mutableFields, freshDoc });
        } else {
          batch.set(ref, freshDoc);
          existingDocsMap.set(videoDocId, freshDoc);
          newCount += 1;
          sliceMutations.push({ videoDocId, isExisting: false, mutableFields, freshDoc });
        }
      }

      try {
        await batch.commit();
      } catch {
        // Per-document self-healing fallback if any single doc outside the query limit conflicted
        for (const mut of sliceMutations) {
          const ref = doc(db, 'videos', mut.videoDocId);
          try {
            const snap = await getDoc(ref);
            if (snap.exists()) {
              await deleteDoc(ref);
            }
            await setDoc(ref, mut.freshDoc);
          } catch (innerErr) {
            handleFirestoreError(innerErr, OperationType.WRITE, `videos/${mut.videoDocId}`);
          }
        }
      }
    }

    return { savedCount: deduped.length, newCount, updatedCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'videos');
  }
}

export async function listUserVideos(uid: string, maxCount = 120): Promise<VideoRecord[]> {
  try {
    const q = query(
      collection(db, 'videos'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 250)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<VideoRecord, 'id'>) }))
      .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'videos');
  }
}

export async function getUserVideoById(videoDocId: string): Promise<VideoRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'videos', videoDocId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<VideoRecord, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `videos/${videoDocId}`);
  }
}

export async function listSeoDrafts(uid: string, maxCount = 50): Promise<SeoDraft[]> {
  try {
    const q = query(
      collection(db, 'seoDrafts'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 100)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SeoDraft, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'seoDrafts');
  }
}

export async function createSeoDraft(
  uid: string,
  draft: Omit<SeoDraft, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const draftId = `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'seoDrafts', draftId), {
      userId: uid,
      videoDocId: (draft.videoDocId || '').slice(0, 256),
      youtubeVideoId: (draft.youtubeVideoId || '').slice(0, 64),
      sourceType: draft.sourceType,
      title: draft.title.slice(0, 200),
      description: draft.description.slice(0, 10000),
      tags: draft.tags.slice(0, 40),
      hashtags: draft.hashtags.slice(0, 15),
      primaryKeyword: draft.primaryKeyword.slice(0, 120),
      supportingKeywords: draft.supportingKeywords.slice(0, 20),
      thumbnailDirection: draft.thumbnailDirection,
      titleOptions: draft.titleOptions.slice(0, 8),
      checklist: draft.checklist.slice(0, 15),
      checklistScore: Math.max(0, Math.min(100, Math.round(draft.checklistScore))),
      inputContext: draft.inputContext,
      caveats: draft.caveats.slice(0, 10),
      version: Math.max(1, draft.version),
      status: draft.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return draftId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `seoDrafts/${draftId}`);
  }
}

export async function updateSeoDraft(
  draftId: string,
  updates: Partial<
    Pick<
      SeoDraft,
      | 'title'
      | 'description'
      | 'tags'
      | 'hashtags'
      | 'primaryKeyword'
      | 'supportingKeywords'
      | 'thumbnailDirection'
      | 'titleOptions'
      | 'checklist'
      | 'checklistScore'
      | 'caveats'
      | 'status'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'seoDrafts', draftId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `seoDrafts/${draftId}`);
  }
}

export async function listSeoReports(uid: string, maxCount = 50): Promise<SeoReport[]> {
  try {
    const q = query(
      collection(db, 'seoReports'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 100)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SeoReport, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'seoReports');
  }
}

export async function createSeoReport(
  uid: string,
  report: Omit<SeoReport, 'id' | 'userId' | 'createdAt'>,
): Promise<string> {
  const reportId = `report_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'seoReports', reportId), {
      userId: uid,
      channelDocId: (report.channelDocId || '').slice(0, 256),
      videoDocId: (report.videoDocId || '').slice(0, 256),
      draftId: (report.draftId || '').slice(0, 128),
      reportTitle: report.reportTitle.slice(0, 200),
      summaryText: report.summaryText.slice(0, 2000),
      checklistScore: Math.max(0, Math.min(100, Math.round(report.checklistScore))),
      reportPayload: report.reportPayload,
      sourcePeriodStart: (report.sourcePeriodStart || '').slice(0, 32),
      sourcePeriodEnd: (report.sourcePeriodEnd || '').slice(0, 32),
      createdAt: serverTimestamp(),
    });
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `seoReports/${reportId}`);
  }
}

export async function upsertAnalyticsSnapshot(
  uid: string,
  channelDocId: string,
  snapshot: {
    periodKey: string;
    periodStart: string;
    periodEnd: string;
    metrics: AnalyticsSnapshot['metrics'];
    source: string;
  },
): Promise<string> {
  const snapshotId = `${sanitizeId(channelDocId)}_${sanitizeId(snapshot.periodKey)}`;
  try {
    const ref = doc(db, 'analyticsSnapshots', snapshotId);
    const existing = await getDoc(ref);
    const mutableFields = {
      periodStart: snapshot.periodStart.slice(0, 32),
      periodEnd: snapshot.periodEnd.slice(0, 32),
      metrics: snapshot.metrics,
      source: snapshot.source.slice(0, 64),
      fetchedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        userId: uid,
        channelDocId,
        periodKey: snapshot.periodKey.slice(0, 64),
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
    return snapshotId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `analyticsSnapshots/${snapshotId}`);
  }
}

export async function listAnalyticsSnapshots(uid: string, maxCount = 20): Promise<AnalyticsSnapshot[]> {
  try {
    const q = query(
      collection(db, 'analyticsSnapshots'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 50)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AnalyticsSnapshot, 'id'>) }))
      .sort((a, b) => toMillis(b.fetchedAt) - toMillis(a.fetchedAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'analyticsSnapshots');
  }
}

export async function appendAuditLog(
  uid: string,
  entry: Omit<MetadataAuditLog, 'id' | 'userId' | 'createdAt'>,
): Promise<string> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'metadataAuditLogs', logId), {
      userId: uid,
      actionType: entry.actionType,
      channelDocId: (entry.channelDocId || '').slice(0, 256),
      videoDocId: (entry.videoDocId || '').slice(0, 256),
      youtubeVideoId: (entry.youtubeVideoId || '').slice(0, 64),
      draftId: (entry.draftId || '').slice(0, 128),
      summary: entry.summary.slice(0, 295),
      changedFields: entry.changedFields.slice(0, 15),
      previousValues: entry.previousValues,
      newValues: entry.newValues,
      operationStatus: entry.operationStatus,
      createdAt: serverTimestamp(),
    });
    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `metadataAuditLogs/${logId}`);
  }
}

export async function listAuditLogs(uid: string, maxCount = 80): Promise<MetadataAuditLog[]> {
  try {
    const q = query(
      collection(db, 'metadataAuditLogs'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 120)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MetadataAuditLog, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'metadataAuditLogs');
  }
}

export async function listKeywordIdeas(uid: string, maxCount = 60): Promise<KeywordIdea[]> {
  try {
    const q = query(
      collection(db, 'keywordIdeas'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 100)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<KeywordIdea, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'keywordIdeas');
  }
}

export async function createKeywordIdea(
  uid: string,
  idea: Omit<KeywordIdea, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const ideaId = `kw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'keywordIdeas', ideaId), {
      userId: uid,
      keyword: idea.keyword.slice(0, 140),
      intent: idea.intent,
      format: idea.format,
      estimateLabel: idea.estimateLabel.slice(0, 180),
      rationale: idea.rationale.slice(0, 400),
      sampleTitleHook: idea.sampleTitleHook.slice(0, 180),
      notes: idea.notes.slice(0, 600),
      status: idea.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ideaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `keywordIdeas/${ideaId}`);
  }
}

export async function updateKeywordIdeaStatus(
  ideaId: string,
  status: KeywordIdea['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'keywordIdeas', ideaId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `keywordIdeas/${ideaId}`);
  }
}

export async function deleteKeywordIdea(ideaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'keywordIdeas', ideaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `keywordIdeas/${ideaId}`);
  }
}

export async function listCalendarItems(uid: string, maxCount = 200): Promise<ContentCalendarItem[]> {
  try {
    const q = query(
      collection(db, 'contentCalendarItems'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 250)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ContentCalendarItem, 'id'>) }))
      .sort((a, b) =>
        `${a.plannedDate || ''} ${a.plannedTime || ''}`.localeCompare(
          `${b.plannedDate || ''} ${b.plannedTime || ''}`,
        ),
      )
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'contentCalendarItems');
  }
}

export async function createCalendarItem(
  uid: string,
  item: Omit<ContentCalendarItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const itemId = `cal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'contentCalendarItems', itemId), {
      userId: uid,
      title: item.title.slice(0, 195),
      topic: item.topic.slice(0, 235),
      format: item.format,
      plannedDate: item.plannedDate.slice(0, 16),
      plannedTime: (item.plannedTime || '17:00').slice(0, 16),
      slotType: item.slotType || 'manual',
      remindersEnabled: Boolean(item.remindersEnabled ?? true),
      uploadedYoutubeVideoId: (item.uploadedYoutubeVideoId || '').slice(0, 64),
      goal: (item.goal || '').slice(0, 390),
      status: item.status,
      hookOpening: item.hookOpening.slice(0, 490),
      outlineBeats: item.outlineBeats.slice(0, 10),
      prepChecklist: item.prepChecklist.slice(0, 10),
      notes: item.notes.slice(0, 990),
      linkedDraftId: (item.linkedDraftId || '').slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contentCalendarItems/${itemId}`);
  }
}

export async function createCalendarItemsBatch(
  uid: string,
  items: Array<Omit<ContentCalendarItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
): Promise<number> {
  let count = 0;
  for (let i = 0; i < items.length; i += 25) {
    const slice = items.slice(i, i + 25);
    const batch = writeBatch(db);
    for (const item of slice) {
      const itemId = `cal_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;
      batch.set(doc(db, 'contentCalendarItems', itemId), {
        userId: uid,
        title: item.title.slice(0, 195),
        topic: item.topic.slice(0, 235),
        format: item.format,
        plannedDate: item.plannedDate.slice(0, 16),
        plannedTime: (item.plannedTime || '17:00').slice(0, 16),
        slotType: item.slotType || 'experimental',
        remindersEnabled: Boolean(item.remindersEnabled ?? true),
        uploadedYoutubeVideoId: (item.uploadedYoutubeVideoId || '').slice(0, 64),
        goal: (item.goal || '').slice(0, 390),
        status: item.status,
        hookOpening: item.hookOpening.slice(0, 490),
        outlineBeats: item.outlineBeats.slice(0, 10),
        prepChecklist: item.prepChecklist.slice(0, 10),
        notes: item.notes.slice(0, 990),
        linkedDraftId: (item.linkedDraftId || '').slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count += 1;
    }
    await batch.commit();
  }
  return count;
}

export async function updateCalendarItem(
  itemId: string,
  updates: Partial<
    Pick<
      ContentCalendarItem,
      | 'title'
      | 'topic'
      | 'format'
      | 'plannedDate'
      | 'plannedTime'
      | 'slotType'
      | 'remindersEnabled'
      | 'uploadedYoutubeVideoId'
      | 'goal'
      | 'status'
      | 'hookOpening'
      | 'outlineBeats'
      | 'prepChecklist'
      | 'notes'
      | 'linkedDraftId'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contentCalendarItems', itemId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contentCalendarItems/${itemId}`);
  }
}

export async function deleteCalendarItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contentCalendarItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contentCalendarItems/${itemId}`);
  }
}

export async function listAiConversations(uid: string, maxCount = 20): Promise<AiConversation[]> {
  try {
    const q = query(
      collection(db, 'aiConversations'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 50)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AiConversation, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'aiConversations');
  }
}

export async function upsertAiConversation(
  uid: string,
  conversationId: string | null,
  data: { title: string; channelDocId?: string; messages: AiConversation['messages'] },
): Promise<string> {
  const id =
    conversationId || `${uid}_chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `aiConversations/${id}`;
  try {
    const ref = doc(db, 'aiConversations', id);
    const existing = conversationId ? await getDoc(ref) : null;
    const mutableFields = {
      title: (data.title || 'New conversation').slice(0, 160),
      channelDocId: (data.channelDocId || '').slice(0, 256),
      messages: data.messages.slice(-30),
      updatedAt: serverTimestamp(),
    };
    if (existing?.exists()) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        userId: uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAiConversation(conversationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'aiConversations', conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `aiConversations/${conversationId}`);
  }
}

export async function listThumbnailReviews(uid: string, maxCount = 30): Promise<ThumbnailReview[]> {
  try {
    const q = query(
      collection(db, 'thumbnailReviews'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 60)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ThumbnailReview, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'thumbnailReviews');
  }
}

export async function createThumbnailReview(
  uid: string,
  review: Omit<ThumbnailReview, 'id' | 'userId' | 'createdAt'>,
): Promise<string> {
  const reviewId = `thumb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'thumbnailReviews', reviewId), {
      userId: uid,
      videoTitle: review.videoTitle.slice(0, 200),
      format: review.format,
      hasUploadedImage: review.hasUploadedImage,
      mobileReadability: review.mobileReadability.slice(0, 600),
      contrastHierarchy: review.contrastHierarchy.slice(0, 600),
      focalClarity: review.focalClarity.slice(0, 600),
      titleComplement: review.titleComplement.slice(0, 600),
      strengths: review.strengths.slice(0, 8),
      improvements: review.improvements.slice(0, 8),
      alternativeConcepts: review.alternativeConcepts.slice(0, 5),
      disclaimer: review.disclaimer.slice(0, 400),
      createdAt: serverTimestamp(),
    });
    return reviewId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `thumbnailReviews/${reviewId}`);
  }
}

export async function deleteThumbnailReview(reviewId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'thumbnailReviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `thumbnailReviews/${reviewId}`);
  }
}

// ---------- Notifications ----------

export async function listNotifications(
  uid: string,
  maxCount = 40,
): Promise<WorkspaceNotification[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 60)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WorkspaceNotification, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function createNotification(
  uid: string,
  notif: Omit<WorkspaceNotification, 'id' | 'userId' | 'createdAt' | 'read'> & { read?: boolean },
): Promise<string> {
  const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      userId: uid,
      title: notif.title.slice(0, 175),
      message: notif.message.slice(0, 590),
      category: notif.category,
      severity: notif.severity,
      read: Boolean(notif.read ?? false),
      actionUrl: (notif.actionUrl || '').slice(0, 235),
      createdAt: serverTimestamp(),
    });
    return notifId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function markNotificationRead(notificationId: string, read = true): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: WorkspaceNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  for (let i = 0; i < unread.length; i += 25) {
    const batch = writeBatch(db);
    unread.slice(i, i + 25).forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    });
    await batch.commit();
  }
}

export async function deleteNotification(notificationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `notifications/${notificationId}`);
  }
}

// ---------- Content Idea Vault ----------

export async function listContentIdeas(uid: string, maxCount = 80): Promise<ContentIdea[]> {
  try {
    const q = query(
      collection(db, 'contentIdeas'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 100)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ContentIdea, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'contentIdeas');
  }
}

export async function createContentIdea(
  uid: string,
  idea: Omit<ContentIdea, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const ideaId = `idea_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'contentIdeas', ideaId), {
      userId: uid,
      title: idea.title.slice(0, 195),
      concept: idea.concept.slice(0, 1950),
      format: idea.format,
      hookIdea: idea.hookIdea.slice(0, 390),
      targetKeyword: idea.targetKeyword.slice(0, 135),
      tags: idea.tags.slice(0, 15),
      source: idea.source,
      status: idea.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ideaId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contentIdeas/${ideaId}`);
  }
}

export async function updateContentIdea(
  ideaId: string,
  updates: Partial<
    Pick<
      ContentIdea,
      'title' | 'concept' | 'format' | 'hookIdea' | 'targetKeyword' | 'tags' | 'status'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contentIdeas', ideaId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contentIdeas/${ideaId}`);
  }
}

export async function deleteContentIdea(ideaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contentIdeas', ideaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contentIdeas/${ideaId}`);
  }
}

// ---------- Storage Manager ----------

export async function listStorageItems(uid: string, maxCount = 80): Promise<StorageItem[]> {
  try {
    const q = query(
      collection(db, 'storageItems'),
      where('userId', '==', uid),
      limit(Math.max(maxCount, 100)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StorageItem, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
      .slice(0, maxCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'storageItems');
  }
}

export async function createStorageItem(
  uid: string,
  item: Omit<StorageItem, 'id' | 'userId' | 'createdAt'>,
): Promise<string> {
  const itemId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'storageItems', itemId), {
      userId: uid,
      name: item.name.slice(0, 195),
      category: item.category,
      mimeType: item.mimeType.slice(0, 95),
      sizeBytes: Math.max(0, Math.min(52_428_800, Math.round(item.sizeBytes))),
      linkedVideoId: (item.linkedVideoId || '').slice(0, 125),
      summary: item.summary.slice(0, 490),
      payloadText: item.payloadText.slice(0, 48000),
      createdAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `storageItems/${itemId}`);
  }
}

export async function deleteStorageItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'storageItems', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `storageItems/${itemId}`);
  }
}

export async function deleteAllUserWorkspaceData(uid: string): Promise<void> {
  const collections = [
    'storageItems',
    'contentIdeas',
    'notifications',
    'thumbnailReviews',
    'aiConversations',
    'contentCalendarItems',
    'keywordIdeas',
    'metadataAuditLogs',
    'analyticsSnapshots',
    'seoReports',
    'seoDrafts',
    'videos',
    'connectedChannels',
  ] as const;

  for (const col of collections) {
    try {
      const q = query(collection(db, col), where('userId', '==', uid), limit(200));
      const snap = await getDocs(q);
      for (let i = 0; i < snap.docs.length; i += 25) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 25).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, col);
    }
  }

  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }
}
