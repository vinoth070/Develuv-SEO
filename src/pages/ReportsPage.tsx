import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, HardDrive, Printer, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { appendAuditLog, createStorageItem, listSeoReports } from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import type { SeoReport } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { useToast } from '../components/ui/ToastProvider';

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

function buildMarkdownReport(report: SeoReport): string {
  const payload = report.reportPayload as Record<string, unknown>;
  const tags = Array.isArray(payload['tags']) ? (payload['tags'] as string[]).join(', ') : '';
  const hashtags = Array.isArray(payload['hashtags'])
    ? (payload['hashtags'] as string[]).join(' ')
    : '';
  return [
    `# ${report.reportTitle}`,
    '',
    `- **Checklist Score (Develuv Estimate):** ${report.checklistScore}/100`,
    `- **Period:** ${report.sourcePeriodStart || 'N/A'} to ${report.sourcePeriodEnd || 'N/A'}`,
    `- **Primary Keyword:** ${String(payload['primaryKeyword'] ?? '')}`,
    '',
    '## Executive Summary',
    report.summaryText,
    '',
    '## Recommended Title',
    String(payload['title'] ?? ''),
    '',
    '## Description',
    String(payload['description'] ?? ''),
    '',
    '## Tags & Hashtags',
    `- **Tags:** ${tags}`,
    `- **Hashtags:** ${hashtags}`,
  ].join('\n');
}

export function ReportsPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [reports, setReports] = useState<SeoReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SeoReport | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const list = await listSeoReports(user.uid, 60);
        if (active) setReports(list);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.reportTitle.toLowerCase().includes(q) ||
        r.summaryText.toLowerCase().includes(q),
    );
  }, [reports, search]);

  const handleExportJson = (report: SeoReport) => {
    const safeReport = {
      id: report.id,
      reportTitle: report.reportTitle,
      summaryText: report.summaryText,
      checklistScore: report.checklistScore,
      sourcePeriodStart: report.sourcePeriodStart,
      sourcePeriodEnd: report.sourcePeriodEnd,
      reportPayload: report.reportPayload,
    };
    triggerDownload(
      `${report.id}.json`,
      JSON.stringify(safeReport, null, 2),
      'application/json',
    );
  };

  const handleExportCsv = (report: SeoReport) => {
    const payload = report.reportPayload as Record<string, unknown>;
    const rows = [
      ['Field', 'Value'],
      ['Report Title', report.reportTitle],
      ['Checklist Score (Develuv estimate)', `${report.checklistScore}/100`],
      ['Period', `${report.sourcePeriodStart} to ${report.sourcePeriodEnd}`],
      ['Title', payload['title'] ?? ''],
      ['Primary Keyword', payload['primaryKeyword'] ?? ''],
      ['Description', payload['description'] ?? ''],
      [
        'Tags',
        Array.isArray(payload['tags']) ? (payload['tags'] as string[]).join(', ') : '',
      ],
      [
        'Hashtags',
        Array.isArray(payload['hashtags']) ? (payload['hashtags'] as string[]).join(' ') : '',
      ],
    ];
    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    triggerDownload(`${report.id}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportMarkdown = (report: SeoReport) => {
    const md = buildMarkdownReport(report);
    triggerDownload(`${report.id}.md`, md, 'text/markdown;charset=utf-8');
  };

  const handleSaveToStorage = async (report: SeoReport) => {
    if (!user) return;
    setArchivingId(report.id);
    try {
      const payloadText = JSON.stringify(
        {
          id: report.id,
          reportTitle: report.reportTitle,
          summaryText: report.summaryText,
          checklistScore: report.checklistScore,
          reportPayload: report.reportPayload,
        },
        null,
        2,
      );
      await createStorageItem(user.uid, {
        name: `${report.reportTitle}.json`,
        category: 'report_export',
        mimeType: 'application/json',
        sizeBytes: new Blob([payloadText]).size,
        linkedVideoId: report.videoDocId,
        summary: `Archived SEO report (${report.checklistScore}/100 Develuv est.).`,
        payloadText,
      });
      await appendAuditLog(user.uid, {
        actionType: 'storage_export',
        channelDocId: report.channelDocId,
        videoDocId: report.videoDocId,
        youtubeVideoId: '',
        draftId: report.draftId,
        summary: `Saved report "${report.reportTitle}" to Workspace Storage Manager.`,
        changedFields: ['storageItems'],
        previousValues: {},
        newValues: { reportId: report.id },
        operationStatus: 'success',
      });
      pushToast({ title: 'Report archived to Storage Manager', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Unable to archive report',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setArchivingId(null);
    }
  };

  return (
    <AppShell
      title="Saved SEO Reports"
      subtitle="Inspect saved packaging briefs, archive snapshots to Storage, and export JSON, CSV, Markdown, or printable PDF."
      actions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60 print:hidden"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print / PDF</span>
        </button>
      }
    >
      <div className="space-y-5">
        <div className="relative rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 print:hidden">
          <Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved reports..."
            aria-label="Search saved reports"
            className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] py-2 pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
        </div>

        {loading ? (
          <DeveluvLoader context="workspace" />
        ) : filtered.length === 0 ? (
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-display text-lg font-medium text-[var(--ink)]">
              No saved reports yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm font-light text-[var(--ink-muted)]">
              Open SEO Studio and click “Save Report” on any draft to archive an exportable brief.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {filtered.map((rep) => (
              <article
                key={rep.id}
                className="flex flex-col justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {formatDateShort(rep.createdAt)}
                    </span>
                    <span className="font-mono text-xs font-medium text-[var(--status-good)] tabular-nums">
                      {rep.checklistScore}/100 (Develuv est.)
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-base font-medium text-[var(--ink)]">
                    {rep.reportTitle}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                    {rep.summaryText}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3.5 print:hidden">
                  <button
                    type="button"
                    onClick={() => setSelected(rep)}
                    className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                  >
                    View detail
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportJson(rep)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                  >
                    <Download className="h-3 w-3" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCsv(rep)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                  >
                    <Download className="h-3 w-3" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportMarkdown(rep)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                  >
                    <Download className="h-3 w-3" />
                    <span>MD</span>
                  </button>
                  <button
                    type="button"
                    disabled={archivingId === rep.id}
                    onClick={() => void handleSaveToStorage(rep)}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent-red)] hover:text-[var(--ink)] disabled:opacity-50"
                  >
                    <HardDrive className="h-3 w-3" />
                    <span>{archivingId === rep.id ? 'Saving...' : 'To Storage'}</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Report Detail Modal */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="SEO Report Details"
          onClick={() => setSelected(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  SAVED REPORT · {selected.checklistScore}/100 DEVELUV ESTIMATE
                </p>
                <h2 className="mt-1 font-display text-xl font-medium text-[var(--ink)]">
                  {selected.reportTitle}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close report"
                onClick={() => setSelected(null)}
                className="rounded-full p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 font-mono text-xs text-[var(--ink-secondary)]">
              {JSON.stringify(selected.reportPayload, null, 2)}
            </pre>

            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => handleExportMarkdown(selected)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)]"
              >
                Export Markdown
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv(selected)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)]"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => handleExportJson(selected)}
                className="rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
              >
                Export JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
