import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AppLayout, CommunityLayout } from '@/components/layout';
import { Spinner, ToastProvider } from '@/components/ui';
import AuthGuard from '@/components/guards/AuthGuard';
import { useAuthStore } from '@/stores/authStore';
import {
  SignupPage,
  LoginPage,
  VerifyEmailPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  OnboardingPage,
  AuthCallbackPage,
} from '@/features/auth';

// Lazy-loaded heavy workspace & community routes
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const AIRoomPage = lazy(() => import('@/features/ai-room/AIRoomPage'));
const EvaluationReportPage = lazy(() => import('@/features/ai-room/EvaluationReportPage'));
const PeerRoomPage = lazy(() => import('@/features/peer-room/PeerRoomPage'));
const PeerRoomCallPage = lazy(() => import('@/features/peer-room/PeerRoomCallPage'));
const JoinRoomPage = lazy(() => import('@/features/peer-room/JoinRoomPage'));
const DomainGroupsPage = lazy(() => import('@/features/groups/DomainGroupsPage'));
const GroupCallPage = lazy(() => import('@/features/groups/GroupCallPage'));
const DMsPage = lazy(() => import('@/features/dms/DMsPage'));
const DMCallPage = lazy(() => import('@/features/dms/DMCallPage'));
const SessionHistoryPage = lazy(() => import('@/features/history/SessionHistoryPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));

// Lazy-loaded Community Hub routes
const SocialFeedPage = lazy(() => import('@/features/feed/SocialFeedPage'));
const ExploreCommunitiesPage = lazy(() => import('@/features/communities/ExploreCommunitiesPage'));
const CommunityDetailPage = lazy(() => import('@/features/communities/CommunityDetailPage'));
const VideoCatalogPage = lazy(() => import('@/features/watch/VideoCatalogPage'));
const VideoDetailPage = lazy(() => import('@/features/watch/VideoDetailPage'));
const LiveStreamsPage = lazy(() => import('@/features/stream/LiveStreamsPage'));
const LiveStreamViewPage = lazy(() => import('@/features/stream/LiveStreamViewPage'));

function RouteLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <Spinner size="lg" />
    </div>
  );
}

function PeerRoomRoute() {
  const { isAuthenticated, isLoading, refreshAuth } = useAuthStore();

  useEffect(() => {
    if (!isAuthenticated && isLoading) {
      refreshAuth();
    }
  }, [isAuthenticated, isLoading, refreshAuth]);

  if (isLoading) {
    return <RouteLoader />;
  }

  if (isAuthenticated) {
    return (
      <AuthGuard requireOnboarding>
        <AppLayout />
      </AuthGuard>
    );
  }

  return <Outlet />;
}

const LandingPage = lazy(() => import('@/features/landing/LandingPage'));

export default function App() {
  return (
    <ToastProvider>
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />

          {/* Auth callback (magic link / Google OAuth) */}
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/auth/magic" element={<Navigate to="/login" replace />} />
          <Route path="/room/:inviteCode" element={<JoinRoomPage />} />

          {/* Peer room supports both authenticated hosts (inside AppLayout) and invited guests */}
          <Route element={<PeerRoomRoute />}>
            <Route path="/peer-room/:inviteCode" element={<PeerRoomPage />} />
          </Route>

          {/* Protected routes (inside app layout + auth guard) */}
          <Route
            element={
              <AuthGuard requireOnboarding>
                <AppLayout />
              </AuthGuard>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route
              path="/ai-room"
              element={
                <div className="flex flex-col items-center justify-center py-20">
                  <div className="w-16 h-16 rounded-full bg-accent-dim flex items-center justify-center mb-6">
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 2a4 4 0 0 1 4 4v2a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4z" />
                      <path d="M16 14H8a4 4 0 0 0-4 4v2h16v-2a4 4 0 0 0-4-4z" />
                    </svg>
                  </div>
                  <h2 className="text-display text-text-primary font-sans mb-3">AI Interview Simulator</h2>
                  <p className="text-body text-text-secondary mb-8 max-w-md text-center">
                    Practice realistic technical and behavioral interviews with an AI interviewer. Get detailed feedback on your performance.
                  </p>
                  <button
                    onClick={() => document.dispatchEvent(new CustomEvent('open-new-session'))}
                    className="px-6 py-3 bg-accent text-text-inverse rounded-md font-medium hover:bg-[#00BBDF] transition-colors"
                    style={{ cursor: 'pointer' }}
                  >
                    Start New Session
                  </button>
                </div>
              }
            />
            <Route path="/ai-room/:sessionId" element={<AIRoomPage />} />
            <Route path="/ai-room/:sessionId/report" element={<EvaluationReportPage />} />
            <Route path="/peer-room" element={<PeerRoomPage />} />
            <Route path="/groups" element={<DomainGroupsPage />} />
            <Route path="/groups/:groupId" element={<DomainGroupsPage />} />
            <Route path="/dms" element={<DMsPage />} />
            <Route path="/dms/:threadId" element={<DMsPage />} />
            <Route path="/history" element={<SessionHistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          {/* Community Hub routes (inside community layout + auth guard) */}
          <Route
            element={
              <AuthGuard requireOnboarding>
                <CommunityLayout />
              </AuthGuard>
            }
          >
            <Route path="/community/feed" element={<SocialFeedPage />} />
            <Route path="/community/explore" element={<ExploreCommunitiesPage />} />
            <Route path="/community/explore/:communityId" element={<CommunityDetailPage />} />
            <Route path="/community/watch" element={<VideoCatalogPage />} />
            <Route path="/community/watch/:videoId" element={<VideoDetailPage />} />
            <Route path="/community/live" element={<LiveStreamsPage />} />
          </Route>

          {/* Full-viewport Kick-style Live Broadcast Theater */}
          <Route
            path="/community/live/:streamId"
            element={
              <AuthGuard requireOnboarding>
                <LiveStreamViewPage />
              </AuthGuard>
            }
          />
          <Route path="/dm-call/:threadId" element={<DMCallPage />} />
          <Route path="/group-call/:groupId" element={<GroupCallPage />} />
          <Route path="/stream-view/:streamId" element={<LiveStreamViewPage />} />
          <Route path="/peer-room-call/:inviteCode" element={<PeerRoomCallPage />} />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ToastProvider>
  );
}
