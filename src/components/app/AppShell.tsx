import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  CalendarDays,
  CheckCheck,
  Command,
  DollarSign,
  FileText,
  Flame,
  HardDrive,
  History,
  Image,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  TrendingUp,
  Tv,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { BrandMark } from '../ui/BrandMark';
import { ImageLightbox } from '../ui/ImageLightbox';

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }>;
}

const SYNC_STATUS_BADGE: Record<
  'synced' | 'synchronizing' | 'waiting' | 'needs_attention' | 'failed',
  { label: string; dotClass: string; pillClass: string }
> = {
  synced: {
    label: 'Synced',
    dotClass: 'bg-emerald-500',
    pillClass: 'border-emerald-500/30 bg-emerald-500/10 text-[var(--status-good)]',
  },
  synchronizing: {
    label: 'Synchronizing',
    dotClass: 'bg-[var(--accent-red)] animate-pulse',
    pillClass: 'border-[var(--accent-red)]/35 bg-[var(--accent-red-subtle)] text-[var(--ink)]',
  },
  waiting: {
    label: 'Waiting',
    dotClass: 'bg-[var(--ink-muted)]',
    pillClass: 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-muted)]',
  },
  needs_attention: {
    label: 'Needs attention',
    dotClass: 'bg-amber-500',
    pillClass: 'border-amber-500/35 bg-amber-500/10 text-[var(--status-warn)]',
  },
  failed: {
    label: 'Failed',
    dotClass: 'bg-[var(--accent-red)]',
    pillClass: 'border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] text-[var(--accent-red)]',
  },
};

