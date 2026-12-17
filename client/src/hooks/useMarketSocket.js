import { useEffect, useMemo } from 'react';
import {
  disconnectMarketSocket,
  ensureMarketSocketConnected,
  reconcileMarketSubscriptions,
} from '@/lib/socket';
import { useAuthStore } from '@/stores/useAuthStore';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';

let activeDashboardMounts = 0;
let unmountTimer = null;

/**
 * Coordinates the single shared Socket.IO connection inside protected DashboardLayout.
 * Safe against React 19 StrictMode mount/unmount/remount cycles without duplicate sockets.
 */
export function useMarketSocketLifecycle() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const desiredSymbols = useMarketStreamStore((state) => state.desiredSymbols);
  const connectionState = useMarketStreamStore((state) => state.connectionState);

  useEffect(() => {
    if (unmountTimer) {
      clearTimeout(unmountTimer);
      unmountTimer = null;
    }
    activeDashboardMounts += 1;

    if (isAuthenticated && accessToken) {
      ensureMarketSocketConnected();
    } else {
      disconnectMarketSocket({ resetData: true });
    }

    return () => {
      activeDashboardMounts = Math.max(0, activeDashboardMounts - 1);
      unmountTimer = setTimeout(() => {
        unmountTimer = null;
        if (activeDashboardMounts === 0 || !useAuthStore.getState().isAuthenticated) {
          disconnectMarketSocket({
            resetData: !useAuthStore.getState().isAuthenticated,
          });
        }
      }, 50);
    };
  }, [accessToken, isAuthenticated]);

  useEffect(() => {
    if (connectionState === 'connected') {
      void reconcileMarketSubscriptions();
    }
  }, [connectionState, desiredSymbols]);
}

/**
 * Registers a UI component's desired live streaming symbols into the single centralized
 * ref-counted & priority-ordered 20-symbol subscription manager.
 */
export function useMarketSymbolSubscription(consumerId, symbols = [], priority = 50) {
  const upsertConsumerSymbols = useMarketStreamStore(
    (state) => state.upsertConsumerSymbols,
  );
  const removeConsumer = useMarketStreamStore((state) => state.removeConsumer);

  const normalizedKey = useMemo(
    () =>
      symbols
        .map((s) => String(s || '').trim().toUpperCase())
        .filter(Boolean)
        .join(','),
    [symbols],
  );

  useEffect(() => {
    const list = normalizedKey ? normalizedKey.split(',') : [];
    upsertConsumerSymbols(consumerId, list, priority);
    return () => {
      removeConsumer(consumerId);
    };
  }, [consumerId, normalizedKey, priority, removeConsumer, upsertConsumerSymbols]);
}
