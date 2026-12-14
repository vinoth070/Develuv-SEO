import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Moon, ShieldCheck, Sparkles, Sun, Tv } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { BrandMark } from '../components/ui/BrandMark';

export function LoginPage() {
  const { user, profile, authReady, signingIn, authError, signIn } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const isSignup = location.pathname === '/signup';

  useEffect(() => {
    if (!authReady || !user || !profile) return;
    if (!profile.onboardingCompleted) {
      navigate('/onboarding', { replace: true });
    } else {
      navigate('/dashboard', { replace: true });
    }
  }, [authReady, user, profile, navigate]);

  const handleGoogleLogin = async () => {
    await signIn();
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[var(--bg-primary)] px-4 py-8 text-[var(--ink)] sm:px-6">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between border-b border-[var(--border-hairline)] pb-5">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-normal tracking-wide text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to overview</span>
        </Link>
        <div className="flex items-center gap-3">
          <BrandMark />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
          >
            {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <main className="mx-auto my-12 w-full max-w-md rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] p-7 shadow-2xl sm:p-9">
        <p className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-red)]" aria-hidden="true" />
          <span>{isSignup ? 'CREATE WORKSPACE ACCOUNT' : 'CREATOR WORKSPACE SIGN-IN'}</span>
        </p>
        <h1 className="mt-3 font-display text-3xl font-normal tracking-tight text-[var(--ink)]">
          {isSignup ? 'Create your Develuv SEO workspace' : 'Sign in to Develuv SEO'}
        </h1>
        <p className="mt-2.5 text-sm font-light leading-relaxed text-[var(--ink-muted)]">
          {isSignup
            ? 'Authenticate with Google to initialize your private command center for drafts, keyword plans, and YouTube Analytics reporting.'
            : 'Sign in with Google to access your SEO drafts, channel monitor, reports, and planning tools in your private workspace.'}
        </p>

        <button
          type="button"
          disabled={signingIn}
          onClick={() => void handleGoogleLogin()}
          className="mt-7 flex w-full items-center justify-center gap-3 rounded-md bg-[var(--accent-red)] px-5 py-3.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
        </button>

        {authError && (
          <div
            role="alert"
            className="mt-4 rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] p-3.5 text-xs text-[var(--status-bad)]"
          >
            {authError}
          </div>
        )}

        <div className="mt-7 space-y-3 border-t border-[var(--border-hairline)] pt-5 text-xs text-[var(--ink-muted)]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-good)]" />
            <p>
              <strong className="font-medium text-[var(--ink)]">Account sign-in vs. YouTube connection:</strong>{' '}
              Signing in authenticates your Develuv workspace only. Connecting your YouTube channel
              is a separate optional OAuth step inside the app.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
            <p>
              Draft metadata for upcoming videos immediately using SEO Studio without connecting a
              channel first.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Tv className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
            <p>Never modifies your YouTube video privacy or publish settings.</p>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl border-t border-[var(--border-hairline)] pt-5 text-center text-xs tracking-wider text-[var(--ink-muted)]">
        Develuv SEO · Creator Packaging &amp; Channel Command Center
      </footer>
    </div>
  );
}
