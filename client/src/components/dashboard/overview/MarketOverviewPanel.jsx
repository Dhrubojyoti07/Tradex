import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight } from 'lucide-react';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { SimulatedBadge } from '@/components/markets/SimulatedBadge';
import { useInstrumentsQuery } from '@/hooks/useMarketQueries';
import { useMarketSymbolSubscription } from '@/hooks/useMarketSocket';
import { getAuthErrorMessage } from '@/services/authService';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';
import { useMarketUiStore } from '@/stores/useMarketUiStore';

function OverviewMarketRow({ instrument, onOpen }) {
  const liveEntry = useMarketStreamStore(
    (state) => state.symbolsByTicker[instrument.symbol],
  );
  const connectionState = useMarketStreamStore((state) => state.connectionState);
  const isSubscribed = useMarketStreamStore((state) =>
    state.serverSubscribedSymbols.includes(instrument.symbol),
  );

  const quote = liveEntry?.quote || instrument;
  const isLive = connectionState === 'connected' && isSubscribed;
  const changeMinor = quote.changeMinor ?? 0;
  const isPositive = changeMinor >= 0;
  const sign = changeMinor > 0 ? '+' : '';

  return (
    <button
      type="button"
      onClick={() => onOpen(quote.symbol)}
      className="flex w-full items-center justify-between gap-3 rounded-md border border-[#232A33] bg-[#0B0E11] px-3.5 py-2.5 text-left transition-colors hover:border-[#313B47] hover:bg-[#171D23]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-[family-name:var(--font-heading)] text-xs font-semibold text-[#F5F7F8]">
            {quote.symbol}
          </span>
          <SimulatedBadge live={isLive} snapshotOnly={!isLive} />
        </div>
        <p className="mt-0.5 truncate text-[11px] text-[#8A929D]">{quote.name}</p>
      </div>

      <div className="shrink-0 text-right">
        <p className="font-mono-num text-xs font-semibold text-[#F5F7F8]">
          ₹{(quote.price ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
        <p
          className={`font-mono-num text-[11px] ${
            isPositive ? 'text-[#B8FF65]' : 'text-[#F87171]'
          }`}
        >
          {sign}
          {(quote.changePercent ?? 0).toFixed(2)}%
        </p>
      </div>
    </button>
  );
}

export function MarketOverviewPanel({ isLoading = false }) {
  const navigate = useNavigate();
  const setSelectedSymbol = useMarketUiStore((state) => state.setSelectedSymbol);

  const instrumentsQuery = useInstrumentsQuery({ page: 1, limit: 5 });
  const instruments = useMemo(
    () => instrumentsQuery.data?.instruments || [],
    [instrumentsQuery.data],
  );
  const previewSymbols = useMemo(
    () => instruments.map((item) => item.symbol),
    [instruments],
  );

  useMarketSymbolSubscription('overview-markets', previewSymbols, 50);

  return (
    <DashboardSectionCard
      title="Market Overview"
      description="Committed simulated equities snapshot with live Socket.IO updates when connected."
      badgeText="Simulated"
      badgeVariant="lime"
      headerAction={
        <Link
          to="/dashboard/markets"
          className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#B8FF65] hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
        >
          <span>Open Markets</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {isLoading || instrumentsQuery.isLoading ? (
        <DashboardLoadingState rows={3} />
      ) : instrumentsQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            instrumentsQuery.error,
            'Unable to load simulated market overview.',
          )}
          onRetry={() => instrumentsQuery.refetch()}
        />
      ) : instruments.length === 0 ? (
        <DashboardEmptyState
          icon={Activity}
          statusTag="No Instruments"
          title="No simulated instruments available"
          description="Simulated market seed data will display here once initialized by the active simulation leader."
        />
      ) : (
        <div className="space-y-2">
          {instruments.map((inst) => (
            <OverviewMarketRow
              key={inst.symbol}
              instrument={inst}
              onOpen={(symbol) => {
                setSelectedSymbol(symbol);
                navigate('/dashboard/markets');
              }}
            />
          ))}
        </div>
      )}
    </DashboardSectionCard>
  );
}
