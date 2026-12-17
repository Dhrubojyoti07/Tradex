import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { bootstrapAuthSession } from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';

export function ProtectedRoute() {
  const location = useLocation();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const authStatus = useAuthStore((state) => state.authStatus);

  useEffect(() => {
    if (!isAuthenticated && authStatus === 'idle') {
      bootstrapAuthSession();
    }
  }, [authStatus, isAuthenticated]);

  if (isAuthenticated) {
    return <Outlet />;
  }

  if (authStatus === 'idle' || authStatus === 'checking') {
    return (
      <div
        className="flex min-h-[60vh] items-center justify-center bg-[#0B0E11] px-4"
        role="status"
        aria-live="polite"
      >
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.2em] text-[#8A929D]">
          Verifying session...
        </p>
      </div>
    );
  }

  return <Navigate to="/login" replace state={{ from: location }} />;
}
