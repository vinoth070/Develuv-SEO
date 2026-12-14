import { z } from 'zod';
import {
  deleteUserYouTubeToken,
  getUserYouTubeToken,
  saveUserYouTubeToken,
  type StoredYouTubeToken,
} from './tokenStore.ts';

export class YouTubeServiceError extends Error {
  code: string;
  status: number;
  retryable: boolean;

  constructor(code: string, message: string, status = 400, retryable = false) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

async function getValidToken(uid: string): Promise<StoredYouTubeToken> {
  const stored = getUserYouTubeToken(uid);
  if (!stored || !stored.accessToken) {
    throw new YouTubeServiceError(
      'YOUTUBE_NOT_CONNECTED',
      'No YouTube channel is connected for this account.',
      400,
      false,
    );
  }

  // Refresh if expiring within 90 seconds
  if (Date.now() < stored.expiresAt - 90_000) {
    return stored;
  }

  if (!stored.refreshToken) {
    deleteUserYouTubeToken(uid);
    throw new YouTubeServiceError(
      'YOUTUBE_TOKEN_EXPIRED',
      'Your YouTube authorization expired. Please reconnect your channel.',
      401,
      false,
    );
  }

  const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
  const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    throw new YouTubeServiceError(
      'YOUTUBE_OAUTH_NOT_CONFIGURED',
      'YouTube OAuth credentials are missing on the server.',
      500,
      false,
    );
  }

  const refreshResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: stored.refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const refreshJson = (await refreshResp.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
  };

  if (!refreshResp.ok || !refreshJson.access_token) {
    if (refreshJson.error === 'invalid_grant') {
      deleteUserYouTubeToken(uid);
      throw new YouTubeServiceError(
        'YOUTUBE_TOKEN_REVOKED',
        'YouTube access was revoked or expired. Please reconnect your channel.',
        401,
        false,
      );
    }
    throw new YouTubeServiceError(
      'YOUTUBE_REFRESH_FAILED',
      'Failed to refresh YouTube access token.',
      502,
      true,
    );
  }

  const updated: StoredYouTubeToken = {
    ...stored,
    accessToken: refreshJson.access_token,
    expiresAt: Date.now() + (refreshJson.expires_in ?? 3600) * 1000,
    updatedAt: Date.now(),
  };
  saveUserYouTubeToken(updated);
  return updated;
}

function mapYouTubeError(status: number, body: Record<string, unknown>): YouTubeServiceError {
  const errObj = body['error'] as
    | { message?: string; errors?: Array<{ reason?: string }> }
    | undefined;
  const reason = errObj?.errors?.[0]?.reason || '';
  const msg = errObj?.message || 'YouTube API request failed.';

  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return new YouTubeServiceError(
      'YOUTUBE_QUOTA_EXCEEDED',
      'YouTube API daily quota limit reached. Please try again later.',
      429,
      true,
    );
  }
  if (reason === 'insufficientPermissions' || status === 403) {
    return new YouTubeServiceError(
      'INSUFFICIENT_PERMISSIONS',
      'Additional YouTube permissions are required for this action. Reconnect with write permissions enabled.',
      403,
      false,
    );
  }
  if (status === 401) {
    return new YouTubeServiceError(
      'YOUTUBE_TOKEN_EXPIRED',
      'Your YouTube session expired. Please reconnect your channel.',
      401,
      false,
    );
  }
  if (reason === 'channelNotFound') {
    return new YouTubeServiceError(
      'CHANNEL_NOT_FOUND',
      'No YouTube channel found on the authorized Google account.',
      404,
      false,
    );
  }
  return new YouTubeServiceError('YOUTUBE_API_ERROR', msg, status >= 400 ? status : 500, status >= 500);
}

export function parseIsoDurationSeconds(duration?: string): number | null {
  if (!duration) return null;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const mins = Number(match[2] ?? 0);
  const secs = Number(match[3] ?? 0);
  return hours * 3600 + mins * 60 + secs;
}

export function classifyVideoFormat(duration?: string): 'short_candidate' | 'long_form' | 'unknown' {
  const secs = parseIsoDurationSeconds(duration);
  if (secs === null) return 'unknown';
  return secs <= 60 ? 'short_candidate' : 'long_form';
}

