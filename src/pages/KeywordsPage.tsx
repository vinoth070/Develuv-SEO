import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Info, Lightbulb, Search, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  createContentIdea,
  createKeywordIdea,
  deleteKeywordIdea,
  listKeywordIdeas,
  updateKeywordIdeaStatus,
} from '../lib/firestoreRepo';
import type { ApiEnvelope, KeywordIdea, VideoFormatType } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { useToast } from '../components/ui/ToastProvider';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';

interface ResearchCluster {
  keyword: string;
  intent: 'search' | 'browse' | 'comparison' | 'problem_solving';
  rationale: string;
  estimateLabel: string;
  sampleTitleHook: string;
  formatFit: string;
}

export function KeywordsPage() {
  const { user, profile } = useAuth();
  const { videos } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [seedTopic, setSeedTopic] = useState('');
  const [niche, setNiche] = useState('');
  const [format, setFormat] = useState<VideoFormatType>(
    profile?.preferredFormat === 'shorts' ? 'shorts' : 'long_form',
  );
  const [language, setLanguage] = useState(profile?.preferredLanguage || 'English');
  const [researching, setResearching] = useState(false);
  const [clusters, setClusters] = useState<ResearchCluster[]>([]);
  const [disclaimer, setDisclaimer] = useState<string>('');

  const [savedIdeas, setSavedIdeas] = useState<KeywordIdea[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(true);

  const loadSaved = useCallback(async () => {
    if (!user) return;
    setLoadingSaved(true);
    try {
      const ideas = await listKeywordIdeas(user.uid, 60);
      setSavedIdeas(ideas);
    } finally {
      setLoadingSaved(false);
    }
  }, [user]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (seedTopic.trim().length < 2) return;
    setResearching(true);
    try {
      const res = await authFetch('/api/keywords/research', {
        method: 'POST',
        body: JSON.stringify({
          seedTopic: seedTopic.trim(),
          niche: niche.trim(),
          format,
          language: language.trim() || 'English',
          existingTitles: videos.map((v) => v.title).slice(0, 12),
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        clusters: ResearchCluster[];
        disclaimer: string;
      }>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to generate topic clusters.');
      }
      setClusters(json.data.clusters);
      setDisclaimer(json.data.disclaimer);
    } catch (err) {
      pushToast({
        title: 'Keyword research failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setResearching(false);
    }
  };

  const handleSaveCluster = async (cluster: ResearchCluster) => {
    if (!user) return;
    try {
      await createKeywordIdea(user.uid, {
        keyword: cluster.keyword,
        intent: cluster.intent,
        format,
        estimateLabel: cluster.estimateLabel,
        rationale: cluster.rationale,
        sampleTitleHook: cluster.sampleTitleHook,
        notes: '',
        status: 'saved',
      });
      await loadSaved();
      pushToast({ title: `Saved "${cluster.keyword}"`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to save keyword idea',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    }
  };

  const handleSendToIdeaVault = async (cluster: ResearchCluster) => {
    if (!user) return;
    try {
      await createContentIdea(user.uid, {
        title: cluster.sampleTitleHook || cluster.keyword,
        concept: cluster.rationale,
        format,
        hookIdea: cluster.sampleTitleHook,
        targetKeyword: cluster.keyword,
        tags: [cluster.intent],
        source: 'keywords',
        status: 'shortlisted',
      });
      pushToast({ title: 'Added concept to Idea Vault', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to send to Idea Vault',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    }
  };

  const handleStatusChange = async (id: string, nextStatus: KeywordIdea['status']) => {
    await updateKeywordIdeaStatus(id, nextStatus);
    setSavedIdeas((prev) => prev.map((k) => (k.id === id ? { ...k, status: nextStatus } : k)));
  };

  const handleDeleteIdea = async (id: string) => {
    await deleteKeywordIdea(id);
    setSavedIdeas((prev) => prev.filter((k) => k.id !== id));
    pushToast({ title: 'Keyword removed', tone: 'info' });
  };

  const openInStudio = (topicText: string, kw: string, fmt: VideoFormatType, notes?: string) => {
    const qs = new URLSearchParams({
      topic: topicText,
      keyword: kw,
      format: fmt,
      notes: notes || '',
    });
    navigate(`/seo-studio?${qs.toString()}`);
  };

  return (
    <AppShell
      title="Keyword & Topic Research"
      subtitle="Explore natural search phrases and viewer angles labeled honestly with Develuv estimates — never fabricated monthly volumes."
    >
      <div className="space-y-6">
        <form
          onSubmit={handleResearch}
          className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="kw-seed" className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">
                Seed topic or viewer question *
              </label>
              <input
                id="kw-seed"
                type="text"
                required
                value={seedTopic}
                onChange={(e) => setSeedTopic(e.target.value)}
                placeholder="e.g. desk lighting for coding setup"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="kw-niche" className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">
                Channel niche (optional)
              </label>
              <input
                id="kw-niche"
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="e.g. creator gear"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="kw-format" className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">
                Format
              </label>
              <select
                id="kw-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as VideoFormatType)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--ink)]"
              >
                <option value="long_form">Long-form</option>
                <option value="shorts">Shorts</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="kw-lang" className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">
                Language
              </label>
              <input
                id="kw-lang"
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>
                YouTube Data API does not provide exact search volumes; clusters use qualitative
                Develuv estimates.
              </span>
            </p>
            <button
              type="submit"
              disabled={researching || seedTopic.trim().length < 2}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              <span>{researching ? 'Exploring angles...' : 'Generate Keyword Clusters'}</span>
            </button>
          </div>
        </form>

        {researching && <DeveluvLoader context="ai" title="Researching search intent clusters" />}

        {clusters.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Suggested Angles ({clusters.length})
              </h2>
              {disclaimer && <p className="text-xs text-[var(--ink-muted)]">{disclaimer}</p>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {clusters.map((cluster) => (
                <article
                  key={`${cluster.keyword}_${cluster.intent}`}
                  className="flex flex-col justify-between space-y-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
                        {cluster.intent.replace('_', ' ')}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {cluster.estimateLabel}
                      </span>
                    </div>
                    <h3 className="mt-2.5 font-display text-base font-medium text-[var(--ink)]">
                      {cluster.keyword}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {cluster.rationale}
                    </p>
                    <p className="mt-2 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5 text-xs text-[var(--ink-secondary)]">
                      Hook idea: {cluster.sampleTitleHook}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <button
                      type="button"
                      onClick={() => void handleSaveCluster(cluster)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSendToIdeaVault(cluster)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>Idea Vault</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openInStudio(
                          cluster.sampleTitleHook || cluster.keyword,
                          cluster.keyword,
                          format,
                          cluster.rationale,
                        )
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--ink)] py-2 text-xs font-medium text-[var(--bg-primary)] hover:opacity-90"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>SEO Studio</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3.5">
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              Saved Keyword Bank ({savedIdeas.length})
            </h2>
          </div>

          {loadingSaved ? (
            <DeveluvLoader compact context="workspace" title="Loading saved keywords" />
          ) : savedIdeas.length === 0 ? (
            <p className="py-6 text-center text-sm font-light text-[var(--ink-muted)]">
              No saved keyword ideas yet. Research a seed topic above to save angles for upcoming
              uploads.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {savedIdeas.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-[var(--ink)]">{item.keyword}</p>
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                        {item.intent.replace('_', ' ')} · {item.format}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">{item.estimateLabel}</p>
                    {item.sampleTitleHook && (
                      <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                        {item.sampleTitleHook}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <select
                      aria-label={`Status for ${item.keyword}`}
                      value={item.status}
                      onChange={(e) =>
                        void handleStatusChange(item.id, e.target.value as KeywordIdea['status'])
                      }
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                    >
                      <option value="saved">Saved</option>
                      <option value="planned">Planned</option>
                      <option value="drafted">Drafted</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        openInStudio(
                          item.sampleTitleHook || item.keyword,
                          item.keyword,
                          item.format,
                          item.rationale,
                        )
                      }
                      className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
                    >
                      SEO Studio
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.keyword}`}
                      onClick={() => void handleDeleteIdea(item.id)}
                      className="rounded-md border border-[var(--accent-red)]/35 p-1.5 text-[var(--status-bad)] hover:bg-[var(--accent-red-subtle)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
