import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../ui/BrandMark';

interface MarketingHeaderProps {
  menuOpen: boolean;
  onToggleMenu: () => void;
  audioActive: boolean;
  onToggleAudio: () => void;
  onJumpToSection: (targetProgress: number) => void;
  isAuthenticated: boolean;
  activeScene: number;
}

const NAV_DESTINATIONS = [
  { label: 'Overview', target: 0.02, sceneIdx: 0 },
  { label: 'Capabilities', target: 0.34, sceneIdx: 1 },
  { label: 'Workspace', target: 0.72, sceneIdx: 3 },
];

export function MarketingHeader({
  menuOpen,
  onToggleMenu,
  audioActive,
  onToggleAudio,
  onJumpToSection,
  isAuthenticated,
  activeScene,
}: MarketingHeaderProps) {
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggleMenu();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, onToggleMenu]);

  return (
    <>
      {/* Fixed Header Frame (z-50 when menu open so circular button stays accessible above overlay) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-50 flex items-center justify-between px-6 py-6 sm:px-10 sm:py-7">
        <Link to="/" className="pointer-events-auto focus:outline-none">
          <BrandMark variant="compact" size="md" surface="dark" />
        </Link>

        {/* 1px Gradient Hairline spanning header frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute top-1/2 -translate-y-1/2 h-px"
          style={{
            left: 'calc(var(--lp-rem, 12px) * 14)',
            right: 'calc(var(--lp-rem, 12px) * 6.4)',
            background:
              'linear-gradient(90deg, rgba(229,72,77,0.42) 0%, rgba(238,239,242,0.22) 28%, rgba(238,239,242,0.06) 100%)',
          }}
        />

        {/* Circular #eeeff2 Menu / Close Button (centered geometric bars) */}
        <button
          type="button"
          onClick={onToggleMenu}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          className="pointer-events-auto relative flex h-11 w-11 items-center justify-center rounded-full bg-[#eeeff2] text-[#1f1d1f] shadow-md transition-transform duration-300 hover:scale-105 focus:outline-none"
        >
          <span className="sr-only">Menu</span>
          <span className="relative flex h-4 w-4 items-center justify-center">
            <span
              className={`absolute block h-[1.5px] w-4 bg-[#1f1d1f] transition-transform duration-300 ${
                menuOpen ? 'rotate-45 translate-y-0' : '-translate-y-[3.5px]'
              }`}
            />
            <span
              className={`absolute block h-[1.5px] w-4 bg-[#1f1d1f] transition-transform duration-300 ${
                menuOpen ? '-rotate-45 translate-y-0' : 'translate-y-[3.5px]'
              }`}
            />
          </span>
        </button>
      </header>

      {/* Fixed Vertical Left Navigation */}
      <nav
        aria-label="Showcase sections"
        className="pointer-events-auto fixed left-6 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-5 sm:left-10 md:flex"
      >
        {NAV_DESTINATIONS.map((item, idx) => {
          const isActive =
            idx === 0
              ? activeScene === 0
              : idx === 1
                ? activeScene === 1 || activeScene === 2
                : activeScene === 3;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onJumpToSection(item.target)}
              className={`group flex items-center gap-3 text-left text-[11px] font-light uppercase tracking-[0.22em] transition-colors ${
                isActive ? 'text-[#eeeff2]' : 'text-[#9a9ba7] hover:text-[#d3d5db]'
              }`}
            >
              <span
                className={`h-px transition-all duration-300 ${
                  isActive ? 'w-6 bg-[#e5484d]' : 'w-2.5 bg-[#5d585b] group-hover:w-4 group-hover:bg-[#9a9ba7]'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}

        <Link
          to={isAuthenticated ? '/dashboard' : '/login'}
          className="mt-2 inline-flex items-center gap-2 border-t border-[#eeeff2]/15 pt-4 text-[11px] font-normal uppercase tracking-[0.22em] text-[#d3d5db] transition-colors hover:text-[#e5484d]"
        >
          <span>{isAuthenticated ? 'Open Workspace' : 'Sign in'}</span>
          <span aria-hidden="true">→</span>
        </Link>
      </nav>

      {/* Fullscreen Blurred Navigation Overlay Panel (z-40) */}
      <div
        onClick={() => menuOpen && onToggleMenu()}
        className={`fixed inset-0 z-40 flex flex-col justify-between px-8 py-24 sm:px-20 transition-all duration-500 ${
          menuOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
        style={{
          backgroundColor: 'rgba(14, 13, 15, 0.72)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-10"
        >
          <p className="text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            Develuv SEO Navigation
          </p>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-5">
              {NAV_DESTINATIONS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    onToggleMenu();
                    onJumpToSection(item.target);
                  }}
                  className="text-left text-3xl font-light tracking-tight text-[#d3d5db] transition-colors hover:text-[#eeeff2] sm:text-5xl"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col justify-end gap-4 border-t border-[#eeeff2]/15 pt-6 md:border-l md:border-t-0 md:pl-12 md:pt-0">
              <p className="text-xs font-light uppercase tracking-[0.22em] text-[#9a9ba7]">
                Creator SaaS Workspace
              </p>
              <div className="flex flex-col gap-3 text-lg font-light text-[#eeeff2]">
                <Link
                  to={isAuthenticated ? '/dashboard' : '/login'}
                  onClick={onToggleMenu}
                  className="inline-flex items-center gap-2 text-[#eeeff2] transition-colors hover:text-[#e5484d]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#e5484d]" aria-hidden="true" />
                  <span>{isAuthenticated ? 'Open Workspace Dashboard →' : 'Sign in with Google →'}</span>
                </Link>
                <Link
                  to={isAuthenticated ? '/seo-studio' : '/login'}
                  onClick={onToggleMenu}
                  className="text-[#d3d5db] transition-colors hover:text-[#eeeff2]"
                >
                  AI SEO Studio
                </Link>
                <Link
                  to={isAuthenticated ? '/agent' : '/login'}
                  onClick={onToggleMenu}
                  className="text-[#d3d5db] transition-colors hover:text-[#eeeff2]"
                >
                  Develuv AI Agent
                </Link>
                <Link
                  to={isAuthenticated ? '/channel' : '/login'}
                  onClick={onToggleMenu}
                  className="text-[#d3d5db] transition-colors hover:text-[#eeeff2]"
                >
                  Connect YouTube Channel
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 border-t border-[#eeeff2]/15 pt-6 text-xs font-light text-[#9a9ba7]">
          <span>Real YouTube Data API v3 · YouTube Analytics API v2 · Gemini AI</span>
          <span>Explicit creator approval before any YouTube write</span>
        </div>
      </div>

      {/* Bottom-Right Circular Sound Equalizer Button */}
      <button
        type="button"
        onClick={onToggleAudio}
        aria-label={audioActive ? 'Mute ambient wind audio' : 'Enable ambient wind audio'}
        title={audioActive ? 'Mute sound' : 'Sound on'}
        className="pointer-events-auto fixed bottom-6 right-6 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-[#eeeff2]/30 bg-[#1f1d1f]/60 text-[#eeeff2] backdrop-blur-md transition-colors hover:border-[#eeeff2]/70 sm:bottom-8 sm:right-10"
      >
        <div className="flex h-3.5 items-end gap-[2.5px]" aria-hidden="true">
          <span
            className={`w-[1.5px] origin-bottom bg-[#eeeff2] ${
              audioActive ? 'h-3.5 lp-eq-bar-1' : 'h-1.5 opacity-50'
            }`}
          />
          <span
            className={`w-[1.5px] origin-bottom bg-[#eeeff2] ${
              audioActive ? 'h-3.5 lp-eq-bar-2' : 'h-2.5 opacity-50'
            }`}
          />
          <span
            className={`w-[1.5px] origin-bottom bg-[#eeeff2] ${
              audioActive ? 'h-3.5 lp-eq-bar-3' : 'h-1 opacity-50'
            }`}
          />
          <span
            className={`w-[1.5px] origin-bottom bg-[#eeeff2] ${
              audioActive ? 'h-3.5 lp-eq-bar-4' : 'h-2 opacity-50'
            }`}
          />
        </div>
      </button>
    </>
  );
}
