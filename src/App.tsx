import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { WorkspaceProvider } from './contexts/WorkspaceContext';
import { WorkspaceLayout } from './components/app/AppShell';
import { DeveluvLoader } from './components/ui/DeveluvLoader';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastProvider } from './components/ui/ToastProvider';
import { MarketingPage } from './pages/MarketingPage';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { AgentPage } from './pages/AgentPage';
import { ChannelPage } from './pages/ChannelPage';
import { SubscriberGrowthPage } from './pages/SubscriberGrowthPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { GrowthAdvisorPage } from './pages/GrowthAdvisorPage';
import { VideosPage } from './pages/VideosPage';
import { VideoDetailPage } from './pages/VideoDetailPage';
import { SeoStudioPage } from './pages/SeoStudioPage';
import { KeywordsPage } from './pages/KeywordsPage';
import { ThumbnailsPage } from './pages/ThumbnailsPage';
import { TrendingRadarPage } from './pages/TrendingRadarPage';
import { CommentsPage } from './pages/CommentsPage';
import { CalendarPage } from './pages/CalendarPage';
import { IdeasVaultPage } from './pages/IdeasVaultPage';
import { MonetizationPage } from './pages/MonetizationPage';
import { CopyrightPolicyPage } from './pages/CopyrightPolicyPage';
import { ReportsPage } from './pages/ReportsPage';
import { HistoryPage } from './pages/HistoryPage';
import { StoragePage } from './pages/StoragePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useAuth();
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-primary)] px-4 text-[var(--ink)]">
        <div className="w-full max-w-md">
          <DeveluvLoader context="workspace" />
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary title="Develuv SEO encountered an unexpected error">
      <AuthProvider>
        <ThemeProvider>
          <ToastProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<MarketingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<LoginPage />} />
                <Route
                  path="/onboarding"
                  element={
                    <ProtectedRoute>
                      <OnboardingPage />
                    </ProtectedRoute>
                  }
                />

                {/* Persistent Authenticated Creator Command Center */}
                <Route
                  element={
                    <ProtectedRoute>
                      <WorkspaceProvider>
                        <WorkspaceLayout />
                      </WorkspaceProvider>
                    </ProtectedRoute>
                  }
                >
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/agent" element={<AgentPage />} />
                  <Route path="/channel" element={<ChannelPage />} />
                  <Route path="/subscriber-growth" element={<SubscriberGrowthPage />} />
                  <Route path="/analytics" element={<AnalyticsPage />} />
                  <Route path="/growth-advisor" element={<GrowthAdvisorPage />} />
                  <Route path="/videos" element={<VideosPage />} />
                  <Route path="/videos/:videoDocId" element={<VideoDetailPage />} />
                  <Route path="/seo-studio" element={<SeoStudioPage />} />
                  <Route path="/keywords" element={<KeywordsPage />} />
                  <Route path="/thumbnails" element={<ThumbnailsPage />} />
                  <Route path="/trending" element={<TrendingRadarPage />} />
                  <Route path="/comments" element={<CommentsPage />} />
                  <Route path="/calendar" element={<CalendarPage />} />
                  <Route path="/scheduler" element={<Navigate to="/calendar" replace />} />
                  <Route path="/ideas" element={<IdeasVaultPage />} />
                  <Route path="/monetization" element={<MonetizationPage />} />
                  <Route path="/copyright-policy" element={<CopyrightPolicyPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route path="/storage" element={<StoragePage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </ToastProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
