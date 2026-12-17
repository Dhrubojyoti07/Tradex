import { io } from 'socket.io-client';
import { getCookieValue, refreshSessionSingleFlight } from '@/lib/axios';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/stores/useAuthStore';
import { useMarketStreamStore } from '@/stores/useMarketStreamStore';

export function resolveSocketOrigin() {
  const explicitSocketUrl = import.meta.env.VITE_SOCKET_URL;
  if (explicitSocketUrl && explicitSocketUrl.trim()) {
    return explicitSocketUrl.trim().replace(/\/+$/, '');
  }

  const apiBase =
    import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

  try {
    return new URL(apiBase, window.location.origin).origin;
  } catch {
    return apiBase.replace(/\/api\/?$/, '') || 'http://localhost:5000';
  }
}

let socketInstance = null;
let listenersAttached = false;
let authStoreSubscribed = false;
let hasConnectedOnce = false;
let refreshInProgress = false;
let authInvalidRetried = false;
let reconcileQueue = Promise.resolve();

function getOrCreateSocket() {
  if (!socketInstance) {
    socketInstance = io(resolveSocketOrigin(), {
      autoConnect: false,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
      auth: (cb) => {
        cb({ token: useAuthStore.getState().accessToken });
      },
    });
  }

  if (!listenersAttached) {
    attachSocketListeners(socketInstance);
    listenersAttached = true;
  }

  if (!authStoreSubscribed) {
    useAuthStore.subscribe((state, prevState) => {
      if (prevState.isAuthenticated && !state.isAuthenticated) {
        disconnectMarketSocket({ resetData: true });
      }
    });
    authStoreSubscribed = true;
  }

  return socketInstance;
}

async function handleExpiredTokenRecovery(socket) {
  if (refreshInProgress) {
    return;
  }
  refreshInProgress = true;
  useMarketStreamStore.getState().setConnectionState('reconnecting', {
    code: 'AUTH_EXPIRED',
    message: 'Refreshing session...',
  });

  try {
    socket.io.opts.reconnection = false;
    socket.disconnect();
    await refreshSessionSingleFlight();

    const { isAuthenticated, accessToken } = useAuthStore.getState();
    if (isAuthenticated && accessToken) {
      authInvalidRetried = false;
      socket.io.opts.reconnection = true;
      useMarketStreamStore.getState().setConnectionState('connecting');
      socket.connect();
    } else {
      disconnectMarketSocket({ resetData: true });
    }
  } catch {
    disconnectMarketSocket({ resetData: true });
  } finally {
    refreshInProgress = false;
  }
}

function triggerAuthoritativeRestRecovery() {
  void queryClient.invalidateQueries({ queryKey: ['markets'] });
  void queryClient.invalidateQueries({ queryKey: ['watchlist'] });
  void queryClient.invalidateQueries({ queryKey: ['trading'] });
}

function attachSocketListeners(socket) {
  socket.on('connect', () => {
    const store = useMarketStreamStore.getState();
    const isReconnect = hasConnectedOnce;
    hasConnectedOnce = true;
    authInvalidRetried = false;

    store.setConnectionState('connected');
    if (isReconnect) {
      store.incrementReconnectCount();
      triggerAuthoritativeRestRecovery();
    } else {
      void queryClient.invalidateQueries({ queryKey: ['markets', 'status'] });
    }

    store.setServerSubscribedSymbols([]);
    void reconcileMarketSubscriptions({ forceResubscribeAll: true });
  });

  socket.on('disconnect', (reason) => {
    const store = useMarketStreamStore.getState();
    const { isAuthenticated } = useAuthStore.getState();

    if (!isAuthenticated || reason === 'io client disconnect') {
      store.setConnectionState('disconnected');
      return;
    }

    if (store.connectionState !== 'limit_reached' && store.connectionState !== 'auth_error') {
      store.setConnectionState('reconnecting');
    }
  });

  socket.on('connect_error', (err) => {
    const code = err?.data?.code || 'CONNECTION_ERROR';
    const message = err?.message || 'Unable to connect to live market stream';
    const store = useMarketStreamStore.getState();

    if (code === 'AUTH_EXPIRED') {
      void handleExpiredTokenRecovery(socket);
      return;
    }

    if (code === 'AUTH_INVALID') {
      const hasCsrf = Boolean(getCookieValue('tradex_csrf_token'));
      if (hasCsrf && !authInvalidRetried) {
        authInvalidRetried = true;
        void handleExpiredTokenRecovery(socket);
        return;
      }
      socket.io.opts.reconnection = false;
      socket.disconnect();
      store.setConnectionState('auth_error', { code, message });
      return;
    }

    if (code === 'TOO_MANY_CONNECTIONS') {
      socket.io.opts.reconnection = false;
      socket.disconnect();
      store.setConnectionState('limit_reached', {
        code,
        message: 'Too many open TradeX live tabs for this account.',
      });
      return;
    }

    if (code === 'SERVER_SHUTDOWN') {
      store.setConnectionState('server_shutdown', {
        code,
        message: 'Market streaming server is restarting...',
      });
      return;
    }

    store.setConnectionState('reconnecting', { code, message });
  });

  socket.on('market:auth_error', (payload) => {
    if (payload?.code === 'AUTH_EXPIRED') {
      void handleExpiredTokenRecovery(socket);
    }
  });

  socket.on('market:status', (statusPayload) => {
    const store = useMarketStreamStore.getState();
    store.setLiveMarketStatus(statusPayload);
    if (statusPayload?.pauseReason === 'SERVER_SHUTDOWN') {
      store.setConnectionState('server_shutdown', {
        code: 'SERVER_SHUTDOWN',
        message: 'Market stream paused for server shutdown.',
      });
    }
    void queryClient.invalidateQueries({ queryKey: ['markets', 'status'] });
  });

  socket.on('market:snapshot', (snapshotPayload) => {
    const store = useMarketStreamStore.getState();
    const { recoverySymbols } = store.applySnapshotPayload(snapshotPayload);
    if (recoverySymbols.length > 0) {
      triggerAuthoritativeRestRecovery();
    }
  });

  socket.on('market:quote', (quotePayload) => {
    const outcome = useMarketStreamStore
      .getState()
      .applyLiveEvent('quote', quotePayload);
    if (outcome.needsRecovery) {
      triggerAuthoritativeRestRecovery();
    }
  });

  socket.on('market:candle', (candlePayload) => {
    const outcome = useMarketStreamStore
      .getState()
      .applyLiveEvent('candle', candlePayload);
    if (outcome.needsRecovery) {
      triggerAuthoritativeRestRecovery();
    }
  });

  socket.on('market:error', (errorPayload) => {
    if (errorPayload?.code === 'SERVER_SHUTDOWN') {
      useMarketStreamStore.getState().setConnectionState('server_shutdown', {
        code: 'SERVER_SHUTDOWN',
        message: errorPayload.message,
      });
    }
  });

  socket.on('order:update', () => {
    void queryClient.invalidateQueries({ queryKey: ['trading'] });
  });

  socket.on('order:fill', () => {
    void queryClient.invalidateQueries({ queryKey: ['trading'] });
  });

  socket.on('account:update', () => {
    void queryClient.invalidateQueries({ queryKey: ['trading', 'account'] });
    void queryClient.invalidateQueries({ queryKey: ['trading', 'portfolio'] });
    void queryClient.invalidateQueries({ queryKey: ['trading', 'ledger'] });
  });

  socket.on('portfolio:update', () => {
    void queryClient.invalidateQueries({ queryKey: ['trading', 'portfolio'] });
  });
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve) => {
    if (!socket.connected) {
      resolve({ success: false, code: 'NOT_CONNECTED' });
      return;
    }
    socket.timeout(5000).emit(event, payload, (err, response) => {
      if (err) {
        resolve({ success: false, code: 'ACK_TIMEOUT' });
        return;
      }
      resolve(response || { success: false, code: 'EMPTY_ACK' });
    });
  });
}

