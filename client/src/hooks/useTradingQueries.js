import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelOrderById,
  fetchLedgerEntries,
  fetchOrderExecutions,
  fetchOrders,
  fetchPortfolioSnapshot,
  fetchTrades,
  fetchVirtualAccount,
  submitOrder,
} from '@/services/tradingService';
import { useAuthStore } from '@/stores/useAuthStore';

export const TRADING_QUERY_KEYS = {
  root: ['trading'],
  account: ['trading', 'account'],
  portfolio: ['trading', 'portfolio'],
  orders: (params = {}) => ['trading', 'orders', params],
  orderExecutions: (orderId) => ['trading', 'orders', orderId, 'executions'],
  trades: (params = {}) => ['trading', 'trades', params],
  ledger: (params = {}) => ['trading', 'ledger', params],
};

function useHasAuthSession() {
  return useAuthStore((state) => state.isAuthenticated && Boolean(state.accessToken));
}

export function useVirtualAccountQuery() {
  const enabled = useHasAuthSession();
  return useQuery({
    queryKey: TRADING_QUERY_KEYS.account,
    queryFn: fetchVirtualAccount,
    enabled,
    staleTime: 10_000,
  });
}

export function usePortfolioQuery() {
  const enabled = useHasAuthSession();
  return useQuery({
    queryKey: TRADING_QUERY_KEYS.portfolio,
    queryFn: fetchPortfolioSnapshot,
    enabled,
    staleTime: 5_000,
  });
}

export function useOrdersQuery(params = {}) {
  const enabled = useHasAuthSession();
  return useQuery({
    queryKey: TRADING_QUERY_KEYS.orders(params),
    queryFn: () => fetchOrders(params),
    enabled,
    staleTime: 5_000,
    placeholderData: (prev) => prev,
  });
}

export function useOrderExecutionsQuery(orderId) {
  const enabled = useHasAuthSession();
  return useQuery({
    queryKey: TRADING_QUERY_KEYS.orderExecutions(orderId),
    queryFn: () => fetchOrderExecutions(orderId),
    enabled: enabled && Boolean(orderId),
    staleTime: 10_000,
  });
}

export function useTradesQuery(params = {}) {
  const enabled = useHasAuthSession();
  return useQuery({
    queryKey: TRADING_QUERY_KEYS.trades(params),
    queryFn: () => fetchTrades(params),
    enabled,
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function useLedgerQuery(params = {}) {
  const enabled = useHasAuthSession();
  return useQuery({
    queryKey: TRADING_QUERY_KEYS.ledger(params),
    queryFn: () => fetchLedgerEntries(params),
    enabled,
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function usePlaceOrderMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ payload, idempotencyKey }) => submitOrder(payload, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TRADING_QUERY_KEYS.root });
    },
  });
}

export function useCancelOrderMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderId) => cancelOrderById(orderId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: TRADING_QUERY_KEYS.root });
    },
  });
}
