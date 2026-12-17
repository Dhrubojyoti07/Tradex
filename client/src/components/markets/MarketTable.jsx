import { SimulatedBadge } from '@/components/markets/SimulatedBadge';
import { WatchlistButton } from '@/components/markets/WatchlistButton';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';
import { cn } from '@/lib/utils';

function formatPrice(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function MarketTableRow({
  instrument,
  isSelected,
  onSelect,
  showWatchlistAction,
  onWatchlistError,
}) {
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
    <tr
      onClick={() => onSelect?.(quote)}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={(e) => {
        if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect(quote);
        }
      }}
      className={cn(
        'border-b border-[#232A33] text-xs transition-colors last:border-b-0',
        onSelect ? 'cursor-pointer hover:bg-[#171D23]/80' : '',
        isSelected
          ? 'bg-[#B8FF65]/8 hover:bg-[#B8FF65]/12'
          : 'bg-transparent',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B8FF65]',
      )}
    >
      <td className="px-3 py-3 sm:px-4">
        <div className="flex items-center gap-2">
          <span className="font-[family-name:var(--font-heading)] font-semibold text-[#F5F7F8]">
            {quote.symbol}
          </span>
          <span
            title={isLive ? 'Live committed Socket.IO stream' : 'REST committed snapshot'}
            className={`inline-block h-1.5 w-1.5 rounded-full ${
              isLive ? 'bg-[#B8FF65]' : 'bg-[#8A929D]'
            }`}
          />
        </div>
        <p className="mt-0.5 max-w-[180px] truncate text-[11px] text-[#8A929D] sm:max-w-[240px]">
          {quote.name}
        </p>
      </td>

      <td className="hidden px-3 py-3 text-[#8A929D] md:table-cell">
        {quote.sector}
      </td>

      <td className="px-3 py-3 text-right font-mono-num font-medium text-[#F5F7F8] sm:px-4">
        ₹{formatPrice(quote.price)}
      </td>

      <td
        className={`px-3 py-3 text-right font-mono-num font-medium sm:px-4 ${
          isPositive ? 'text-[#B8FF65]' : 'text-[#F87171]'
        }`}
      >
        <span>
          {sign}
          {(quote.changePercent ?? 0).toFixed(2)}%
        </span>
      </td>

      <td className="hidden px-3 py-3 text-right font-mono-num text-[#8A929D] lg:table-cell">
        {(quote.sessionVolume ?? 0).toLocaleString('en-IN')}
      </td>

      <td className="hidden px-3 py-3 sm:table-cell">
        <SimulatedBadge live={isLive} snapshotOnly={!isLive} />
      </td>

      {showWatchlistAction ? (
        <td className="px-3 py-3 text-right sm:px-4">
          <WatchlistButton
            symbol={quote.symbol}
            compact
            onErrorMessage={onWatchlistError}
          />
        </td>
      ) : null}
    </tr>
  );
}

export function MarketTable({
  instruments = [],
  selectedSymbol,
  onSelectSymbol,
  showWatchlistAction = true,
  onWatchlistError,
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-[#232A33] bg-[#11161C]">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[#232A33] bg-[#171D23]/60 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-[#8A929D]">
            <th className="px-3 py-2.5 sm:px-4">Instrument</th>
            <th className="hidden px-3 py-2.5 md:table-cell">Sector</th>
            <th className="px-3 py-2.5 text-right sm:px-4">Price (Sim)</th>
            <th className="px-3 py-2.5 text-right sm:px-4">Change</th>
            <th className="hidden px-3 py-2.5 text-right lg:table-cell">Volume</th>
            <th className="hidden px-3 py-2.5 sm:table-cell">Feed</th>
            {showWatchlistAction ? (
              <th className="px-3 py-2.5 text-right sm:px-4">Track</th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {instruments.map((instrument) => (
            <MarketTableRow
              key={instrument.symbol}
              instrument={instrument}
              isSelected={selectedSymbol === instrument.symbol}
              onSelect={onSelectSymbol}
              showWatchlistAction={showWatchlistAction}
              onWatchlistError={onWatchlistError}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
