import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarPlus,
  CheckCircle2,
  Info,
  Lightbulb,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  createCalendarItem,
  createContentIdea,
  listAnalyticsSnapshots,
} from '../lib/firestoreRepo';
import type { AnalyticsSnapshot, ApiEnvelope } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

interface GrowthAdvicePayload {
  diagnosis: string;
  formatBalanceAdvice: string;
  cadenceEstimate: string;
  nextVideoConcepts: Array<{
    title: string;
    format: 'shorts' | 'long_form';
    angle: string;
    whyNow: string;
  }>;
  quickWins: string[];
  disclaimer: string;
}

export function GrowthAdvisorPage() {
  const { user, profile } = useAuth();
  const { channel, videos } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [goal, setGoal] = useState(
    'Grow returning viewers, sharpen title packaging, and balance Shorts + Long-form uploads',
  );
  const [latestSnapshot, setLatestSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [advice, setAdvice] = useState<GrowthAdvicePayload | null>(null);

  useEffect(() => {
    if (!user) return;
    void listAnalyticsSnapshots(user.uid, 1).then((snaps) => {
      if (snaps[0]) setLatestSnapshot(snaps[0]);
    });
  }, [user]);

  const handleGenerateAdvice = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await authFetch('/api/growth/advise', {
        method: 'POST',
        body: JSON.stringify({
          channelTitle: channel?.channelTitle || profile?.displayName || 'Creator Channel',
          subscriberCount: channel?.subscriberCount ?? null,
          videoCount: channel?.videoCount ?? videos.length,
          recentVideos: videos.slice(0, 20).map((v) => ({
            title: v.title,
            formatClassification: v.formatClassification,
            viewCount: v.viewCount,
            publishedAt: v.publishedAt,
          })),
          analyticsSummary: latestSnapshot?.metrics.summary,
          language: profile?.preferredLanguage || 'English',
          goal: goal.trim(),
        }),
      });
      const json = (await res.json()) as ApiEnvelope<GrowthAdvicePayload>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to generate growth advisory.');
      }
      setAdvice(json.data);
      pushToast({ title: 'Channel growth audit ready', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Growth advisor failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToIdeaVault = async (
    concept: GrowthAdvicePayload['nextVideoConcepts'][number],
  ) => {
    if (!user) return;
    await createContentIdea(user.uid, {
      title: concept.title,
      concept: `${concept.angle}\n\nWhy now: ${concept.whyNow}`,
      format: concept.format,
      hookIdea: concept.angle,
      targetKeyword: concept.title,
      tags: [],
      source: 'agent',
      status: 'shortlisted',
    });
    pushToast({ title: 'Saved concept to Idea Vault', tone: 'success' });
  };

  const handleScheduleConcept = async (
    concept: GrowthAdvicePayload['nextVideoConcepts'][number],
  ) => {
    if (!user) return;
    const targetDate = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    await createCalendarItem(user.uid, {
      title: concept.title,
      topic: concept.angle,
      format: concept.format,
      plannedDate: targetDate,
      plannedTime: '17:30',
      slotType: 'manual',
      remindersEnabled: true,
      status: 'idea',
      hookOpening: concept.angle,
      outlineBeats: [],
      prepChecklist: ['Confirm hook', 'Draft SEO packaging in SEO Studio'],
      notes: concept.whyNow,
    });
    pushToast({ title: 'Scheduled concept in Upload Scheduler', tone: 'success' });
  };

  return (
    <AppShell
      title="Channel Growth Advisor"
      subtitle="Strategic content diagnosis, Shorts vs. Long-form mix analysis, cadence estimates, and next-upload concepts grounded in your synced channel."
    >
      <div className="space-y-6">
        <form
          onSubmit={handleGenerateAdvice}
          className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>
              Grounding context:{' '}
              <strong className="text-[var(--ink)]">
                {channel ? `${channel.channelTitle} (${videos.length} synced videos)` : 'Ideation mode (connect channel for deeper grounding)'}
              </strong>
            </span>
            {latestSnapshot && (
              <span className="font-mono text-[11px]">
                Analytics snapshot: {latestSnapshot.periodStart} → {latestSnapshot.periodEnd}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="What growth goal should Develuv prioritize?"
              aria-label="Channel growth goal"
              className="flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent-red)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <TrendingUp className="h-4 w-4" />
              <span>{loading ? 'Analyzing Channel...' : 'Generate Growth Audit'}</span>
            </button>
          </div>
        </form>

        {loading ? (
          <DeveluvLoader context="ai" title="Evaluating channel growth opportunities" />
        ) : advice ? (
          <div className="space-y-6">
            <div className="grid gap-4 lg:grid-cols-3">
              <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Channel Diagnosis (Develuv Estimate)
                </p>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {advice.diagnosis}
                </p>
              </section>
              <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Format Mix (Shorts vs. Long-form)
                </p>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {advice.formatBalanceAdvice}
                </p>
              </section>
              <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Recommended Cadence
                </p>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {advice.cadenceEstimate}
                </p>
              </section>
            </div>

            {/* Quick Wins */}
            <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                High-Leverage Quick Wins
              </h2>
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {advice.quickWins.map((win) => (
                  <li
                    key={win}
                    className="flex items-start gap-2 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink-secondary)]"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-good)]" />
                    <span>{win}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Next Video Concepts */}
            <section className="space-y-3">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Recommended Next Video Concepts
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {advice.nextVideoConcepts.map((c, idx) => (
                  <article
                    key={idx}
                    className="flex flex-col justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3"
                  >
                    <div className="space-y-2">
                      <span className="inline-block rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--accent-red)]">
                        {c.format === 'shorts' ? 'Shorts' : 'Long-form'}
                      </span>
                      <h3 className="font-display text-sm font-medium text-[var(--ink)]">
                        {c.title}
                      </h3>
                      <p className="text-xs text-[var(--ink-secondary)]">{c.angle}</p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        <strong className="text-[var(--ink-secondary)]">Why now:</strong> {c.whyNow}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                      <button
                        type="button"
                        onClick={() => void handleSaveToIdeaVault(c)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                      >
                        <Lightbulb className="h-3 w-3" />
                        <span>Idea Vault</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleScheduleConcept(c)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                      >
                        <CalendarPlus className="h-3 w-3" />
                        <span>Schedule</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const qs = new URLSearchParams({
                            topic: c.title,
                            keyword: c.title,
                            format: c.format,
                            notes: c.angle,
                          });
                          navigate(`/seo-studio?${qs.toString()}`);
                        }}
                        className="ml-auto inline-flex items-center gap-1 rounded-md bg-[var(--accent-red)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>SEO Studio</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>{advice.disclaimer}</span>
            </p>
          </div>
        ) : (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
            <TrendingUp className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-base font-medium text-[var(--ink)]">
              Run a personalized channel growth audit
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--ink-muted)]">
              Develuv inspects your recent upload cadence, format balance, and latest analytics
              snapshot to recommend grounded next steps.
            </p>
          </div>
        )}
      </div>
    </AppShell>
  );
}
