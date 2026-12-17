import { useState } from 'react';
import { Bookmark, Loader2 } from 'lucide-react';
import {
  useAddWatchlistMutation,
  useRemoveWatchlistMutation,
  useWatchlistQuery,
} from '@/hooks/useMarketQueries';
import { getAuthErrorMessage } from '@/services/authService';
import { cn } from '@/lib/utils';

export function WatchlistButton({ symbol, compact = false, onErrorMessage }) {
  const normalized = String(symbol || '').trim().toUpperCase();
  const [localError, setLocalError] = useState(null);

  const watchlistQuery = useWatchlistQuery();
  const addMutation = useAddWatchlistMutation();
  const removeMutation = useRemoveWatchlistMutation();

  const savedSymbols = watchlistQuery.data?.symbols || [];
  const isSaved = savedSymbols.includes(normalized);
  const isBusy = addMutation.isPending || removeMutation.isPending;

  async function handleToggle(e) {
    e.stopPropagation();
    if (!normalized || isBusy) {
      return;
    }

    setLocalError(null);
    try {
      if (isSaved) {
        await removeMutation.mutateAsync(normalized);
      } else {
        await addMutation.mutateAsync(normalized);
      }
    } catch (error) {
      const msg = getAuthErrorMessage(
        error,
        'Unable to update watchlist right now.',
      );
      setLocalError(msg);
      onErrorMessage?.(msg);
    }
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={isBusy || watchlistQuery.isLoading}
        onClick={handleToggle}
        aria-pressed={isSaved}
        aria-label={
          isSaved
            ? `Remove ${normalized} from watchlist`
            : `Add ${normalized} to watchlist`
        }
        title={
          localError ||
          (isSaved ? `Remove ${normalized} from watchlist` : `Save ${normalized} to watchlist`)
        }
        className={cn(
          'inline-flex items-center gap-1.5 rounded-sm border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] disabled:cursor-not-allowed disabled:opacity-50',
          compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs font-medium',
          isSaved
            ? 'border-[#B8FF65]/40 bg-[#B8FF65]/12 text-[#B8FF65] hover:bg-[#B8FF65]/20'
            : 'border-[#232A33] bg-[#171D23] text-[#8A929D] hover:border-[#313B47] hover:text-[#F5F7F8]',
        )}
      >
        {isBusy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Bookmark
            className="h-3.5 w-3.5"
            fill={isSaved ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        )}
        {!compact ? <span>{isSaved ? 'Saved' : 'Watchlist'}</span> : null}
      </button>
    </div>
  );
}