export async function fetchAuthorizedChannel(uid: string) {
  const token = await getValidToken(uid);
  const url =
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true';
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  });
  const json = (await resp.json()) as Record<string, unknown>;
  if (!resp.ok) {
    throw mapYouTubeError(resp.status, json);
  }

  const items = json['items'] as Array<Record<string, unknown>> | undefined;
  const ch = items?.[0];
  if (!ch) {
    throw new YouTubeServiceError(
      'CHANNEL_NOT_FOUND',
      'No YouTube channel found for the connected Google account.',
      404,
      false,
    );
  }

  const snippet = (ch['snippet'] ?? {}) as Record<string, unknown>;
  const stats = (ch['statistics'] ?? {}) as Record<string, unknown>;
  const contentDetails = (ch['contentDetails'] ?? {}) as Record<string, unknown>;
  const related = (contentDetails['relatedPlaylists'] ?? {}) as Record<string, unknown>;
  const thumbnails = (snippet['thumbnails'] ?? {}) as Record<string, { url?: string }>;
  const thumbUrl =
    thumbnails['high']?.url || thumbnails['medium']?.url || thumbnails['default']?.url || '';

  const hiddenSubs = Boolean(stats['hiddenSubscriberCount']);

  return {
    youtubeChannelId: String(ch['id']),
    channelTitle: String(snippet['title'] ?? 'Untitled channel'),
    channelDescription: String(snippet['description'] ?? ''),
    channelThumbnailUrl: thumbUrl,
    customUrl: String(snippet['customUrl'] ?? ''),
    subscriberCount:
      hiddenSubs || stats['subscriberCount'] === undefined ? null : Number(stats['subscriberCount']),
    videoCount: stats['videoCount'] === undefined ? null : Number(stats['videoCount']),
    viewCount: stats['viewCount'] === undefined ? null : Number(stats['viewCount']),
    uploadsPlaylistId: String(related['uploads'] ?? ''),
    hasWriteScope: token.hasWriteScope,
  };
}

export async function fetchAuthorizedVideos(
  uid: string,
  pageToken?: string,
  maxResults = 24,
  maxPages = 1,
) {
  const token = await getValidToken(uid);
  const channel = await fetchAuthorizedChannel(uid);
  if (!channel.uploadsPlaylistId) {
    return { items: [], nextPageToken: null, channel, pagesFetched: 0, totalRetrieved: 0 };
  }

  const clampedMax = Math.max(1, Math.min(50, maxResults));
  const clampedPages = Math.max(1, Math.min(5, maxPages));
  const collectedItems: Array<{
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
  }> = [];
  const seenIds = new Set<string>();

  let currentPageToken: string | undefined = pageToken;
  let nextPageToken: string | null = null;
  let pagesFetched = 0;

  for (let page = 0; page < clampedPages; page++) {
    const playlistParams = new URLSearchParams({
      part: 'snippet,contentDetails',
      playlistId: channel.uploadsPlaylistId,
      maxResults: String(clampedMax),
    });
    if (currentPageToken) {
      playlistParams.set('pageToken', currentPageToken);
    }

    const plResp = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?${playlistParams.toString()}`,
      { headers: { Authorization: `Bearer ${token.accessToken}` } },
    );
    const plJson = (await plResp.json()) as Record<string, unknown>;
    if (!plResp.ok) {
      if (pagesFetched > 0) {
        break;
      }
      throw mapYouTubeError(plResp.status, plJson);
    }

    pagesFetched += 1;
    nextPageToken = typeof plJson['nextPageToken'] === 'string' ? plJson['nextPageToken'] : null;

    const plItems = (plJson['items'] as Array<Record<string, unknown>> | undefined) ?? [];
    const videoIds = plItems
      .map((item) => {
        const cd = (item['contentDetails'] ?? {}) as Record<string, unknown>;
        return typeof cd['videoId'] === 'string' ? cd['videoId'] : '';
      })
      .filter((id) => Boolean(id) && !seenIds.has(id));

    if (videoIds.length > 0) {
      const videoParams = new URLSearchParams({
        part: 'snippet,contentDetails,statistics,status',
        id: videoIds.join(','),
      });
      const vidResp = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?${videoParams.toString()}`,
        { headers: { Authorization: `Bearer ${token.accessToken}` } },
      );
      const vidJson = (await vidResp.json()) as Record<string, unknown>;
      if (!vidResp.ok) {
        if (pagesFetched > 1) break;
        throw mapYouTubeError(vidResp.status, vidJson);
      }

      const vidItems = (vidJson['items'] as Array<Record<string, unknown>> | undefined) ?? [];
      for (const v of vidItems) {
        const id = String(v['id'] ?? '');
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);

        const snippet = (v['snippet'] ?? {}) as Record<string, unknown>;
        const contentDetails = (v['contentDetails'] ?? {}) as Record<string, unknown>;
        const stats = (v['statistics'] ?? {}) as Record<string, unknown>;
        const status = (v['status'] ?? {}) as Record<string, unknown>;
        const thumbnails = (snippet['thumbnails'] ?? {}) as Record<string, { url?: string }>;
        const duration = String(contentDetails['duration'] ?? '');
        collectedItems.push({
          youtubeVideoId: id,
          title: String(snippet['title'] ?? ''),
          description: String(snippet['description'] ?? ''),
          thumbnailUrl:
            thumbnails['maxres']?.url ||
            thumbnails['high']?.url ||
            thumbnails['medium']?.url ||
            thumbnails['default']?.url ||
            '',
          publishedAt: String(snippet['publishedAt'] ?? ''),
          duration,
          formatClassification: classifyVideoFormat(duration),
          privacyStatus: String(status['privacyStatus'] ?? 'unknown'),
          tags: Array.isArray(snippet['tags'])
            ? (snippet['tags'] as unknown[]).map((t) => String(t)).slice(0, 40)
            : [],
          categoryId: String(snippet['categoryId'] ?? ''),
          viewCount: stats['viewCount'] === undefined ? null : Number(stats['viewCount']),
          likeCount: stats['likeCount'] === undefined ? null : Number(stats['likeCount']),
          commentCount: stats['commentCount'] === undefined ? null : Number(stats['commentCount']),
        });
      }
    }

    if (!nextPageToken) break;
    currentPageToken = nextPageToken;
  }

  return {
    items: collectedItems,
    nextPageToken,
    channel,
    pagesFetched,
    totalRetrieved: collectedItems.length,
  };
}

