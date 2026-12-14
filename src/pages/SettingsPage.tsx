import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Info,
  Monitor,
  Moon,
  Save,
  Shield,
  Sun,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  appendAuditLog,
  createStorageItem,
  deleteAllUserWorkspaceData,
} from '../lib/firestoreRepo';
import type { ThemePreference, VideoFormatPreference } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { YouTubeConnectBanner } from '../components/app/YouTubeConnectBanner';
import { useToast } from '../components/ui/ToastProvider';

export function SettingsPage() {
  const { user, profile, saveProfileUpdates, signOutUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const {
    status,
    diagnostics,
    channel,
    syncResult,
    videos,
    drafts,
    connecting,
    syncing,
    error,
    connectYouTube,
    syncChannelAndVideos,
    disconnectYouTube,
  } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [preferredFormat, setPreferredFormat] = useState<VideoFormatPreference>(
    profile?.preferredFormat || 'both',
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferredLanguage || 'English',
  );
  const [preferredTone, setPreferredTone] = useState(
    profile?.preferredTone || 'Clear & analytical',
  );
  const [aiIncludeHashtags, setAiIncludeHashtags] = useState(
    profile?.aiIncludeHashtags ?? true,
  );
  const [aiConservativeClaims, setAiConservativeClaims] = useState(
    profile?.aiConservativeClaims ?? true,
  );
  const [saving, setSaving] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveProfileUpdates({
        displayName: displayName.trim() || 'Creator',
        preferredFormat,
        preferredLanguage: preferredLanguage.trim() || 'English',
        preferredTone,
        aiIncludeHashtags,
        aiConservativeClaims,
        theme,
      });
      pushToast({ title: 'Workspace preferences saved', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportWorkspaceBackup = async () => {
    if (!user) return;
    setExportingBackup(true);
    try {
      const backupPayload = {
        exportedAt: new Date().toISOString(),
        profile: {
          displayName: profile?.displayName,
          preferredLanguage: profile?.preferredLanguage,
          preferredFormat: profile?.preferredFormat,
          theme,
        },
        channel: channel
          ? {
              youtubeChannelId: channel.youtubeChannelId,
              channelTitle: channel.channelTitle,
              customUrl: channel.customUrl,
              subscriberCount: channel.subscriberCount,
              videoCount: channel.videoCount,
            }
          : null,
        videosCount: videos.length,
        draftsCount: drafts.length,
        drafts: drafts.map((d) => ({
          id: d.id,
          title: d.title,
          primaryKeyword: d.primaryKeyword,
          tags: d.tags,
          checklistScore: d.checklistScore,
          status: d.status,
        })),
      };

      const jsonText = JSON.stringify(backupPayload, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `develuv-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      await createStorageItem(user.uid, {
        name: `workspace-backup-${new Date().toISOString().slice(0, 10)}.json`,
        category: 'metadata_backup',
        mimeType: 'application/json',
        sizeBytes: blob.size,
        summary: `Full workspace backup (${videos.length} videos, ${drafts.length} drafts).`,
        payloadText: jsonText,
      });
      await appendAuditLog(user.uid, {
        actionType: 'storage_export',
        channelDocId: channel?.id || '',
        videoDocId: '',
        youtubeVideoId: '',
        draftId: '',
        summary: 'Exported workspace metadata backup JSON.',
        changedFields: ['storageItems'],
        previousValues: {},
        newValues: { draftsCount: drafts.length, videosCount: videos.length },
        operationStatus: 'success',
      });
      pushToast({ title: 'Workspace backup exported & archived to Storage', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Backup export failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setExportingBackup(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!user || deleteConfirmText !== 'DELETE') return;
    setDeleting(true);
    try {
      await authFetch('/api/youtube/disconnect', { method: 'POST' }).catch(() => undefined);
      await deleteAllUserWorkspaceData(user.uid);
      await signOutUser();
      navigate('/login', { replace: true });
    } catch (err) {
      pushToast({
        title: 'Unable to delete workspace data',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
      setDeleting(false);
    }
  };

  const redirectUri =
    diagnostics?.redirectUri ||
    status?.redirectUri ||
    `${window.location.origin}/api/youtube/callback`;

  const themeOptions: Array<{ value: ThemePreference; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { value: 'dark', label: 'Dark Studio', icon: Moon },
    { value: 'light', label: 'Light Studio', icon: Sun },
    { value: 'system', label: 'System Default', icon: Monitor },
  ];

  return (
    <AppShell
      title="Settings & Privacy"
      subtitle="Manage appearance theme, creator defaults, OAuth diagnostics, workspace backups, and data deletion."
    >
      <div className="space-y-6">
        <YouTubeConnectBanner
          status={status}
          diagnostics={diagnostics}
          channel={channel}
          syncResult={syncResult}
          connecting={connecting}
          syncing={syncing}
          error={error}
          onConnect={(w) => void connectYouTube(w)}
          onSync={() => void syncChannelAndVideos()}
          onDisconnect={() => void disconnectYouTube()}
        />

        {/* Appearance Theme Selector */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              Workspace Appearance
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Switch seamlessly between Dark Studio and Light Studio across the authenticated
              Command Center. The public cinematic showcase retains its editorial dark scene.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {themeOptions.map((opt) => {
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTheme(opt.value)}
                  className={`flex items-center gap-3 rounded-md border px-4 py-3 text-left text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--accent-red)] bg-[var(--accent-red-subtle)] text-[var(--ink)]'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                  }`}
                >
                  <opt.icon className={`h-4 w-4 ${active ? 'text-[var(--accent-red)]' : ''}`} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Creator Profile & AI Preferences */}
        <form
          onSubmit={handleSaveSettings}
          className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-5"
        >
          <h2 className="font-display text-base font-medium text-[var(--ink)]">
            Creator Profile &amp; SEO Studio Defaults
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="set-name"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Creator display name
              </label>
              <input
                id="set-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="set-email"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Workspace account email
              </label>
              <input
                id="set-email"
                type="email"
                disabled
                value={user?.email || ''}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--ink-muted)]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="set-format"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Default format
              </label>
              <select
                id="set-format"
                value={preferredFormat}
                onChange={(e) => setPreferredFormat(e.target.value as VideoFormatPreference)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--ink)]"
              >
                <option value="both">Both Shorts &amp; Long-form</option>
                <option value="long_form">Long-form</option>
                <option value="shorts">Shorts</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="set-lang"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Default language
              </label>
              <input
                id="set-lang"
                type="text"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
              />
            </div>
            <div>
              <label
                htmlFor="set-tone"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Default editorial tone
              </label>
              <select
                id="set-tone"
                value={preferredTone}
                onChange={(e) => setPreferredTone(e.target.value)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
              >
                <option value="Clear & analytical">Clear &amp; analytical</option>
                <option value="Conversational & creator-led">Conversational &amp; creator-led</option>
                <option value="Documentary & narrative">Documentary &amp; narrative</option>
                <option value="Fast & punchy">Fast &amp; punchy</option>
                <option value="Educational & structured">Educational &amp; structured</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={aiIncludeHashtags}
                onChange={(e) => setAiIncludeHashtags(e.target.checked)}
                className="accent-[var(--accent-red)]"
              />
              <span>Include 2–4 restrained hashtags in generated drafts by default</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={aiConservativeClaims}
                onChange={(e) => setAiConservativeClaims(e.target.checked)}
                className="accent-[var(--accent-red)]"
              />
              <span>Strict factual grounding (never extrapolate facts outside supplied notes)</span>
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
            </button>
          </div>
        </form>

        {/* API & OAuth Diagnostics + Setup Guide */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[var(--ink-secondary)]" />
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              API &amp; OAuth Diagnostics
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'GOOGLE_CLIENT_ID',
                ok: Boolean(diagnostics?.googleClientIdConfigured),
              },
              {
                label: 'GOOGLE_CLIENT_SECRET',
                ok: Boolean(diagnostics?.googleClientSecretConfigured),
              },
              {
                label: 'GEMINI_API_KEY',
                ok: Boolean(diagnostics?.geminiApiKeyConfigured),
              },
              {
                label: 'Token Encryption',
                ok: Boolean(diagnostics?.tokenEncryption?.configured),
                detail: diagnostics?.tokenEncryption?.keyMode,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">{item.label}</span>
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${item.ok ? 'text-[var(--status-good)]' : 'text-[var(--status-warn)]'}`}
                  />
                </div>
                <p className="mt-1.5 font-medium text-[var(--ink)]">
                  {item.ok ? item.detail || 'Configured' : 'Not configured'}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <Info className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
              <span>Google Cloud &amp; AI Studio Secrets Checklist</span>
            </p>
            <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed text-[var(--ink-muted)]">
              <li>
                Enable <strong className="text-[var(--ink)]">YouTube Data API v3</strong> and{' '}
                <strong className="text-[var(--ink)]">YouTube Analytics API</strong> in Google Cloud
                Console.
              </li>
              <li>
                Under Google Auth Platform / OAuth Client, register this exact Authorized Redirect
                URI:
                <div className="mt-1 break-all rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1.5 font-mono text-[11px] text-[var(--ink)]">
                  {redirectUri}
                </div>
              </li>
              <li>
                Add <code className="font-mono text-[var(--ink)]">GOOGLE_CLIENT_ID</code>,{' '}
                <code className="font-mono text-[var(--ink)]">GOOGLE_CLIENT_SECRET</code>,{' '}
                <code className="font-mono text-[var(--ink)]">TOKEN_ENCRYPTION_KEY</code>, and{' '}
                <code className="font-mono text-[var(--ink)]">GEMINI_API_KEY</code> in AI Studio
                Settings &rarr; Secrets (never exposed to the client).
              </li>
            </ol>
          </div>
        </section>

        {/* Privacy, Backup & Data Deletion */}
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[var(--status-good)]" />
              <h2 className="font-display text-base font-medium text-[var(--ink)]">
                Workspace Backup &amp; Account Deletion
              </h2>
            </div>
            <button
              type="button"
              disabled={exportingBackup}
              onClick={() => void handleExportWorkspaceBackup()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportingBackup ? 'Exporting...' : 'Export Workspace Backup JSON'}</span>
            </button>
          </div>

          <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
            Your drafts, reports, keyword ideas, calendar items, thumbnail critiques, AI
            conversations, synced video metadata, analytics snapshots, and audit logs are stored
            privately in your Firebase Firestore workspace under strict owner-only security rules.
            Server-side YouTube OAuth tokens are encrypted with AES-256-GCM and purged immediately
            when you disconnect or delete your workspace.
          </p>

          <div className="rounded-md border border-rose-500/35 bg-rose-500/10 p-4 space-y-3">
            <p className="text-xs font-medium text-[var(--status-bad)]">Delete All Workspace Data</p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Type <code className="font-mono text-[var(--ink)]">DELETE</code> below to permanently
              erase all workspace documents and disconnect YouTube tokens.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                aria-label="Type DELETE to confirm workspace deletion"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Type DELETE"
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-input)] px-3 py-2 font-mono text-xs text-[var(--ink)]"
              />
              <button
                type="button"
                disabled={deleting || deleteConfirmText !== 'DELETE'}
                onClick={() => void handleDeleteWorkspace()}
                className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/50 bg-rose-500/20 px-4 py-2 text-xs font-medium text-[var(--ink)] hover:bg-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleting ? 'Deleting...' : 'Delete Workspace Data'}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