export function WorkspaceLayout() {
  const { user, profile, signOutUser } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const {
    channel,
    status,
    syncing,
    syncTelemetry,
    videos,
    drafts,
    notifications,
    unreadCount,
    connectYouTube,
    syncChannelAndVideos,
    markNotifRead,
    markAllNotifsRead,
    searchOpen,
    setSearchOpen,
  } = useWorkspace();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setNotifOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setSearchOpen]);

  const isConnected = Boolean(status?.connected || channel?.connectionStatus === 'connected');
  const effectiveSyncState = syncing
    ? 'synchronizing'
    : syncTelemetry?.syncStatus ||
      channel?.syncStatus ||
      (isConnected ? 'synced' : 'waiting');
  const syncBadge = SYNC_STATUS_BADGE[effectiveSyncState] || SYNC_STATUS_BADGE.waiting;

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        label: 'Overview & Intelligence',
        items: [
          { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
          { to: '/agent', label: 'Develuv AI Agent', icon: Bot },
          { to: '/channel', label: 'Channel Profile', icon: Tv },
          { to: '/subscriber-growth', label: 'Subscribers', icon: Users },
          { to: '/analytics', label: 'Analytics', icon: LineChart },
          { to: '/growth-advisor', label: 'Growth Advisor', icon: TrendingUp },
        ],
      },
      {
        label: 'Content & SEO',
        items: [
          { to: '/videos', label: 'Video Library', icon: Video },
          { to: '/seo-studio', label: 'SEO Studio', icon: Sparkles },
          { to: '/keywords', label: 'Keywords', icon: Search },
          { to: '/thumbnails', label: 'Thumbnails', icon: Image },
          { to: '/trending', label: 'Trending Radar', icon: Flame },
          { to: '/comments', label: 'Comments', icon: MessageSquare },
        ],
      },
      {
        label: 'Planning & Operations',
        items: [
          { to: '/calendar', label: 'Upload Scheduler', icon: CalendarDays },
          { to: '/ideas', label: 'Idea Vault', icon: Lightbulb },
          { to: '/monetization', label: 'Monetization', icon: DollarSign },
          { to: '/copyright-policy', label: 'Copyright & Policy', icon: ShieldAlert },
          { to: '/reports', label: 'Reports', icon: FileText },
          { to: '/history', label: 'History', icon: History },
          { to: '/storage', label: 'Storage', icon: HardDrive },
          {
            to: '/notifications',
            label: 'Notifications',
            icon: Bell,
            badgeCount: unreadCount,
          },
        ],
      },
    ],
    [unreadCount],
  );

  const flatRoutes = useMemo(
    () => navGroups.flatMap((g) => g.items).concat([{ to: '/settings', label: 'Settings', icon: Settings }]),
    [navGroups],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedTools = flatRoutes
      .filter((r) => !q || r.label.toLowerCase().includes(q))
      .slice(0, 6);
    const matchedVideos = q
      ? videos
          .filter(
            (v) =>
              v.title.toLowerCase().includes(q) ||
              v.youtubeVideoId.toLowerCase().includes(q) ||
              v.tags.some((t) => t.toLowerCase().includes(q)),
          )
          .slice(0, 5)
      : videos.slice(0, 3);
    const matchedDrafts = q
      ? drafts.filter((d) => d.title.toLowerCase().includes(q)).slice(0, 4)
      : [];
    return { matchedTools, matchedVideos, matchedDrafts };
  }, [searchQuery, flatRoutes, videos, drafts]);

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/login');
  };

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-[var(--surface-sidebar)] p-4 text-[var(--ink)]">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-2 py-1">
          <Link to="/" className="focus:outline-none">
            <BrandMark variant="sidebar" size="sm" />
          </Link>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Connected Channel Mini Card */}
        <div className="mt-4 shrink-0 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3">
          {isConnected && channel ? (
            <div className="flex items-center gap-2.5">
              {channel.channelThumbnailUrl ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Preview channel avatar"
                  className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--accent-red)]/50"
                >
                  <img
                    src={channel.channelThumbnailUrl}
                    alt={channel.channelTitle}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full border border-[var(--accent-red)]/50 object-cover"
                  />
                </button>
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--accent-red)]/50 bg-[var(--surface-elevated)] text-xs font-medium text-[var(--ink)]">
                  {(channel.channelTitle || 'YT').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${syncBadge.dotClass}`} aria-hidden="true" />
                  <p className="truncate text-xs font-medium text-[var(--ink)]">
                    {channel.channelTitle}
                  </p>
                </div>
                <p className="truncate text-[11px] text-[var(--ink-muted)]">
                  {channel.customUrl || (status?.hasWriteScope ? 'Read + Write' : 'Read-only OAuth')}
                </p>
              </div>
              <button
                type="button"
                title="Sync channel & videos"
                aria-label="Sync channel & videos"
                disabled={syncing}
                onClick={() => void syncChannelAndVideos()}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-red)]/60 hover:text-[var(--ink)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-[var(--accent-red)]' : ''}`} />
              </button>
            </div>
          ) : (
            <div>
              <p className="text-xs font-medium text-[var(--ink)]">No YouTube channel connected</p>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                SEO Studio works in New Idea mode anytime.
              </p>
              <button
                type="button"
                onClick={() => void connectYouTube(false)}
                className="mt-2.5 w-full rounded-md bg-[var(--accent-red)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)]"
              >
                Connect channel
              </button>
            </div>
          )}
        </div>

        {/* Grouped Navigation Links */}
        <nav aria-label="Workspace navigation" className="mt-4 flex-1 space-y-5 overflow-y-auto pr-1">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center justify-between gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[var(--surface-card)] text-[var(--ink)] border-l-2 border-l-[var(--accent-red)] border-y border-r border-[var(--border-hairline)] shadow-xs'
                          : 'text-[var(--ink-muted)] hover:bg-[var(--surface-card)]/60 hover:text-[var(--ink)] border border-transparent'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="rounded-full bg-[var(--accent-red)] px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-white tabular-nums">
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Settings & Account */}
      <div className="mt-3 shrink-0 space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-[var(--surface-card)] text-[var(--ink)] border-l-2 border-l-[var(--accent-red)] border-y border-r border-[var(--border-hairline)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--surface-card)]/60 hover:text-[var(--ink)] border border-transparent'
            }`
          }
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Settings</span>
        </NavLink>

        <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {isConnected && channel?.channelThumbnailUrl ? (
              <img
                src={channel.channelThumbnailUrl}
                alt={channel.channelTitle}
                referrerPolicy="no-referrer"
                className="h-7 w-7 shrink-0 rounded-full border border-[var(--border-hairline)] object-cover"
              />
            ) : (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[11px] font-medium text-[var(--ink)]">
                {(profile?.displayName || user?.displayName || 'CR').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[var(--ink)]">
                {isConnected && channel
                  ? channel.channelTitle
                  : profile?.displayName || user?.displayName || 'Creator'}
              </p>
              <p className="truncate text-[11px] text-[var(--ink-muted)]">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--ink)] flex">
      {/* Persistent Desktop Left Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 border-r border-[var(--border-hairline)] sticky top-0 h-screen">
        {sidebarBody}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-[var(--border-hairline)] shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        {/* Global Workspace Utility Header */}
        <div className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--surface-glass)] backdrop-blur-md px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setDrawerOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink)] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] sm:w-64 justify-between whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Search className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Search videos, drafts, tools...</span>
                </span>
                <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px]">
                  <Command className="h-2.5 w-2.5" />K
                </kbd>
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Sync Status Indicator */}
              <button
                type="button"
                disabled={!isConnected || syncing}
                onClick={() => void syncChannelAndVideos()}
                title={syncTelemetry?.lastSyncMessage || 'YouTube synchronization status'}
                className={`hidden sm:inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${syncBadge.pillClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${syncBadge.dotClass}`} aria-hidden="true" />
                <span>{syncBadge.label}</span>
              </button>

              {/* Theme Toggle (Light / Dark) */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}
                className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              {/* Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-red)] px-1 font-mono text-[10px] font-medium text-white tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setNotifOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-3 shadow-2xl">
                      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                        <p className="text-xs font-semibold text-[var(--ink)]">Notifications</p>
                        <div className="flex items-center gap-2">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={() => void markAllNotifsRead()}
                              className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                            >
                              <CheckCheck className="h-3 w-3" />
                              <span>Mark all read</span>
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="Close notifications"
                            onClick={() => setNotifOpen(false)}
                            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                            No workspace notifications yet.
                          </p>
                        ) : (
                          notifications.slice(0, 6).map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                void markNotifRead(n.id);
                                setNotifOpen(false);
                                if (n.actionUrl) navigate(n.actionUrl);
                              }}
                              className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                                n.read
                                  ? 'border-transparent bg-[var(--surface-elevated)]/40 opacity-75'
                                  : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[var(--ink)] truncate">
                                  {n.title}
                                </span>
                                {!n.read && (
                                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-red)]" />
                                )}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--ink-muted)]">
                                {n.message}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                      <Link
                        to="/notifications"
                        onClick={() => setNotifOpen(false)}
                        className="mt-2 block border-t border-[var(--border-hairline)] pt-2 text-center text-xs font-medium text-[var(--accent-red)] hover:underline"
                      >
                        View all notifications
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Route Content Outlet */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      {/* Global Search Command Palette */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Global workspace search"
          onClick={() => setSearchOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to workspace page, synced video, or SEO draft..."
                className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-3 space-y-4">
              {searchResults.matchedTools.length > 0 && (
                <div>
                  <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    Workspace Tools
                  </p>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {searchResults.matchedTools.map((tool) => (
                      <button
                        key={tool.to}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(tool.to);
                        }}
                        className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-elevated)]"
                      >
                        <tool.icon className="h-3.5 w-3.5 text-[var(--accent-red)] shrink-0" />
                        <span>{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedVideos.length > 0 && (
                <div>
                  <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    Synced Channel Videos
                  </p>
                  <div className="space-y-1">
                    {searchResults.matchedVideos.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/videos/${v.id}`);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs hover:bg-[var(--surface-elevated)]"
                      >
                        <span className="truncate font-medium text-[var(--ink)]">{v.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
                          {v.formatClassification === 'short_candidate' ? 'Short' : 'Video'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.matchedDrafts.length > 0 && (
                <div>
                  <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    SEO Drafts
                  </p>
                  <div className="space-y-1">
                    {searchResults.matchedDrafts.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate(`/seo-studio?draftId=${d.id}`);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-xs hover:bg-[var(--surface-elevated)]"
                      >
                        <span className="truncate font-medium text-[var(--ink)]">{d.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
                          v{d.version}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Channel Avatar Lightbox */}
      <ImageLightbox
        open={lightboxOpen}
        src={channel?.channelThumbnailUrl || ''}
        alt={channel?.channelTitle || 'Channel artwork'}
        caption={
          channel
            ? `${channel.channelTitle} (${channel.customUrl || channel.youtubeChannelId})`
            : undefined
        }
        onClose={() => setLightboxOpen(false)}
      />

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[var(--border-hairline)] bg-[var(--surface-sidebar)]/95 backdrop-blur-md py-1.5 lg:hidden"
      >
        {[
          { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
          { to: '/agent', label: 'Agent', icon: Bot },
          { to: '/videos', label: 'Videos', icon: Video },
          { to: '/seo-studio', label: 'Studio', icon: Sparkles },
          { to: '/analytics', label: 'Analytics', icon: LineChart },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-medium ${
                isActive ? 'text-[var(--ink)] border-t-2 border-[var(--accent-red)]' : 'text-[var(--ink-muted)]'
              }`
            }
          >
            <item.icon className="h-4 w-4" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/**
 * Lightweight page header + body container rendered inside the persistent WorkspaceLayout Outlet.
 */
export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-medium tracking-tight text-[var(--ink)] sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-xs text-[var(--ink-muted)] sm:text-sm">{subtitle}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
      <div>{children}</div>
    </div>
  );
}
