import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addWatchlistSymbol,
  fetchBatchQuotes,
  fetchInstrumentCandles,
  fetchInstrumentDetail,
  fetchInstruments,
  fetchMarketStatus,
  fetchWatchlist,
  removeWatchlistSymbol,
} from '@/services/marketService';
import { useAuthStore } from '@/stores/useAuthStore';

export const marketQueryKeys = {
  all: ['markets'],
  status: ['markets', 'status'],
  instrumentsList: (filters) => ['markets', 'instruments', filters],
  instrumentDetail: (symbol) => ['markets', 'instrument', symbol],
  batchQuotes: (symbols) => ['markets', 'quotes', symbols],
  candles: (symbol, interval) => ['markets', 'candles', symbol, interval],
  watchlist: ['watchlist'],
};

export function useMarketStatusQuery() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: marketQueryKeys.status,
    queryFn: fetchMarketStatus,
    enabled: isAuthenticated,
    staleTime: 10_000,
  });
}

export function useInstrumentsQuery(filters = {}) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: marketQueryKeys.instrumentsList(filters),
    queryFn: () => fetchInstruments(filters),
    enabled: isAuthenticated,
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function useInstrumentDetailQuery(symbol) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: marketQueryKeys.instrumentDetail(symbol),
    queryFn: () => fetchInstrumentDetail(symbol),
    enabled: isAuthenticated && Boolean(symbol),
    staleTime: 10_000,
  });
}

export function useBatchQuotesQuery(symbols = []) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: marketQueryKeys.batchQuotes(symbols),
    queryFn: () => fetchBatchQuotes(symbols),
    enabled: isAuthenticated && symbols.length > 0,
    staleTime: 10_000,
  });
}

export function useInstrumentCandlesQuery(symbol, interval = '1m', limit = 120) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: marketQueryKeys.candles(symbol, interval),
    queryFn: () => fetchInstrumentCandles({ symbol, interval, limit }),
    enabled: isAuthenticated && Boolean(symbol),
    staleTime: 15_000,
  });
}

export function useWatchlistQuery() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  return useQuery({
    queryKey: marketQueryKeys.watchlist,
    queryFn: fetchWatchlist,
    enabled: isAuthenticated,
    staleTime: 10_000,
  });
}

export function useAddWatchlistMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (symbol) => addWatchlistSymbol(symbol),
    onSuccess: (data) => {
      queryClient.setQueryData(marketQueryKeys.watchlist, data);
    },
  });
}

export function useRemoveWatchlistMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (symbol) => removeWatchlistSymbol(symbol),
    onSuccess: (data) => {
      queryClient.setQueryData(marketQueryKeys.watchlist, data);
    },
  });
}
