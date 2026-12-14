import 'dotenv/config';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import { evaluateMonetizationReadiness } from './server/config/monetizationConfig.ts';
import { checkRateLimit } from './server/rateLimit.ts';
import {
  AgentChatInputSchema,
  AnalyticsInsightsInputSchema,
  BatchScheduleInputSchema,
  CalendarPlanInputSchema,
  CommentReplyDraftInputSchema,
  GrowthAdvisorInputSchema,
  KeywordResearchInputSchema,
  SeoAnalyzeInputSchema,
  SeoGenerateInputSchema,
  ThumbnailAnalyzeInputSchema,
  adviseChannelGrowthWithGemini,
  agentChatWithGemini,
  analyzeThumbnailWithGemini,
  draftCommentReplyWithGemini,
  evaluateDeveluvChecklist,
  generateAnalyticsInsightsWithGemini,
  generateBatchScheduleWithGemini,
  generateCalendarOutlineWithGemini,
  generateSeoWithGemini,
  researchKeywordsWithGemini,
} from './server/seoEngine.ts';
import {
  getUserSyncTelemetry,
  runUserYouTubeSync,
  startBackgroundSyncScheduler,
} from './server/syncScheduler.ts';
import {
  handleYouTubeCallback,
  handleYouTubeConnectUrl,
  handleYouTubeDiagnostics,
  handleYouTubeDisconnect,
  handleYouTubeStatus,
} from './server/youtubeOAuth.ts';
import {
  ApplyMetadataSchema,
  ReplyCommentSchema,
  UploadThumbnailSchema,
  YouTubeServiceError,
  applyAuthorizedVideoMetadata,
  auditChannelCopyrightAndPolicy,
  fetchAuthorizedAnalytics,
  fetchAuthorizedChannel,
  fetchAuthorizedVideos,
  fetchChannelComments,
  fetchSubscriberMonitorData,
  fetchTrendingYouTubeVideos,
  fetchVideoPostPublishAnalytics,
  replyToYouTubeComment,
  uploadCustomThumbnailToYouTube,
} from './server/youtubeApi.ts';

const app = express();
// Trust Nginx reverse proxy TLS termination for SameSite=None Secure cookies
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

function formatZodIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid input parameters.';
  const pathStr = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  return `${pathStr}${issue.message}`;
}

function handleYouTubeRouteError(res: Response, err: unknown, code: string, fallbackMsg: string): void {
  if (err instanceof YouTubeServiceError) {
    res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message, retryable: err.retryable },
    });
    return;
  }
  res.status(500).json({
    success: false,
    error: { code, message: fallbackMsg, retryable: true },
  });
}

function handleGeminiRouteError(res: Response, err: unknown, fallbackCode: string): void {
  const message = err instanceof Error ? err.message : 'Gemini request failed.';
  const isQuota = /RESOURCE_EXHAUSTED|429|quota/i.test(message);
  const isKey = /API_KEY|GEMINI_API_KEY|PERMISSION_DENIED/i.test(message);
  res.status(isQuota ? 429 : isKey ? 503 : 500).json({
    success: false,
    error: {
      code: isQuota ? 'GEMINI_QUOTA_EXCEEDED' : isKey ? 'GEMINI_NOT_CONFIGURED' : fallbackCode,
      message,
      retryable: isQuota || !isKey,
    },
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ success: true, data: { status: 'ok' } });
});

// YouTube OAuth routes
app.get('/api/youtube/connect', requireAuth, handleYouTubeConnectUrl);
app.get(['/api/youtube/callback', '/api/youtube/callback/'], handleYouTubeCallback);
app.get('/api/youtube/status', requireAuth, handleYouTubeStatus);
app.get('/api/youtube/diagnostics', requireAuth, handleYouTubeDiagnostics);
app.post('/api/youtube/disconnect', requireAuth, handleYouTubeDisconnect);

// Sync scheduler telemetry & manual trigger
app.get('/api/youtube/sync-status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, data: getUserSyncTelemetry(req.user!.uid) });
});

