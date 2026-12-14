import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, HardDrive, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createStorageItem,
  deleteStorageItem,
  listStorageItems,
} from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import type { StorageItem } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

const STORAGE_QUOTA_BYTES = 10 * 1024 * 1024; // 10 MB workspace JSON/text quota

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StoragePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [items, setItems] = useState<StorageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'all' | StorageItem['category']>('all');
  const [previewItem, setPreviewItem] = useState<StorageItem | null>(null);

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<StorageItem['category']>('seo_pack');
  const [newSummary, setNewSummary] = useState('');
  const [newPayload, setNewPayload] = useState('');
  const [saving, setSaving] = useState(false);

  const loadStorage = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await listStorageItems(user.uid, 80);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage]);

  const totalUsedBytes = useMemo(
    () => items.reduce((acc, item) => acc + (item.sizeBytes || 0), 0),
    [items],
  );
  const quotaPct = Math.min(100, Math.round((totalUsedBytes / STORAGE_QUOTA_BYTES) * 100));

  const filtered = useMemo(() => {
    if (categoryFilter === 'all') return items;
    return items.filter((i) => i.category === categoryFilter);
  }, [items, categoryFilter]);

  const handleSaveCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newName.trim() || !newPayload.trim()) return;
    setSaving(true);
    try {
      const bytes = new Blob([newPayload]).size;
      await createStorageItem(user.uid, {
        name: newName.trim(),
        category: newCategory,
        mimeType: newPayload.trim().startsWith('{') ? 'application/json' : 'text/plain',
        sizeBytes: bytes,
        summary: newSummary.trim() || 'Saved workspace asset',
        payloadText: newPayload,
      });
      setNewName('');
      setNewSummary('');
      setNewPayload('');
      await loadStorage();
      pushToast({ title: 'Saved asset to Storage Manager', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Unable to save asset',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = (item: StorageItem) => {
    const blob = new Blob([item.payloadText], { type: item.mimeType || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name || `${item.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    await deleteStorageItem(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (previewItem?.id === id) setPreviewItem(null);
    pushToast({ title: 'Deleted storage item', tone: 'info' });
  };

  return (
    <AppShell
      title="Storage Manager"
      subtitle="Inspect, download, and clean up archived SEO packs, report exports, and workspace metadata backups."
    >
      <div className="space-y-6">
        {/* Quota Summary Bar */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--ink)]">
              Workspace Archive Usage ({items.length} file{items.length === 1 ? '' : 's'})
            </span>
            <span className="font-mono text-[var(--ink-secondary)] tabular-nums">
              {formatBytes(totalUsedBytes)} / {formatBytes(STORAGE_QUOTA_BYTES)} ({quotaPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
            <div
              className="h-full rounded-full bg-[var(--accent-red)] transition-all"
              style={{ width: `${Math.max(2, quotaPct)}%` }}
            />
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Save Snippet / Backup */}
          <form
            onSubmit={handleSaveCustomItem}
            className="lg:col-span-4 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              Archive New Pack or Note
            </h2>
            <div>
              <label htmlFor="st-name" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Filename *
              </label>
              <input
                id="st-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. launch-week-seo-pack.txt"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
              />
            </div>
            <div>
              <label htmlFor="st-cat" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Category
              </label>
              <select
                id="st-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as StorageItem['category'])}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
              >
                <option value="seo_pack">SEO Pack</option>
                <option value="report_export">Report Export</option>
                <option value="metadata_backup">Metadata Backup</option>
                <option value="thumbnail">Thumbnail Brief</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-sum" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Short summary
              </label>
              <input
                id="st-sum"
                type="text"
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Tags + pinned description template"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
              />
            </div>
            <div>
              <label htmlFor="st-body" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                Content (Text or JSON) *
              </label>
              <textarea
                id="st-body"
                rows={4}
                required
                value={newPayload}
                onChange={(e) => setNewPayload(e.target.value)}
                placeholder="Paste description template, JSON backup, or script notes..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 font-mono text-xs text-[var(--ink)]"
              />
            </div>
            <button
              type="submit"
              disabled={saving || !newName.trim() || !newPayload.trim()}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save to Storage'}</span>
            </button>
          </form>

          {/* Stored Items List */}
          <section className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Stored Assets ({filtered.length})
              </h2>
              <select
                aria-label="Filter storage category"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'all' | StorageItem['category'])
                }
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-1.5 text-xs text-[var(--ink)]"
              >
                <option value="all">All categories</option>
                <option value="seo_pack">SEO Packs</option>
                <option value="report_export">Report Exports</option>
                <option value="metadata_backup">Metadata Backups</option>
                <option value="thumbnail">Thumbnail Briefs</option>
              </select>
            </div>

            {loading ? (
              <DeveluvLoader context="workspace" />
            ) : filtered.length === 0 ? (
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
                <HardDrive className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
                <p className="mt-3 text-sm text-[var(--ink)]">No stored items yet</p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Archive reports from Reports, export workspace backups from Settings, or save
                  reusable packs here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filtered.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-xs font-medium text-[var(--ink)]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{item.summary}</p>
                      <p className="mt-1 font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                        {item.category.replace('_', ' ')} · {formatBytes(item.sizeBytes)} ·{' '}
                        {formatDateShort(item.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs text-[var(--ink)] hover:border-[var(--accent-red)]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        aria-label={`Download ${item.name}`}
                        className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-1.5 text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        aria-label={`Delete ${item.name}`}
                        className="rounded border border-rose-500/30 p-1.5 text-[var(--status-bad)] hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Payload Preview Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Storage item preview"
          onClick={() => setPreviewItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-[var(--border-hairline)] pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                  {previewItem.category} · {formatBytes(previewItem.sizeBytes)}
                </p>
                <h2 className="mt-1 font-mono text-sm font-medium text-[var(--ink)]">
                  {previewItem.name}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewItem(null)}
                className="rounded-full p-1 text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 font-mono text-xs text-[var(--ink-secondary)]">
              {previewItem.payloadText}
            </pre>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => handleDownload(previewItem)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download File</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
