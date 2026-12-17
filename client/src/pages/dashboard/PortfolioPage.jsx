import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { AccountSummary } from '@/components/trading/AccountSummary';
import { PortfolioHoldingsTable } from '@/components/trading/PortfolioHoldingsTable';
import { VirtualTradingBadge } from '@/components/trading/VirtualTradingBadge';
import { Button } from '@/components/ui/button';
import { useMarketSymbolSubscription } from '@/hooks/useMarketSocket';
import { usePortfolioQuery } from '@/hooks/useTradingQueries';
import { formatMinorInr } from '@/lib/formatMoney';
import { getAuthErrorMessage } from '@/services/authService';

export function PortfolioPage() {
  const portfolioQuery = usePortfolioQuery();
  const data = portfolioQuery.data;
  const holdings = useMemo(() => data?.holdings || [], [data?.holdings]);

  const holdingSymbols = useMemo(
    () => holdings.map((h) => h.symbol),
    [holdings],
  );
  useMarketSymbolSubscription('portfolio-holdings', holdingSymbols, 70);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <DashboardPageHeader
        eyebrow="Simulated Holdings"
        title="Portfolio"
        description="Server-authoritative virtual cash balances, average cost basis, unrealized P&L, and simulated position allocation."
        badgeText="Simulated • Virtual INR"
        actions={
          <Button variant="primary" size="sm" asChild>
            <Link to="/dashboard/markets">
              <span>Trade Simulated Markets</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      <VirtualTradingBadge />

      {portfolioQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            portfolioQuery.error,
            'Unable to load simulated portfolio snapshot.',
          )}
          onRetry={() => portfolioQuery.refetch()}
        />
      ) : null}

      <AccountSummary
        summary={data?.summary}
        isLoading={portfolioQuery.isLoading}
      />

      <DashboardSectionCard
        title="Open Simulated Positions"
        description="Weighted average cost basis in integer minor units marked against committed market quotes."
        badgeText={`${holdings.length} Active`}
        badgeVariant={holdings.length > 0 ? 'lime' : 'default'}
      >
        {portfolioQuery.isLoading ? (
          <DashboardLoadingState rows={4} />
        ) : holdings.length === 0 ? (
          <DashboardEmptyState
            icon={Briefcase}
            statusTag="No Open Holdings"
            title="No simulated shares held yet"
            description="Submit a simulated BUY order from Markets to build virtual positions and track unrealized gains or losses."
            action={
              <Button variant="secondary" size="sm" asChild>
                <Link to="/dashboard/markets">Explore Simulated Markets</Link>
              </Button>
            }
          />
        ) : (
          <PortfolioHoldingsTable holdings={holdings} />
        )}
      </DashboardSectionCard>

      {data?.summary ? (
        <DashboardSectionCard
          title="Capital Allocation Breakdown"
          description="Cash reserve weight versus invested virtual equity."
          badgeText="Simulated"
        >
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <div className="flex justify-between text-[#F5F7F8]">
                <span>Virtual Cash ({data.summary.cashAllocationPct.toFixed(2)}%)</span>
                <span className="font-mono-num">
                  {formatMinorInr(data.summary.totalCashMinor)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#171D23]">
                <div
                  className="h-full bg-[#B8FF65]"
                  style={{ width: `${Math.min(100, Math.max(0, data.summary.cashAllocationPct))}%` }}
                />
              </div>
            </div>
            {holdings.map((h) => (
              <div key={h._id} className="space-y-1.5">
                <div className="flex justify-between text-[#8A929D]">
                  <span>
                    {h.symbol} ({h.allocationPct.toFixed(2)}%)
                  </span>
                  <span className="font-mono-num text-[#F5F7F8]">
                    {formatMinorInr(h.marketValueMinor)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#171D23]">
                  <div
                    className="h-full bg-[#38BDF8]"
                    style={{ width: `${Math.min(100, Math.max(0, h.allocationPct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </DashboardSectionCard>
      ) : null}
    </div>
  );
}
