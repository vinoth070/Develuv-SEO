import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Lightbulb, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createCalendarItem,
  createContentIdea,
  deleteContentIdea,
  listContentIdeas,
  updateContentIdea,
} from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import type { ContentIdea, VideoFormatType } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

export function IdeasVaultPage() {
  const { user, profile } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [ideas, setIdeas] = useState<ContentIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | ContentIdea['status']>('all');

  const [title, setTitle] = useState('');
  const [concept, setConcept] = useState('');
  const [hookIdea, setHookIdea] = useState('');
  const [targetKeyword, setTargetKeyword] = useState('');
  const [format, setFormat] = useState<VideoFormatType>(
    profile?.preferredFormat === 'shorts' ? 'shorts' : 'long_form',
  );
  const [saving, setSaving] = useState(false);

  const loadIdeas = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await listContentIdeas(user.uid, 80);
      setIdeas(list);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadIdeas();
  }, [loadIdeas]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return ideas;
    return ideas.filter((i) => i.status === statusFilter);
  }, [ideas, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);
    try {
      await createContentIdea(user.uid, {
        title: title.trim(),
        concept: concept.trim(),
        format,
        hookIdea: hookIdea.trim(),
        targetKeyword: targetKeyword.trim(),
        tags: targetKeyword
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 10),
        source: 'manual',
        status: 'inbox',
      });
      setTitle('');
      setConcept('');
      setHookIdea('');
      setTargetKeyword('');
      await loadIdeas();
      pushToast({ title: 'Saved to Idea Vault', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Unable to save idea',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: ContentIdea['status']) => {
    await updateContentIdea(id, { status });
    setIdeas((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
  };

  const handleSendToScheduler = async (idea: ContentIdea) => {
    if (!user) return;
    const plannedDate = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    await createCalendarItem(user.uid, {
      title: idea.title,
      topic: idea.targetKeyword || idea.title,
      format: idea.format,
      plannedDate,
      plannedTime: '17:30',
      slotType: 'manual',
      remindersEnabled: true,
      status: 'idea',
      hookOpening: idea.hookIdea,
      outlineBeats: [],
      prepChecklist: ['Draft full metadata in SEO Studio'],
      notes: idea.concept,
    });
    await updateContentIdea(idea.id, { status: 'scheduled' });
    setIdeas((prev) => prev.map((it) => (it.id === idea.id ? { ...it, status: 'scheduled' } : it)));
    pushToast({ title: 'Scheduled to Upload Scheduler', tone: 'success' });
  };

  const handleDelete = async (id: string) => {
    await deleteContentIdea(id);
    setIdeas((prev) => prev.filter((it) => it.id !== id));
    pushToast({ title: 'Removed idea', tone: 'info' });
  };

  return (
    <AppShell
      title="Content Idea Vault"
      subtitle="Capture raw hooks, shortlist winning concepts from Keywords, Trending Radar, or Develuv AI, and promote them into your Upload Scheduler."
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-4 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4 h-fit"
        >
          <h2 className="font-display text-base font-medium text-[var(--ink)]">Capture New Idea</h2>
          <div>
            <label htmlFor="iv-title" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
              Working title / angle *
            </label>
            <input
              id="iv-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Why My Studio Audio Sounds Clean Without Foam"
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="iv-format" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Format
              </label>
              <select
                id="iv-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as VideoFormatType)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
              >
                <option value="long_form">Long-form</option>
                <option value="shorts">Shorts</option>
              </select>
            </div>
            <div>
              <label htmlFor="iv-kw" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Target keyword
              </label>
              <input
                id="iv-kw"
                type="text"
                value={targetKeyword}
                onChange={(e) => setTargetKeyword(e.target.value)}
                placeholder="home studio audio"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="iv-hook" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
              Opening hook idea
            </label>
            <input
              id="iv-hook"
              type="text"
              value={hookIdea}
              onChange={(e) => setHookIdea(e.target.value)}
              placeholder="First 5-second visual or statement..."
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2 text-xs text-[var(--ink)]"
            />
          </div>

          <div>
            <label htmlFor="iv-concept" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
              Concept notes
            </label>
            <textarea
              id="iv-concept"
              rows={3}
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Key points, B-roll ideas, or thumbnail pairing..."
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2 text-xs text-[var(--ink)]"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Idea'}</span>
          </button>
        </form>

        <section className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              Idea Backlog ({filtered.length})
            </h2>
            <div className="inline-flex flex-wrap rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5 text-xs">
              {(['all', 'inbox', 'shortlisted', 'scheduled', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded px-2.5 py-1 capitalize ${
                    statusFilter === st
                      ? 'bg-[var(--accent-red)] text-white'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <DeveluvLoader context="workspace" />
          ) : filtered.length === 0 ? (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
              <Lightbulb className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
              <p className="mt-3 text-sm text-[var(--ink)]">No ideas in this stage yet</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Add concepts manually on the left or promote angles from Keywords, Trending Radar,
                and Growth Advisor.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((idea) => (
                <article
                  key={idea.id}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                        <span className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[var(--accent-red)]">
                          {idea.format === 'shorts' ? 'Shorts' : 'Long-form'}
                        </span>
                        <span>Source: {idea.source}</span>
                        <span>· {formatDateShort(idea.createdAt)}</span>
                      </div>
                      <h3 className="mt-1.5 font-display text-base font-medium text-[var(--ink)]">
                        {idea.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Stage for ${idea.title}`}
                        value={idea.status}
                        onChange={(e) =>
                          void handleStatusChange(idea.id, e.target.value as ContentIdea['status'])
                        }
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                      >
                        <option value="inbox">Inbox</option>
                        <option value="shortlisted">Shortlisted</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="archived">Archived</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Delete ${idea.title}`}
                        onClick={() => void handleDelete(idea.id)}
                        className="rounded-md border border-rose-500/30 p-1.5 text-[var(--status-bad)] hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {idea.hookIdea && (
                    <p className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5 text-xs text-[var(--ink-secondary)]">
                      <strong className="text-[var(--ink)]">Hook:</strong> {idea.hookIdea}
                    </p>
                  )}

                  {idea.concept && (
                    <p className="whitespace-pre-wrap text-xs text-[var(--ink-muted)]">
                      {idea.concept}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <button
                      type="button"
                      onClick={() => void handleSendToScheduler(idea)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>Send to Scheduler</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const qs = new URLSearchParams({
                          topic: idea.title,
                          keyword: idea.targetKeyword || idea.title,
                          format: idea.format,
                          notes: idea.hookIdea || idea.concept,
                        });
                        navigate(`/seo-studio?${qs.toString()}`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Open in SEO Studio</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