async function runAnalyticsDimensionQuery(
  accessToken: string,
  params: URLSearchParams,
): Promise<Array<Record<string, string | number | null>>> {
  try {
    const resp = await fetch(
      `https://youtubeanalytics.googleapis.com/v2/reports?${params.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as Record<string, unknown>;
    const headers = ((json['columnHeaders'] as Array<{ name: string }>) ?? []).map((c) => c.name);
    const rows = (json['rows'] as Array<Array<string | number>>) ?? [];
    return rows.map((row) => {
      const rec: Record<string, string | number | null> = {};
      headers.forEach((h, i) => {
        rec[h] = row[i] === undefined ? null : row[i];
      });
      return rec;
    });
  } catch {
    return [];
  }
}

export async function fetchAuthorizedAnalytics(
  uid: string,
  startDate: string,
  endDate: string,
) {
  const token = await getValidToken(uid);

  const metricsList = [
    'views',
    'estimatedMinutesWatched',
    'averageViewDuration',
    'averageViewPercentage',
    'subscribersGained',
    'subscribersLost',
    'likes',
  ];

  const dailyParams = new URLSearchParams({
    ids: 'channel==MINE',
    startDate,
    endDate,
    metrics: metricsList.join(','),
    dimensions: 'day',
    sort: 'day',
  });

  const dailyResp = await fetch(
    `https://youtubeanalytics.googleapis.com/v2/reports?${dailyParams.toString()}`,
    { headers: { Authorization: `Bearer ${token.accessToken}` } },
  );
  const dailyJson = (await dailyResp.json()) as Record<string, unknown>;
  if (!dailyResp.ok) {
    throw mapYouTubeError(dailyResp.status, dailyJson);
  }

  const colHeaders = ((dailyJson['columnHeaders'] as Array<{ name: string }>) ?? []).map(
    (c) => c.name,
  );
  const rawRows = (dailyJson['rows'] as Array<Array<string | number>>) ?? [];

  const series = rawRows.map((row) => {
    const record: Record<string, string | number | null> = {};
    colHeaders.forEach((col, idx) => {
      const val = row[idx];
      record[col] = val === undefined ? null : val;
    });
    return record;
  });

  const sumMetric = (name: string): number | null => {
    if (!colHeaders.includes(name) || series.length === 0) return null;
    return series.reduce((acc, row) => acc + (typeof row[name] === 'number' ? Number(row[name]) : 0), 0);
  };

  const avgMetric = (name: string): number | null => {
    if (!colHeaders.includes(name) || series.length === 0) return null;
    const valid = series.filter((row) => typeof row[name] === 'number');
    if (valid.length === 0) return null;
    const total = valid.reduce((acc, row) => acc + Number(row[name]), 0);
    return Number((total / valid.length).toFixed(2));
  };

  // Run secondary breakdowns cleanly in parallel (non-fatal if unsupported for a given window)
  const [topVideos, trafficSources, audienceGeography, deviceTypes, subscribedStatus] =
    await Promise.all([
      runAnalyticsDimensionQuery(
        token.accessToken,
        new URLSearchParams({
          ids: 'channel==MINE',
          startDate,
          endDate,
          metrics: 'views,estimatedMinutesWatched,averageViewDuration,likes',
          dimensions: 'video',
          sort: '-views',
          maxResults: '12',
        }),
      ),
      runAnalyticsDimensionQuery(
        token.accessToken,
        new URLSearchParams({
          ids: 'channel==MINE',
          startDate,
          endDate,
          metrics: 'views,estimatedMinutesWatched',
          dimensions: 'insightTrafficSourceType',
          sort: '-views',
          maxResults: '10',
        }),
      ),
      runAnalyticsDimensionQuery(
        token.accessToken,
        new URLSearchParams({
          ids: 'channel==MINE',
          startDate,
          endDate,
          metrics: 'views,estimatedMinutesWatched',
          dimensions: 'country',
          sort: '-views',
          maxResults: '10',
        }),
      ),
      runAnalyticsDimensionQuery(
        token.accessToken,
        new URLSearchParams({
          ids: 'channel==MINE',
          startDate,
          endDate,
          metrics: 'views,estimatedMinutesWatched',
          dimensions: 'deviceType',
          sort: '-views',
        }),
      ),
      runAnalyticsDimensionQuery(
        token.accessToken,
        new URLSearchParams({
          ids: 'channel==MINE',
          startDate,
          endDate,
          metrics: 'views,estimatedMinutesWatched',
          dimensions: 'subscribedStatus',
        }),
      ),
    ]);

  return {
    source: 'YouTube Analytics API v2',
    timezone: 'UTC',
    periodStart: startDate,
    periodEnd: endDate,
    summary: {
      views: sumMetric('views'),
      estimatedMinutesWatched: sumMetric('estimatedMinutesWatched'),
      averageViewDuration: avgMetric('averageViewDuration'),
      averageViewPercentage: avgMetric('averageViewPercentage'),
      subscribersGained: sumMetric('subscribersGained'),
      subscribersLost: sumMetric('subscribersLost'),
      likes: sumMetric('likes'),
    },
    series,
    topVideos,
    trafficSources,
    audienceGeography,
    deviceTypes,
    subscribedStatus,
  };
}

export async function fetchVideoPostPublishAnalytics(
  uid: string,
  youtubeVideoId: string,
  publishedAt?: string,
) {
  const token = await getValidToken(uid);
  const pubDate = publishedAt ? new Date(publishedAt) : new Date(Date.now() - 28 * 86_400_000);
  const safePub = Number.isNaN(pubDate.getTime())
    ? new Date(Date.now() - 28 * 86_400_000)
    : pubDate;
  const startDate = safePub.toISOString().slice(0, 10);
  const endDate = new Date().toISOString().slice(0, 10);

  const dailyRows = await runAnalyticsDimensionQuery(
    token.accessToken,
    new URLSearchParams({
      ids: 'channel==MINE',
      startDate,
      endDate,
      filters: `video==${youtubeVideoId}`,
      metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,subscribersGained',
      dimensions: 'day',
      sort: 'day',
    }),
  );

  const trafficSources = await runAnalyticsDimensionQuery(
    token.accessToken,
    new URLSearchParams({
      ids: 'channel==MINE',
      startDate,
      endDate,
      filters: `video==${youtubeVideoId}`,
      metrics: 'views,estimatedMinutesWatched',
      dimensions: 'insightTrafficSourceType',
      sort: '-views',
      maxResults: '8',
    }),
  );

  const windowSlice = (days: number) => {
    const subset = dailyRows.slice(0, days);
    const views = subset.reduce((a, r) => a + Number(r['views'] ?? 0), 0);
    const minutes = subset.reduce((a, r) => a + Number(r['estimatedMinutesWatched'] ?? 0), 0);
    const subs = subset.reduce((a, r) => a + Number(r['subscribersGained'] ?? 0), 0);
    return {
      daysCovered: subset.length,
      views,
      estimatedMinutesWatched: minutes,
      subscribersGained: subs,
    };
  };

  return {
    source: 'YouTube Analytics API v2 (per-video)',
    youtubeVideoId,
    startDate,
    endDate,
    windows: {
      first24h: windowSlice(1),
      first48h: windowSlice(2),
      first7d: windowSlice(7),
      first28d: windowSlice(28),
    },
    dailySeries: dailyRows,
    trafficSources,
  };
}

export async function fetchSubscriberMonitorData(
  uid: string,
  startDate: string,
  endDate: string,
) {
  const [channel, analytics] = await Promise.all([
    fetchAuthorizedChannel(uid),
    fetchAuthorizedAnalytics(uid, startDate, endDate),
  ]);

  const dailyNet = analytics.series.map((row) => {
    const gained = Number(row['subscribersGained'] ?? 0);
    const lost = Number(row['subscribersLost'] ?? 0);
    return {
      day: String(row['day'] ?? ''),
      gained,
      lost,
      net: gained - lost,
      views: Number(row['views'] ?? 0),
    };
  });

  const totalGained = dailyNet.reduce((a, b) => a + b.gained, 0);
  const totalLost = dailyNet.reduce((a, b) => a + b.lost, 0);

  return {
    source: 'YouTube Data API v3 + Analytics API v2',
    channelTitle: channel.channelTitle,
    currentSubscriberCount: channel.subscriberCount,
    totalViews: channel.viewCount,
    periodStart: startDate,
    periodEnd: endDate,
    totalGained,
    totalLost,
    netChange: totalGained - totalLost,
    dailySeries: dailyNet,
    privacyBoundaryNotice:
      'YouTube APIs provide aggregate subscriber counts and daily gained/lost totals only. Individual subscriber identities or private subscriber lists are never exposed by YouTube.',
  };
}

export async function fetchChannelComments(
  uid: string,
  videoId?: string,
  pageToken?: string,
  maxResults = 25,
) {
  const token = await getValidToken(uid);
  const channel = await fetchAuthorizedChannel(uid);
  const params = new URLSearchParams({
    part: 'snippet,replies',
    maxResults: String(Math.max(1, Math.min(50, maxResults))),
    textFormat: 'plainText',
  });
  if (videoId) {
    params.set('videoId', videoId);
  } else {
    params.set('allThreadsRelatedToChannelId', channel.youtubeChannelId);
  }
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const resp = await fetch(
    `https://www.googleapis.com/youtube/v3/commentThreads?${params.toString()}`,
    { headers: { Authorization: `Bearer ${token.accessToken}` } },
  );
  const json = (await resp.json()) as Record<string, unknown>;
  if (!resp.ok) {
    throw mapYouTubeError(resp.status, json);
  }

  const rawItems = (json['items'] as Array<Record<string, unknown>> | undefined) ?? [];
  const items = rawItems.map((thread) => {
    const snippet = (thread['snippet'] ?? {}) as Record<string, unknown>;
    const top = (snippet['topLevelComment'] ?? {}) as Record<string, unknown>;
    const topSnippet = (top['snippet'] ?? {}) as Record<string, unknown>;
    const repliesObj = (thread['replies'] ?? {}) as Record<string, unknown>;
    const rawReplies = (repliesObj['comments'] as Array<Record<string, unknown>> | undefined) ?? [];

    return {
      threadId: String(thread['id'] ?? ''),
      topCommentId: String(top['id'] ?? ''),
      videoId: String(snippet['videoId'] ?? topSnippet['videoId'] ?? ''),
      authorDisplayName: String(topSnippet['authorDisplayName'] ?? 'Viewer'),
      authorProfileImageUrl: String(topSnippet['authorProfileImageUrl'] ?? ''),
      textDisplay: String(topSnippet['textDisplay'] ?? topSnippet['textOriginal'] ?? ''),
      likeCount: Number(topSnippet['likeCount'] ?? 0),
      publishedAt: String(topSnippet['publishedAt'] ?? ''),
      totalReplyCount: Number(snippet['totalReplyCount'] ?? 0),
      canReply: Boolean(snippet['canReply'] ?? true),
      replies: rawReplies.map((r) => {
        const rs = (r['snippet'] ?? {}) as Record<string, unknown>;
        return {
          commentId: String(r['id'] ?? ''),
          authorDisplayName: String(rs['authorDisplayName'] ?? ''),
          textDisplay: String(rs['textDisplay'] ?? rs['textOriginal'] ?? ''),
          publishedAt: String(rs['publishedAt'] ?? ''),
        };
      }),
    };
  });

  return {
    items,
    nextPageToken: typeof json['nextPageToken'] === 'string' ? json['nextPageToken'] : null,
    hasWriteScope: token.hasWriteScope,
  };
}

export const ReplyCommentSchema = z.object({
  parentCommentId: z.string().min(1).max(128),
  textOriginal: z.string().trim().min(1).max(2000),
  confirmExplicitApproval: z.literal(true),
});

export async function replyToYouTubeComment(
  uid: string,
  payload: z.infer<typeof ReplyCommentSchema>,
) {
  const token = await getValidToken(uid);
  if (!token.hasWriteScope) {
    throw new YouTubeServiceError(
      'WRITE_SCOPE_REQUIRED',
      'Your current YouTube connection is read-only. Reconnect with write permissions enabled to post comment replies.',
      403,
      false,
    );
  }

  const resp = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        parentId: payload.parentCommentId,
        textOriginal: payload.textOriginal,
      },
    }),
  });
  const json = (await resp.json()) as Record<string, unknown>;
  if (!resp.ok) {
    throw mapYouTubeError(resp.status, json);
  }
  const snippet = (json['snippet'] ?? {}) as Record<string, unknown>;
  return {
    commentId: String(json['id'] ?? ''),
    parentId: payload.parentCommentId,
    textDisplay: String(snippet['textDisplay'] ?? payload.textOriginal),
    publishedAt: String(snippet['publishedAt'] ?? new Date().toISOString()),
  };
}

