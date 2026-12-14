import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ExternalLink,
  Flame,
  Lightbulb,
  Maximize2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { createContentIdea } from '../lib/firestoreRepo';
import { formatCompactNumber, formatDateShort, formatDurationIso } from '../lib/formatters';
import type { ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { ImageLightbox } from '../components/ui/ImageLightbox';
import { useToast } from '../components/ui/ToastProvider';

interface TrendingVideoItem {
  youtubeVideoId: string;
  title: string;
  channelTitle: string;
  publishedAt: string;
  categoryId: string;
  thumbnailUrl: string;
  duration: string;
  formatClassification: 'short_candidate' | 'long_form' | 'unknown';
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  tags: string[];
}

interface TrendingResponse {
  source: string;
  regionCode: string;
  items: TrendingVideoItem[];
}

const REGIONS = [
  { code: 'US', label: 'United States' },
  { code: 'IN', label: 'India' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'CA', label: 'Canada' },
  { code: 'AU', label: 'Australia' },
  { code: 'SG', label: 'Singapore' },
  { code: 'AE', label: 'UAE' },
];

const CATEGORIES = [
  { id: '', label: 'All Categories' },
  { id: '28', label: 'Science & Tech' },
  { id: '20', label: 'Gaming' },
  { id: '27', label: 'Education' },
  { id: '24', label: 'Entertainment' },
  { id: '10', label: 'Music' },
  { id: '22', label: 'People & Blogs' },
];

export function TrendingRadarPage() {
  const { user } = useAuth();
  const { status } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [regionCode, setRegionCode] = useState('US');
  const [categoryId, setCategoryId] = useState('');
  const [data, setData] = useState<TrendingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<TrendingVideoItem | null>(null);

  const fetchTrending = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const qs = new URLSearchParams({ regionCode });
      if (categoryId) qs.set('categoryId', categoryId);
      const res = await authFetch(`/api/trending?${qs.toString()}`);
      const json = (await res.json()) as ApiEnvelope<TrendingResponse>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to load YouTube trending feed.');
      }
      setData(json.data);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to fetch trending feed.');
    } finally {
      setLoading(false);
    }
  }, [regionCode, categoryId]);

  useEffect(() => {
    void fetchTrending();
  }, [fetchTrending]);

  const handleSaveAngleToVault = async (item: TrendingVideoItem) => {
    if (!user) return;
    await createContentIdea(user.uid, {
      title: `Channel angle on: ${item.title}`,
      concept: `Inspired by trending video "${item.title}" by ${item.channelTitle} (${formatCompactNumber(item.viewCount)} views). Adapt with your channel's original perspective.`,
      format: item.formatClassification === 'short_candidate' ? 'shorts' : 'long_form',
      hookIdea: '',
      targetKeyword: item.tags[0] || item.title.slice(0, 60),
      tags: item.tags.slice(0, 10),
      source: 'trending',
      status: 'inbox',
    });
    pushToast({ title: 'Saved angle to Idea Vault', tone: 'success' });
  };

  return (
    <AppShell
      title="Trending Video Radar"
      subtitle="Monitor live YouTube chart=mostPopular feeds by region and category to spot packaging structures and timely topic angles."
      actions={
        <button
          type="button"
          disabled={loading}
          onClick={() => void fetchTrending()}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Feed</span>
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4">
          <div className="flex items-center gap-2">
            <label htmlFor="tr-region" className="text-xs font-medium text-[var(--ink-secondary)]">
              Region:
            </label>
            <select
              id="tr-region"
              value={regionCode}
              onChange={(e) => setRegionCode(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-1.5 text-xs text-[var(--ink)]"
            >
              {REGIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label} ({r.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="tr-cat" className="text-xs font-medium text-[var(--ink-secondary)]">
              Category:
            </label>
            <select
              id="tr-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-1.5 text-xs text-[var(--ink)]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id || 'all'} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {data && (
            <span className="ml-auto font-mono text-[11px] text-[var(--ink-muted)]">
              {data.source} · {data.items.length} results
            </span>
          )}
        </div>

        {apiError && (
          <div className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] p-5 text-xs space-y-1.5">
            <p className="font-medium text-[var(--status-bad)]">{apiError}</p>
            {!status?.connected && (
              <p className="text-[var(--ink-secondary)]">
                Connect your YouTube channel or configure <code className="font-mono">YOUTUBE_API_KEY</code>{' '}
                on the server to query live trending videos.
              </p>
            )}
          </div>
        )}

        {loading && !data ? (
          <DeveluvLoader context="sync" title="Loading live YouTube Trending chart" />
        ) : data && data.items.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((item, idx) => (
              <article
                key={item.youtubeVideoId}
                className="flex flex-col justify-between overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)]"
              >
                <div>
                  <div className="relative aspect-video bg-[var(--surface-elevated)]">
                    {item.thumbnailUrl && (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    )}
                    <span className="absolute left-2 top-2 rounded bg-black/80 px-2 py-0.5 font-mono text-[10px] font-medium text-white tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                      {formatDurationIso(item.duration)}
                    </span>
                    {item.thumbnailUrl && (
                      <button
                        type="button"
                        aria-label={`Inspect thumbnail for ${item.title}`}
                        onClick={() => setLightboxItem(item)}
                        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-[var(--accent-red)]"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-2">
                    <h2 className="line-clamp-2 font-display text-sm font-medium text-[var(--ink)]">
                      {item.title}
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)]">{item.channelTitle}</p>
                    <p className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {formatCompactNumber(item.viewCount)} views · {formatDateShort(item.publishedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => void handleSaveAngleToVault(item)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                  >
                    <Lightbulb className="h-3 w-3" />
                    <span>Idea Vault</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const qs = new URLSearchParams({
                        topic: `Original perspective on: ${item.title}`,
                        keyword: item.tags[0] || item.title.slice(0, 60),
                        format:
                          item.formatClassification === 'short_candidate' ? 'shorts' : 'long_form',
                      });
                      navigate(`/seo-studio?${qs.toString()}`);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-red)] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Draft Angle</span>
                  </button>
                  <a
                    href={`https://www.youtube.com/watch?v=${encodeURIComponent(item.youtubeVideoId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open on YouTube"
                    className="ml-auto rounded p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : !apiError ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
            <Flame className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <p className="mt-2 text-xs text-[var(--ink-muted)]">No trending items returned.</p>
          </div>
        ) : null}
      </div>

      <ImageLightbox
        open={Boolean(lightboxItem)}
        src={lightboxItem?.thumbnailUrl || ''}
        alt={lightboxItem?.title || 'Trending video thumbnail'}
        caption={lightboxItem ? `${lightboxItem.title} — ${lightboxItem.channelTitle}` : undefined}
        onClose={() => setLightboxItem(null)}
      />
    </AppShell>
  );
}
