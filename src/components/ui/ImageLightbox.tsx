import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function ImageLightbox({
  open,
  src,
  alt,
  caption,
  onClose,
}: {
  open: boolean;
  src: string;
  alt: string;
  caption?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Image preview'}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[88vh] max-w-3xl flex-col items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-4 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image preview"
          className="absolute -right-3 -top-3 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--ink)] shadow-lg transition-colors hover:border-[var(--accent-red)] hover:text-[var(--accent-red)]"
        >
          <X className="h-4 w-4" />
        </button>

        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          className="max-h-[72vh] w-auto max-w-full rounded object-contain"
        />
        {caption && (
          <p className="mt-3 text-center text-xs text-[var(--ink-muted)]">{caption}</p>
        )}
      </div>
    </div>
  );
}
