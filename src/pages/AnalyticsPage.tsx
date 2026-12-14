import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calendar, Globe, Info, LineChart, Monitor, RefreshCw, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { upsertAnalyticsSnapshot } from '../lib/firestoreRepo';
import { formatCompactNumber, formatSeconds } from '../lib/formatters';
import type { AnalyticsSummary, ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

interface AnalyticsPayload {
  source: string;
  timezone: string;
  periodStart: string;
  periodEnd: string;
  summary: AnalyticsSummary;
  series: Array<Record<string, string | number | null>>;
  topVideos: Array<Record<string, string | number | null>>;
  trafficSources?: Array<Record<string, string | number | null>>;
  audienceGeography?: Array<Record<string, string | number | null>>;
  deviceTypes?: Array<Record<string, string | number | null>>;
  subscribedStatus?: Array<Record<string, string | number | null>>;
}

interface AnalyticsInsightsPayload {
  headline: string;
  observedSignals: string[];
  recommendedTests: string[];
  caveats: string[];
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function AnalyticsPage() {
  const { user, profile } = useAuth();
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
  const { pushToast } = useToast();

  const [preset, setPreset] = useState<'7d' | '28d' | '90d' | '365d' | 'custom'>('28d');
  const [startDate, setStartDate] = useState(() => isoDateDaysAgo(28));
  const [endDate, setEndDate] = useState(() => isoDateDaysAgo(1));
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [insights, setInsights] = useState<AnalyticsInsightsPayload | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);

  const selectPreset = (next: '7d' | '28d' | '90d' | '365d' | 'custom') => {
    setPreset(next);
    const daysMap: Record<string, number> = {
      '7d': 7,
      '28d': 28,
      '90d': 90,
      '365d': 365,
    };
    if (daysMap[next]) {
      setStartDate(isoDateDaysAgo(daysMap[next]));
      setEndDate(isoDateDaysAgo(1));
    }
  };

  const fetchAnalytics = useCallback(async () => {
    if (!user || !status?.connected) return;
    setLoading(true);
    setApiError(null);
    setInsights(null);
    try {
      const qs = new URLSearchParams({ startDate, endDate });
      const res = await authFetch(`/api/youtube/analytics?${qs.toString()}`);
      const json = (await res.json()) as ApiEnvelope<AnalyticsPayload>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to load YouTube Analytics v2.');
      }
      setData(json.data);

      if (channel) {
        await upsertAnalyticsSnapshot(user.uid, channel.id, {
          periodKey: `${startDate}_${endDate}`,
          periodStart: startDate,
          periodEnd: endDate,
          metrics: {
            timezone: json.data.timezone,
            summary: json.data.summary,
            series: json.data.series,
            topVideos: json.data.topVideos,
            trafficSources: json.data.trafficSources,
            audienceGeography: json.data.audienceGeography,
            deviceTypes: json.data.deviceTypes,
            subscribedStatus: json.data.subscribedStatus,
          },
          source: json.data.source,
        });
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to fetch analytics.');
    } finally {
      setLoading(false);
    }
  }, [user, status?.connected, channel, startDate, endDate]);

  useEffect(() => {
    if (status?.connected) {
      void fetchAnalytics();
    }
  }, [status?.connected, fetchAnalytics]);

  const handleGenerateInsights = async () => {
    if (!data) return;
    setLoadingInsights(true);
    try {
      const res = await authFetch('/api/analytics/insights', {
        method: 'POST',
        body: JSON.stringify({
          channelTitle: channel?.channelTitle || 'Your channel',
          periodLabel: `${data.periodStart} to ${data.periodEnd} (UTC)`,
          summary: data.summary,
          topVideos: data.topVideos.slice(0, 10),
          trafficSources: (data.trafficSources || []).slice(0, 10),
          language: profile?.preferredLanguage || 'English',
        }),
      });
      const json = (await res.json()) as ApiEnvelope<AnalyticsInsightsPayload>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to generate analytics commentary.');
      }
      setInsights(json.data);
    } catch (err) {
      pushToast({
        title: 'AI analysis failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setLoadingInsights(false);
    }
  };

  return (
    <AppShell
      title={status?.connected && channel ? `${channel.channelTitle} Analytics` : 'Channel Analytics'}
      subtitle="Authorized YouTube Analytics API v2 metrics in UTC — traffic sources, geography, devices, and evidence commentary."
      actions={
        status?.connected && (
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <button
                type="button"
                disabled={loadingInsights}
                onClick={() => void handleGenerateInsights()}
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{loadingInsights ? 'Analyzing...' : 'AI Evidence Commentary'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchAnalytics()}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[var(--accent-red)]' : ''}`} />
              <span>{loading ? 'Loading...' : 'Refresh metrics'}</span>
            </button>
          </div>
        )
      }
    >
      <div className="space-y-6">
        {!status?.connected && (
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
        )}

        {/* Date Range Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['7d', '28d', '90d', '365d', 'custom'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => selectPreset(p)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  preset === p
                    ? 'bg-[var(--accent-red)] text-white'
                    : 'border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {p === 'custom' ? 'Custom' : `Last ${p}`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Calendar className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            <input
              type="date"
              aria-label="Start date"
              value={startDate}
              onChange={(e) => {
                setPreset('custom');
                setStartDate(e.target.value);
              }}
              className="rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-1.5 font-mono text-xs text-[var(--ink)]"
            />
            <span className="text-[var(--ink-muted)]">to</span>
            <input
              type="date"
              aria-label="End date"
              value={endDate}
              onChange={(e) => {
                setPreset('custom');
                setEndDate(e.target.value);
              }}
              className="rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-1.5 font-mono text-xs text-[var(--ink)]"
            />
          </div>
        </div>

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
            <LineChart className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              Connect YouTube to view Analytics v2
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm font-light text-[var(--ink-muted)]">
              Develuv never simulates views or retention charts. Authorize your channel above to
              inspect real performance metrics.
            </p>
          </div>
        ) : loading && !data ? (
          <DeveluvLoader
            context="analytics"
            detail={`Querying YouTube Analytics API v2 (${startDate} to ${endDate})`}
          />
        ) : data ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
              <span>
                Source: <strong className="font-medium text-[var(--ink)]">{data.source}</strong> · Window:{' '}
                <strong className="font-medium text-[var(--ink)]">
                  {data.periodStart} → {data.periodEnd}
                </strong>{' '}
                ({data.timezone})
              </span>
              <span className="inline-flex items-center gap-1">
                <Info className="h-3.5 w-3.5" />
                <span>“Unavailable” indicates YouTube returned no metric row for this period.</span>
              </span>
            </div>

            {/* AI Evidence Commentary */}
            {loadingInsights && <DeveluvLoader context="ai" title="Evaluating analytics signals" />}
            {insights && (
              <section className="rounded-md border border-[var(--accent-red)]/35 bg-[var(--surface-card)] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[var(--accent-red)]" />
                    <h2 className="font-display text-base font-medium text-[var(--ink)]">
                      {insights.headline}
                    </h2>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    Develuv Estimate
                  </span>
                </div>

                <div className="grid gap-4 md:grid-cols-2 text-xs">
                  <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--status-good)]">
                      Observed Signals (From API v2)
                    </p>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[var(--ink-secondary)]">
                      {insights.observedSignals.map((sig) => (
                        <li key={sig}>{sig}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-red)]">
                      Recommended Experiments
                    </p>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[var(--ink-secondary)]">
                      {insights.recommendedTests.map((tst) => (
                        <li key={tst}>{tst}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {insights.caveats.length > 0 && (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Note: {insights.caveats.join(' · ')}
                  </p>
                )}
              </section>
            )}

            {/* Summary KPI Strip */}
            <div className="grid divide-y divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              {[
                {
                  label: 'Views',
                  value: formatCompactNumber(data.summary.views),
                  hint: 'Total channel views in period',
                },
                {
                  label: 'Watch Time (mins)',
                  value: formatCompactNumber(data.summary.estimatedMinutesWatched),
                  hint: 'Estimated minutes watched',
                },
                {
                  label: 'Avg View Duration',
                  value: formatSeconds(data.summary.averageViewDuration),
                  hint:
                    data.summary.averageViewPercentage !== null
                      ? `Mean retention: ${data.summary.averageViewPercentage.toFixed(1)}%`
                      : 'Mean playback duration',
                },
                {
                  label: 'Net Subscribers',
                  value:
                    data.summary.subscribersGained !== null && data.summary.subscribersLost !== null
                      ? formatCompactNumber(
                          data.summary.subscribersGained - data.summary.subscribersLost,
                        )
                      : 'Unavailable',
                  hint: 'Gained minus lost in period',
                },
              ].map((card) => (
                <div key={card.label} className="p-5">
                  <p className="text-xs text-[var(--ink-muted)]">{card.label}</p>
                  <p className="mt-2 font-mono text-2xl font-medium text-[var(--ink)] tabular-nums">
                    {card.value}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)]">{card.hint}</p>
                </div>
              ))}
            </div>

            {/* Time Series Chart */}
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Daily Views &amp; Watch Minutes
              </h2>
              {data.series.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--ink-muted)]">
                  YouTube Analytics returned zero daily rows for this date range.
                </p>
              ) : (
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.series}>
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
                        name="Views"
                        stroke="var(--accent-red)"
                        strokeWidth={2}
                        fill="var(--accent-red-subtle)"
                      />
                      <Area
                        type="monotone"
                        dataKey="estimatedMinutesWatched"
                        name="Watch Minutes"
                        stroke="var(--ink-muted)"
                        strokeWidth={1.5}
                        fillOpacity={0}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Traffic Sources & Geography */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
                <h2 className="font-display text-base font-medium text-[var(--ink)]">
                  Traffic Sources
                </h2>
                {!data.trafficSources || data.trafficSources.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--ink-muted)]">
                    No traffic source breakdown returned for this window.
                  </p>
                ) : (
                  <div className="mt-4 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        layout="vertical"
                        data={data.trafficSources.slice(0, 7).map((r) => ({
                          name: String(r['insightTrafficSourceType'] || 'OTHER').replace(/_/g, ' '),
                          views: Number(r['views'] ?? 0),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                        <XAxis type="number" stroke="var(--chart-axis)" tick={{ fontSize: 10 }} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={120}
                          stroke="var(--chart-axis)"
                          tick={{ fontSize: 10 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--chart-tooltip-bg)',
                            borderColor: 'var(--chart-tooltip-border)',
                            borderRadius: '6px',
                            fontSize: '12px',
                            color: 'var(--ink)',
                          }}
                        />
                        <Bar dataKey="views" name="Views" fill="var(--accent-red)" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-[var(--accent-red)]" />
                    <h2 className="font-display text-base font-medium text-[var(--ink)]">
                      Top Countries &amp; Devices
                    </h2>
                  </div>

                  {!data.audienceGeography || data.audienceGeography.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--ink-muted)]">
                      No country breakdown returned for this window.
                    </p>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {data.audienceGeography.slice(0, 6).map((geo, idx) => (
                        <div
                          key={idx}
                          className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5 text-xs"
                        >
                          <p className="font-mono font-medium text-[var(--ink)]">
                            {String(geo['country'] || '—')}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                            {formatCompactNumber(
                              typeof geo['views'] === 'number' ? geo['views'] : null,
                            )}{' '}
                            views
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(data.deviceTypes?.length || data.subscribedStatus?.length) ? (
                  <div className="grid gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
                    <div>
                      <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        <Monitor className="h-3 w-3" />
                        Device Types
                      </p>
                      <ul className="space-y-1 text-xs">
                        {(data.deviceTypes || []).slice(0, 4).map((d, i) => (
                          <li key={i} className="flex justify-between text-[var(--ink-secondary)]">
                            <span>{String(d['deviceType'] || '—')}</span>
                            <span className="font-mono tabular-nums">
                              {formatCompactNumber(typeof d['views'] === 'number' ? d['views'] : null)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        Viewer Subscription Status
                      </p>
                      <ul className="space-y-1 text-xs">
                        {(data.subscribedStatus || []).map((s, i) => (
                          <li key={i} className="flex justify-between text-[var(--ink-secondary)]">
                            <span>{String(s['subscribedStatus'] || '—')}</span>
                            <span className="font-mono tabular-nums">
                              {formatCompactNumber(typeof s['views'] === 'number' ? s['views'] : null)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Top Videos Table */}
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Top Videos in Period
              </h2>
              {data.topVideos.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--ink-muted)]">
                  No per-video analytics breakdown returned for this window.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                        <th className="py-2.5 pr-4">Video ID</th>
                        <th className="py-2.5 pr-4 text-right">Views</th>
                        <th className="py-2.5 pr-4 text-right">Watch Mins</th>
                        <th className="py-2.5 pr-4 text-right">Avg Duration</th>
                        <th className="py-2.5 text-right">Likes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {data.topVideos.map((row, idx) => (
                        <tr key={String(row['video'] ?? idx)}>
                          <td className="py-3 pr-4 font-mono text-[var(--ink)]">
                            {String(row['video'] ?? '—')}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--ink)]">
                            {formatCompactNumber(
                              typeof row['views'] === 'number' ? row['views'] : null,
                            )}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {formatCompactNumber(
                              typeof row['estimatedMinutesWatched'] === 'number'
                                ? row['estimatedMinutesWatched']
                                : null,
                            )}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {formatSeconds(
                              typeof row['averageViewDuration'] === 'number'
                                ? row['averageViewDuration']
                                : null,
                            )}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums text-[var(--ink-secondary)]">
                            {formatCompactNumber(
                              typeof row['likes'] === 'number' ? row['likes'] : null,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
