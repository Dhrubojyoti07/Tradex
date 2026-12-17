import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { Activity, Settings } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardErrorState } from '@/components/dashboard/DashboardStateView';
import { AccountMetricsGrid } from '@/components/dashboard/overview/AccountMetricsGrid';
import { MarketOverviewPanel } from '@/components/dashboard/overview/MarketOverviewPanel';
import { PortfolioAllocationPanel } from '@/components/dashboard/overview/PortfolioAllocationPanel';
import { RecentOrdersPanel } from '@/components/dashboard/overview/RecentOrdersPanel';
import { WatchlistPreviewPanel } from '@/components/dashboard/overview/WatchlistPreviewPanel';
import { MarketStatusBanner } from '@/components/markets/MarketStatusBanner';
import { Button } from '@/components/ui/button';
import {
  useApiHealthQuery,
  useCurrentUserQuery,
} from '@/hooks/useDashboardQueries';
import { MOTION_EASE, MOTION_TIMING } from '@/lib/motion';
import { getAuthErrorMessage } from '@/services/authService';
import { useAuthStore } from '@/stores/useAuthStore';

export function OverviewPage() {
  const rootRef = useRef(null);
  const storeUser = useAuthStore((state) => state.user);
  const userQuery = useCurrentUserQuery();
  const healthQuery = useApiHealthQuery();

  const activeUser = userQuery.data || storeUser;
  const isInitialProfileLoading = userQuery.isLoading && !activeUser;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return undefined;
    }

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      mm.add('(prefers-reduced-motion: reduce)', () => {
        gsap.set('[data-dashboard-reveal]', {
          opacity: 1,
          y: 0,
          clearProps: 'transform',
        });
      });

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-dashboard-reveal]', {
          y: 12,
          opacity: 0,
          duration: MOTION_TIMING.base,
          stagger: 0.06,
          ease: MOTION_EASE.entrance,
          clearProps: 'transform',
        });
      });
    }, rootRef);

    return () => {
      mm.revert();
      ctx.revert();
    };
  }, []);

  const healthStatusLabel = healthQuery.isLoading
    ? 'Checking API...'
    : healthQuery.isError
      ? 'API Unreachable'
      : 'API Connected';

  return (
    <div ref={rootRef} className="mx-auto max-w-6xl space-y-6">
      <DashboardPageHeader
        eyebrow="Simulated Workspace"
        title={
          activeUser?.name
            ? `Welcome back, ${activeUser.name}`
            : 'Trading Overview'
        }
        description="Simulated market streaming, virtual INR portfolio balances, paper orders, and watchlists are active."
        badgeText="Simulated Paper Trading Live"
        actions={
          <Button variant="secondary" size="sm" asChild>
            <Link to="/dashboard/settings">
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Account Settings</span>
            </Link>
          </Button>
        }
      />

      <div data-dashboard-reveal>
        <MarketStatusBanner compact />
      </div>

      {/* Simulated Workspace & Real API Health Bar */}
      <div
        data-dashboard-reveal
        className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#232A33] bg-[#11161C] px-4 py-3 text-xs"
      >
        <p className="text-[#8A929D]">
          <span className="font-[family-name:var(--font-mono)] uppercase tracking-wider text-[#B8FF65]">
            Simulated Environment:
          </span>{' '}
          All balances and trading surfaces represent virtual simulation state
          only. No live brokerage execution.
        </p>

        <div className="inline-flex items-center gap-2 font-[family-name:var(--font-mono)] text-[11px]">
          <Activity
            className={
              healthQuery.isError
                ? 'h-3.5 w-3.5 text-[#F87171]'
                : 'h-3.5 w-3.5 text-[#B8FF65]'
            }
            aria-hidden="true"
          />
          <span
            className={
              healthQuery.isError ? 'text-[#FCA5A5]' : 'text-[#F5F7F8]'
            }
          >
            {healthStatusLabel}
          </span>
        </div>
      </div>

      {userQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            userQuery.error,
            'Unable to verify your authenticated session.',
          )}
          onRetry={() => userQuery.refetch()}
        />
      ) : null}

      <div data-dashboard-reveal>
        <AccountMetricsGrid isLoading={isInitialProfileLoading} />
      </div>

      <div
        data-dashboard-reveal
        className="grid grid-cols-1 gap-5 xl:grid-cols-12"
      >
        <div className="space-y-5 xl:col-span-7">
          <MarketOverviewPanel isLoading={isInitialProfileLoading} />
          <RecentOrdersPanel isLoading={isInitialProfileLoading} />
        </div>

        <div className="space-y-5 xl:col-span-5">
          <WatchlistPreviewPanel isLoading={isInitialProfileLoading} />
          <PortfolioAllocationPanel isLoading={isInitialProfileLoading} />
        </div>
      </div>
    </div>
  );
}
