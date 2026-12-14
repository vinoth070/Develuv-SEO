import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeft, BarChart3, ExternalLink, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { getUserVideoById } from '../lib/firestoreRepo';
import {
  formatCompactNumber,
  formatDateShort,
  formatDurationIso,
} from '../lib/formatters';
import type { ApiEnvelope, SeoDraft, VideoRecord } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { ImageLightbox } from '../components/ui/ImageLightbox';

interface WindowAggregate {
  daysCovered: number;
  views: number;
  estimatedMinutesWatched: number;
  subscribersGained: number;
}

interface PostPublishPayload {
  source: string;
  youtubeVideoId: string;
  startDate: string;
  endDate: string;
  windows: {
    first24h: WindowAggregate;
    first48h: WindowAggregate;
    first7d: WindowAggregate;
    first28d: WindowAggregate;
  };
  dailySeries: Array<Record<string, string | number | null>>;
  trafficSources: Array<Record<string, string | number | null>>;
}

export function VideoDetailPage() {
  const { videoDocId } = useParams<{ videoDocId: string }>();
  const { user } = useAuth();
  const { status, drafts } = useWorkspace();

  const [video, setVideo] = useState<VideoRecord | null>(null);
  const [relatedDrafts, setRelatedDrafts] = useState<SeoDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [postPublish, setPostPublish] = useState<PostPublishPayload | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !videoDocId) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const v = await getUserVideoById(videoDocId);
        if (!active) return;
        setVideo(v);
        setRelatedDrafts(
          drafts.filter(
            (d) =>
              d.videoDocId === videoDocId || (v && d.youtubeVideoId === v.youtubeVideoId),
          ),
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user, videoDocId, drafts]);

  useEffect(() => {
    if (!video || !status?.connected) return;
    let active = true;
    const fetchPostPublish = async () => {
      setLoadingTelemetry(true);
      setTelemetryError(null);
      try {
        const qs = new URLSearchParams({ youtubeVideoId: video.youtubeVideoId });
        if (video.publishedAt) qs.set('publishedAt', video.publishedAt);
        const res = await authFetch(`/api/youtube/video-post-publish?${qs.toString()}`);
        const json = (await res.json()) as ApiEnvelope<PostPublishPayload>;
        if (!res.ok || !json.success || !json.data) {
          throw new Error(json.error?.message || 'Unable to load post-publish telemetry.');
        }
        if (active) setPostPublish(json.data);
      } catch (err) {
        if (active) {
          setTelemetryError(err instanceof Error ? err.message : 'Post-publish fetch failed.');
        }
      } finally {
        if (active) setLoadingTelemetry(false);
      }
    };
    void fetchPostPublish();
    return () => {
      active = false;
    };
  }, [video, status?.connected]);

  const windowCards = postPublish
    ? [
        { label: 'First 24h', data: postPublish.windows.first24h },
        { label: 'First 48h', data: postPublish.windows.first48h },
        { label: 'First 7d', data: postPublish.windows.first7d },
        { label: 'First 28d', data: postPublish.windows.first28d },
      ]
    : [];

  return (
    <AppShell
      title={video ? video.title : 'Video Detail'}
      subtitle="Live YouTube snippet, video statistics, post-publish 24h/48h/7d/28d monitor, and linked SEO drafts."
      actions={
        video && (
          <Link
            to={`/seo-studio?videoId=${encodeURIComponent(video.id)}`}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Analyze in SEO Studio</span>
          </Link>
        )
      }
    >
      <div className="space-y-6">
        <Link
          to="/videos"
          className="inline-flex items-center gap-1.5 text-xs font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Video Library</span>
        </Link>

        {loading ? (
          <DeveluvLoader context="sync" title="Loading video metadata" />
        ) : !video ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center text-sm text-[var(--ink-muted)]">
            Video not found in your workspace library.
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-5">
                <div className="overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)]">
                  {video.thumbnailUrl && (
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label="Preview full resolution thumbnail"
                      className="block w-full focus:outline-none"
                    >
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        className="aspect-video w-full object-cover transition-opacity hover:opacity-95"
                      />
                    </button>
                  )}
                  <div className="space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                      <span>
                        Published {formatDateShort(video.publishedAt)} ·{' '}
                        {formatDurationIso(video.duration)} · Privacy:{' '}
                        <strong className="font-medium text-[var(--ink)]">
                          {video.privacyStatus}
                        </strong>
                      </span>
                      <a
                        href={`https://www.youtube.com/watch?v=${encodeURIComponent(video.youtubeVideoId)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:underline"
                      >
                        <span>Watch on YouTube</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        Current Live Description
                      </p>
                      <p className="mt-1.5 whitespace-pre-wrap rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {video.description || 'No description currently set.'}
                      </p>
                    </div>

                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        Current Tags ({video.tags.length})
                      </p>
                      {video.tags.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {video.tags.map((t) => (
                            <span
                              key={t}
                              className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs text-[var(--ink-secondary)]"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-[var(--ink-muted)]">No tags currently set.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
                  <h2 className="font-display text-base font-medium text-[var(--ink)]">
                    Current Video Statistics
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                    Source: YouTube Data API v3
                  </p>
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    <div>
                      <p className="text-xs text-[var(--ink-muted)]">Views</p>
                      <p className="mt-1 font-mono text-lg font-medium tabular-nums text-[var(--ink)]">
                        {formatCompactNumber(video.viewCount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--ink-muted)]">Likes</p>
                      <p className="mt-1 font-mono text-lg font-medium tabular-nums text-[var(--ink)]">
                        {formatCompactNumber(video.likeCount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--ink-muted)]">Comments</p>
                      <p className="mt-1 font-mono text-lg font-medium tabular-nums text-[var(--ink)]">
                        {formatCompactNumber(video.commentCount)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
                  <h2 className="font-display text-base font-medium text-[var(--ink)]">
                    Saved SEO Drafts ({relatedDrafts.length})
                  </h2>
                  {relatedDrafts.length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--ink-muted)]">
                      No saved SEO drafts for this video yet. Click “Analyze in SEO Studio” to create
                      one.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {relatedDrafts.map((d) => (
                        <li
                          key={d.id}
                          className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                              v{d.version} · {d.status.toUpperCase()}
                            </span>
                            <span className="font-mono text-xs text-[var(--status-good)] tabular-nums">
                              {d.checklistScore}/100 (Develuv est.)
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-[var(--ink)]">{d.title}</p>
                          <Link
                            to={`/seo-studio?draftId=${encodeURIComponent(d.id)}`}
                            className="mt-2 inline-block text-[11px] font-normal text-[var(--accent-red)] underline underline-offset-4 hover:opacity-80"
                          >
                            Open draft in SEO Studio
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {/* Post-Publish Monitor (24h / 48h / 7d / 28d) */}
            <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[var(--accent-red)]" />
                  <div>
                    <h2 className="font-display text-base font-medium text-[var(--ink)]">
                      Post-Publish Performance Monitor (24h / 48h / 7d / 28d)
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Cumulative YouTube Analytics API v2 windows measured from upload date ({postPublish?.startDate || formatDateShort(video.publishedAt)} → {postPublish?.endDate || 'today'}).
                    </p>
                  </div>
                </div>
              </div>

              {!status?.connected ? (
                <p className="text-xs text-[var(--ink-muted)]">
                  Connect YouTube OAuth to inspect post-publish Analytics v2 windows for this video.
                </p>
              ) : loadingTelemetry ? (
                <DeveluvLoader
                  context="analytics"
                  title="Loading 24h / 48h / 7d / 28d windows"
                  detail="Querying YouTube Analytics v2 per-video report"
                />
              ) : telemetryError ? (
                <p className="rounded border border-[var(--accent-red)]/35 bg-[var(--accent-red-subtle)] p-3 text-xs text-[var(--status-bad)]">
                  {telemetryError}
                </p>
              ) : postPublish ? (
                <div className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {windowCards.map((win) => (
                      <div
                        key={win.label}
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-semibold text-[var(--accent-red)]">
                            {win.label}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                            {win.data.daysCovered} day row(s)
                          </span>
                        </div>
                        <p className="mt-2 font-mono text-xl font-medium text-[var(--ink)] tabular-nums">
                          {win.data.daysCovered > 0
                            ? `${formatCompactNumber(win.data.views)} views`
                            : 'No rows'}
                        </p>
                        <div className="mt-2 space-y-0.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                          <p>
                            Watch mins:{' '}
                            {win.data.daysCovered > 0
                              ? formatCompactNumber(win.data.estimatedMinutesWatched)
                              : 'Unavailable'}
                          </p>
                          <p>
                            Subs gained:{' '}
                            {win.data.daysCovered > 0
                              ? formatCompactNumber(win.data.subscribersGained)
                              : 'Unavailable'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {postPublish.dailySeries.length > 0 && (
                    <div className="h-64 w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={postPublish.dailySeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                          <XAxis dataKey="day" stroke="var(--chart-axis)" tick={{ fontSize: 11 }} />
                          <YAxis stroke="var(--chart-axis)" tick={{ fontSize: 11 }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--chart-tooltip-bg)',
                              borderColor: 'var(--chart-tooltip-border)',
                              borderRadius: '6px',
                              fontSize: '12px',
                              color: 'var(--ink)',
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="views"
                            name="Daily Views"
                            stroke="var(--accent-red)"
                            strokeWidth={2}
                            fill="var(--accent-red-subtle)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  {postPublish.trafficSources.length > 0 && (
                    <div>
                      <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        Video Traffic Sources ({postPublish.source})
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {postPublish.trafficSources.map((src, idx) => (
                          <div
                            key={idx}
                            className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs"
                          >
                            <p className="truncate font-mono text-[11px] text-[var(--ink-secondary)]">
                              {String(src['insightTrafficSourceType'] || 'OTHER').replace(/_/g, ' ')}
                            </p>
                            <p className="mt-1 font-mono text-sm font-medium text-[var(--ink)] tabular-nums">
                              {formatCompactNumber(
                                typeof src['views'] === 'number' ? src['views'] : null,
                              )}{' '}
                              views
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </section>
          </div>
        )}
      </div>

      <ImageLightbox
        open={lightboxOpen}
        src={video?.thumbnailUrl || ''}
        alt={video?.title || 'Video thumbnail'}
        caption={video?.title}
        onClose={() => setLightboxOpen(false)}
      />
    </AppShell>
  );
}
