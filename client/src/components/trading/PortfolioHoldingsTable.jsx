import { Link } from 'react-router-dom';
import { formatMinorInr } from '@/lib/formatMoney';
import { useMarketUiStore } from '@/stores/useMarketUiStore';

export function PortfolioHoldingsTable({ holdings = [] }) {
  const setSelectedSymbol = useMarketUiStore((state) => state.setSelectedSymbol);

  return (
    <>
      {/* Mobile card list */}
      <div className="space-y-2.5 md:hidden">
        {holdings.map((holding) => {
          const isPositive = holding.unrealizedPnlMinor >= 0;
          return (
            <div
              key={holding._id}
              className="space-y-2.5 rounded-md border border-[#232A33] bg-[#0B0E11] p-3.5 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    to="/dashboard/markets"
                    onClick={() => setSelectedSymbol(holding.symbol)}
                    className="font-[family-name:var(--font-heading)] text-sm font-semibold text-[#F5F7F8] hover:text-[#B8FF65]"
                  >
                    {holding.symbol}
                  </Link>
                  <p className="truncate text-[11px] text-[#8A929D]">
                    {holding.name}
                  </p>
                </div>

                <div
                  className={`shrink-0 text-right font-mono-num font-medium ${
                    isPositive ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                  }`}
                >
                  <div>{formatMinorInr(holding.unrealizedPnlMinor, { withSign: true })}</div>
                  <div className="text-[10px]">
                    {holding.unrealizedPnlPct > 0 ? '+' : ''}
                    {Number(holding.unrealizedPnlPct || 0).toFixed(2)}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 border-t border-[#232A33] pt-2.5">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                    Shares (Avail / Res)
                  </span>
                  <span className="font-mono-num text-[#F5F7F8]">
                    {holding.totalQuantity} ({holding.availableQuantity}/{holding.reservedQuantity})
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                    Market Value
                  </span>
                  <span className="font-mono-num font-medium text-[#F5F7F8]">
                    {formatMinorInr(holding.marketValueMinor)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                    Avg Cost → Spot
                  </span>
                  <span className="font-mono-num text-[#F5F7F8]">
                    {formatMinorInr(holding.averageCostMinor)} →{' '}
                    {formatMinorInr(holding.currentPriceMinor)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] uppercase tracking-wider text-[#8A929D]">
                    Weight
                  </span>
                  <span className="font-mono-num text-[#8A929D]">
                    {Number(holding.allocationPct || 0).toFixed(2)}%
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop / tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[700px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#232A33] font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#8A929D]">
              <th className="py-2.5 pr-4">Symbol</th>
              <th className="py-2.5 pr-4 text-right">Shares (Avail / Res)</th>
              <th className="py-2.5 pr-4 text-right">Avg Cost</th>
              <th className="py-2.5 pr-4 text-right">Sim Price</th>
              <th className="py-2.5 pr-4 text-right">Market Value</th>
              <th className="py-2.5 pr-4 text-right">Unrealized P&L</th>
              <th className="py-2.5 text-right">Weight</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232A33]">
            {holdings.map((holding) => {
              const isPositive = holding.unrealizedPnlMinor >= 0;
              return (
                <tr key={holding._id} className="hover:bg-[#171D23]/60">
                  <td className="py-3 pr-4">
                    <Link
                      to="/dashboard/markets"
                      onClick={() => setSelectedSymbol(holding.symbol)}
                      className="font-semibold text-[#F5F7F8] hover:text-[#B8FF65]"
                    >
                      {holding.symbol}
                    </Link>
                    <div className="max-w-[180px] truncate text-[11px] text-[#8A929D]">
                      {holding.name}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                    <span>{holding.totalQuantity}</span>
                    <span className="block text-[10px] text-[#8A929D]">
                      {holding.availableQuantity} / {holding.reservedQuantity}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                    {formatMinorInr(holding.averageCostMinor)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num text-[#F5F7F8]">
                    {formatMinorInr(holding.currentPriceMinor)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-num font-medium text-[#F5F7F8]">
                    {formatMinorInr(holding.marketValueMinor)}
                  </td>
                  <td
                    className={`py-3 pr-4 text-right font-mono-num font-medium ${
                      isPositive ? 'text-[#B8FF65]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    <div>{formatMinorInr(holding.unrealizedPnlMinor, { withSign: true })}</div>
                    <div className="text-[10px]">
                      {holding.unrealizedPnlPct > 0 ? '+' : ''}
                      {Number(holding.unrealizedPnlPct || 0).toFixed(2)}%
                    </div>
                  </td>
                  <td className="py-3 text-right font-mono-num text-[#8A929D]">
                    {Number(holding.allocationPct || 0).toFixed(2)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
