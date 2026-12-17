import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, History } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import {
  LedgerAuditTable,
  TradesAuditTable,
} from '@/components/trading/TradeHistoryTable';
import { VirtualTradingBadge } from '@/components/trading/VirtualTradingBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLedgerQuery, useTradesQuery } from '@/hooks/useTradingQueries';
import { getAuthErrorMessage } from '@/services/authService';
import { useTradingUiStore } from '@/stores/useTradingUiStore';

export function TradeHistoryPage() {
  const historyTab = useTradingUiStore((s) => s.historyTab);
  const tradesSymbolFilter = useTradingUiStore((s) => s.tradesSymbolFilter);
  const tradesSideFilter = useTradingUiStore((s) => s.tradesSideFilter);
  const tradesPage = useTradingUiStore((s) => s.tradesPage);
  const ledgerPage = useTradingUiStore((s) => s.ledgerPage);

  const setHistoryTab = useTradingUiStore((s) => s.setHistoryTab);
  const setTradesSymbolFilter = useTradingUiStore((s) => s.setTradesSymbolFilter);
  const setTradesSideFilter = useTradingUiStore((s) => s.setTradesSideFilter);
  const setTradesPage = useTradingUiStore((s) => s.setTradesPage);
  const setLedgerPage = useTradingUiStore((s) => s.setLedgerPage);

  const tradesQuery = useTradesQuery({
    symbol: tradesSymbolFilter || undefined,
    side: tradesSideFilter || undefined,
    page: tradesPage,
    limit: 20,
  });

  const ledgerQuery = useLedgerQuery({
    symbol: tradesSymbolFilter || undefined,
    page: ledgerPage,
    limit: 25,
  });

  const trades = useMemo(() => tradesQuery.data?.items || [], [tradesQuery.data]);
  const tradesPagination = tradesQuery.data?.pagination || {
    page: 1,
    total: 0,
    totalPages: 1,
  };

  const ledgerEntries = useMemo(
    () => ledgerQuery.data?.items || [],
    [ledgerQuery.data],
  );
  const ledgerPagination = ledgerQuery.data?.pagination || {
    page: 1,
    total: 0,
    totalPages: 1,
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <DashboardPageHeader
        eyebrow="Audit Ledger"
        title="Trade History"
        description="Chronological record of executed virtual fills, realized P&L snapshots, and immutable cash/holding ledger entries."
        badgeText="Simulated Audit Trail"
        actions={
          <Button variant="primary" size="sm" asChild>
            <Link to="/dashboard/markets">
              <span>Place Simulated Trade</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      <VirtualTradingBadge />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-2 rounded-md border border-[#232A33] bg-[#11161C] p-1 sm:inline-flex sm:w-auto">
          <button
            type="button"
            onClick={() => setHistoryTab('trades')}
            className={`rounded-sm px-3 py-1.5 text-center text-xs font-medium transition-colors ${
              historyTab === 'trades'
                ? 'bg-[#B8FF65] text-[#0B0E11]'
                : 'text-[#8A929D] hover:text-[#F5F7F8]'
            }`}
          >
            Executed Fills ({tradesPagination.total})
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab('ledger')}
            className={`rounded-sm px-3 py-1.5 text-center text-xs font-medium transition-colors ${
              historyTab === 'ledger'
                ? 'bg-[#B8FF65] text-[#0B0E11]'
                : 'text-[#8A929D] hover:text-[#F5F7F8]'
            }`}
          >
            Immutable Cash Ledger ({ledgerPagination.total})
          </button>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <Input
            type="search"
            value={tradesSymbolFilter}
            onChange={(e) => setTradesSymbolFilter(e.target.value)}
            placeholder="Filter symbol..."
            aria-label="Filter history by symbol"
            className="w-full sm:w-36"
          />
          {historyTab === 'trades' ? (
            <select
              aria-label="Filter fills by side"
              value={tradesSideFilter}
              onChange={(e) => setTradesSideFilter(e.target.value)}
              className="h-9 w-full rounded-md border border-[#232A33] bg-[#0B0E11] px-3 text-xs text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:w-auto"
            >
              <option value="">All Sides</option>
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          ) : null}
        </div>
      </div>

      {historyTab === 'trades' ? (
        <DashboardSectionCard
          title="Completed Virtual Executions"
          description="Executed fills matched under FIFO price-time priority."
          badgeText="Simulated Trades"
        >
          {tradesQuery.isError ? (
            <DashboardErrorState
              message={getAuthErrorMessage(
                tradesQuery.error,
                'Unable to load executed trade history.',
              )}
              onRetry={() => tradesQuery.refetch()}
            />
          ) : tradesQuery.isLoading ? (
            <DashboardLoadingState rows={5} />
          ) : trades.length === 0 ? (
            <DashboardEmptyState
              icon={History}
              statusTag="No Executions"
              title="No virtual fills executed yet"
              description="Submitted orders that match book or simulated liquidity will appear here with fill prices, fees, and realized P&L."
            />
          ) : (
            <>
              <TradesAuditTable trades={trades} />
              {tradesPagination.totalPages > 1 ? (
                <div className="mt-4 flex items-center justify-between border-t border-[#232A33] pt-3 text-xs text-[#8A929D]">
                  <span>
                    Page {tradesPagination.page} of {tradesPagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={tradesPagination.page <= 1}
                      onClick={() =>
                        setTradesPage(Math.max(1, tradesPagination.page - 1))
                      }
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Prev</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={tradesPagination.page >= tradesPagination.totalPages}
                      onClick={() =>
                        setTradesPage(
                          Math.min(tradesPagination.totalPages, tradesPagination.page + 1),
                        )
                      }
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </DashboardSectionCard>
      ) : (
        <DashboardSectionCard
          title="Immutable Virtual Account Ledger"
          description="Append-only accounting sequence tracking initial capital, reservations, settlements, and releases."
          badgeText="Immutable"
          badgeVariant="lime"
        >
          {ledgerQuery.isError ? (
            <DashboardErrorState
              message={getAuthErrorMessage(
                ledgerQuery.error,
                'Unable to load virtual account ledger.',
              )}
              onRetry={() => ledgerQuery.refetch()}
            />
          ) : ledgerQuery.isLoading ? (
            <DashboardLoadingState rows={5} />
          ) : ledgerEntries.length === 0 ? (
            <DashboardEmptyState
              icon={BookOpen}
              statusTag="No Entries"
              title="No ledger entries match your filter"
              description="Virtual balance changes are appended sequentially for every reservation, fill, and release."
            />
          ) : (
            <>
              <LedgerAuditTable entries={ledgerEntries} />
              {ledgerPagination.totalPages > 1 ? (
                <div className="mt-4 flex items-center justify-between border-t border-[#232A33] pt-3 text-xs text-[#8A929D]">
                  <span>
                    Page {ledgerPagination.page} of {ledgerPagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={ledgerPagination.page <= 1}
                      onClick={() =>
                        setLedgerPage(Math.max(1, ledgerPagination.page - 1))
                      }
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Prev</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={ledgerPagination.page >= ledgerPagination.totalPages}
                      onClick={() =>
                        setLedgerPage(
                          Math.min(ledgerPagination.totalPages, ledgerPagination.page + 1),
                        )
                      }
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </DashboardSectionCard>
      )}
    </div>
  );
}
