export type VideoFormatPreference = 'shorts' | 'long_form' | 'both';
export type VideoFormatType = 'shorts' | 'long_form';
export type VideoFormatClassification = 'short_candidate' | 'long_form' | 'unknown';
export type DraftStatus = 'draft' | 'reviewed' | 'applied' | 'archived';
export type ThemePreference = 'dark' | 'light' | 'system';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  preferredLanguage: string;
  preferredFormat: VideoFormatPreference;
  preferredTone: string;
  onboardingCompleted: boolean;
  aiIncludeHashtags: boolean;
  aiConservativeClaims: boolean;
  theme: ThemePreference;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ChannelSyncStatus =
  | 'synced'
  | 'synchronizing'
  | 'waiting'
  | 'needs_attention'
  | 'failed';

export interface ConnectedChannel {
  id: string;
  userId: string;
  youtubeChannelId: string;
  channelTitle: string;
  channelDescription: string;
  channelThumbnailUrl: string;
  customUrl: string;
  uploadsPlaylistId?: string;
  subscriberCount: number | null;
  videoCount: number | null;
  viewCount: number | null;
  connectionStatus: 'connected' | 'disconnected' | 'revoked';
  hasWriteScope: boolean;
  syncStatus?: ChannelSyncStatus;
  lastSyncMessage?: string;
  syncedVideoCount?: number | null;
  lastSyncNewCount?: number | null;
  lastSyncUpdatedCount?: number | null;
  nextAutoSyncAt?: string;
  lastSyncedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VideoRecord {
  id: string;
  userId: string;
  channelDocId: string;
  youtubeVideoId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  duration: string;
  formatClassification: VideoFormatClassification;
  privacyStatus: string;
  tags: string[];
  categoryId: string;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  lastSyncedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TitleOption {
  text: string;
  rationale: string;
  style: 'clear' | 'curiosity' | 'searchable';
}

export interface ChecklistItem {
  id: string;
  criterion: string;
  weight: number;
  earned: number;
  status: 'good' | 'improve' | 'missing';
  reason: string;
  suggestion: string;
}

export interface ThumbnailDirection {
  concept: string;
  composition: string;
  textOverlay: string;
}

export interface SeoInputContext {
  topic: string;
  summary: string;
  language: string;
  audience: string;
  format: VideoFormatType;
  tone: string;
  importantPhrases: string;
  targetKeyword: string;
}

export interface SeoDraft {
  id: string;
  userId: string;
  videoDocId: string;
  youtubeVideoId: string;
  sourceType: 'existing_video' | 'new_idea';
  title: string;
  description: string;
  tags: string[];
  hashtags: string[];
  primaryKeyword: string;
  supportingKeywords: string[];
  thumbnailDirection: ThumbnailDirection;
  titleOptions: TitleOption[];
  checklist: ChecklistItem[];
  checklistScore: number;
  inputContext: SeoInputContext;
  caveats: string[];
  version: number;
  status: DraftStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SeoReport {
  id: string;
  userId: string;
  channelDocId: string;
  videoDocId: string;
  draftId: string;
  reportTitle: string;
  summaryText: string;
  checklistScore: number;
  reportPayload: Record<string, unknown>;
  sourcePeriodStart: string;
  sourcePeriodEnd: string;
  createdAt?: unknown;
}

export interface AnalyticsSummary {
  views: number | null;
  estimatedMinutesWatched: number | null;
  averageViewDuration: number | null;
  averageViewPercentage: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  likes: number | null;
}

export interface AnalyticsSnapshot {
  id: string;
  userId: string;
  channelDocId: string;
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  metrics: {
    timezone: string;
    summary: AnalyticsSummary;
    series: Array<Record<string, string | number | null>>;
    topVideos: Array<Record<string, string | number | null>>;
    trafficSources?: Array<Record<string, string | number | null>>;
    audienceGeography?: Array<Record<string, string | number | null>>;
    deviceTypes?: Array<Record<string, string | number | null>>;
    subscribedStatus?: Array<Record<string, string | number | null>>;
  };
  source: string;
  fetchedAt?: unknown;
  createdAt?: unknown;
}

export interface MetadataAuditLog {
  id: string;
  userId: string;
  actionType:
    | 'ai_generate'
    | 'draft_saved'
    | 'draft_restored'
    | 'youtube_apply'
    | 'report_created'
    | 'channel_connected'
    | 'channel_disconnected'
    | 'auto_sync'
    | 'comment_reply'
    | 'thumbnail_set'
    | 'storage_export'
    | 'schedule_updated';
  channelDocId: string;
  videoDocId: string;
  youtubeVideoId: string;
  draftId: string;
  summary: string;
  changedFields: string[];
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  operationStatus: 'success' | 'failed' | 'skipped';
  createdAt?: unknown;
}

export interface KeywordIdea {
  id: string;
  userId: string;
  keyword: string;
  intent: 'search' | 'browse' | 'comparison' | 'problem_solving';
  format: VideoFormatType;
  estimateLabel: string;
  rationale: string;
  sampleTitleHook: string;
  notes: string;
  status: 'saved' | 'planned' | 'drafted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContentCalendarItem {
  id: string;
  userId: string;
  title: string;
  topic: string;
  format: VideoFormatType;
  plannedDate: string;
  plannedTime?: string;
  slotType?: 'manual' | 'experimental' | 'data_backed';
  remindersEnabled?: boolean;
  uploadedYoutubeVideoId?: string;
  goal?: string;
  status: 'idea' | 'scripting' | 'filming' | 'editing' | 'ready' | 'published';
  hookOpening: string;
  outlineBeats: string[];
  prepChecklist: string[];
  notes: string;
  linkedDraftId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  detectedLanguage?: 'english' | 'tamil' | 'tanglish';
  actionCards?: Array<{
    type: 'open_seo_studio' | 'save_keyword' | 'plan_calendar';
    label: string;
    topic: string;
    primaryKeyword: string;
    format: 'shorts' | 'long_form';
    notes: string;
  }>;
  caveats?: string[];
}

export interface AiConversation {
  id: string;
  userId: string;
  title: string;
  channelDocId?: string;
  messages: AiConversationMessage[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ThumbnailReview {
  id: string;
  userId: string;
  videoTitle: string;
  format: VideoFormatType;
  hasUploadedImage: boolean;
  mobileReadability: string;
  contrastHierarchy: string;
  focalClarity: string;
  titleComplement: string;
  strengths: string[];
  improvements: string[];
  alternativeConcepts: Array<{
    concept: string;
    overlayText: string;
    layout: string;
  }>;
  disclaimer: string;
  createdAt?: unknown;
}

export interface WorkspaceNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  category:
    | 'sync'
    | 'analytics'
    | 'seo'
    | 'scheduler'
    | 'system'
    | 'monetization'
    | 'copyright';
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  actionUrl?: string;
  createdAt?: unknown;
}

export interface ContentIdea {
  id: string;
  userId: string;
  title: string;
  concept: string;
  format: VideoFormatType;
  hookIdea: string;
  targetKeyword: string;
  tags: string[];
  source: 'manual' | 'agent' | 'trending' | 'keywords';
  status: 'inbox' | 'shortlisted' | 'scheduled' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StorageItem {
  id: string;
  userId: string;
  name: string;
  category: 'thumbnail' | 'report_export' | 'seo_pack' | 'metadata_backup';
  mimeType: string;
  sizeBytes: number;
  linkedVideoId?: string;
  summary: string;
  payloadText: string;
  createdAt?: unknown;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
  meta?: Record<string, unknown>;
}
