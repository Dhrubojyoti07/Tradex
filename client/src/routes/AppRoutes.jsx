import { lazy, Suspense } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { GuestOnlyRoute } from '@/components/auth/GuestOnlyRoute';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { PublicLayout } from '@/layouts/PublicLayout';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { VerifyEmailPage } from '@/pages/VerifyEmailPage';
import { MarketsPage } from '@/pages/dashboard/MarketsPage';
import { OrdersPage } from '@/pages/dashboard/OrdersPage';
import { OverviewPage } from '@/pages/dashboard/OverviewPage';
import { PortfolioPage } from '@/pages/dashboard/PortfolioPage';
import { SettingsPage } from '@/pages/dashboard/SettingsPage';
import { TradeHistoryPage } from '@/pages/dashboard/TradeHistoryPage';
import { WatchlistPage } from '@/pages/dashboard/WatchlistPage';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useUiStore } from '@/stores/useUiStore';

const CinematicIntro = lazy(
  () => import('@/components/intro/CinematicIntro'),
);

function IntroGate() {
  const { pathname } = useLocation();
  const introOverlayOpen = useUiStore((state) => state.introOverlayOpen);
  const prefersReducedMotion = useReducedMotion();

  const shouldRenderIntro =
    introOverlayOpen && !prefersReducedMotion && pathname === '/';

  if (!shouldRenderIntro) {
    return null;
  }

  return (
    <Suspense
      fallback={
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden bg-[#0B0E11]"
        />
      }
    >
      <CinematicIntro />
    </Suspense>
  );
}

export function AppRoutes() {
  return (
    <BrowserRouter>
      <IntroGate />
      <Routes>
        <Route element={<GuestOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Route>

        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<OverviewPage />} />
            <Route path="markets" element={<MarketsPage />} />
            <Route path="watchlist" element={<WatchlistPage />} />
            <Route path="portfolio" element={<PortfolioPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="history" element={<TradeHistoryPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
