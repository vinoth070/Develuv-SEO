import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { useAuth } from '../contexts/AuthContext';
import { AmbientWindAudio } from '../components/marketing/AmbientAudioToggle';
import { LoaderOverlay } from '../components/marketing/LoaderOverlay';
import { MarketingHeader } from '../components/marketing/MarketingHeader';
import { loadReferenceAssets } from '../components/three/referenceAssets';
import { ReferenceSceneEngine, type ScrollFrameState } from '../components/three/sceneEngine';
import { BrandMark } from '../components/ui/BrandMark';

gsap.registerPlugin(ScrollTrigger, CustomEase);

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function windowAlpha(f: number, start: number, peakIn: number, peakOut: number, end: number): number {
  if (f <= start || f >= end) return 0;
  if (f < peakIn) return clamp01((f - start) / Math.max(0.0001, peakIn - start));
  if (f <= peakOut) return 1;
  return 1 - clamp01((f - peakOut) / Math.max(0.0001, end - peakOut));
}

interface TimelineSnapshot {
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  t12: number;
  t23: number;
  t34: number;
  activeScene: number;
  globalProgress: number;
}

export function MarketingPage() {
  const { user, signIn, signingIn, authError } = useAuth();
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const magnifierRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const engineRef = useRef<ReferenceSceneEngine | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const audioRef = useRef<AmbientWindAudio | null>(null);
  const frameRef = useRef<ScrollFrameState>({
    s1: 0,
    s2: 0,
    s3: 0,
    s4: 0,
    t12: 0,
    t23: 0,
    t34: 0,
    activeScene: 0,
    introOffsetZ: 3,
    magnifierUv: { x: 0.5, y: 0.5, radius: 0.14 },
  });

  const [loadProgress, setLoadProgress] = useState(0);
  const [loaderVisible, setLoaderVisible] = useState(true);
  const [introLocked, setIntroLocked] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [audioActive, setAudioActive] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const [snap, setSnap] = useState<TimelineSnapshot>({
    s1: 0,
    s2: 0,
    s3: 0,
    s4: 0,
    t12: 0,
    t23: 0,
    t34: 0,
    activeScene: 0,
    globalProgress: 0,
  });

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  // Compute exact timeline progress from total document scroll ratio [0..1]
  // Section heights: S1=300vh, S2=700vh, S3=600vh, S4=1000vh => total 2600vh
  // Boundaries at ratios: 3/26 (~0.115), 10/26 (~0.385), 16/26 (~0.615)
  const computeTimelineFromRatio = useCallback((rawRatio: number): TimelineSnapshot => {
    const r = clamp01(rawRatio);
    const b1 = 3 / 26;
    const b2 = 10 / 26;
    const b3 = 16 / 26;
    const tw = 0.055; // transition blend half-width

    const s1 = clamp01(r / b1);
    const s2 = clamp01((r - b1) / (b2 - b1));
    const s3 = clamp01((r - b2) / (b3 - b2));
    const s4 = clamp01((r - b3) / (1 - b3));

    const t12 = clamp01((r - (b1 - tw)) / (tw * 2));
    const t23 = clamp01((r - (b2 - tw)) / (tw * 2));
    const t34 = clamp01((r - (b3 - tw)) / (tw * 2));

    let activeScene = 0;
    if (r >= b3) activeScene = 3;
    else if (r >= b2) activeScene = 2;
    else if (r >= b1) activeScene = 1;

    return { s1, s2, s3, s4, t12, t23, t34, activeScene, globalProgress: r };
  }, []);

  const dismissLoaderAndUnlock = useCallback((withAudio: boolean) => {
    setLoaderVisible(false);
    setIntroLocked(false);
    if (withAudio && audioRef.current && !audioRef.current.getPlaying()) {
      audioRef.current.start();
      setAudioActive(true);
    }
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (!audioRef.current) return;
    const next = audioRef.current.toggle();
    setAudioActive(next);
  }, []);

  const handleJumpToSection = useCallback((targetRatio: number) => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const y = targetRatio * maxScroll;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(y, { duration: 2.5 });
    } else {
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    if (user) {
      navigate('/dashboard');
      return;
    }
    const signedInUser = await signIn();
    if (signedInUser) {
      navigate('/dashboard');
    }
  }, [user, signIn, navigate]);

  // Initialize CustomEase, Lenis, WebGL Engine & Intro Push
  useEffect(() => {
    audioRef.current = new AmbientWindAudio();

    try {
      CustomEase.create('customInOut', 'M0,0 C0.32,0.94 0.6,1 1,1');
    } catch {
      // already registered
    }

    if (reducedMotion) {
      setWebglFallback(true);
      setLoaderVisible(false);
      setIntroLocked(false);
      return () => {
        audioRef.current?.dispose();
      };
    }

    let cancelled = false;
    let rafId = 0;

    // Fallback watchdog so loader never traps users if CDN assets hang
    const watchdog = window.setTimeout(() => {
      if (!cancelled) {
        setLoadProgress(100);
        setLoaderVisible(false);
        setIntroLocked(false);
      }
    }, 8000);

    const lenis = new Lenis({
      duration: 2.2,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.15,
    });
    lenisRef.current = lenis;
    lenis.stop();

    const introObj = { z: 3 };

    const init = async () => {
      try {
        const assets = await loadReferenceAssets((pct) => {
          if (!cancelled) setLoadProgress(pct);
        });
        if (cancelled) return;
        window.clearTimeout(watchdog);

        const canvas = canvasRef.current;
        if (!canvas) {
          setWebglFallback(true);
          setLoaderVisible(false);
          setIntroLocked(false);
          lenis.start();
          return;
        }

        const engine = new ReferenceSceneEngine(canvas, assets);
        engineRef.current = engine;

        setLoadProgress(100);
        window.setTimeout(() => {
          if (cancelled) return;
          setLoaderVisible(false);
          gsap.to(introObj, {
            z: 0,
            duration: 3.0,
            ease: 'customInOut',
            onUpdate: () => {
              frameRef.current.introOffsetZ = introObj.z;
            },
          });
          window.setTimeout(() => {
            if (cancelled) return;
            setIntroLocked(false);
            lenis.start();
          }, 1800);
        }, 280);

        const onResize = () => engine.resize();
        const onPointerMove = (e: PointerEvent) => engine.onPointerMove(e.clientX, e.clientY);
        const onPointerDown = (e: PointerEvent) => engine.onPointerDown(e.clientX);
        const onPointerUp = () => engine.onPointerUp();

        window.addEventListener('resize', onResize);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerdown', onPointerDown, { passive: true });
        window.addEventListener('pointerup', onPointerUp, { passive: true });

        let lastSnapUpdate = 0;
        const loop = (time: number) => {
          if (cancelled) return;
          lenis.raf(time);

          const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
          const ratio = clamp01((window.scrollY || lenis.scroll || 0) / maxScroll);
          const nextSnap = computeTimelineFromRatio(ratio);

          // Update magnifier UV from real DOM element bounding box
          const magEl = magnifierRef.current;
          if (magEl) {
            const rect = magEl.getBoundingClientRect();
            const vw = Math.max(1, window.innerWidth);
            const vh = Math.max(1, window.innerHeight);
            frameRef.current.magnifierUv = {
              x: (rect.left + rect.width * 0.5) / vw,
              y: 1 - (rect.top + rect.height * 0.5) / vh,
              radius: (rect.width * 0.5) / Math.min(vw, vh),
            };
          }

          frameRef.current.s1 = nextSnap.s1;
          frameRef.current.s2 = nextSnap.s2;
          frameRef.current.s3 = nextSnap.s3;
          frameRef.current.s4 = nextSnap.s4;
          frameRef.current.t12 = nextSnap.t12;
          frameRef.current.t23 = nextSnap.t23;
          frameRef.current.t34 = nextSnap.t34;
          frameRef.current.activeScene = nextSnap.activeScene;

          engine.render(frameRef.current);

          if (time - lastSnapUpdate > 16) {
            lastSnapUpdate = time;
            setSnap(nextSnap);
          }

          rafId = window.requestAnimationFrame(loop);
        };

        rafId = window.requestAnimationFrame(loop);

        return () => {
          window.removeEventListener('resize', onResize);
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerdown', onPointerDown);
          window.removeEventListener('pointerup', onPointerUp);
        };
      } catch {
        if (!cancelled) {
          setWebglFallback(true);
          setLoaderVisible(false);
          setIntroLocked(false);
          lenis.start();
        }
      }
    };

    const cleanupListenersPromise = init();

    return () => {
      cancelled = true;
      window.clearTimeout(watchdog);
      window.cancelAnimationFrame(rafId);
      void cleanupListenersPromise?.then((fn) => fn && fn());
      lenis.destroy();
      engineRef.current?.dispose();
      engineRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, [reducedMotion, computeTimelineFromRatio]);

  // Unlock Lenis immediately if user skips intro
  useEffect(() => {
    if (!introLocked && lenisRef.current) {
      lenisRef.current.start();
    }
  }, [introLocked]);

  // Reduced-Motion / Non-WebGL Accessible Fallback Page
  if (webglFallback) {
    return (
      <div className="min-h-screen bg-[#1f1d1f] text-[#eeeff2] px-6 py-10 sm:px-12">
        <header className="mx-auto flex max-w-5xl items-center justify-between border-b border-[#eeeff2]/15 pb-6">
          <BrandMark size="md" surface="dark" />
          <div className="flex items-center gap-4">
            <Link
              to={user ? '/dashboard' : '/login'}
              className="border border-[#eeeff2]/30 px-5 py-2 text-xs uppercase tracking-[0.2em] text-[#eeeff2] transition-colors hover:bg-[#eeeff2] hover:text-[#1f1d1f]"
            >
              {user ? 'Open Workspace' : 'Sign in'}
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-5xl space-y-20 py-16">
          <section className="space-y-6">
            <p className="text-xs font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
              Develuv SEO — Creator Intelligence
            </p>
            <h1 className="font-display text-4xl font-medium leading-[1.04] tracking-[-0.025em] text-[#eeeff2] sm:text-6xl">
              <span className="block">YOUR YOUTUBE.</span>
              <span className="block text-[#d3d5db] font-normal">ONE INTELLIGENT</span>
              <span className="block">
                COMMAND CENTER<span className="text-[#e5484d]">.</span>
              </span>
            </h1>
            <p className="max-w-2xl text-base font-light leading-relaxed text-[#d3d5db]">
              Sync your real YouTube channel, review YouTube Analytics v2 metrics, draft grounded
              titles and descriptions with AI, and approve metadata diffs before publishing.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              {user ? (
                <Link
                  to="/dashboard"
                  className="bg-[#e5484d] px-6 py-3 text-xs font-medium uppercase tracking-[0.2em] text-[#eeeff2] transition-colors hover:bg-[#a91f32]"
                >
                  Open Workspace
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleGoogleSignIn()}
                  className="bg-[#e5484d] px-6 py-3 text-xs font-medium uppercase tracking-[0.2em] text-[#eeeff2] transition-colors hover:bg-[#a91f32] disabled:opacity-60"
                >
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              )}
            </div>
            {authError && (
              <p role="alert" className="text-xs text-[#e5484d]">
                {authError}
              </p>
            )}
          </section>

          <section className="grid gap-8 border-t border-[#eeeff2]/15 pt-12 md:grid-cols-3">
            <div className="space-y-3">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#9a9ba7]">01 / Signals</p>
              <h2 className="text-xl font-normal text-[#eeeff2]">Know what to improve next</h2>
              <p className="text-sm font-light leading-relaxed text-[#d3d5db]">
                Every upload is audited with explainable Develuv readiness checks and direct
                YouTube Data & Analytics v2 metrics.
              </p>
            </div>
            <div className="space-y-3">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#9a9ba7]">02 / Packaging</p>
              <h2 className="text-xl font-normal text-[#eeeff2]">From idea to better upload</h2>
              <p className="text-sm font-light leading-relaxed text-[#d3d5db]">
                Draft clear, searchable, and curiosity title options, keyword clusters, thumbnail
                direction, and structured chapters.
              </p>
            </div>
            <div className="space-y-3">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#9a9ba7]">03 / Approval</p>
              <h2 className="text-xl font-normal text-[#eeeff2]">Every metric tied to its source</h2>
              <p className="text-sm font-light leading-relaxed text-[#d3d5db]">
                Side-by-side metadata diffs and explicit creator approval ensure nothing ever writes
                to YouTube without confirmation.
              </p>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // Compute UI layer opacities & vertical float transitions from normalized scene progress
  const s1HeroOp = 1 - clamp01((snap.s1 - 0.35) / 0.14);
  const s1IntroOp = windowAlpha(snap.s1, 0.43, 0.53, 0.85, 0.96);

  const s2Beat1Op = windowAlpha(snap.s2, 0.16, 0.25, 0.42, 0.5);
  const s2Beat2Op = windowAlpha(snap.s2, 0.5, 0.58, 0.72, 0.8);
  const s2Beat3Op = windowAlpha(snap.s2, 0.8, 0.86, 0.93, 0.99);

  const s3Beat1Op = windowAlpha(snap.s3, 0.18, 0.28, 0.48, 0.56);
  const s3Beat2Op = windowAlpha(snap.s3, 0.56, 0.65, 0.84, 0.93);

  const s4MagOp =
    snap.t34 > 0.05 && snap.activeScene === 2
      ? clamp01((snap.t34 - 0.05) * 1.4)
      : windowAlpha(snap.s4, 0.0, 0.05, 0.3, 0.39);
  const s4Beat2Op = windowAlpha(snap.s4, 0.38, 0.45, 0.56, 0.63);
  const s4Beat3Op = windowAlpha(snap.s4, 0.62, 0.67, 0.75, 0.81);
  const s4CtaOp = clamp01((snap.s4 - 0.8) / 0.1);

  return (
    <div ref={wrapRef} className="lp-root">
      {/* 1. Loader Overlay (z-50) */}
      <LoaderOverlay
        progress={loadProgress}
        visible={loaderVisible}
        onEnableAudioAndDismiss={() => dismissLoaderAndUnlock(true)}
        onSkip={() => dismissLoaderAndUnlock(false)}
      />

      {/* 2. Fixed Fullscreen WebGL Canvas (z-0) */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 z-0 h-screen w-screen block pointer-events-none"
        aria-hidden="true"
      />

      {/* 3. Fixed Header, Vertical Nav, Fullscreen Menu Overlay, Sound Equalizer */}
      <MarketingHeader
        menuOpen={menuOpen}
        onToggleMenu={() => setMenuOpen((o) => !o)}
        audioActive={audioActive}
        onToggleAudio={handleToggleAudio}
        onJumpToSection={handleJumpToSection}
        isAuthenticated={Boolean(user)}
        activeScene={snap.activeScene}
      />

      {/* 4. Scroll Prompt (bottom-left in Section 1) */}
      <div
        className="pointer-events-none fixed bottom-8 left-6 z-20 flex items-center gap-4 sm:left-10 transition-opacity duration-500"
        style={{ opacity: snap.globalProgress < 0.035 && !loaderVisible ? 0.9 : 0 }}
      >
        <div className="relative h-10 w-px overflow-hidden bg-[#eeeff2]/20">
          <div className="lp-scroll-line-runner h-5 w-px bg-[#e5484d]" />
        </div>
        <span className="font-mono text-[11px] font-light uppercase tracking-[0.26em] text-[#d3d5db]">
          Scroll to explore
        </span>
      </div>

      {/* 5. Fixed Section UI Layers (z-20) */}
      {/* SCENE 1 UI */}
      <div
        className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-center px-6 sm:px-20 md:pl-44"
        style={{
          visibility: snap.activeScene === 0 || snap.t12 < 0.9 ? 'visible' : 'hidden',
        }}
      >
        {/* Opening Hero */}
        <div
          className="relative max-w-3xl transition-transform duration-300"
          style={{
            opacity: s1HeroOp,
            transform: `translateY(${(1 - s1HeroOp) * -28}px)`,
          }}
        >
          {/* Subtle silver + red light diffusion backdrop for crisp readability over WebGL */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-10 -inset-y-8 -z-10"
            style={{
              background:
                'radial-gradient(ellipse at 22% 48%, rgba(229,72,77,0.12) 0%, rgba(238,239,242,0.06) 38%, rgba(14,13,15,0.45) 68%, transparent 88%)',
              filter: 'blur(22px)',
            }}
          />

          <p className="mb-5 inline-flex items-center gap-2.5 font-mono text-[11px] font-normal uppercase tracking-[0.3em] text-[#d3d5db]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" aria-hidden="true" />
            <span>Develuv SEO · Creator Intelligence</span>
          </p>
          <h1 className="headline-balance font-display text-4xl font-medium leading-[1.03] tracking-[-0.025em] text-[#eeeff2] sm:text-6xl lg:text-[4.25rem]">
            <span className="block">YOUR YOUTUBE.</span>
            <span className="block font-normal text-[#d3d5db]">ONE INTELLIGENT</span>
            <span className="block">
              COMMAND CENTER<span className="text-[#e5484d]">.</span>
            </span>
          </h1>
          <div className="mt-4 h-[2px] w-16 bg-gradient-to-r from-[#e5484d] to-[#eeeff2]/30" aria-hidden="true" />
          <p className="mt-4 max-w-xl text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Connect your channel, organize uploads, research keywords, craft grounded SEO metadata,
            and ship approved updates from one calm workspace.
          </p>
          <div className="pointer-events-auto mt-8 flex flex-wrap items-center gap-4">
            <Link
              to={user ? '/dashboard' : '/login'}
              className="border border-[#e5484d]/80 bg-[#e5484d] px-6 py-2.5 text-[11px] font-medium uppercase tracking-[0.22em] text-[#eeeff2] transition-all hover:bg-[#a91f32] shadow-[0_0_24px_rgba(229,72,77,0.2)]"
            >
              {user ? 'Open Workspace' : 'Connect channel'}
            </Link>
            <button
              type="button"
              onClick={() => handleJumpToSection(0.34)}
              className="border border-[#eeeff2]/25 bg-[#1f1d1f]/45 px-5 py-2.5 text-[11px] font-light uppercase tracking-[0.22em] text-[#d3d5db] backdrop-blur-md transition-colors hover:border-[#eeeff2]/60 hover:text-[#eeeff2]"
            >
              Explore features
            </button>
          </div>
        </div>

        {/* Intro Beat (0.43..0.96) */}
        <div
          className="pointer-events-none absolute inset-x-6 bottom-20 max-w-2xl sm:left-20 md:left-44"
          style={{
            opacity: s1IntroOp,
            transform: `translateY(${(1 - s1IntroOp) * 24}px)`,
          }}
        >
          <p className="inline-flex items-center gap-2 font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" aria-hidden="true" />
            <span>01 · Creator Workspace</span>
          </p>
          <h2 className="mt-2 font-display text-3xl font-normal tracking-tight text-[#eeeff2] sm:text-5xl">
            Built for the full upload lifecycle
          </h2>
          <p className="mt-4 text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Turn raw YouTube channel management, searchable video libraries, and verified analytics
            into repeatable SEO workflows—from idea capture to final approval.
          </p>
        </div>
      </div>

      {/* SCENE 2 UI (Moon / Channel Context & Diagnostics) */}
      <div
        className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-center px-6 sm:px-20 md:pl-44"
        style={{
          visibility: snap.activeScene === 1 || snap.t12 > 0.1 ? 'visible' : 'hidden',
        }}
      >
        <div
          className="absolute max-w-2xl"
          style={{
            opacity: s2Beat1Op,
            transform: `translateY(${(1 - s2Beat1Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            02 · Channel Sync &amp; Video Library
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            Know what to improve next
          </h2>
          <p className="mt-4 max-w-xl text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Connect via Google OAuth to sync your real channel profile, uploads playlist, and
            full video library—searchable by Shorts, long-form, privacy, and views.
          </p>
        </div>

        <div
          className="absolute max-w-2xl"
          style={{
            opacity: s2Beat2Op,
            transform: `translateY(${(1 - s2Beat2Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            03 · Performance Tracking &amp; Analytics Insights
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            <span className="block">See the signals</span>
            <span className="block text-[#d3d5db]">behind every upload</span>
          </h2>
          <p className="mt-4 max-w-xl text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Inspect YouTube Analytics API v2 views, watch minutes, average view duration, and net
            subscriber change across 7d, 28d, 90d, and custom UTC windows.
          </p>
        </div>

        <div
          className="absolute max-w-2xl"
          style={{
            opacity: s2Beat3Op,
            transform: `translateY(${(1 - s2Beat3Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            04 · Metadata Organization &amp; Keyword Research
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            <span className="block">Metadata clarity</span>
            <span className="block text-[#d3d5db]">without guesswork</span>
          </h2>
          <p className="mt-4 max-w-xl text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Cluster primary and supporting search keywords, structure versioned drafts, and score
            every upload against transparent packaging checklists.
          </p>
        </div>
      </div>

      {/* SCENE 3 UI (Frozen Dawn / AI Packaging & Automation Workflow) */}
      <div
        className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-center px-6 sm:px-20 md:pl-44"
        style={{
          visibility: snap.activeScene === 2 ? 'visible' : 'hidden',
        }}
      >
        <div
          className="absolute max-w-2xl"
          style={{
            opacity: s3Beat1Op,
            transform: `translateY(${(1 - s3Beat1Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            05 · Title, Description &amp; Tag Studio
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            <span className="block">From idea</span>
            <span className="block text-[#d3d5db]">to stronger packaging</span>
          </h2>
          <p className="mt-4 max-w-xl text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Draft curiosity and search-aligned title options, chapter timestamps, and grounded
            descriptions in New Idea mode or directly on existing channel videos.
          </p>
        </div>

        <div
          className="absolute max-w-2xl"
          style={{
            opacity: s3Beat2Op,
            transform: `translateY(${(1 - s3Beat2Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            06 · Safe Workflow Automation
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            <span className="block">Every metric</span>
            <span className="block text-[#d3d5db]">tied to its real source</span>
          </h2>
          <p className="mt-4 max-w-xl text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Automate metadata drafting and versioned backups while keeping publishing under strict
            human control with side-by-side diffs and full audit logs.
          </p>
        </div>
      </div>

      {/* SCENE 4 UI (Creature Pass / Magnifier & Final CTA) */}
      <div
        className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center px-6"
        style={{
          visibility: snap.activeScene === 3 || snap.t34 > 0.05 ? 'visible' : 'hidden',
        }}
      >
        {/* Magnifier Anchor SVG */}
        <div
          className="flex flex-col items-center"
          style={{
            opacity: s4MagOp,
            transform: `scale(${0.92 + s4MagOp * 0.08})`,
          }}
        >
          <div
            ref={magnifierRef}
            className="relative flex items-center justify-center"
            style={{
              width: 'clamp(170px, calc(var(--lp-rem, 12px) * 30), 420px)',
              height: 'clamp(170px, calc(var(--lp-rem, 12px) * 30), 420px)',
            }}
          >
            <svg viewBox="0 0 300 300" className="h-full w-full text-[#eeeff2]" aria-hidden="true">
              <circle
                cx="150"
                cy="150"
                r="142"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.9"
                opacity="0.72"
              />
              <circle
                cx="150"
                cy="150"
                r="116"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.6"
                strokeDasharray="3 5"
                opacity="0.35"
              />
              <line x1="150" y1="0" x2="150" y2="20" stroke="#e5484d" strokeWidth="1.2" opacity="0.8" />
              <line x1="150" y1="280" x2="150" y2="300" stroke="currentColor" strokeWidth="1" opacity="0.6" />
              <line x1="0" y1="150" x2="20" y2="150" stroke="currentColor" strokeWidth="1" opacity="0.6" />
              <line x1="280" y1="150" x2="300" y2="150" stroke="currentColor" strokeWidth="1" opacity="0.6" />
            </svg>
          </div>
          <div className="mt-4 text-center">
            <p className="font-mono text-[11px] font-normal uppercase tracking-[0.28em] text-[#eeeff2]">
              Video signals
            </p>
            <p className="mt-1 text-xs font-light tracking-[0.18em] text-[#9a9ba7]">
              Deep packaging analysis
            </p>
          </div>
        </div>

        {/* Scene 4 Mid Copy Beats */}
        <div
          className="absolute left-6 max-w-xl sm:left-20 md:left-44"
          style={{
            opacity: s4Beat2Op,
            transform: `translateY(${(1 - s4Beat2Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            07 · Thumbnails, Calendar &amp; AI Agent
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            Plan hooks, thumbnails &amp; cadence
          </h2>
          <p className="mt-4 text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Critique thumbnail readability, map upcoming shoots on your content calendar, and
            collaborate with the channel-aware Develuv AI Agent.
          </p>
        </div>

        <div
          className="absolute left-6 max-w-xl sm:left-20 md:left-44"
          style={{
            opacity: s4Beat3Op,
            transform: `translateY(${(1 - s4Beat3Op) * 24}px)`,
          }}
        >
          <p className="font-mono text-[11px] font-light uppercase tracking-[0.28em] text-[#9a9ba7]">
            08 · Reports &amp; Version History
          </p>
          <h2 className="headline-balance mt-3 font-display text-3xl font-normal leading-tight text-[#eeeff2] sm:text-5xl">
            Exportable SEO briefs &amp; logs
          </h2>
          <p className="mt-4 text-sm font-light leading-relaxed text-[#d3d5db] sm:text-base">
            Save point-in-time SEO reports, preserve versioned packaging iterations, and verify
            every YouTube metadata update in a chronological audit log.
          </p>
        </div>

        {/* Final Call to Action (0.80..1.00) */}
        <div
          className="pointer-events-auto absolute inset-x-6 mx-auto max-w-3xl text-center"
          style={{
            opacity: s4CtaOp,
            pointerEvents: s4CtaOp > 0.15 ? 'auto' : 'none',
            transform: `translateY(${(1 - s4CtaOp) * 24}px)`,
          }}
        >
          <p className="inline-flex items-center gap-2 font-mono text-[11px] font-light uppercase tracking-[0.3em] text-[#9a9ba7]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e5484d]" aria-hidden="true" />
            <span>Ready when you are</span>
          </p>
          <h2 className="headline-balance mt-3 font-display text-4xl font-medium leading-[1.06] text-[#eeeff2] sm:text-6xl">
            <span className="block">Build your next move</span>
            <span className="block font-normal text-[#d3d5db]">with Develuv SEO</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm font-light text-[#9a9ba7]">
            Enter your YouTube creator workspace or sign in directly with Google to start syncing
            videos and drafting metadata.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            {user ? (
              <Link
                to="/dashboard"
                className="border border-[#e5484d]/80 bg-[#e5484d] px-7 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-[#eeeff2] transition-all hover:bg-[#a91f32] shadow-[0_0_24px_rgba(229,72,77,0.22)]"
              >
                Open Workspace
              </Link>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="border border-[#e5484d]/80 bg-[#e5484d] px-7 py-3 text-[11px] font-medium uppercase tracking-[0.22em] text-[#eeeff2] transition-all hover:bg-[#a91f32] shadow-[0_0_24px_rgba(229,72,77,0.22)] disabled:opacity-60"
              >
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}
          </div>
          {authError && (
            <p role="alert" className="mt-3 text-xs text-[#e5484d]">
              {authError}
            </p>
          )}
        </div>
      </div>

      {/* 6. Long Scroll Spacer Sections [300vh, 700vh, 600vh, 1000vh] = 2600vh */}
      <div aria-hidden="true" className="relative z-10 pointer-events-none">
        <section style={{ height: '300vh' }} />
        <section style={{ height: '700vh' }} />
        <section style={{ height: '600vh' }} />
        <section style={{ height: '1000vh' }} />
      </div>
    </div>
  );
}
