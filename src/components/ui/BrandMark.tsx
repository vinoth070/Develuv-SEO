import React from 'react';

export type BrandMarkVariant = 'horizontal' | 'standalone' | 'compact' | 'sidebar';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: BrandMarkVariant;
  surface?: 'auto' | 'dark';
  className?: string;
}

export function BrandMark({
  size = 'md',
  variant = 'horizontal',
  surface = 'auto',
  className = '',
}: BrandMarkProps) {
  const iconSize =
    size === 'sm'
      ? 'h-7 w-7'
      : size === 'lg'
        ? 'h-10 w-10'
        : variant === 'compact'
          ? 'h-8 w-8'
          : 'h-9 w-9';

  const titleSize =
    size === 'sm' ? 'text-[11px]' : variant === 'sidebar' ? 'text-[11.5px]' : 'text-xs';

  const forceDark = surface === 'dark';
  const titleColor = forceDark ? 'text-[#EEEFF2]' : 'text-[var(--ink)]';
  const subColor = forceDark ? 'text-[#9A9BA7]' : 'text-[var(--ink-muted)]';

  const iconSvg = (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${iconSize} shrink-0`}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="7"
        fill="#191719"
        stroke="rgba(211, 213, 219, 0.28)"
        strokeWidth="1.35"
      />
      <path
        d="M11 10.5H16.2C20.6 10.5 23.6 13.4 23.6 18C23.6 22.6 20.6 25.5 16.2 25.5H11V10.5Z"
        stroke="#EEEFF2"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M14.5 14.4L20.1 18L14.5 21.6V14.4Z" fill="#EEEFF2" />
      <path
        d="M22.4 13.6L27.5 8.5"
        stroke="#E5484D"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="27.8" cy="8.2" r="2.3" fill="#E5484D" />
    </svg>
  );

  if (variant === 'standalone') {
    return (
      <span className={`inline-flex items-center justify-center select-none ${className}`}>
        {iconSvg}
      </span>
    );
  }

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      {iconSvg}
      <div className="flex flex-col leading-none">
        <span
          className={`${titleSize} font-display font-medium uppercase tracking-[0.24em] ${titleColor}`}
        >
          DEVELUV
        </span>
        <span
          className={`mt-1 inline-flex items-center gap-1.5 text-[10px] font-light uppercase tracking-[0.34em] ${subColor}`}
        >
          <span>SEO</span>
          {variant !== 'compact' && (
            <span className="h-1 w-1 rounded-full bg-[#E5484D]" aria-hidden="true" />
          )}
        </span>
      </div>
    </div>
  );
}
