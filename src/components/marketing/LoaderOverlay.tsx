import React from 'react';

interface LoaderOverlayProps {
  progress: number;
  visible: boolean;
  onEnableAudioAndDismiss: () => void;
  onSkip: () => void;
}

const CIRCUMFERENCE = 2 * Math.PI * 48; // ~301.59

export function LoaderOverlay({
  progress,
  visible,
  onEnableAudioAndDismiss,
  onSkip,
}: LoaderOverlayProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const dashOffset = CIRCUMFERENCE * (1 - clamped / 100);

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onEnableAudioAndDismiss}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center transition-opacity duration-700 ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 45%, rgba(229,72,77,0.08) 0%, #29272b 26%, #0e0d0f 80%)',
      }}
    >
      <div className="relative flex flex-col items-center">
        <div
          className="relative flex items-center justify-center"
          style={{ width: 'calc(var(--lp-rem, 12px) * 9)', height: 'calc(var(--lp-rem, 12px) * 9)' }}
        >
          <svg viewBox="0 0 108 108" className="h-full w-full -rotate-90">
            <defs>
              <linearGradient id="loaderProgressRedSilver" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#eeeff2" />
                <stop offset="75%" stopColor="#eeeff2" />
                <stop offset="100%" stopColor="#e5484d" />
              </linearGradient>
            </defs>
            <circle
              cx="54"
              cy="54"
              r="48"
              fill="none"
              stroke="rgba(238,239,242,0.14)"
              strokeWidth="1.2"
            />
            <circle
              cx="54"
              cy="54"
              r="48"
              fill="none"
              stroke="url(#loaderProgressRedSilver)"
              strokeWidth="1.6"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 180ms linear' }}
            />
          </svg>
          <span className="absolute font-mono text-sm font-light tabular-nums tracking-[0.2em] text-[#eeeff2]">
            {clamped}%
          </span>
        </div>

        <p className="mt-8 inline-flex items-center gap-2 font-mono text-[11px] font-light uppercase tracking-[0.26em] text-[#9a9ba7]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" aria-hidden="true" />
          <span>Develuv SEO — Preparing Signal Scene</span>
        </p>
      </div>

      <div className="absolute bottom-10 flex flex-col items-center gap-3 px-4 text-center">
        <p className="text-xs font-light tracking-[0.14em] text-[#d3d5db]">
          Click anywhere to enable audio
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSkip();
          }}
          className="border border-[#eeeff2]/25 px-4 py-1.5 text-[10px] font-light uppercase tracking-[0.22em] text-[#9a9ba7] transition-colors hover:border-[#eeeff2]/60 hover:text-[#eeeff2]"
        >
          Skip intro
        </button>
      </div>
    </div>
  );
}