export function reconcileMarketSubscriptions({ forceResubscribeAll = false } = {}) {
  reconcileQueue = reconcileQueue
    .then(async () => {
      const socket = socketInstance;
      const store = useMarketStreamStore.getState();
      if (!socket || !socket.connected) {
        return;
      }

      const desired = store.desiredSymbols;
      const current = forceResubscribeAll ? [] : store.serverSubscribedSymbols;

      const desiredSet = new Set(desired);
      const currentSet = new Set(current);

      const toUnsubscribe = current.filter((sym) => !desiredSet.has(sym));
      const toSubscribe = desired.filter((sym) => !currentSet.has(sym));

      if (toUnsubscribe.length > 0) {
        const res = await emitWithAck(socket, 'market:unsubscribe', {
          symbols: toUnsubscribe,
        });
        if (res?.success && Array.isArray(res.subscribedSymbols)) {
          useMarketStreamStore
            .getState()
            .setServerSubscribedSymbols(res.subscribedSymbols);
        }
        useMarketStreamStore.getState().getProcessor().clearPending(toUnsubscribe);
      }

      if (toSubscribe.length > 0) {
        const latestStore = useMarketStreamStore.getState();
        latestStore.getProcessor().markPending(toSubscribe);

        const res = await emitWithAck(socket, 'market:subscribe', {
          symbols: toSubscribe,
        });

        if (res?.success) {
          useMarketStreamStore
            .getState()
            .setServerSubscribedSymbols(res.subscribedSymbols || desired);
          if (res.snapshot) {
            // Apply ack snapshot safely (processor ignores if socket market:snapshot already arrived & is newer)
            useMarketStreamStore.getState().applySnapshotPayload(res.snapshot);
          }
        } else {
          useMarketStreamStore.getState().getProcessor().clearPending(toSubscribe);
        }
      }
    })
    .catch(() => {});

  return reconcileQueue;
}

export function ensureMarketSocketConnected() {
  const { isAuthenticated, accessToken } = useAuthStore.getState();
  if (!isAuthenticated || !accessToken) {
    return null;
  }

  const socket = getOrCreateSocket();
  if (!socket.connected && !socket.active && !refreshInProgress) {
    const currentConn = useMarketStreamStore.getState().connectionState;
    if (currentConn === 'limit_reached') {
      return socket;
    }
    socket.io.opts.reconnection = true;
    useMarketStreamStore.getState().setConnectionState('connecting');
    socket.connect();
  }
  return socket;
}

export function manualReconnectMarketSocket() {
  const { isAuthenticated, accessToken } = useAuthStore.getState();
  if (!isAuthenticated || !accessToken) {
    return;
  }
  const socket = getOrCreateSocket();
  authInvalidRetried = false;
  socket.io.opts.reconnection = true;
  useMarketStreamStore.getState().setConnectionState('connecting');
  socket.connect();
}

export function disconnectMarketSocket({ resetData = false } = {}) {
  hasConnectedOnce = false;
  authInvalidRetried = false;
  if (socketInstance) {
    socketInstance.io.opts.reconnection = false;
    if (socketInstance.connected || socketInstance.active) {
      socketInstance.disconnect();
    }
  }
  useMarketStreamStore
    .getState()
    .resetStreamData({ keepConsumers: !resetData });
}
