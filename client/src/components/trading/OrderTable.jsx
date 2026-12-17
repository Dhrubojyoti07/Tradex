import { useState } from 'react';
import { Loader2, XCircle } from 'lucide-react';
import { OrderStatusBadge } from '@/components/trading/OrderStatusBadge';
import { Button } from '@/components/ui/button';
import { useCancelOrderMutation } from '@/hooks/useTradingQueries';
import { formatDateTime, formatMinorInr } from '@/lib/formatMoney';
import { getAuthErrorMessage } from '@/services/authService';

export function OrderTable({ orders = [], compact = false }) {
  const cancelOrderMutation = useCancelOrderMutation();
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelError, setCancelError] = useState(null);

  const handleCancel = async (orderId) => {
    setCancelError(null);
    setCancellingId(orderId);
    try {
      await cancelOrderMutation.mutateAsync(orderId);
    } catch (error) {
      setCancelError(
        getAuthErrorMessage(error, 'Unable to cancel simulated order.'),
      );
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {cancelError ? (
        <p
          role="alert"
          className="rounded-sm border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]"
        >
          {cancelError}
        </p>
      ) : null}

      {/* Mobile card layout — zero horizontal swipe needed */}
      <div className="space-y-2.5 md:hidden">
        {orders.map((order) => {
          const canCancel =
            order.status === 'OPEN' || order.status === 'PARTIALLY_FILLED';
          const isCancellingThis = cancellingId === order._id;

          return (
            <div
              key={order._id}
              className="space-y-2.5 rounded-md border border-[#232A33] bg-[#0B0E11] p-3.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-[family-name:var(--font-heading)] text-sm font-semibold text-[#F5F7F8]">
                      {order.symbol}
                    </span>
                    <span
                      className={`font-[family-name:var(--font-mono)] text-[11px] font-semibold ${
                        order.side === 'BUY' ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                      }`}
                    >
                      {order.side}
                    </span>
                    <span className="font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                      {order.type} ({order.timeInForce})
                    </span>
                  </div>
                  <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                    SIMULATED {!compact ? `• ${formatDateTime(order.createdAt)}` : ''}
                  </p>
                </div>
                <OrderStatusBadge status={order.status} />
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-[#232A33] pt-2">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                    Filled / Qty
                  </span>
                  <span className="font-mono-num font-medium text-[#F5F7F8]">
                    {order.filledQuantity}/{order.quantity}
                    {order.cancelledQuantity > 0 ? ` (${order.cancelledQuantity} cxl)` : ''}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                    Price
                  </span>
                  <span className="font-mono-num font-medium text-[#F5F7F8]">
                    {order.limitPriceMinor
                      ? formatMinorInr(order.limitPriceMinor)
                      : 'Market'}
                  </span>
                  {order.averageExecutionPriceMinor > 0 ? (
                    <span className="block font-mono-num text-[10px] text-[#B8FF65]">
                      Avg {formatMinorInr(order.averageExecutionPriceMinor)}
                    </span>
                  ) : null}
                </div>
              </div>

              {canCancel ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  disabled={isCancellingThis || cancelOrderMutation.isPending}
                  onClick={() => handleCancel(order._id)}
                  aria-label={`Cancel order ${order.symbol}`}
                >
                  {isCancellingThis ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Cancel Open Order</span>
                </Button>
              ) : order.cancelReason ? (
                <p className="font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                  Reason: {order.cancelReason.replace(/_/g, ' ')}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Desktop / tablet table layout */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[680px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#232A33] font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
              <th className="py-2.5 pr-4">Symbol</th>
              <th className="py-2.5 pr-4">Side</th>
              <th className="py-2.5 pr-4">Type</th>
              <th className="py-2.5 pr-4 text-right">Qty (Filled)</th>
              <th className="py-2.5 pr-4 text-right">Limit / Avg Price</th>
              <th className="py-2.5 pr-4">Status</th>
              {!compact ? <th className="py-2.5 pr-4">Placed</th> : null}
              <th className="py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232A33]">
            {orders.map((order) => {
              const canCancel =
                order.status === 'OPEN' || order.status === 'PARTIALLY_FILLED';
              const isCancellingThis = cancellingId === order._id;

              return (
                <tr key={order._id} className="hover:bg-[#171D23]/60">
                  <td className="py-3 pr-4 font-medium text-[#F5F7F8]">
                    <div>{order.symbol}</div>
                    <div className="font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                      SIMULATED
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={`font-[family-name:var(--font-mono)] font-semibold ${
                        order.side === 'BUY' ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                      }`}
                    >
                      {order.side}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-[family-name:var(--font-mono)] text-[#8A929D]">
                    {order.type} ({order.timeInForce})
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                    {order.filledQuantity}/{order.quantity}
                    {order.cancelledQuantity > 0 ? (
                      <span className="block text-[10px] text-[#8A929D]">
                        {order.cancelledQuantity} cancelled
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                    <div>
                      {order.limitPriceMinor
                        ? formatMinorInr(order.limitPriceMinor)
                        : 'Market'}
                    </div>
                    {order.averageExecutionPriceMinor > 0 ? (
                      <div className="text-[10px] text-[#B8FF65]">
                        Avg {formatMinorInr(order.averageExecutionPriceMinor)}
                      </div>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4">
                    <OrderStatusBadge status={order.status} />
                  </td>
                  {!compact ? (
                    <td className="py-3 pr-4 text-[#8A929D]">
                      {formatDateTime(order.createdAt)}
                    </td>
                  ) : null}
                  <td className="py-3 text-right">
                    {canCancel ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isCancellingThis || cancelOrderMutation.isPending}
                        onClick={() => handleCancel(order._id)}
                        aria-label={`Cancel order ${order.symbol}`}
                      >
                        {isCancellingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Cancel</span>
                      </Button>
                    ) : (
                      <span className="font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                        {order.cancelReason ? order.cancelReason.replace(/_/g, ' ') : '—'}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