app.post('/api/youtube/sync', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await runUserYouTubeSync(req.user!.uid, 'manual');
    res.json({ success: true, data: result });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'SYNC_FAILED', 'Failed to synchronize YouTube channel.');
  }
});

// YouTube Data & Analytics routes
app.get('/api/youtube/channel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await fetchAuthorizedChannel(req.user!.uid);
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'CHANNEL_FETCH_FAILED', 'Failed to fetch YouTube channel.');
  }
});

const VideosQuerySchema = z.object({
  pageToken: z.string().max(128).optional(),
  maxResults: z.coerce.number().int().min(1).max(50).optional().default(24),
  maxPages: z.coerce.number().int().min(1).max(5).optional().default(1),
});

app.get('/api/youtube/videos', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = VideosQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }

  try {
    const data = await fetchAuthorizedVideos(
      req.user!.uid,
      parsed.data.pageToken,
      parsed.data.maxResults,
      parsed.data.maxPages,
    );
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'VIDEOS_FETCH_FAILED', 'Failed to fetch YouTube videos.');
  }
});

const AnalyticsQuerySchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid startDate (YYYY-MM-DD)'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid endDate (YYYY-MM-DD)'),
});

app.get('/api/youtube/analytics', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = AnalyticsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }

  const limit = checkRateLimit(`yt_analytics:${req.user!.uid}`, 24, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: `Too many analytics requests. Try again in ${limit.retryAfterSeconds}s.`,
        retryable: true,
      },
    });
    return;
  }

  try {
    const data = await fetchAuthorizedAnalytics(
      req.user!.uid,
      parsed.data.startDate,
      parsed.data.endDate,
    );
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'ANALYTICS_FETCH_FAILED', 'Failed to load YouTube Analytics.');
  }
});

// Per-video post-publish telemetry (24h, 48h, 7d, 28d)
app.get('/api/youtube/video-post-publish', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    youtubeVideoId: z.string().min(1).max(64),
    publishedAt: z.string().max(64).optional(),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }

  try {
    const data = await fetchVideoPostPublishAnalytics(
      req.user!.uid,
      parsed.data.youtubeVideoId,
      parsed.data.publishedAt,
    );
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'VIDEO_ANALYTICS_FAILED', 'Failed to load post-publish video telemetry.');
  }
});

// Subscriber growth monitor
app.get('/api/youtube/subscribers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = AnalyticsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }

  try {
    const data = await fetchSubscriberMonitorData(
      req.user!.uid,
      parsed.data.startDate,
      parsed.data.endDate,
    );
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'SUBSCRIBER_MONITOR_FAILED', 'Failed to load subscriber growth data.');
  }
});

// Monetization eligibility evaluator (honest Data + Analytics API v2 boundaries)
app.get('/api/youtube/monetization', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [channel, videosRes] = await Promise.all([
      fetchAuthorizedChannel(req.user!.uid),
      fetchAuthorizedVideos(req.user!.uid, undefined, 50, 2),
    ]);

    const cutoff90d = Date.now() - 90 * 86_400_000;
    const recent90d = videosRes.items.filter((v) => {
      const t = Date.parse(v.publishedAt || '');
      return Number.isFinite(t) && t >= cutoff90d && v.privacyStatus === 'public';
    });

    const endDate = new Date().toISOString().slice(0, 10);
    const start12m = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
    let analyticsWatchHours12m: number | null = null;
    try {
      const analytics = await fetchAuthorizedAnalytics(req.user!.uid, start12m, endDate);
      if (analytics.summary.estimatedMinutesWatched !== null) {
        analyticsWatchHours12m = Math.round(analytics.summary.estimatedMinutesWatched / 60);
      }
    } catch {
      // Non-fatal if analytics scope/quota temporarily unavailable
    }

    const shortsViews90d = recent90d
      .filter((v) => v.formatClassification === 'short_candidate')
      .reduce((acc, v) => acc + (v.viewCount ?? 0), 0);

    const evaluation = evaluateMonetizationReadiness({
      subscribers: channel.subscriberCount,
      publicUploads90d: recent90d.length,
      analyticsWatchHours12m,
      analyticsShortsViews90d: recent90d.length > 0 ? shortsViews90d : null,
    });

    res.json({
      success: true,
      data: {
        channelTitle: channel.channelTitle,
        ...evaluation,
      },
    });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'MONETIZATION_CHECK_FAILED', 'Failed to evaluate monetization progress.');
  }
});

