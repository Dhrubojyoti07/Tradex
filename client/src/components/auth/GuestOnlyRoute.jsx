import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  bootstrapAuthSession,
  hasCsrfCookieHint,
} from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';

export function GuestOnlyRoute() {
  const location = useLocation();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const authStatus = useAuthStore((state) => state.authStatus);

  useEffect(() => {
    if (!isAuthenticated && authStatus === 'idle' && hasCsrfCookieHint()) {
      bootstrapAuthSession();
    }
  }, [authStatus, isAuthenticated]);

  if (isAuthenticated) {
    const target = location.state?.from?.pathname || '/dashboard';
    return <Navigate to={target} replace />;
  }

  return <Outlet />;
}
