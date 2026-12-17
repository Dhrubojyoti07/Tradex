import { create } from 'zustand';
import { createMarketStreamProcessor } from '@/lib/marketStreamProcessor';

export const MAX_ACTIVE_SOCKET_SYMBOLS = 20;

const streamProcessor = createMarketStreamProcessor();

function computePrioritizedSymbols(registrationsMap) {
  const entries = Array.from(registrationsMap.values()).sort(
    (a, b) => b.priority - a.priority,
  );
  const selected = [];
  const seen = new Set();

  for (const entry of entries) {
    for (const rawSym of entry.symbols) {
      const symbol = String(rawSym || '').trim().toUpperCase();
      if (!symbol || seen.has(symbol)) {
        continue;
      }
      seen.add(symbol);
      selected.push(symbol);
      if (selected.length >= MAX_ACTIVE_SOCKET_SYMBOLS) {
        return selected;
      }
    }
  }

  return selected;
}

export const useMarketStreamStore = create((set, get) => ({
  connectionState: 'disconnected', // 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'auth_error' | 'limit_reached' | 'server_shutdown'
  lastSocketErrorCode: null,
  lastSocketErrorMessage: null,
  reconnectCount: 0,

  liveMarketStatus: null, // null until socket market:status updates arrive
  symbolsByTicker: {},
  serverSubscribedSymbols: [],
  desiredSymbols: [],
  consumerRegistrations: new Map(),

  getProcessor: () => streamProcessor,

  setConnectionState: (connectionState, errorInfo = null) =>
    set({
      connectionState,
      lastSocketErrorCode: errorInfo?.code ?? null,
      lastSocketErrorMessage: errorInfo?.message ?? null,
    }),

  incrementReconnectCount: () =>
    set((state) => ({ reconnectCount: state.reconnectCount + 1 })),

  setLiveMarketStatus: (liveMarketStatus) => set({ liveMarketStatus }),

  setServerSubscribedSymbols: (serverSubscribedSymbols) =>
    set({ serverSubscribedSymbols: [...serverSubscribedSymbols] }),

  upsertConsumerSymbols: (consumerId, symbols = [], priority = 50) => {
    const nextRegistrations = new Map(get().consumerRegistrations);
    nextRegistrations.set(consumerId, {
      priority,
      symbols: symbols.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean),
    });
    const desiredSymbols = computePrioritizedSymbols(nextRegistrations);
    set({
      consumerRegistrations: nextRegistrations,
      desiredSymbols,
    });
    return desiredSymbols;
  },

  removeConsumer: (consumerId) => {
    const prevRegistrations = get().consumerRegistrations;
    if (!prevRegistrations.has(consumerId)) {
      return get().desiredSymbols;
    }
    const nextRegistrations = new Map(prevRegistrations);
    nextRegistrations.delete(consumerId);
    const desiredSymbols = computePrioritizedSymbols(nextRegistrations);
    set({
      consumerRegistrations: nextRegistrations,
      desiredSymbols,
    });
    return desiredSymbols;
  },

  applySnapshotPayload: (snapshotPayload) => {
    const { changedSymbols, recoverySymbols } =
      streamProcessor.applySnapshot(snapshotPayload);

    if (changedSymbols.length > 0) {
      set((state) => {
        const nextMap = { ...state.symbolsByTicker };
        for (const sym of changedSymbols) {
          const entry = streamProcessor.getSymbolState(sym);
          if (entry) {
            nextMap[sym] = entry;
          }
        }
        return { symbolsByTicker: nextMap };
      });
    }

    return { changedSymbols, recoverySymbols };
  },

  applyLiveEvent: (kind, payload) => {
    const outcome = streamProcessor.receiveLiveEvent(kind, payload);
    if (outcome.action === 'APPLIED' && outcome.symbol) {
      const entry = streamProcessor.getSymbolState(outcome.symbol);
      if (entry) {
        set((state) => ({
          symbolsByTicker: {
            ...state.symbolsByTicker,
            [outcome.symbol]: entry,
          },
        }));
      }
    }
    return outcome;
  },

  resetStreamData: ({ keepConsumers = false } = {}) => {
    streamProcessor.reset();
    set((state) => ({
      connectionState: 'disconnected',
      lastSocketErrorCode: null,
      lastSocketErrorMessage: null,
      liveMarketStatus: null,
      symbolsByTicker: {},
      serverSubscribedSymbols: [],
      consumerRegistrations: keepConsumers ? state.consumerRegistrations : new Map(),
      desiredSymbols: keepConsumers ? state.desiredSymbols : [],
    }));
  },
}));