// Comments Manager
app.get('/api/youtube/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    videoId: z.string().max(64).optional(),
    pageToken: z.string().max(128).optional(),
    maxResults: z.coerce.number().int().min(1).max(50).optional().default(25),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }
  try {
    const data = await fetchChannelComments(
      req.user!.uid,
      parsed.data.videoId,
      parsed.data.pageToken,
      parsed.data.maxResults,
    );
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'COMMENTS_FETCH_FAILED', 'Failed to load YouTube comments.');
  }
});

app.post('/api/youtube/comments/reply', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = ReplyCommentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }
  try {
    const data = await replyToYouTubeComment(req.user!.uid, parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'COMMENT_REPLY_FAILED', 'Failed to post YouTube comment reply.');
  }
});

// Custom thumbnail upload (explicit approval + write scope required)
app.post(
  '/api/youtube/thumbnail',
  express.json({ limit: '4mb' }),
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = UploadThumbnailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
      });
      return;
    }
    try {
      const data = await uploadCustomThumbnailToYouTube(req.user!.uid, parsed.data);
      res.json({ success: true, data });
    } catch (err) {
      handleYouTubeRouteError(res, err, 'THUMBNAIL_UPLOAD_FAILED', 'Failed to upload custom thumbnail.');
    }
  },
);

// Live YouTube Trending Radar
app.get('/api/trending', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    regionCode: z.string().min(2).max(2).optional().default('US'),
    categoryId: z.string().max(10).optional(),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }
  try {
    const data = await fetchTrendingYouTubeVideos(
      req.user!.uid,
      parsed.data.regionCode,
      parsed.data.categoryId,
    );
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'TRENDING_FETCH_FAILED', 'Failed to load YouTube trending feed.');
  }
});

// Copyright & policy metadata audit
app.get('/api/youtube/copyright-audit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await auditChannelCopyrightAndPolicy(req.user!.uid);
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'COPYRIGHT_AUDIT_FAILED', 'Failed to audit channel policy metadata.');
  }
});

// AI SEO Generation & Heuristic Checklist Endpoints
app.post('/api/seo/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`seo_generate:${req.user!.uid}`, 12, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: `AI generation limit reached. Wait ${limit.retryAfterSeconds}s before trying again.`,
        retryable: true,
      },
    });
    return;
  }

  const parsed = SeoGenerateInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodIssue(parsed.error),
        retryable: false,
      },
    });
    return;
  }

  try {
    const result = await generateSeoWithGemini(parsed.data);
    res.json({ success: true, data: result });
  } catch (err) {
    handleGeminiRouteError(res, err, 'SEO_GENERATE_FAILED');
  }
});

app.post('/api/seo/analyze', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = SeoAnalyzeInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodIssue(parsed.error),
        retryable: false,
      },
    });
    return;
  }

  const checklist = evaluateDeveluvChecklist({
    title: parsed.data.title,
    description: parsed.data.description,
    tags: parsed.data.tags,
    hashtags: parsed.data.hashtags,
    primaryKeyword: parsed.data.primaryKeyword,
    format: parsed.data.format,
    thumbnailNotes: parsed.data.thumbnailNotes,
  });

  res.json({ success: true, data: checklist });
});

app.post('/api/seo/apply', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = ApplyMetadataSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Explicit confirmation and valid metadata fields are required before applying changes.',
        retryable: false,
      },
    });
    return;
  }

  try {
    const data = await applyAuthorizedVideoMetadata(req.user!.uid, parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleYouTubeRouteError(res, err, 'YOUTUBE_APPLY_FAILED', 'Failed to apply metadata updates to YouTube.');
  }
});

