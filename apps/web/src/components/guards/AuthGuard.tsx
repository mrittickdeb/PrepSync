import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';

interface AuthGuardProps {
  children: ReactNode;
  requireOnboarding?: boolean;
}

export default function AuthGuard({ children, requireOnboarding = false }: AuthGuardProps) {
  const { isAuthenticated, isLoading, user, refreshAuth } = useAuthStore();
  const location = useLocation();

  // Try to refresh auth on mount
  useEffect(() => {
    if (!isAuthenticated && isLoading) {
      refreshAuth();
    }
  }, [isAuthenticated, isLoading, refreshAuth]);

  // Keep transition clean while session hydrates without flashing a spinner
  if (isLoading) {
    return <div className="min-h-screen bg-bg-base" />;
  }

  // Not authenticated
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Require onboarding
  if (requireOnboarding && user && !user.onboardingComplete) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}
