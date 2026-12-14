import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Layers,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  appendAuditLog,
  createCalendarItem,
  createCalendarItemsBatch,
  deleteCalendarItem,
  listCalendarItems,
  updateCalendarItem,
} from '../lib/firestoreRepo';
import type { ApiEnvelope, ContentCalendarItem, VideoFormatType } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

type CalendarViewMode = 'list' | 'week' | 'month';

interface GeneratedBatchSlot {
  plannedDate: string;
  plannedTime: string;
  slotType: 'experimental' | 'data_backed';
  title: string;
  topic: string;
  format: VideoFormatType;
  hookOpening: string;
}

const SLOT_BADGE: Record<
  NonNullable<ContentCalendarItem['slotType']>,
  { label: string; cls: string }
> = {
  manual: {
    label: 'Manual',
    cls: 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)]',
  },
  experimental: {
    label: 'Experimental',
    cls: 'border-amber-500/35 bg-amber-500/10 text-[var(--status-warn)]',
  },
  data_backed: {
    label: 'Data-backed',
    cls: 'border-emerald-500/35 bg-emerald-500/10 text-[var(--status-good)]',
  },
};

export function CalendarPage() {
  const { user, profile } = useAuth();
  const { videos, channel, pushWorkspaceNotification } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState<ContentCalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('list');
  const [cursorDate, setCursorDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Single upload form
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [format, setFormat] = useState<VideoFormatType>(
    profile?.preferredFormat === 'shorts' ? 'shorts' : 'long_form',
  );
  const [plannedDate, setPlannedDate] = useState(() =>
    new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10),
  );
  const [plannedTime, setPlannedTime] = useState('17:30');
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [notes, setNotes] = useState('');
  const [hookOpening, setHookOpening] = useState('');
  const [outlineBeats, setOutlineBeats] = useState<string[]>([]);
  const [prepChecklist, setPrepChecklist] = useState<string[]>([
    'Finalize title + thumbnail pairing',
    'Draft description in SEO Studio',
  ]);
  const [generatingOutline, setGeneratingOutline] = useState(false);
  const [creating, setCreating] = useState(false);

  // Batch schedule generator (1-20 videos/day)
  const [showBatchPanel, setShowBatchPanel] = useState(false);
  const [batchStartDate, setBatchStartDate] = useState(() =>
    new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
  );
  const [batchDays, setBatchDays] = useState(7);
  const [batchPerDay, setBatchPerDay] = useState(2);
  const [batchFormatMix, setBatchFormatMix] = useState<'shorts' | 'long_form' | 'mixed'>('mixed');
  const [batchTimeStrategy, setBatchTimeStrategy] = useState<'experimental' | 'data_backed'>(
    'experimental',
  );
  const [batchFocusNiche, setBatchFocusNiche] = useState('');
  const [generatingBatch, setGeneratingBatch] = useState(false);
  const [batchPreview, setBatchPreview] = useState<GeneratedBatchSlot[]>([]);
  const [batchTimeNote, setBatchTimeNote] = useState('');
  const [savingBatch, setSavingBatch] = useState(false);

  const loadCalendar = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await listCalendarItems(user.uid, 200);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const handleGenerateOutline = async () => {
    const seed = topic.trim() || title.trim();
    if (seed.length < 3) {
      pushToast({ title: 'Enter a topic or working title first', tone: 'error' });
      return;
    }
    setGeneratingOutline(true);
    try {
      const res = await authFetch('/api/calendar/plan', {
        method: 'POST',
        body: JSON.stringify({
          topic: seed,
          format,
          goal: notes.trim(),
          language: profile?.preferredLanguage || 'English',
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        hookOpening: string;
        outlineBeats: string[];
        prepChecklist: string[];
      }>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to generate hook & outline.');
      }
      setHookOpening(json.data.hookOpening);
      setOutlineBeats(json.data.outlineBeats);
      if (json.data.prepChecklist.length > 0) {
        setPrepChecklist(json.data.prepChecklist);
      }
      pushToast({ title: 'Generated opening hook & outline beats', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Outline generation failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setGeneratingOutline(false);
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setCreating(true);
    try {
      await createCalendarItem(user.uid, {
        title: title.trim(),
        topic: (topic || title).trim(),
        format,
        plannedDate,
        plannedTime,
        slotType: 'manual',
        remindersEnabled,
        status: 'idea',
        hookOpening: hookOpening.trim(),
        outlineBeats,
        prepChecklist,
        notes: notes.trim(),
      });
      await appendAuditLog(user.uid, {
        actionType: 'schedule_updated',
        channelDocId: channel?.id || '',
        videoDocId: '',
        youtubeVideoId: '',
        draftId: '',
        summary: `Scheduled "${title.trim()}" for ${plannedDate} at ${plannedTime}.`,
        changedFields: ['plannedDate', 'plannedTime', 'format'],
        previousValues: {},
        newValues: { plannedDate, plannedTime, format },
        operationStatus: 'success',
      });
      setTitle('');
      setTopic('');
      setNotes('');
      setHookOpening('');
      setOutlineBeats([]);
      await loadCalendar();
      pushToast({ title: 'Added upload slot to scheduler', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Unable to save upload slot',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleGenerateBatchSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (batchFocusNiche.trim().length < 2) {
      pushToast({ title: 'Enter a niche or series focus first', tone: 'error' });
      return;
    }
    setGeneratingBatch(true);
    try {
      const res = await authFetch('/api/planner/generate-schedule', {
        method: 'POST',
        body: JSON.stringify({
          startDate: batchStartDate,
          days: batchDays,
          videosPerDay: batchPerDay,
          formatMix: batchFormatMix,
          timeStrategy: batchTimeStrategy,
          focusNiche: batchFocusNiche.trim(),
          language: profile?.preferredLanguage || 'English',
          existingTitles: videos.slice(0, 10).map((v) => v.title),
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        slots: GeneratedBatchSlot[];
        timeConfidenceNote: string;
        totalCount: number;
      }>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to generate batch schedule.');
      }
      setBatchPreview(json.data.slots);
      setBatchTimeNote(json.data.timeConfidenceNote);
      pushToast({
        title: `Generated ${json.data.totalCount} schedule slots`,
        description: `${batchPerDay}/day across ${batchDays} day(s). Review and save below.`,
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Batch scheduler failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setGeneratingBatch(false);
    }
  };

  const handleCommitBatchSchedule = async () => {
    if (!user || batchPreview.length === 0) return;
    setSavingBatch(true);
    try {
      const savedCount = await createCalendarItemsBatch(
        user.uid,
        batchPreview.map((slot) => ({
          title: slot.title,
          topic: slot.topic,
          format: slot.format,
          plannedDate: slot.plannedDate,
          plannedTime: slot.plannedTime,
          slotType: slot.slotType,
          remindersEnabled: true,
          status: 'idea',
          hookOpening: slot.hookOpening,
          outlineBeats: [],
          prepChecklist: ['Finalize title & thumbnail', 'Verify metadata in SEO Studio'],
          notes: batchTimeNote,
        })),
      );

      await appendAuditLog(user.uid, {
        actionType: 'schedule_updated',
        channelDocId: channel?.id || '',
        videoDocId: '',
        youtubeVideoId: '',
        draftId: '',
        summary: `Batch scheduled ${savedCount} upload slots (${batchPerDay}/day x ${batchDays}d).`,
        changedFields: ['batchSchedule'],
        previousValues: {},
        newValues: { savedCount, batchPerDay, batchDays, batchFormatMix },
        operationStatus: 'success',
      });
      await pushWorkspaceNotification({
        title: 'Batch upload schedule saved',
        message: `Added ${savedCount} planned slots starting ${batchStartDate}.`,
        category: 'scheduler',
        severity: 'success',
        actionUrl: '/calendar',
      });

      setBatchPreview([]);
      setShowBatchPanel(false);
      await loadCalendar();
      pushToast({ title: `Saved ${savedCount} slots to Upload Scheduler`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to save batch schedule',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSavingBatch(false);
    }
  };

  const handleStatusUpdate = async (id: string, next: ContentCalendarItem['status']) => {
    await updateCalendarItem(id, { status: next });
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status: next } : it)));
  };

  const handleReminderToggle = async (item: ContentCalendarItem) => {
    const next = !item.remindersEnabled;
    await updateCalendarItem(item.id, { remindersEnabled: next });
    setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, remindersEnabled: next } : it)));
  };

  const handleLinkVideoId = async (item: ContentCalendarItem, youtubeVideoId: string) => {
    await updateCalendarItem(item.id, { uploadedYoutubeVideoId: youtubeVideoId.trim() });
    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id ? { ...it, uploadedYoutubeVideoId: youtubeVideoId.trim() } : it,
      ),
    );
  };

  const handleDelete = async (id: string) => {
    await deleteCalendarItem(id);
    setItems((prev) => prev.filter((it) => it.id !== id));
    pushToast({ title: 'Removed schedule slot', tone: 'info' });
  };

  // Week grid days starting from cursorDate's Sunday
  const weekDays = useMemo(() => {
    const base = new Date(`${cursorDate}T00:00:00Z`);
    const dayOfWeek = base.getUTCDay();
    const start = new Date(base.getTime() - dayOfWeek * 86_400_000);
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(start.getTime() + i * 86_400_000);
      return dt.toISOString().slice(0, 10);
    });
  }, [cursorDate]);

  // Month grid cells
  const monthGrid = useMemo(() => {
    const base = new Date(`${cursorDate.slice(0, 7)}-01T00:00:00Z`);
    const year = base.getUTCFullYear();
    const month = base.getUTCMonth();
    const firstWeekday = base.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d });
    }
    return {
      label: base.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      cells,
    };
  }, [cursorDate]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, ContentCalendarItem[]>();
    for (const item of items) {
      const key = item.plannedDate;
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    return map;
  }, [items]);

  const shiftPeriod = (dir: -1 | 1) => {
    const dt = new Date(`${cursorDate}T00:00:00Z`);
    if (viewMode === 'week') {
      dt.setUTCDate(dt.getUTCDate() + dir * 7);
    } else {
      dt.setUTCMonth(dt.getUTCMonth() + dir);
    }
    setCursorDate(dt.toISOString().slice(0, 10));
  };

  return (
    <AppShell
      title="Content Planner & Upload Scheduler"
      subtitle="Plan single uploads or batch-schedule 1–20 videos per day across List, Week, and Month timelines with optional reminders."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBatchPanel((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium transition-colors ${
              showBatchPanel
                ? 'border-[var(--accent-red)] bg-[var(--accent-red)] text-white'
                : 'border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--ink)] hover:border-[var(--accent-red)]/60'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Batch Scheduler (1–20/day)</span>
          </button>

          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5 text-xs">
            {(['list', 'week', 'month'] as CalendarViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded px-2.5 py-1 capitalize transition-colors ${
                  viewMode === mode
                    ? 'bg-[var(--accent-red)] text-white'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3 text-xs text-[var(--ink-muted)]">
          <Info className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
          <span>
            Planning cards live in your private Develuv workspace and never auto-upload or change
            YouTube publish privacy without your direct action in YouTube Studio.
          </span>
        </div>

        {/* Batch 1-20 Videos/Day Scheduler Drawer */}
        {showBatchPanel && (
          <section className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--surface-card)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div>
                <h2 className="font-display text-base font-medium text-[var(--ink)]">
                  Batch Upload Schedule Generator (1–20 Videos/Day)
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Generate multi-day Shorts, Long-form, or Mixed release schedules with staggered
                  daily publish windows.
                </p>
              </div>
              <span className="font-mono text-xs text-[var(--ink-secondary)] tabular-nums">
                {batchDays * batchPerDay} total slots
              </span>
            </div>

            <form onSubmit={handleGenerateBatchSchedule} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                  Series / Niche Focus *
                </label>
                <input
                  type="text"
                  required
                  value={batchFocusNiche}
                  onChange={(e) => setBatchFocusNiche(e.target.value)}
                  placeholder="e.g. AI productivity workflows & camera tips"
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">Start Date</label>
                <input
                  type="date"
                  value={batchStartDate}
                  onChange={(e) => setBatchStartDate(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-2 font-mono text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">Days (1–31)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={batchDays}
                  onChange={(e) => setBatchDays(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-2 font-mono text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                  Videos / Day (1–20)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={batchPerDay}
                  onChange={(e) =>
                    setBatchPerDay(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                  }
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-2 font-mono text-xs text-[var(--ink)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">Mix</label>
                  <select
                    value={batchFormatMix}
                    onChange={(e) =>
                      setBatchFormatMix(e.target.value as 'shorts' | 'long_form' | 'mixed')
                    }
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2 py-2 text-xs text-[var(--ink)]"
                  >
                    <option value="mixed">Mixed</option>
                    <option value="shorts">Shorts</option>
                    <option value="long_form">Long</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--ink-muted)]">Timing</label>
                  <select
                    value={batchTimeStrategy}
                    onChange={(e) =>
                      setBatchTimeStrategy(e.target.value as 'experimental' | 'data_backed')
                    }
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2 py-2 text-xs text-[var(--ink)]"
                  >
                    <option value="experimental">Experimental</option>
                    <option value="data_backed">Data-backed</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[var(--ink-muted)]">
                  Experimental timing tests evenly spaced windows; Data-backed aligns with broad
                  creator release anchors (Develuv estimate).
                </span>
                <button
                  type="submit"
                  disabled={generatingBatch || batchFocusNiche.trim().length < 2}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{generatingBatch ? 'Generating Slots...' : 'Preview Batch Schedule'}</span>
                </button>
              </div>
            </form>

            {generatingBatch && <DeveluvLoader context="ai" />}

            {batchPreview.length > 0 && !generatingBatch && (
              <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-[var(--ink)]">
                      Previewing {batchPreview.length} generated schedule slots
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">{batchTimeNote}</p>
                  </div>
                  <button
                    type="button"
                    disabled={savingBatch}
                    onClick={() => void handleCommitBatchSchedule()}
                    className="rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
                  >
                    {savingBatch ? 'Saving to Firestore...' : `Save All ${batchPreview.length} Slots`}
                  </button>
                </div>

                <div className="max-h-72 overflow-y-auto rounded-md border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                  {batchPreview.slice(0, 60).map((slot, idx) => (
                    <div
                      key={`${slot.plannedDate}_${slot.plannedTime}_${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-elevated)] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums shrink-0">
                          {slot.plannedDate} {slot.plannedTime}
                        </span>
                        <span className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--ink-secondary)]">
                          {slot.format === 'shorts' ? 'Short' : 'Long'}
                        </span>
                        <span className="truncate font-medium text-[var(--ink)]">{slot.title}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {slot.slotType}
                      </span>
                    </div>
                  ))}
                  {batchPreview.length > 60 && (
                    <p className="bg-[var(--surface-elevated)] px-3 py-2 text-center text-[11px] text-[var(--ink-muted)]">
                      +{batchPreview.length - 60} additional slots ready to save...
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Single Slot Composer */}
          <form
            onSubmit={handleCreateItem}
            className="lg:col-span-4 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              Add Single Upload Slot
            </h2>

            <div>
              <label
                htmlFor="cal-title"
                className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Working title *
              </label>
              <input
                id="cal-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. 5 Editing Cuts That Keep Viewers Past Minute 3"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cal-date"
                  className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Target date
                </label>
                <input
                  id="cal-date"
                  type="date"
                  value={plannedDate}
                  onChange={(e) => setPlannedDate(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 font-mono text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label
                  htmlFor="cal-time"
                  className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Target time
                </label>
                <input
                  id="cal-time"
                  type="time"
                  value={plannedTime}
                  onChange={(e) => setPlannedTime(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 font-mono text-xs text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cal-format"
                  className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Format
                </label>
                <select
                  id="cal-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as VideoFormatType)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                >
                  <option value="long_form">Long-form</option>
                  <option value="shorts">Shorts</option>
                </select>
              </div>
              <div className="flex items-end pb-1.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={remindersEnabled}
                    onChange={(e) => setRemindersEnabled(e.target.checked)}
                    className="accent-[var(--accent-red)]"
                  />
                  <span>Prep reminder</span>
                </label>
              </div>
            </div>

            <div>
              <label
                htmlFor="cal-topic"
                className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Core keyword / angle
              </label>
              <input
                id="cal-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. video retention editing"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div>
              <label
                htmlFor="cal-notes"
                className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Goal / production notes
              </label>
              <textarea
                id="cal-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key talking points, props, or examples..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <button
              type="button"
              disabled={generatingOutline}
              onClick={() => void handleGenerateOutline()}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-red)]" />
              <span>{generatingOutline ? 'Generating Outline...' : 'Generate Hook & Outline'}</span>
            </button>

            {hookOpening && (
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  Opening Hook
                </p>
                <p className="text-[var(--ink)]">{hookOpening}</p>
                {outlineBeats.length > 0 && (
                  <>
                    <p className="pt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      Outline Beats
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-[var(--ink-secondary)]">
                      {outlineBeats.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={creating || !title.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{creating ? 'Saving...' : 'Schedule Upload Slot'}</span>
            </button>
          </form>

          {/* Right: List / Week / Month Pipeline */}
          <section className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Upload Pipeline ({items.length})
              </h2>

              {viewMode !== 'list' && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    aria-label="Previous period"
                    onClick={() => shiftPeriod(-1)}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono text-xs text-[var(--ink)] min-w-32 text-center">
                    {viewMode === 'week'
                      ? `${weekDays[0]} → ${weekDays[6]}`
                      : monthGrid.label}
                  </span>
                  <button
                    type="button"
                    aria-label="Next period"
                    onClick={() => shiftPeriod(1)}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <DeveluvLoader context="workspace" />
            ) : items.length === 0 ? (
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
                <CalendarDays className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
                <p className="mt-3 text-sm text-[var(--ink)]">No scheduled upload slots yet</p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Add a single upload card on the left or run the Batch Scheduler (1–20/day).
                </p>
              </div>
            ) : viewMode === 'week' ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {weekDays.map((day) => {
                  const dayItems = itemsByDate.get(day) || [];
                  return (
                    <div
                      key={day}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1.5">
                        <span className="font-mono text-[11px] font-medium text-[var(--ink)]">
                          {day}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                          {dayItems.length}
                        </span>
                      </div>
                      {dayItems.length === 0 ? (
                        <p className="py-4 text-center text-[11px] text-[var(--ink-muted)]">Open day</p>
                      ) : (
                        <div className="space-y-2">
                          {dayItems.map((it) => (
                            <div
                              key={it.id}
                              className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                                  {it.plannedTime || '17:00'}
                                </span>
                                <span className="font-mono text-[10px] uppercase text-[var(--accent-red)]">
                                  {it.format === 'shorts' ? 'Short' : 'Long'}
                                </span>
                              </div>
                              <p className="line-clamp-2 font-medium text-[var(--ink)]">{it.title}</p>
                              <p className="text-[10px] uppercase text-[var(--ink-muted)]">
                                {it.status}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : viewMode === 'month' ? (
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3">
                <div className="grid grid-cols-7 gap-1.5 pb-2 text-center font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d}>{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {monthGrid.cells.map((cell, idx) => {
                    if (!cell.dateStr) {
                      return (
                        <div
                          key={`empty_${idx}`}
                          className="min-h-20 rounded border border-transparent bg-[var(--surface-elevated)]/30"
                        />
                      );
                    }
                    const dayItems = itemsByDate.get(cell.dateStr) || [];
                    return (
                      <div
                        key={cell.dateStr}
                        className="min-h-20 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-1.5"
                      >
                        <p className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                          {cell.dayNum}
                        </p>
                        <div className="mt-1 space-y-1">
                          {dayItems.slice(0, 3).map((it) => (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => setViewMode('list')}
                              title={`${it.plannedTime || ''} ${it.title}`}
                              className="block w-full truncate rounded bg-[var(--surface-card)] px-1 py-0.5 text-left text-[10px] text-[var(--ink)] hover:border-[var(--accent-red)]"
                            >
                              {it.plannedTime ? `${it.plannedTime} ` : ''}
                              {it.title}
                            </button>
                          ))}
                          {dayItems.length > 3 && (
                            <p className="text-[10px] font-mono text-[var(--accent-red)]">
                              +{dayItems.length - 3} more
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item) => {
                  const badge = SLOT_BADGE[item.slotType || 'manual'];
                  return (
                    <article
                      key={item.id}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                              <Clock className="h-3 w-3" />
                              {item.plannedDate} {item.plannedTime || '17:00'}
                            </span>
                            <span className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--ink-secondary)]">
                              {item.format === 'shorts' ? 'Shorts' : 'Long-form'}
                            </span>
                            <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </div>
                          <h3 className="mt-1.5 font-display text-base font-medium text-[var(--ink)]">
                            {item.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReminderToggle(item)}
                            title={item.remindersEnabled ? 'Reminder active' : 'Reminder paused'}
                            className={`rounded-md border p-1.5 transition-colors ${
                              item.remindersEnabled
                                ? 'border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] text-[var(--accent-red)]'
                                : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-muted)]'
                            }`}
                          >
                            <Bell className="h-3.5 w-3.5" />
                          </button>

                          <select
                            aria-label={`Stage for ${item.title}`}
                            value={item.status}
                            onChange={(e) =>
                              void handleStatusUpdate(
                                item.id,
                                e.target.value as ContentCalendarItem['status'],
                              )
                            }
                            className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                          >
                            <option value="idea">Idea</option>
                            <option value="scripting">Scripting</option>
                            <option value="filming">Filming</option>
                            <option value="editing">Editing</option>
                            <option value="ready">Ready</option>
                            <option value="published">Published</option>
                          </select>

                          <button
                            type="button"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => void handleDelete(item.id)}
                            className="rounded-md border border-rose-500/30 p-1.5 text-[var(--status-bad)] hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {item.hookOpening && (
                        <p className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink-secondary)]">
                          <strong className="font-medium text-[var(--ink)]">Hook:</strong>{' '}
                          {item.hookOpening}
                        </p>
                      )}

                      {item.outlineBeats.length > 0 && (
                        <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--ink-muted)]">
                          {item.outlineBeats.map((b) => (
                            <li key={b}>{b}</li>
                          ))}
                        </ul>
                      )}

                      {item.status === 'published' && (
                        <div className="flex flex-wrap items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3 py-2 text-xs">
                          <span className="text-[var(--ink-muted)]">Published YouTube Video ID:</span>
                          <input
                            type="text"
                            defaultValue={item.uploadedYoutubeVideoId || ''}
                            onBlur={(e) => void handleLinkVideoId(item, e.target.value)}
                            placeholder="e.g. dQw4w9WgXcQ"
                            className="rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-2 py-1 font-mono text-xs text-[var(--ink)]"
                          />
                        </div>
                      )}

                      <div className="flex justify-end border-t border-[var(--border-hairline)] pt-3">
                        <button
                          type="button"
                          onClick={() => {
                            const qs = new URLSearchParams({
                              topic: item.title,
                              keyword: item.topic,
                              format: item.format,
                              notes: item.hookOpening || item.notes || '',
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
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
