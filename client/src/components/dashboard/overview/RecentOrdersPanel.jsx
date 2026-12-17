import { Link } from 'react-router-dom';
import { ArrowRight, ListOrdered } from 'lucide-react';
import { DashboardSectionCard } from '@/components/dashboard/DashboardSectionCard';
import {
  DashboardEmptyState,
  DashboardLoadingState,
} from '@/components/dashboard/DashboardStateView';
import { OrderTable } from '@/components/trading/OrderTable';
import { useOrdersQuery } from '@/hooks/useTradingQueries';

export function RecentOrdersPanel({ isLoading = false }) {
  const ordersQuery = useOrdersQuery({ page: 1, limit: 5 });
  const orders = ordersQuery.data?.items || [];
  const effectiveLoading = isLoading || (ordersQuery.isLoading && !ordersQuery.data);

  return (
    <DashboardSectionCard
      title="Recent Orders"
      description="Latest simulated market and limit order submissions."
      badgeText="Virtual Orders"
      badgeVariant={orders.length > 0 ? 'lime' : 'default'}
      headerAction={
        <Link
          to="/dashboard/orders"
          className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-[#B8FF65] hover:text-[#C6FF82] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65]"
        >
          <span>All Orders</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      }
    >
      {effectiveLoading ? (
        <DashboardLoadingState rows={3} />
      ) : orders.length === 0 ? (
        <DashboardEmptyState
          icon={ListOrdered}
          statusTag="No Orders Yet"
          title="No simulated orders recorded"
          description="Submitted, pending, and filled virtual orders will appear here once you trade in Markets."
        />
      ) : (
        <OrderTable orders={orders} compact />
      )}
    </DashboardSectionCard>
  );
}