export const UploadThumbnailSchema = z.object({
  youtubeVideoId: z.string().min(1).max(64),
  imageBase64: z.string().min(10).max(3_200_000),
  mimeType: z.enum(['image/jpeg', 'image/png']),
  confirmExplicitApproval: z.literal(true),
});

export async function uploadCustomThumbnailToYouTube(
  uid: string,
  payload: z.infer<typeof UploadThumbnailSchema>,
) {
  const token = await getValidToken(uid);
  if (!token.hasWriteScope) {
    throw new YouTubeServiceError(
      'WRITE_SCOPE_REQUIRED',
      'Your current YouTube connection is read-only. Reconnect with write permissions enabled to upload thumbnails.',
      403,
      false,
    );
  }

  const bytes = Buffer.from(payload.imageBase64, 'base64');
  if (bytes.byteLength > 2 * 1024 * 1024) {
    throw new YouTubeServiceError(
      'THUMBNAIL_TOO_LARGE',
      'YouTube custom thumbnails must be 2 MB or smaller.',
      400,
      false,
    );
  }

  const resp = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(payload.youtubeVideoId)}&uploadType=media`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token.accessToken}`,
        'Content-Type': payload.mimeType,
      },
      body: bytes,
    },
  );
  const json = (await resp.json()) as Record<string, unknown>;
  if (!resp.ok) {
    throw mapYouTubeError(resp.status, json);
  }

  return {
    youtubeVideoId: payload.youtubeVideoId,
    items: json['items'] ?? [],
  };
}

