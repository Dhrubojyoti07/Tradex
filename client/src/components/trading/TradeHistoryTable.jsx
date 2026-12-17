import { formatDateTime, formatMinorInr } from '@/lib/formatMoney';

function formatEntryQtyDelta(entry) {
  if (entry.qtyDeltaTotal !== 0) {
    return `${entry.qtyDeltaTotal > 0 ? '+' : ''}${entry.qtyDeltaTotal}`;
  }
  if (entry.qtyDeltaReserved !== 0) {
    return `res ${entry.qtyDeltaReserved > 0 ? '+' : ''}${entry.qtyDeltaReserved}`;
  }
  return '—';
}

export function TradesAuditTable({ trades = [] }) {
  return (
    <>
      {/* Mobile cards */}
      <div className="space-y-2.5 md:hidden">
        {trades.map((trade) => (
          <div
            key={trade._id}
            className="space-y-2.5 rounded-md border border-[#232A33] bg-[#0B0E11] p-3.5 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-[family-name:var(--font-heading)] text-sm font-semibold text-[#F5F7F8]">
                    {trade.symbol}
                  </span>
                  <span
                    className={`font-[family-name:var(--font-mono)] text-[11px] font-semibold ${
                      trade.side === 'BUY' ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {trade.side}
                  </span>
                </div>
                <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                  {trade.executionId.slice(0, 12)} • {formatDateTime(trade.createdAt)}
                </p>
              </div>
              <span className="rounded-sm border border-[#232A33] bg-[#171D23] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                {trade.liquiditySource === 'SIM_LIQUIDITY' ? 'SIM LIQ' : 'BOOK'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#232A33] pt-2">
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Qty @ Fill Price
                </span>
                <span className="font-mono-num text-[#F5F7F8]">
                  {trade.quantity} @ {formatMinorInr(trade.priceMinor)}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Net Cash Flow
                </span>
                <span className="font-mono-num font-medium text-[#F5F7F8]">
                  {formatMinorInr(trade.netAmountMinor, { withSign: true })}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Fee
                </span>
                <span className="font-mono-num text-[#8A929D]">
                  {formatMinorInr(trade.feeMinor)}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Realized P&L
                </span>
                <span
                  className={`font-mono-num font-medium ${
                    trade.realizedPnlMinor >= 0 ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {trade.side === 'SELL'
                    ? formatMinorInr(trade.realizedPnlMinor, { withSign: true })
                    : '—'}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop / tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#232A33] font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
              <th className="py-2.5 pr-4">Symbol</th>
              <th className="py-2.5 pr-4">Side</th>
              <th className="py-2.5 pr-4 text-right">Qty</th>
              <th className="py-2.5 pr-4 text-right">Fill Price</th>
              <th className="py-2.5 pr-4 text-right">Fee</th>
              <th className="py-2.5 pr-4 text-right">Net Cash Flow</th>
              <th className="py-2.5 pr-4 text-right">Realized P&L</th>
              <th className="py-2.5 pr-4">Source</th>
              <th className="py-2.5 text-right">Executed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232A33]">
            {trades.map((trade) => (
              <tr key={trade._id} className="hover:bg-[#171D23]/60">
                <td className="py-3 pr-4 font-medium text-[#F5F7F8]">
                  <div>{trade.symbol}</div>
                  <div className="font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                    {trade.executionId.slice(0, 12)}
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`font-[family-name:var(--font-mono)] font-semibold ${
                      trade.side === 'BUY' ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {trade.side}
                  </span>
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                  {trade.quantity}
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                  {formatMinorInr(trade.priceMinor)}
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#8A929D]">
                  {formatMinorInr(trade.feeMinor)}
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                  {formatMinorInr(trade.netAmountMinor, { withSign: true })}
                </td>
                <td
                  className={`py-3 pr-4 text-right font-mono-num font-medium ${
                    trade.realizedPnlMinor >= 0 ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {trade.side === 'SELL'
                    ? formatMinorInr(trade.realizedPnlMinor, { withSign: true })
                    : '—'}
                </td>
                <td className="py-3 pr-4 font-[family-name:var(--font-mono)] text-[10px] text-[#8A929D]">
                  {trade.liquiditySource === 'SIM_LIQUIDITY' ? 'SIM LIQUIDITY' : 'ORDER BOOK'}
                </td>
                <td className="py-3 text-right text-[#8A929D]">
                  {formatDateTime(trade.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function LedgerAuditTable({ entries = [] }) {
  return (
    <>
      {/* Mobile cards */}
      <div className="space-y-2.5 md:hidden">
        {entries.map((entry) => (
          <div
            key={entry._id}
            className="space-y-2 rounded-md border border-[#232A33] bg-[#0B0E11] p-3.5 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[#8A929D]">#{entry.sequence}</span>
                  <span className="font-[family-name:var(--font-mono)] text-[11px] font-medium text-[#F5F7F8]">
                    {entry.type}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-[#8A929D]">
                  {entry.description}
                </p>
              </div>
              <span className="shrink-0 font-[family-name:var(--font-mono)] text-[11px] font-semibold text-[#B8FF65]">
                {entry.symbol || 'INR'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#232A33] pt-2">
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Available Δ
                </span>
                <span
                  className={`font-mono-num ${
                    entry.availableCashDeltaMinor >= 0 ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {formatMinorInr(entry.availableCashDeltaMinor, { withSign: true })}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Avail After
                </span>
                <span className="font-mono-num font-medium text-[#F5F7F8]">
                  {formatMinorInr(entry.balanceAfterAvailableMinor)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                  Reserved Δ / Qty Δ
                </span>
                <span className="font-mono-num text-[#8A929D]">
                  {formatMinorInr(entry.reservedCashDeltaMinor, { withSign: true })} •{' '}
                  {formatEntryQtyDelta(entry)}
                </span>
              </div>
              <div className="text-right text-[11px] text-[#8A929D]">
                <span className="block text-[10px] uppercase tracking-wider">Recorded</span>
                <span>{formatDateTime(entry.createdAt)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop / tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#232A33] font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
              <th className="py-2.5 pr-4">Seq</th>
              <th className="py-2.5 pr-4">Entry Type</th>
              <th className="py-2.5 pr-4">Symbol</th>
              <th className="py-2.5 pr-4 text-right">Available Δ</th>
              <th className="py-2.5 pr-4 text-right">Reserved Δ</th>
              <th className="py-2.5 pr-4 text-right">Avail After</th>
              <th className="py-2.5 pr-4 text-right">Qty Δ</th>
              <th className="py-2.5 text-right">Recorded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232A33]">
            {entries.map((entry) => (
              <tr key={entry._id} className="hover:bg-[#171D23]/60">
                <td className="py-3 pr-4 font-mono-num text-[#8A929D]">
                  #{entry.sequence}
                </td>
                <td className="py-3 pr-4">
                  <div className="font-[family-name:var(--font-mono)] text-[11px] text-[#F5F7F8]">
                    {entry.type}
                  </div>
                  <div className="max-w-[220px] truncate text-[11px] text-[#8A929D]">
                    {entry.description}
                  </div>
                </td>
                <td className="py-3 pr-4 font-[family-name:var(--font-mono)] text-[#F5F7F8]">
                  {entry.symbol || 'INR'}
                </td>
                <td
                  className={`py-3 pr-4 text-right font-mono-num ${
                    entry.availableCashDeltaMinor >= 0 ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {formatMinorInr(entry.availableCashDeltaMinor, { withSign: true })}
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#8A929D]">
                  {formatMinorInr(entry.reservedCashDeltaMinor, { withSign: true })}
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                  {formatMinorInr(entry.balanceAfterAvailableMinor)}
                </td>
                <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                  {formatEntryQtyDelta(entry)}
                </td>
                <td className="py-3 text-right text-[#8A929D]">
                  {formatDateTime(entry.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
