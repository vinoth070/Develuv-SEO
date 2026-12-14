import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Info,
  RefreshCw,
} from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { formatCompactNumber, formatExactNumber } from '../lib/formatters';
import type { ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';

interface MonetizationTier {
  id: 'fan_funding' | 'watch_page_ads';
  name: string;
  shortLabel: string;
  description: string;
  subscribersRequired: number;
  uploadsRequired90d: number;
  watchHoursRequired12m: number;
  shortsViewsRequired90d: number;
  notes: string[];
  subscriberProgressPct: number;
  uploads90dProgressPct: number;
  watchHoursProgressPct: number;
  shortsViewsProgressPct: number;
  meetsWatchPathEst: boolean;
  meetsShortsPathEst: boolean;
}

interface MonetizationResponse {
  channelTitle: string;
  tiers: MonetizationTier[];
  observed: {
    subscribers: number | null;
    publicUploads90d: number;
    analyticsWatchHours12m: number | null;
    analyticsShortsViews90d: number | null;
  };
  studioOnlyChecks: string[];
  disclaimer: string;
}

function ProgressBar({
  label,
  currentLabel,
  targetLabel,
  pct,
}: {
  label: string;
  currentLabel: string;
  targetLabel: string;
  pct: number;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--ink-secondary)]">{label}</span>
        <span className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
          {currentLabel} / {targetLabel} ({pct}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
        <div
          className={`h-full rounded-full transition-all ${
            pct >= 100 ? 'bg-emerald-500' : 'bg-[var(--accent-red)]'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  );
}

export function MonetizationPage() {
  const {
    status,
    diagnostics,
    channel,
    syncResult,
    connecting,
    syncing,
    error,
    connectYouTube,
    syncChannelAndVideos,
    disconnectYouTube,
  } = useWorkspace();

  const [data, setData] = useState<MonetizationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadMonetization = useCallback(async () => {
    if (!status?.connected) return;
    setLoading(true);
    setApiError(null);
    try {
      const res = await authFetch('/api/youtube/monetization');
      const json = (await res.json()) as ApiEnvelope<MonetizationResponse>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to evaluate YPP eligibility.');
      }
      setData(json.data);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to evaluate monetization.');
    } finally {
      setLoading(false);
    }
  }, [status?.connected]);

  useEffect(() => {
    if (status?.connected) {
      void loadMonetization();
    }
  }, [status?.connected, loadMonetization]);

  return (
    <AppShell
      title="Monetization Readiness (YPP)"
      subtitle="Track YouTube Partner Program Tier 1 (Fan Funding) and Tier 2 (Watch Page & Shorts Ads) progress from real channel metrics."
      actions={
        status?.connected ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMonetization()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Evaluating...' : 'Recalculate Eligibility'}</span>
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <YouTubeConnectBanner
          status={status}
          diagnostics={diagnostics}
          channel={channel}
          syncResult={syncResult}
          connecting={connecting}
          syncing={syncing}
          error={error}
          onConnect={(w) => void connectYouTube(w)}
          onSync={() => void syncChannelAndVideos()}
          onDisconnect={() => void disconnectYouTube()}
        />

        {apiError && (
          <div
            role="alert"
            className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] p-4 text-xs text-[var(--status-bad)]"
          >
            {apiError}
          </div>
        )}

        {!status?.connected ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
            <DollarSign className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              Connect YouTube to track Partner Program milestones
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--ink-muted)]">
              Develuv calculates your progress toward 500 and 1,000 subscribers, 90-day uploads,
              12-month watch hours, and 90-day Shorts views using official APIs.
            </p>
          </div>
        ) : loading && !data ? (
          <DeveluvLoader context="analytics" title="Evaluating YPP readiness" />
        ) : data ? (
          <>
            {/* Tier Cards */}
            <div className="grid gap-6 lg:grid-cols-2">
              {data.tiers.map((tier) => {
                const readyEst = tier.meetsWatchPathEst || tier.meetsShortsPathEst;
                return (
                  <section
                    key={tier.id}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-red)]">
                          {tier.shortLabel}
                        </p>
                        <h2 className="mt-1 font-display text-lg font-medium text-[var(--ink)]">
                          {tier.name}
                        </h2>
                      </div>
                      <span
                        className={`rounded border px-2.5 py-1 font-mono text-[11px] ${
                          readyEst
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-[var(--status-good)]'
                            : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)]'
                        }`}
                      >
                        {readyEst ? 'Thresholds Met (Est.)' : 'In Progress'}
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                      {tier.description}
                    </p>

                    <div className="space-y-3.5">
                      <ProgressBar
                        label="Subscribers"
                        currentLabel={formatExactNumber(data.observed.subscribers)}
                        targetLabel={formatExactNumber(tier.subscribersRequired)}
                        pct={tier.subscriberProgressPct}
                      />
                      <ProgressBar
                        label="Public Uploads (last 90 days)"
                        currentLabel={String(data.observed.publicUploads90d)}
                        targetLabel={String(tier.uploadsRequired90d)}
                        pct={tier.uploads90dProgressPct}
                      />
                      <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5 space-y-3">
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                          Plus either Watch Hours OR Shorts Views
                        </p>
                        <ProgressBar
                          label="Public Watch Hours (12m Analytics est.)"
                          currentLabel={formatExactNumber(data.observed.analyticsWatchHours12m)}
                          targetLabel={`${formatExactNumber(tier.watchHoursRequired12m)}h`}
                          pct={tier.watchHoursProgressPct}
                        />
                        <ProgressBar
                          label="Public Shorts Views (90d est.)"
                          currentLabel={formatCompactNumber(data.observed.analyticsShortsViews90d)}
                          targetLabel={formatCompactNumber(tier.shortsViewsRequired90d)}
                          pct={tier.shortsViewsProgressPct}
                        />
                      </div>
                    </div>

                    <ul className="space-y-1.5 text-[11px] text-[var(--ink-muted)]">
                      {tier.notes.map((n) => (
                        <li key={n} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[var(--ink-secondary)]" />
                          <span>{n}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>

            {/* Studio-Only Verification Checklist */}
            <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-medium text-[var(--ink)]">
                  Authoritative Checks Verified in YouTube Studio Earn Tab
                </h2>
                <a
                  href="https://studio.youtube.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-red)] hover:underline"
                >
                  <span>Open Studio Earn Tab</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2 text-xs text-[var(--ink-secondary)]">
                {data.studioOnlyChecks.map((chk) => (
                  <li
                    key={chk}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2"
                  >
                    {chk}
                  </li>
                ))}
              </ul>
              <p className="flex items-center gap-1.5 pt-1 text-[11px] text-[var(--ink-muted)]">
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>{data.disclaimer}</span>
              </p>
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
