import { useEffect, useMemo, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { CandlestickChartPanel } from '@/components/markets/CandlestickChartPanel';
import { InstrumentDetailHeader } from '@/components/markets/InstrumentDetailHeader';
import { MarketStatusBanner } from '@/components/markets/MarketStatusBanner';
import { MarketTable } from '@/components/markets/MarketTable';
import { OrderTicket } from '@/components/trading/OrderTicket';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useInstrumentDetailQuery,
  useInstrumentsQuery,
} from '@/hooks/useMarketQueries';
import { useMarketSymbolSubscription } from '@/hooks/useMarketSocket';
import { getAuthErrorMessage } from '@/services/authService';
import {
  MARKET_CATEGORIES,
  MARKET_SECTORS,
  useMarketUiStore,
} from '@/stores/useMarketUiStore';

export function MarketsPage() {
  const searchQuery = useMarketUiStore((state) => state.searchQuery);
  const sector = useMarketUiStore((state) => state.sector);
  const category = useMarketUiStore((state) => state.category);
  const page = useMarketUiStore((state) => state.page);
  const limit = useMarketUiStore((state) => state.limit);
  const selectedSymbol = useMarketUiStore((state) => state.selectedSymbol);

  const setSearchQuery = useMarketUiStore((state) => state.setSearchQuery);
  const setSector = useMarketUiStore((state) => state.setSector);
  const setCategory = useMarketUiStore((state) => state.setCategory);
  const setPage = useMarketUiStore((state) => state.setPage);
  const setSelectedSymbol = useMarketUiStore((state) => state.setSelectedSymbol);
  const resetFilters = useMarketUiStore((state) => state.resetFilters);

  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [watchlistAlert, setWatchlistAlert] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== searchQuery) {
        setSearchQuery(localSearch);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [localSearch, searchQuery, setSearchQuery]);

  const instrumentsQuery = useInstrumentsQuery({
    q: searchQuery,
    sector,
    category,
    page,
    limit,
  });

  const instruments = useMemo(
    () => instrumentsQuery.data?.instruments || [],
    [instrumentsQuery.data],
  );
  const pagination = instrumentsQuery.data?.pagination || {
    page: 1,
    limit,
    total: 0,
    totalPages: 1,
  };

  const detailQuery = useInstrumentDetailQuery(selectedSymbol);

  const activeDetailInstrument = useMemo(() => {
    const fromList = instruments.find((item) => item.symbol === selectedSymbol);
    return fromList || detailQuery.data || instruments[0] || null;
  }, [detailQuery.data, instruments, selectedSymbol]);

  const effectiveSelectedSymbol =
    activeDetailInstrument?.symbol || selectedSymbol;

  const visibleRowSymbols = useMemo(
    () => instruments.map((inst) => inst.symbol),
    [instruments],
  );

  // Centralized priority subscriptions: active chart ticker highest, then visible directory rows
  useMarketSymbolSubscription(
    'markets-selected',
    effectiveSelectedSymbol ? [effectiveSelectedSymbol] : [],
    100,
  );
  useMarketSymbolSubscription('markets-table', visibleRowSymbols, 80);

  const hasActiveFilters = Boolean(searchQuery || sector || category);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <DashboardPageHeader
        eyebrow="Simulated Equities"
        title="Markets"
        description="Search fictional simulated equities, inspect committed price movements, and monitor multi-interval candlestick charts."
        badgeText="Simulated Only"
      />

      <MarketStatusBanner />

      {activeDetailInstrument ? (
        <div className="space-y-5">
          <InstrumentDetailHeader instrument={activeDetailInstrument} />
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <CandlestickChartPanel symbol={activeDetailInstrument.symbol} />
            </div>
            <div className="xl:col-span-4">
              <OrderTicket
                key={activeDetailInstrument.symbol}
                instrument={activeDetailInstrument}
              />
            </div>
          </div>
        </div>
      ) : null}

      <div className="space-y-4 rounded-md border border-[#232A33] bg-[#11161C] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#8A929D]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search ticker or company..."
              aria-label="Search simulated instruments"
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <select
              aria-label="Filter by sector"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="h-9 w-full rounded-md border border-[#232A33] bg-[#0B0E11] px-3 text-xs text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:w-auto"
            >
              <option value="">All Sectors</option>
              {MARKET_SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by tier"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 w-full rounded-md border border-[#232A33] bg-[#0B0E11] px-3 text-xs text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:w-auto"
            >
              <option value="">All Tiers</option>
              {MARKET_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="col-span-2 w-full sm:col-span-1 sm:w-auto"
                onClick={() => {
                  setLocalSearch('');
                  resetFilters();
                }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </Button>
            ) : null}
          </div>
        </div>

        {watchlistAlert ? (
          <p role="alert" className="text-xs text-[#FCA5A5]">
            {watchlistAlert}
          </p>
        ) : null}

        {instrumentsQuery.isError ? (
          <DashboardErrorState
            message={getAuthErrorMessage(
              instrumentsQuery.error,
              'Unable to load simulated instruments.',
            )}
            onRetry={() => instrumentsQuery.refetch()}
          />
        ) : instrumentsQuery.isLoading ? (
          <DashboardLoadingState rows={5} />
        ) : instruments.length === 0 ? (
          <DashboardEmptyState
            icon={Activity}
            statusTag="No Matches"
            title="No simulated instruments match your filter"
            description="Try clearing search keywords or resetting sector and tier filters."
            action={
              hasActiveFilters ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setLocalSearch('');
                    resetFilters();
                  }}
                >
                  Reset Filters
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <MarketTable
              instruments={instruments}
              selectedSymbol={effectiveSelectedSymbol}
              onSelectSymbol={(inst) => {
                setWatchlistAlert(null);
                setSelectedSymbol(inst.symbol);
              }}
              onWatchlistError={(msg) => setWatchlistAlert(msg)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#8A929D]">
              <span className="font-mono-num">
                Showing {instruments.length} of {pagination.total} simulated
                instruments (Page {pagination.page} / {pagination.totalPages})
              </span>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage(pagination.page - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage(pagination.page + 1)}
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
