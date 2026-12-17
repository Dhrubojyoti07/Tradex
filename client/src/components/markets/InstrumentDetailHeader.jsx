import { useState } from 'react';
import { SimulatedBadge } from '@/components/markets/SimulatedBadge';
import { WatchlistButton } from '@/components/markets/WatchlistButton';
import { Badge } from '@/components/ui/badge';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';

function formatPrice(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function InstrumentDetailHeader({ instrument }) {
  const [watchlistError, setWatchlistError] = useState(null);
  const symbol = instrument?.symbol || '';

  const liveEntry = useMarketStreamStore((state) =>
    symbol ? state.symbolsByTicker[symbol] : null,
  );
  const serverSubscribedSymbols = useMarketStreamStore(
    (state) => state.serverSubscribedSymbols,
  );
  const connectionState = useMarketStreamStore((state) => state.connectionState);

  const activeQuote = liveEntry?.quote || instrument;
  const isLiveSubscribed =
    connectionState === 'connected' && serverSubscribedSymbols.includes(symbol);

  if (!activeQuote) {
    return null;
  }

  const changeMinor = activeQuote.changeMinor ?? 0;
  const isPositive = changeMinor >= 0;
  const sign = changeMinor > 0 ? '+' : '';

  return (
    <div className="space-y-3 rounded-md border border-[#232A33] bg-[#11161C] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight text-[#F5F7F8]">
              {activeQuote.symbol}
            </h2>
            <SimulatedBadge
              live={isLiveSubscribed}
              snapshotOnly={!isLiveSubscribed}
            />
            <Badge variant="default">{activeQuote.sector}</Badge>
          </div>
          <p className="truncate text-sm text-[#8A929D]">{activeQuote.name}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            <p className="font-mono-num text-2xl font-semibold text-[#F5F7F8]">
              ₹{formatPrice(activeQuote.price)}
            </p>
            <p
              className={`font-mono-num text-xs font-medium ${
                isPositive ? 'text-[#B8FF65]' : 'text-[#F87171]'
              }`}
            >
              {sign}
              {formatPrice(activeQuote.change)} ({sign}
              {(activeQuote.changePercent ?? 0).toFixed(2)}%)
            </p>
          </div>

          <WatchlistButton
            symbol={activeQuote.symbol}
            onErrorMessage={(msg) => setWatchlistError(msg)}
          />
        </div>
      </div>

      {watchlistError ? (
        <p role="alert" className="text-xs text-[#FCA5A5]">
          {watchlistError}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 border-t border-[#232A33] pt-3 text-xs sm:grid-cols-5">
        <div>
          <span className="block text-[#8A929D]">Prev Close</span>
          <span className="font-mono-num text-[#F5F7F8]">
            ₹{formatPrice(activeQuote.previousClose)}
          </span>
        </div>
        <div>
          <span className="block text-[#8A929D]">Session Open</span>
          <span className="font-mono-num text-[#F5F7F8]">
            ₹{formatPrice(activeQuote.sessionOpen)}
          </span>
        </div>
        <div>
          <span className="block text-[#8A929D]">Session High</span>
          <span className="font-mono-num text-[#F5F7F8]">
            ₹{formatPrice(activeQuote.sessionHigh)}
          </span>
        </div>
        <div>
          <span className="block text-[#8A929D]">Session Low</span>
          <span className="font-mono-num text-[#F5F7F8]">
            ₹{formatPrice(activeQuote.sessionLow)}
          </span>
        </div>
        <div>
          <span className="block text-[#8A929D]">Sim Volume</span>
          <span className="font-mono-num text-[#F5F7F8]">
            {(activeQuote.sessionVolume ?? 0).toLocaleString('en-IN')}
          </span>
        </div>
      </div>
    </div>
  );
}
