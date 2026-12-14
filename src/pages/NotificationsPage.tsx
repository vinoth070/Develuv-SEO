import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw, Trash2 } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { deleteNotification } from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import { AppShell } from '../components/app/AppShell';
import { useToast } from '../components/ui/ToastProvider';

export function NotificationsPage() {
  const {
    notifications,
    unreadCount,
    syncTelemetry,
    syncing,
    status,
    syncChannelAndVideos,
    markNotifRead,
    markAllNotifsRead,
    refreshWorkspaceData,
  } = useWorkspace();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const handleDelete = async (id: string) => {
    await deleteNotification(id);
    await refreshWorkspaceData();
    pushToast({ title: 'Notification dismissed', tone: 'info' });
  };

  return (
    <AppShell
      title="Notifications & Sync Center"
      subtitle="Review workspace alerts, metadata updates, batch scheduler events, and background YouTube sync telemetry."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllNotifsRead()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark all read ({unreadCount})</span>
            </button>
          )}
          {status?.connected && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncChannelAndVideos()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Channel Now'}</span>
            </button>
          )}
        </div>
      }
    >
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Notifications Inbox */}
        <section className="lg:col-span-7 space-y-3">
          <h2 className="font-display text-base font-medium text-[var(--ink)]">
            Workspace Alerts ({notifications.length})
          </h2>

          {notifications.length === 0 ? (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-10 text-center">
              <Bell className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
              <p className="mt-3 text-sm text-[var(--ink)]">All caught up</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Sync completions, metadata edits, comment replies, and scheduler updates appear
                here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-md border p-4 transition-colors ${
                    n.read
                      ? 'border-[var(--border-hairline)] bg-[var(--surface-card)]/70'
                      : 'border-[var(--accent-red)]/40 bg-[var(--surface-card)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        void markNotifRead(n.id);
                        if (n.actionUrl) navigate(n.actionUrl);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        {!n.read && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-red)]" />
                        )}
                        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                          {n.category}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          · {formatDateShort(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-[var(--ink)]">{n.title}</p>
                      <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{n.message}</p>
                    </button>

                    <button
                      type="button"
                      aria-label={`Dismiss ${n.title}`}
                      onClick={() => void handleDelete(n.id)}
                      className="rounded p-1.5 text-[var(--ink-muted)] hover:text-[var(--status-bad)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Server Auto-Sync Telemetry */}
        <aside className="lg:col-span-5 space-y-3">
          <h2 className="font-display text-base font-medium text-[var(--ink)]">
            Background Sync Telemetry
          </h2>
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3">
                <p className="text-[11px] text-[var(--ink-muted)]">Current State</p>
                <p className="mt-1 font-mono font-medium uppercase text-[var(--ink)]">
                  {syncTelemetry?.syncStatus || (status?.connected ? 'synced' : 'waiting')}
                </p>
              </div>
              <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3">
                <p className="text-[11px] text-[var(--ink-muted)]">Last Synced Videos</p>
                <p className="mt-1 font-mono font-medium text-[var(--ink)] tabular-nums">
                  {syncTelemetry?.syncedVideoCount ?? 0}
                </p>
              </div>
            </div>

            {syncTelemetry?.lastSyncMessage && (
              <p className="text-xs text-[var(--ink-secondary)]">{syncTelemetry.lastSyncMessage}</p>
            )}

            {syncTelemetry?.nextAutoSyncAt && (
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                Next scheduled poll: {new Date(syncTelemetry.nextAutoSyncAt).toLocaleTimeString()}
              </p>
            )}

            <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Recent Server Sync Events
              </p>
              {syncTelemetry?.recentEvents && syncTelemetry.recentEvents.length > 0 ? (
                <ul className="space-y-2">
                  {syncTelemetry.recentEvents.slice(0, 8).map((ev) => (
                    <li
                      key={ev.id}
                      className="rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-2.5 text-xs"
                    >
                      <p className="font-medium text-[var(--ink)]">{ev.title}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{ev.message}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--ink-muted)]">
                  No server sync events recorded in this session yet.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