export async function fetchTrendingYouTubeVideos(
  uid: string,
  regionCode = 'US',
  videoCategoryId?: string,
) {
  const apiKey = process.env['YOUTUBE_API_KEY']?.trim();
  let authHeader: Record<string, string> = {};
  const params = new URLSearchParams({
    part: 'snippet,statistics,contentDetails',
    chart: 'mostPopular',
    regionCode: regionCode.toUpperCase().slice(0, 2) || 'US',
    maxResults: '20',
  });
  if (videoCategoryId && /^\d+$/.test(videoCategoryId)) {
    params.set('videoCategoryId', videoCategoryId);
  }

  try {
    const token = await getValidToken(uid);
    authHeader = { Authorization: `Bearer ${token.accessToken}` };
  } catch {
    if (!apiKey) {
      throw new YouTubeServiceError(
        'YOUTUBE_TRENDING_UNAVAILABLE',
        'Connect your YouTube channel or set YOUTUBE_API_KEY on the server to read live trending videos.',
        400,
        false,
      );
    }
    params.set('key', apiKey);
  }

  const resp = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?${params.toString()}`,
    { headers: authHeader },
  );
  const json = (await resp.json()) as Record<string, unknown>;
  if (!resp.ok) {
    throw mapYouTubeError(resp.status, json);
  }

  const items = ((json['items'] as Array<Record<string, unknown>> | undefined) ?? []).map((v) => {
    const snippet = (v['snippet'] ?? {}) as Record<string, unknown>;
    const stats = (v['statistics'] ?? {}) as Record<string, unknown>;
    const cd = (v['contentDetails'] ?? {}) as Record<string, unknown>;
    const thumbs = (snippet['thumbnails'] ?? {}) as Record<string, { url?: string }>;
    const duration = String(cd['duration'] ?? '');
    return {
      youtubeVideoId: String(v['id'] ?? ''),
      title: String(snippet['title'] ?? ''),
      channelTitle: String(snippet['channelTitle'] ?? ''),
      publishedAt: String(snippet['publishedAt'] ?? ''),
      categoryId: String(snippet['categoryId'] ?? ''),
      thumbnailUrl: thumbs['high']?.url || thumbs['medium']?.url || thumbs['default']?.url || '',
      duration,
      formatClassification: classifyVideoFormat(duration),
      viewCount: stats['viewCount'] === undefined ? null : Number(stats['viewCount']),
      likeCount: stats['likeCount'] === undefined ? null : Number(stats['likeCount']),
      commentCount: stats['commentCount'] === undefined ? null : Number(stats['commentCount']),
      tags: Array.isArray(snippet['tags'])
        ? (snippet['tags'] as unknown[]).map((t) => String(t)).slice(0, 10)
        : [],
    };
  });

  return {
    source: 'YouTube Data API v3 (chart=mostPopular)',
    regionCode: params.get('regionCode'),
    items,
  };
}

export async function auditChannelCopyrightAndPolicy(uid: string) {
  const videosRes = await fetchAuthorizedVideos(uid, undefined, 50, 2);
  const token = await getValidToken(uid);

  const ids = videosRes.items.slice(0, 50).map((v) => v.youtubeVideoId);
  const detailMap = new Map<
    string,
    {
      licensedContent: boolean;
      license: string;
      madeForKids: boolean | null;
      embeddable: boolean;
      regionRestricted: boolean;
    }
  >();

  if (ids.length > 0) {
    const resp = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,status&id=${ids.join(',')}`,
      { headers: { Authorization: `Bearer ${token.accessToken}` } },
    );
    if (resp.ok) {
      const json = (await resp.json()) as Record<string, unknown>;
      const items = (json['items'] as Array<Record<string, unknown>> | undefined) ?? [];
      for (const item of items) {
        const id = String(item['id'] ?? '');
        const cd = (item['contentDetails'] ?? {}) as Record<string, unknown>;
        const st = (item['status'] ?? {}) as Record<string, unknown>;
        detailMap.set(id, {
          licensedContent: Boolean(cd['licensedContent']),
          license: String(st['license'] ?? 'youtube'),
          madeForKids: typeof st['madeForKids'] === 'boolean' ? Boolean(st['madeForKids']) : null,
          embeddable: Boolean(st['embeddable'] ?? true),
          regionRestricted: Boolean(cd['regionRestriction']),
        });
      }
    }
  }

  const auditItems = videosRes.items.map((v) => {
    const d = detailMap.get(v.youtubeVideoId);
    const desc = v.description.toLowerCase();
    const hasAttribution = /music|credit|license|courtesy|attribution|creative commons/i.test(desc);
    const hasDisclosure = /sponsored|paid promotion|affiliate|#ad|disclaimer|ai/i.test(desc);
    const flags: string[] = [];
    if (d?.regionRestricted) flags.push('Region restriction set');
    if (d && !d.embeddable) flags.push('Embedding disabled');
    if (v.privacyStatus === 'private') flags.push('Private visibility');
    if (d?.licensedContent && !hasAttribution) {
      flags.push('Check audio/music attribution notes');
    }
    return {
      youtubeVideoId: v.youtubeVideoId,
      title: v.title,
      publishedAt: v.publishedAt,
      privacyStatus: v.privacyStatus,
      license: d?.license ?? 'youtube',
      licensedContent: d?.licensedContent ?? false,
      madeForKids: d?.madeForKids ?? null,
      regionRestricted: d?.regionRestricted ?? false,
      hasAttributionNotes: hasAttribution,
      hasDisclosureNotes: hasDisclosure,
      flags,
    };
  });

  return {
    source: 'YouTube Data API v3 (videos.contentDetails + videos.status)',
    checkedVideos: auditItems.length,
    auditItems,
    studioOnlyNotice:
      'Content ID claim details, copyright takedowns, and active Community Guidelines strikes are private to YouTube Studio and are not exposed through public Data/Analytics APIs. Use YouTube Studio > Copyright / Channel violations for official claim status.',
  };
}

