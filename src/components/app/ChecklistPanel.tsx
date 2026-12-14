import React from 'react';
import { AlertCircle, CheckCircle2, Info, MinusCircle } from 'lucide-react';
import type { ChecklistItem } from '../../types/develuv';

export function ChecklistPanel({
  score,
  label = 'Develuv estimate (heuristic readiness checklist)',
  items,
}: {
  score: number;
  label?: string;
  items: ChecklistItem[];
}) {
  const scoreColor =
    score >= 80
      ? 'text-[var(--status-good)]'
      : score >= 55
        ? 'text-[var(--status-warn)]'
        : 'text-[var(--status-bad)]';

  return (
    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
            {label}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>Deterministic editorial check — not an official YouTube ranking score.</span>
          </p>
        </div>
        <div className="text-right">
          <span className={`font-mono text-3xl font-medium tabular-nums ${scoreColor}`}>
            {score}
          </span>
          <span className="font-mono text-sm text-[var(--ink-muted)]"> / 100</span>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {item.status === 'good' && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-good)]" />
                )}
                {item.status === 'improve' && (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]" />
                )}
                {item.status === 'missing' && (
                  <MinusCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-bad)]" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--ink)]">{item.criterion}</p>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{item.reason}</p>
                  {item.status !== 'good' && (
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Suggestion: {item.suggestion}
                    </p>
                  )}
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                {item.earned}/{item.weight}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
