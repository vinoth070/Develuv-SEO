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
import { Info, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import { formatCompactNumber, formatExactNumber } from '../lib/formatters';
import type { ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';

interface SubscriberMonitorPayload {
  source: string;
  channelTitle: string;
  currentSubscriberCount: number | null;
  totalViews: number | null;
  periodStart: string;
  periodEnd: string;
  totalGained: number;
  totalLost: number;
  netChange: number;
  dailySeries: Array<{
    day: string;
    gained: number;
    lost: number;
    net: number;
    views: number;
  }>;
  privacyBoundaryNotice: string;
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function SubscriberGrowthPage() {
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

  const [preset, setPreset] = useState<'7d' | '28d' | '90d' | '365d'>('28d');
  const [data, setData] = useState<SubscriberMonitorPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadSubscribers = useCallback(async () => {
    if (!status?.connected) return;
    const daysMap = { '7d': 7, '28d': 28, '90d': 90, '365d': 365 };
    const startDate = isoDateDaysAgo(daysMap[preset]);
    const endDate = isoDateDaysAgo(1);
    setLoading(true);
    setApiError(null);
    try {
      const qs = new URLSearchParams({ startDate, endDate });
      const res = await authFetch(`/api/youtube/subscribers?${qs.toString()}`);
      const json = (await res.json()) as ApiEnvelope<SubscriberMonitorPayload>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to load subscriber growth data.');
      }
      setData(json.data);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to load subscriber metrics.');
    } finally {
      setLoading(false);
    }
  }, [status?.connected, preset]);

  useEffect(() => {
    if (status?.connected) {
      void loadSubscribers();
    }
  }, [status?.connected, loadSubscribers]);

  return (
    <AppShell
      title="Subscriber Growth Monitor"
      subtitle="Track live channel subscriber totals and daily gained vs. lost net velocity from YouTube Analytics API v2."
      actions={
        status?.connected ? (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSubscribers()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh Growth'}</span>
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

        {/* Date Window Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4">
          <div className="flex items-center gap-2">
            {(['7d', '28d', '90d', '365d'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`rounded-md px-3 py-1.5 font-mono text-xs uppercase transition-colors ${
                  preset === p
                    ? 'bg-[var(--accent-red)] text-white'
                    : 'border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          {data && (
            <span className="font-mono text-xs text-[var(--ink-muted)]">
              {data.periodStart} → {data.periodEnd}
            </span>
          )}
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
            <Users className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              Connect YouTube to monitor subscriber velocity
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--ink-muted)]">
              Authorize your channel to track real-time subscriber counts and daily net gained/lost
              trends.
            </p>
          </div>
        ) : loading && !data ? (
          <DeveluvLoader context="analytics" title="Loading subscriber velocity" />
        ) : data ? (
          <>
            {/* Privacy Boundary Notice */}
            <div className="flex items-start gap-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3 text-xs text-[var(--ink-muted)]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-good)]" />
              <span>{data.privacyBoundaryNotice}</span>
            </div>

            {/* KPI Strip */}
            <div className="grid divide-y divide-[var(--border-hairline)] rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
              <div className="p-5">
                <p className="text-xs text-[var(--ink-muted)]">Current Channel Subscribers</p>
                <p className="mt-2 font-mono text-2xl font-medium text-[var(--ink)] tabular-nums">
                  {formatExactNumber(data.currentSubscriberCount)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">{data.channelTitle}</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[var(--ink-muted)]">Subscribers Gained</p>
                <p className="mt-2 font-mono text-2xl font-medium text-[var(--status-good)] tabular-nums">
                  +{formatExactNumber(data.totalGained)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">In selected period</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[var(--ink-muted)]">Subscribers Lost</p>
                <p className="mt-2 font-mono text-2xl font-medium text-[var(--status-warn)] tabular-nums">
                  -{formatExactNumber(data.totalLost)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">Unsubscribes / closed accounts</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[var(--ink-muted)]">Net Change</p>
                <p
                  className={`mt-2 font-mono text-2xl font-medium tabular-nums ${
                    data.netChange >= 0 ? 'text-[var(--status-good)]' : 'text-[var(--status-bad)]'
                  }`}
                >
                  {data.netChange >= 0 ? '+' : ''}
                  {formatExactNumber(data.netChange)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                  Total views: {formatCompactNumber(data.totalViews)}
                </p>
              </div>
            </div>

            {/* Charts */}
            {data.dailySeries.length === 0 ? (
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 text-center text-xs text-[var(--ink-muted)]">
                YouTube Analytics returned zero daily subscriber rows for this date window.
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
                  <h2 className="font-display text-base font-medium text-[var(--ink)]">
                    Daily Gained vs. Lost Subscribers
                  </h2>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.dailySeries}>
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
                        <Bar dataKey="gained" name="Gained" fill="#22c55e" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="lost" name="Lost" fill="#e5484d" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
                  <h2 className="font-display text-base font-medium text-[var(--ink)]">
                    Daily Net Subscriber Velocity
                  </h2>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.dailySeries}>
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
                          dataKey="net"
                          name="Net Subs"
                          stroke="var(--accent-red)"
                          fill="var(--accent-red)"
                          fillOpacity={0.18}
                          strokeWidth={2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>
            )}

            <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>Source: {data.source}. Aggregate counts reflect official YouTube API reporting.</span>
            </p>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