export const ApplyMetadataSchema = z.object({
  youtubeVideoId: z.string().min(1).max(64),
  draftId: z.string().max(128).optional().default(''),
  confirmExplicitApproval: z.literal(true),
  fields: z.array(z.enum(['title', 'description', 'tags'])).min(1),
  proposed: z.object({
    title: z.string().min(1).max(100).optional(),
    description: z.string().max(5000).optional(),
    tags: z.array(z.string().min(1).max(60)).max(35).optional(),
  }),
});

export async function applyAuthorizedVideoMetadata(
  uid: string,
  payload: z.infer<typeof ApplyMetadataSchema>,
) {
  const token = await getValidToken(uid);
  if (!token.hasWriteScope) {
    throw new YouTubeServiceError(
      'WRITE_SCOPE_REQUIRED',
      'Your current YouTube connection is read-only. Reconnect with metadata write permission to apply edits.',
      403,
      false,
    );
  }

  const getResp = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(payload.youtubeVideoId)}`,
    { headers: { Authorization: `Bearer ${token.accessToken}` } },
  );
  const getJson = (await getResp.json()) as Record<string, unknown>;
  if (!getResp.ok) {
    throw mapYouTubeError(getResp.status, getJson);
  }

  const existingItem = (getJson['items'] as Array<Record<string, unknown>> | undefined)?.[0];
  if (!existingItem) {
    throw new YouTubeServiceError(
      'VIDEO_NOT_FOUND',
      'Could not find that video on the connected channel.',
      404,
      false,
    );
  }

  const currentSnippet = (existingItem['snippet'] ?? {}) as Record<string, unknown>;
  const previousValues = {
    title: String(currentSnippet['title'] ?? ''),
    description: String(currentSnippet['description'] ?? ''),
    tags: Array.isArray(currentSnippet['tags'])
      ? (currentSnippet['tags'] as unknown[]).map((t) => String(t))
      : [],
  };

  // Preserve categoryId and defaultLanguage; never touch status / privacy / scheduling
  const updatedSnippet: Record<string, unknown> = {
    categoryId: String(currentSnippet['categoryId'] ?? '22'),
    title:
      payload.fields.includes('title') && payload.proposed.title !== undefined
        ? payload.proposed.title
        : previousValues.title,
    description:
      payload.fields.includes('description') && payload.proposed.description !== undefined
        ? payload.proposed.description
        : previousValues.description,
    tags:
      payload.fields.includes('tags') && payload.proposed.tags !== undefined
        ? payload.proposed.tags
        : previousValues.tags,
  };

  if (typeof currentSnippet['defaultLanguage'] === 'string') {
    updatedSnippet['defaultLanguage'] = currentSnippet['defaultLanguage'];
  }

  const putResp = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: payload.youtubeVideoId,
      snippet: updatedSnippet,
    }),
  });
  const putJson = (await putResp.json()) as Record<string, unknown>;
  if (!putResp.ok) {
    throw mapYouTubeError(putResp.status, putJson);
  }

  const confirmedSnippet = (putJson['snippet'] ?? updatedSnippet) as Record<string, unknown>;
  return {
    youtubeVideoId: payload.youtubeVideoId,
    changedFields: payload.fields,
    previousValues,
    newValues: {
      title: String(confirmedSnippet['title'] ?? ''),
      description: String(confirmedSnippet['description'] ?? ''),
      tags: Array.isArray(confirmedSnippet['tags'])
        ? (confirmedSnippet['tags'] as unknown[]).map((t) => String(t))
        : [],
    },
  };
}
