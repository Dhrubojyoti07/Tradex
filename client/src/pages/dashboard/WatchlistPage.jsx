import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bookmark, RefreshCw } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { MarketStatusBanner } from '@/components/markets/MarketStatusBanner';
import { MarketTable } from '@/components/markets/MarketTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useWatchlistQuery } from '@/hooks/useMarketQueries';
import { useMarketSymbolSubscription } from '@/hooks/useMarketSocket';
import { getAuthErrorMessage } from '@/services/authService';
import { MAX_ACTIVE_SOCKET_SYMBOLS } from '@/stores/useMarketStreamStore';
import { useMarketUiStore } from '@/stores/useMarketUiStore';

const MAX_WATCHLIST_LIMIT = 30;

export function WatchlistPage() {
  const navigate = useNavigate();
  const [actionError, setActionError] = useState(null);
  const setSelectedSymbol = useMarketUiStore((state) => state.setSelectedSymbol);

  const watchlistQuery = useWatchlistQuery();
  const symbols = useMemo(
    () => watchlistQuery.data?.symbols || [],
    [watchlistQuery.data],
  );
  const items = useMemo(
    () => watchlistQuery.data?.items || [],
    [watchlistQuery.data],
  );

  // Register watchlist symbols with centralized 20-symbol Socket.IO coordinator
  useMarketSymbolSubscription('watchlist-page', symbols, 70);

  const exceedsSocketWindow = symbols.length > MAX_ACTIVE_SOCKET_SYMBOLS;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <DashboardPageHeader
        eyebrow="Tracked Symbols"
        title="Watchlist"
        description="Account-scoped simulated equity watchlist persisted in MongoDB."
        badgeText={`${symbols.length} / ${MAX_WATCHLIST_LIMIT} Saved`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={watchlistQuery.isFetching}
              onClick={() => watchlistQuery.refetch()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  watchlistQuery.isFetching ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>Refresh Snapshots</span>
            </Button>
            <Button size="sm" asChild>
              <Link to="/dashboard/markets">
                <span>Browse Markets</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        }
      />

      <MarketStatusBanner />

      {exceedsSocketWindow ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#232A33] bg-[#171D23]/60 px-4 py-2.5 text-xs text-[#8A929D]">
          <span>
            Live WebSocket streaming supports up to {MAX_ACTIVE_SOCKET_SYMBOLS}{' '}
            active symbols per session. Symbols beyond the live window display
            committed REST snapshots.
          </span>
          <Badge variant="default">
            Cap {MAX_ACTIVE_SOCKET_SYMBOLS} Live / {MAX_WATCHLIST_LIMIT} Saved
          </Badge>
        </div>
      ) : null}

      {actionError ? (
        <p role="alert" className="text-xs text-[#FCA5A5]">
          {actionError}
        </p>
      ) : null}

      {watchlistQuery.isError ? (
        <DashboardErrorState
          message={getAuthErrorMessage(
            watchlistQuery.error,
            'Unable to load your saved watchlist.',
          )}
          onRetry={() => watchlistQuery.refetch()}
        />
      ) : watchlistQuery.isLoading ? (
        <DashboardLoadingState rows={4} />
      ) : items.length === 0 ? (
        <DashboardEmptyState
          icon={Bookmark}
          statusTag="Empty Watchlist"
          title="No simulated instruments saved"
          description="Save equities from the Markets directory to monitor live committed updates and quick chart snapshots here."
          action={
            <Button size="sm" asChild>
              <Link to="/dashboard/markets">Explore Simulated Markets</Link>
            </Button>
          }
        />
      ) : (
        <MarketTable
          instruments={items}
          onSelectSymbol={(inst) => {
            setSelectedSymbol(inst.symbol);
            navigate('/dashboard/markets');
          }}
          onWatchlistError={(msg) => setActionError(msg)}
        />
      )}
    </div>
  );
}
