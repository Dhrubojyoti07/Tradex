import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, ListOrdered, X } from 'lucide-react';
import { DashboardPageHeader } from '@/components/dashboard/DashboardPageHeader';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardErrorState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { OrderTable } from '@/components/trading/OrderTable';
import { VirtualTradingBadge } from '@/components/trading/VirtualTradingBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useOrdersQuery } from '@/hooks/useTradingQueries';
import { getAuthErrorMessage } from '@/services/authService';
import { useTradingUiStore } from '@/stores/useTradingUiStore';

const ORDER_STATUS_FILTERS = [
  { value: '', label: 'All Statuses' },
  { value: 'OPEN', label: 'Open' },
  { value: 'PARTIALLY_FILLED', label: 'Partially Filled' },
  { value: 'FILLED', label: 'Filled' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'REJECTED', label: 'Rejected' },
];

export function OrdersPage() {
  const orderStatusFilter = useTradingUiStore((s) => s.orderStatusFilter);
  const orderSymbolFilter = useTradingUiStore((s) => s.orderSymbolFilter);
  const orderSideFilter = useTradingUiStore((s) => s.orderSideFilter);
  const ordersPage = useTradingUiStore((s) => s.ordersPage);

  const setOrderStatusFilter = useTradingUiStore((s) => s.setOrderStatusFilter);
  const setOrderSymbolFilter = useTradingUiStore((s) => s.setOrderSymbolFilter);
  const setOrderSideFilter = useTradingUiStore((s) => s.setOrderSideFilter);
  const setOrdersPage = useTradingUiStore((s) => s.setOrdersPage);

  const ordersQuery = useOrdersQuery({
    status: orderStatusFilter || undefined,
    symbol: orderSymbolFilter || undefined,
    side: orderSideFilter || undefined,
    page: ordersPage,
    limit: 20,
  });

  const orders = useMemo(
    () => ordersQuery.data?.items || [],
    [ordersQuery.data],
  );
  const pagination = ordersQuery.data?.pagination || {
    page: 1,
    total: 0,
    totalPages: 1,
  };

  const hasFilters = Boolean(
    orderStatusFilter || orderSymbolFilter || orderSideFilter,
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <DashboardPageHeader
        eyebrow="Execution Queue"
        title="Orders"
        description="Inspect open, filled, and cancelled simulated orders. Cancel resting limit orders to release reserved virtual funds or shares."
        badgeText="Simulated • IOC & GTC"
        actions={
          <Button variant="primary" size="sm" asChild>
            <Link to="/dashboard/markets">
              <span>New Simulated Order</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      <VirtualTradingBadge />

      <DashboardSectionCard
        title="Simulated Order Book Queue"
        description="Price-time FIFO persisted order ledger."
        badgeText={`${pagination.total} Orders`}
      >
        <div className="mb-4 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Input
            type="search"
            value={orderSymbolFilter}
            onChange={(e) => setOrderSymbolFilter(e.target.value)}
            placeholder="Filter symbol..."
            aria-label="Filter orders by symbol"
            className="w-full sm:w-44"
          />

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <select
              aria-label="Filter orders by status"
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="h-9 w-full rounded-md border border-[#232A33] bg-[#0B0E11] px-3 text-xs text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:w-auto"
            >
              {ORDER_STATUS_FILTERS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter orders by side"
              value={orderSideFilter}
              onChange={(e) => setOrderSideFilter(e.target.value)}
              className="h-9 w-full rounded-md border border-[#232A33] bg-[#0B0E11] px-3 text-xs text-[#F5F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:w-auto"
            >
              <option value="">All Sides</option>
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          </div>

          {hasFilters ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => {
                setOrderStatusFilter('');
                setOrderSymbolFilter('');
                setOrderSideFilter('');
              }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </Button>
          ) : null}
        </div>

        {ordersQuery.isError ? (
          <DashboardErrorState
            message={getAuthErrorMessage(
              ordersQuery.error,
              'Unable to load simulated orders.',
            )}
            onRetry={() => ordersQuery.refetch()}
          />
        ) : ordersQuery.isLoading ? (
          <DashboardLoadingState rows={5} />
        ) : orders.length === 0 ? (
          <DashboardEmptyState
            icon={ListOrdered}
            statusTag={hasFilters ? 'No Matches' : 'Empty Queue'}
            title={
              hasFilters
                ? 'No orders match these filters'
                : 'No simulated orders placed yet'
            }
            description="Submit a simulated market or limit order on the Markets page to inspect execution status and fill prices."
            action={
              <Button variant="secondary" size="sm" asChild>
                <Link to="/dashboard/markets">Go to Markets</Link>
              </Button>
            }
          />
        ) : (
          <>
            <OrderTable orders={orders} />

            {pagination.totalPages > 1 ? (
              <div className="mt-4 flex items-center justify-between border-t border-[#232A33] pt-3 text-xs text-[#8A929D]">
                <span>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page <= 1}
                    onClick={() => setOrdersPage(Math.max(1, pagination.page - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() =>
                      setOrdersPage(Math.min(pagination.totalPages, pagination.page + 1))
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
    </div>
  );
}
