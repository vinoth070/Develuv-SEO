import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Moon, Sparkles, Sun, Tv } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useYouTubeConnection } from '../hooks/useYouTubeConnection';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { BrandMark } from '../components/ui/BrandMark';
import type { VideoFormatPreference } from '../types/develuv';

const STEPS = [
  'Welcome',
  'Connect YouTube',
  'Channel Summary',
  'Workflow Preferences',
  'Ready',
];

export function OnboardingPage() {
  const { profile, saveProfileUpdates } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const {
    status,
    diagnostics,
    channel,
    syncResult,
    connecting,
    syncing,
    error,
    connectYouTube,
    syncChannelAndVideos,
    disconnectYouTube,
  } = useYouTubeConnection();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [format, setFormat] = useState<VideoFormatPreference>(profile?.preferredFormat ?? 'both');
  const [language, setLanguage] = useState(profile?.preferredLanguage ?? 'English');
  const [tone, setTone] = useState(profile?.preferredTone ?? 'Clear & analytical');
  const [saving, setSaving] = useState(false);

  const finishOnboarding = async () => {
    setSaving(true);
    try {
      await saveProfileUpdates({
        preferredFormat: format,
        preferredLanguage: language,
        preferredTone: tone,
        onboardingCompleted: true,
      });
      navigate('/dashboard', { replace: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] px-4 py-8 text-[var(--ink)] sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-5">
          <BrandMark />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void finishOnboarding()}
              className="text-xs font-normal text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
            >
              Skip to dashboard
            </button>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="mt-8 grid grid-cols-5 gap-2">
          {STEPS.map((label, idx) => (
            <div key={label} className="space-y-1.5">
              <div
                className={`h-[2px] ${
                  idx <= step ? 'bg-[var(--accent-red)]' : 'bg-[var(--border-hairline)]'
                }`}
              />
              <p
                className={`hidden sm:block text-[11px] font-normal ${
                  idx === step ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                }`}
              >
                {label}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-8 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-9">
          {step === 0 && (
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
                STEP 1 OF 5 · WELCOME
              </p>
              <h1 className="mt-3 font-display text-3xl font-normal text-[var(--ink)]">
                Welcome, {profile?.displayName || 'Creator'}.
              </h1>
              <p className="mt-3 text-sm font-light leading-relaxed text-[var(--ink-muted)]">
                Configure your Develuv SEO command center in under a minute. You can connect a YouTube
                channel now or start directly with New Video Idea mode.
              </p>
              <div className="mt-8 flex justify-end">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)]"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
                STEP 2 OF 5 · OPTIONAL YOUTUBE OAUTH
              </p>
              <h2 className="mt-3 font-display text-2xl font-normal text-[var(--ink)]">
                Connect your YouTube channel
              </h2>
              <p className="mt-2 mb-5 text-sm font-light text-[var(--ink-muted)]">
                Start in read-only mode to pull your uploads and YouTube Analytics v2 metrics, or
                skip this step and connect later in Settings.
              </p>

              <YouTubeConnectBanner
                status={status}
                diagnostics={diagnostics}
                channel={channel}
                syncResult={syncResult}
                connecting={connecting}
                syncing={syncing}
                error={error}
                onConnect={(write) => void connectYouTube(write)}
                onSync={() => void syncChannelAndVideos()}
                onDisconnect={() => void disconnectYouTube()}
              />

              <div className="mt-8 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="text-xs font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--ink)] px-5 py-2.5 text-sm font-medium text-[var(--bg-primary)] transition-opacity hover:opacity-90"
                >
                  <span>{status?.connected ? 'Continue' : 'Continue without connecting'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
                STEP 3 OF 5 · CHANNEL SUMMARY CHECK
              </p>
              <h2 className="mt-3 font-display text-2xl font-normal text-[var(--ink)]">
                {channel ? 'Channel synced' : 'No channel linked yet'}
              </h2>
              {channel ? (
                <div className="mt-5 flex items-center gap-4 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4">
                  {channel.channelThumbnailUrl ? (
                    <img
                      src={channel.channelThumbnailUrl}
                      alt={channel.channelTitle}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-full border border-[var(--accent-red)]/50 object-cover"
                    />
                  ) : (
                    <Tv className="h-10 w-10 text-[var(--ink-secondary)]" />
                  )}
                  <div>
                    <p className="font-display text-lg font-medium text-[var(--ink)]">
                      {channel.channelTitle}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {channel.customUrl || channel.youtubeChannelId} ·{' '}
                      {status?.hasWriteScope ? 'Read + Write OAuth' : 'Read-only OAuth'}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-sm font-light text-[var(--ink-muted)]">
                  You can still generate grounded metadata, evaluate drafts with the 7-point
                  checklist, and export reports in New Video Idea mode.
                </p>
              )}

              <div className="mt-8 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--ink)] px-5 py-2.5 text-sm font-medium text-[var(--bg-primary)] transition-opacity hover:opacity-90"
                >
                  <span>Next</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
                STEP 4 OF 5 · WORKFLOW DEFAULTS
              </p>
              <h2 className="mt-3 font-display text-2xl font-normal text-[var(--ink)]">
                Set your default packaging style
              </h2>

              <div className="mt-5 space-y-5">
                <div>
                  <label className="mb-2 block text-xs font-medium text-[var(--ink-muted)]">
                    Primary video format
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {([
                      { id: 'shorts', label: 'Shorts' },
                      { id: 'long_form', label: 'Long-form' },
                      { id: 'both', label: 'Both' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormat(opt.id)}
                        className={`rounded-md border px-3 py-2.5 text-sm font-medium transition-colors ${
                          format === opt.id
                            ? 'border-[var(--accent-red)] bg-[var(--accent-red-subtle)] text-[var(--ink)]'
                            : 'border-[var(--border-hairline)] bg-[var(--surface-input)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="onboard-lang"
                      className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]"
                    >
                      Default metadata language
                    </label>
                    <input
                      id="onboard-lang"
                      type="text"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="onboard-tone"
                      className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]"
                    >
                      Preferred editorial tone
                    </label>
                    <select
                      id="onboard-tone"
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                    >
                      <option value="Clear & analytical">Clear &amp; analytical</option>
                      <option value="Conversational & creator-led">Conversational &amp; creator-led</option>
                      <option value="Documentary & narrative">Documentary &amp; narrative</option>
                      <option value="Fast & punchy">Fast &amp; punchy</option>
                      <option value="Educational & structured">Educational &amp; structured</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-xs font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--ink)] px-5 py-2.5 text-sm font-medium text-[var(--bg-primary)] transition-opacity hover:opacity-90"
                >
                  <span>Review &amp; finish</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--status-good)]">
                STEP 5 OF 5 · READY
              </p>
              <div className="mt-3 flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-[var(--status-good)]" />
                <h2 className="font-display text-2xl font-normal text-[var(--ink)]">
                  Your workspace is configured
                </h2>
              </div>
              <p className="mt-3 text-sm font-light text-[var(--ink-muted)]">
                Format: <strong className="font-medium text-[var(--ink)]">{format}</strong> · Language:{' '}
                <strong className="font-medium text-[var(--ink)]">{language}</strong> · Tone:{' '}
                <strong className="font-medium text-[var(--ink)]">{tone}</strong>
              </p>

              <div className="mt-8 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void finishOnboarding()}
                  className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Enter Dashboard'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
