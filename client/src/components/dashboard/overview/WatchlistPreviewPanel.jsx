import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark } from 'lucide-react';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { SimulatedBadge } from '@/components/markets/SimulatedBadge';
import { Button } from '@/components/ui/button';
import { useWatchlistQuery } from '@/hooks/useMarketQueries';
import { useMarketSymbolSubscription } from '@/hooks/useMarketSocket';
import { getAuthErrorMessage } from '@/services/authService';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';
import { useMarketUiStore } from '@/stores/useMarketUiStore';

function WatchlistPreviewRow({ item, onOpen }) {
  const liveEntry = useMarketStreamStore(
    (state) => state.symbolsByTicker[item.symbol],
  );
  const connectionState = useMarketStreamStore((state) => state.connectionState);
  const isSubscribed = useMarketStreamStore((state) =>
    state.serverSubscribedSymbols.includes(item.symbol),
  );

  const quote = liveEntry?.quote || item;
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

export function WatchlistPreviewPanel({ isLoading = false }) {
  const navigate = useNavigate();
  const setSelectedSymbol = useMarketUiStore((state) => state.setSelectedSymbol);

  const watchlistQuery = useWatchlistQuery();
  const previewItems = useMemo(
    () => (watchlistQuery.data?.items || []).slice(0, 5),
    [watchlistQuery.data],
  );
  const previewSymbols = useMemo(
    () => previewItems.map((item) => item.symbol),
    [previewItems],
  );

  useMarketSymbolSubscription('overview-watchlist', previewSymbols, 40);

  return (
    <DashboardSectionCard
      title="Watchlist Preview"
      description="Your saved simulated equities synced across REST and Socket.IO."
      badgeText="Simulated"
      badgeVariant="default"
      headerAction={
        <Link
          to="/dashboard/watchlist"
          className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#B8FF65] hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
        >
          <span>Manage</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {isLoading || watchlistQuery.isLoading ? (
        <DashboardLoadingState rows={2} />
      ) : watchlistQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            watchlistQuery.error,
            'Unable to load watchlist preview.',
          )}
          onRetry={() => watchlistQuery.refetch()}
        />
      ) : previewItems.length === 0 ? (
        <DashboardEmptyState
          icon={Bookmark}
          statusTag="Saved Empty"
          title="No watchlist symbols saved"
          description="Track instruments in Markets to pin quick live quotes here."
          action={
            <Button variant="secondary" size="sm" asChild>
              <Link to="/dashboard/markets">Browse Markets</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-2">
          {previewItems.map((item) => (
            <WatchlistPreviewRow
              key={item.symbol}
              item={item}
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
