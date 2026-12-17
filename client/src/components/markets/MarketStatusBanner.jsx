import { AlertTriangle, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { SimulatedBadge } from '@/components/markets/SimulatedBadge';
import { Button } from '@/components/ui/button';
import { useMarketStatusQuery } from '@/hooks/useMarketQueries';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { manualReconnectMarketSocket } from '@/lib/socket';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';

function formatPauseReason(reason) {
  switch (reason) {
    case 'CONFIG_PAUSED':
      return 'Simulation paused by server configuration';
    case 'TRANSACTIONS_UNAVAILABLE':
      return 'MongoDB replica-set transactions unavailable';
    case 'LEASE_UNAVAILABLE':
    case 'NO_ACTIVE_LEADER':
      return 'No active simulation leader lease';
    case 'INCOMPLETE_SEED_CATALOG':
      return 'Incomplete simulated instrument catalog';
    case 'SERVER_SHUTDOWN':
    case 'SERVER_SHUTDOWN_UNFLUSHED':
      return 'Market server shutting down / restarting';
    default:
      return reason ? `Paused (${reason})` : 'Simulation paused';
  }
}

export function MarketStatusBanner({ compact = false }) {
  const reducedMotion = useReducedMotion();
  const statusQuery = useMarketStatusQuery();
  const connectionState = useMarketStreamStore((state) => state.connectionState);
  const lastSocketErrorMessage = useMarketStreamStore(
    (state) => state.lastSocketErrorMessage,
  );
  const liveMarketStatus = useMarketStreamStore(
    (state) => state.liveMarketStatus,
  );

  const effectiveMarketStatus =
    liveMarketStatus?.status || statusQuery.data?.status || 'PAUSED';
  const effectivePauseReason =
    liveMarketStatus?.status === 'PAUSED'
      ? liveMarketStatus?.pauseReason
      : statusQuery.data?.pauseReason;

  const isMarketOpen = effectiveMarketStatus === 'OPEN';
  const isConnected = connectionState === 'connected';
  const isReconnecting =
    connectionState === 'reconnecting' ||
    connectionState === 'connecting' ||
    connectionState === 'server_shutdown';

  const streamLabel = isConnected
    ? 'Socket Live'
    : connectionState === 'limit_reached'
      ? 'Connection Limit Reached'
      : connectionState === 'server_shutdown'
        ? 'Server Restarting'
        : isReconnecting
          ? 'Reconnecting...'
          : 'Snapshot Mode';

  const isStale = !isConnected || !isMarketOpen;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#232A33] bg-[#11161C] px-4 ${
        compact ? 'py-2.5' : 'py-3'
      } text-xs`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SimulatedBadge live={isConnected && isMarketOpen} />

        <span className="inline-flex items-center gap-1.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-wider text-[#F5F7F8]">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              isMarketOpen
                ? `bg-[#B8FF65] ${!reducedMotion && isConnected ? 'animate-pulse' : ''}`
                : 'bg-[#FBBF24]'
            }`}
          />
          Market {effectiveMarketStatus}
        </span>

        {!isMarketOpen && effectivePauseReason ? (
          <span className="text-[#8A929D]">
            · {formatPauseReason(effectivePauseReason)}
          </span>
        ) : null}

        {!compact ? (
          <span className="hidden text-[#8A929D] md:inline">
            · Fictional simulated prices only (not live NSE/BSE feeds)
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {isStale ? (
          <span className="inline-flex items-center gap-1 font-[family-name:var(--font-mono)] text-[11px] text-[#FBBF24]">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {!isConnected ? 'Committed REST Snapshot' : 'Prices Frozen'}
            </span>
          </span>
        ) : null}

        <span className="inline-flex items-center gap-1.5 font-[family-name:var(--font-mono)] text-[11px] text-[#F5F7F8]">
          {isConnected ? (
            <Wifi className="h-3.5 w-3.5 text-[#B8FF65]" aria-hidden="true" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-[#8A929D]" aria-hidden="true" />
          )}
          <span>{streamLabel}</span>
        </span>

        {connectionState === 'limit_reached' ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => manualReconnectMarketSocket()}
            title={lastSocketErrorMessage || 'Retry live market connection'}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Reconnect</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