// Develuv AI Agent Chat (supports English / Tamil / Tanglish)
app.post('/api/agent/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`agent_chat:${req.user!.uid}`, 15, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: `Too many messages. Wait ${limit.retryAfterSeconds}s before trying again.`,
        retryable: true,
      },
    });
    return;
  }

  const parsed = AgentChatInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodIssue(parsed.error),
        retryable: false,
      },
    });
    return;
  }

  try {
    const data = await agentChatWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'AGENT_CHAT_FAILED');
  }
});

// Analytics AI Evidence Commentary
app.post('/api/analytics/insights', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`analytics_insights:${req.user!.uid}`, 10, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: `Wait ${limit.retryAfterSeconds}s.`, retryable: true },
    });
    return;
  }
  const parsed = AnalyticsInsightsInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }
  try {
    const data = await generateAnalyticsInsightsWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'ANALYTICS_INSIGHTS_FAILED');
  }
});

// Channel Growth Advisor
app.post('/api/growth/advise', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`growth_advisor:${req.user!.uid}`, 10, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: `Wait ${limit.retryAfterSeconds}s.`, retryable: true },
    });
    return;
  }
  const parsed = GrowthAdvisorInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }
  try {
    const data = await adviseChannelGrowthWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'GROWTH_ADVISOR_FAILED');
  }
});

// Multilingual Comment Reply Draft Generator
app.post('/api/comments/draft-reply', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`comment_draft:${req.user!.uid}`, 20, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: `Wait ${limit.retryAfterSeconds}s.`, retryable: true },
    });
    return;
  }
  const parsed = CommentReplyDraftInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }
  try {
    const data = await draftCommentReplyWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'COMMENT_DRAFT_FAILED');
  }
});

// Keyword & Topic Research
app.post('/api/keywords/research', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`kw_research:${req.user!.uid}`, 12, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: `Research limit reached. Wait ${limit.retryAfterSeconds}s.`,
        retryable: true,
      },
    });
    return;
  }

  const parsed = KeywordResearchInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodIssue(parsed.error),
        retryable: false,
      },
    });
    return;
  }

  try {
    const data = await researchKeywordsWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'KEYWORD_RESEARCH_FAILED');
  }
});

// Thumbnail Visual Review (allows larger JSON body for uploaded image preview)
app.post(
  '/api/thumbnails/analyze',
  express.json({ limit: '4mb' }),
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const limit = checkRateLimit(`thumb_analyze:${req.user!.uid}`, 10, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: `Thumbnail review limit reached. Wait ${limit.retryAfterSeconds}s.`,
          retryable: true,
        },
      });
      return;
    }

    const parsed = ThumbnailAnalyzeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: formatZodIssue(parsed.error),
          retryable: false,
        },
      });
      return;
    }

    try {
      const data = await analyzeThumbnailWithGemini(parsed.data);
      res.json({ success: true, data });
    } catch (err) {
      handleGeminiRouteError(res, err, 'THUMBNAIL_ANALYZE_FAILED');
    }
  },
);

// Calendar Hook & Outline Assistant
app.post('/api/calendar/plan', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`calendar_plan:${req.user!.uid}`, 12, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: `Rate limit reached. Wait ${limit.retryAfterSeconds}s.`,
        retryable: true,
      },
    });
    return;
  }

  const parsed = CalendarPlanInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodIssue(parsed.error),
        retryable: false,
      },
    });
    return;
  }

  try {
    const data = await generateCalendarOutlineWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'CALENDAR_PLAN_FAILED');
  }
});

// Batch Upload Scheduler (1-20 videos/day planner)
app.post('/api/planner/generate-schedule', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const limit = checkRateLimit(`planner_batch:${req.user!.uid}`, 10, 60_000);
  if (!limit.allowed) {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: `Wait ${limit.retryAfterSeconds}s.`, retryable: true },
    });
    return;
  }

  const parsed = BatchScheduleInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: formatZodIssue(parsed.error), retryable: false },
    });
    return;
  }

  try {
    const data = await generateBatchScheduleWithGemini(parsed.data);
    res.json({ success: true, data });
  } catch (err) {
    handleGeminiRouteError(res, err, 'BATCH_SCHEDULE_FAILED');
  }
});

async function startServer(): Promise<void> {
  startBackgroundSyncScheduler();
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Develuv SEO server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
