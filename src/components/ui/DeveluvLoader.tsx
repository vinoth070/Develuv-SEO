import React from 'react';

export type DeveluvLoaderContext =
  | 'ai'
  | 'sync'
  | 'analytics'
  | 'seo'
  | 'comments'
  | 'thumbnail'
  | 'workspace';

const DEFAULT_LABELS: Record<DeveluvLoaderContext, { title: string; detail: string }> = {
  ai: {
    title: 'Develuv AI is reasoning',
    detail: 'Analyzing channel signals and grounding recommendations',
  },
  sync: {
    title: 'Synchronizing YouTube channel',
    detail: 'Indexing channel identity, uploads playlist, and recent stats',
  },
  analytics: {
    title: 'Fetching YouTube Analytics v2',
    detail: 'Loading views, watch time, retention, and audience breakdowns',
  },
  seo: {
    title: 'Crafting grounded SEO packaging',
    detail: 'Building title variations, keyword alignment, and checklist scoring',
  },
  comments: {
    title: 'Loading comment threads',
    detail: 'Reading viewer discussions from YouTube Data API v3',
  },
  thumbnail: {
    title: 'Inspecting visual legibility',
    detail: 'Evaluating focal contrast, framing, and mobile readability',
  },
  workspace: {
    title: 'Preparing workspace',
    detail: 'Verifying authenticated session and workspace state',
  },
};

export function DeveluvLoader({
  context = 'workspace',
  title,
  detail,
  compact = false,
  className = '',
}: {
  context?: DeveluvLoaderContext;
  title?: string;
  detail?: string;
  compact?: boolean;
  className?: string;
}) {
  const copy = DEFAULT_LABELS[context];
  const displayTitle = title || copy.title;
  const displayDetail = detail || copy.detail;

  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-2.5 text-xs text-[var(--ink-secondary)] ${className}`}
      >
        <span className="relative flex h-4 w-4 items-center justify-center" aria-hidden="true">
          <span className="dlv-pulse-ring absolute inset-0 rounded-full border border-[var(--accent-red)]/60" />
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-red)]" />
        </span>
        <span className="font-medium">{displayTitle}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 ${className}`}
    >
      <div className="flex items-center gap-4">
        <div
          aria-hidden="true"
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)]"
        >
          <span className="dlv-pulse-ring absolute inset-1 rounded border border-[var(--accent-red)]/45" />
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
            <path
              d="M6 6H10.8C14.2 6 16.5 8.5 16.5 12C16.5 15.5 14.2 18 10.8 18H6V6Z"
              stroke="currentColor"
              strokeWidth="1.6"
              className="text-[var(--ink)]"
            />
            <circle cx="18.5" cy="6.5" r="2" fill="var(--accent-red)" />
          </svg>
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-medium text-[var(--ink)]">{displayTitle}</p>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{displayDetail}</p>
          <div className="mt-3 h-1 w-full max-w-xs overflow-hidden rounded-full bg-[var(--surface-elevated)]">
            <div className="dlv-signal-bar h-full w-2/5 rounded-full bg-[var(--accent-red)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
