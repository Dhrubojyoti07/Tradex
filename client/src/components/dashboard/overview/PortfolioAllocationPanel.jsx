import { Link } from 'react-router-dom';
import { ArrowRight, PieChart } from 'lucide-react';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { usePortfolioQuery } from '@/hooks/useTradingQueries';
import { formatMinorInr } from '@/lib/formatMoney';

export function PortfolioAllocationPanel({ isLoading = false }) {
  const portfolioQuery = usePortfolioQuery();
  const data = portfolioQuery.data;
  const holdings = data?.holdings || [];
  const summary = data?.summary;
  const effectiveLoading = isLoading || (portfolioQuery.isLoading && !data);

  return (
    <DashboardSectionCard
      title="Portfolio Allocation"
      description="Distribution of virtual capital across holdings and cash."
      badgeText="Simulated"
      badgeVariant={summary ? 'lime' : 'default'}
      headerAction={
        <Link
          to="/dashboard/portfolio"
          className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#B8FF65] hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
        >
          <span>View Portfolio</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {effectiveLoading ? (
        <DashboardLoadingState rows={2} />
      ) : !summary ? (
        <DashboardEmptyState
          icon={PieChart}
          statusTag="Initializing"
          title="Allocation data unavailable"
          description="Virtual position weights and cash distribution appear once your simulated wallet loads."
        />
      ) : (
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[#F5F7F8]">
              <span>Virtual Cash ({summary.cashAllocationPct.toFixed(1)}%)</span>
              <span className="font-mono-num">
                {formatMinorInr(summary.totalCashMinor)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#171D23]">
              <div
                className="h-full bg-[#B8FF65]"
                style={{ width: `${Math.min(100, Math.max(0, summary.cashAllocationPct))}%` }}
              />
            </div>
          </div>

          {holdings.slice(0, 4).map((h) => (
            <div key={h._id} className="space-y-1">
              <div className="flex items-center justify-between text-[#8A929D]">
                <span>
                  {h.symbol} ({h.allocationPct.toFixed(1)}%)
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

          {holdings.length === 0 ? (
            <p className="text-[11px] text-[#8A929D]">
              100% in virtual cash. Submit a simulated BUY order to allocate across equities.
            </p>
          ) : null}
        </div>
      )}
    </DashboardSectionCard>
  );
}
