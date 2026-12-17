export const MAX_EVENT_BUFFER_PER_SYMBOL = 200;

function eventSortPriority(item) {
  if (item.kind === 'candle') {
    return item.payload?.candle?.isFinal ? 0 : 1;
  }
  return 2;
}

function makeEventKey(fencingToken, checkpointId, seq) {
  return `${fencingToken}:${checkpointId}:${seq}`;
}

function cloneFormingCandles(formingCandles = {}) {
  return {
    '1m': formingCandles['1m'] ? { ...formingCandles['1m'] } : null,
    '5m': formingCandles['5m'] ? { ...formingCandles['5m'] } : null,
    '15m': formingCandles['15m'] ? { ...formingCandles['15m'] } : null,
    '1h': formingCandles['1h'] ? { ...formingCandles['1h'] } : null,
    '1d': formingCandles['1d'] ? { ...formingCandles['1d'] } : null,
  };
}

/**
 * Pure, deterministic snapshot-buffering & epoch-ordering processor for Market Stream state.
 * Designed for independent unit testing outside React/Zustand/Socket.IO.
 */
export function createMarketStreamProcessor({
  maxBufferPerSymbol = MAX_EVENT_BUFFER_PER_SYMBOL,
} = {}) {
  const bySymbol = new Map();
  const pendingSymbols = new Set();
  const eventBuffers = new Map();

  function ensureEntry(symbol, token, checkpointId, seq) {
    let entry = bySymbol.get(symbol);
    if (!entry) {
      entry = {
        symbol,
        fencingToken: token,
        checkpointId,
        seq,
        timestamp: null,
        quote: null,
        formingCandles: cloneFormingCandles(),
        finalizedCandles: {},
        lastQuoteKey: null,
        appliedCandleKeys: new Map(),
      };
      bySymbol.set(symbol, entry);
    }
    return entry;
  }

  function applyOrderedEvent(kind, payload) {
    const symbol = String(payload?.symbol || '').trim().toUpperCase();
    if (!symbol) {
      return { action: 'INVALID_IGNORED', needsRecovery: false };
    }

    const evToken = Number(payload.fencingToken ?? 0);
    const evCheckpoint = Number(payload.checkpointId ?? 0);
    const evSeq = Number(payload.seq ?? 0);
    const cur = bySymbol.get(symbol);

    let newLeaderEpoch = false;

    if (cur) {
      if (evToken < cur.fencingToken) {
        return { action: 'STALE_EPOCH_REJECTED', needsRecovery: false, symbol };
      }

      if (evToken > cur.fencingToken) {
        // Higher fencingToken indicates a new authoritative leader epoch: reset dedup state
        cur.fencingToken = evToken;
        cur.checkpointId = evCheckpoint;
        cur.seq = evSeq;
        cur.lastQuoteKey = null;
        cur.appliedCandleKeys.clear();
        newLeaderEpoch = true;
      } else {
        if (
          evSeq < cur.seq ||
          (evSeq === cur.seq && evCheckpoint < cur.checkpointId)
        ) {
          return { action: 'STALE_EVENT_IGNORED', needsRecovery: false, symbol };
        }
      }
    }

    const target = ensureEntry(symbol, evToken, evCheckpoint, evSeq);
    const baseKey = makeEventKey(evToken, evCheckpoint, evSeq);

    if (kind === 'quote') {
      if (!newLeaderEpoch && target.lastQuoteKey === baseKey) {
        return { action: 'DUPLICATE_IGNORED', needsRecovery: false, symbol };
      }
      target.lastQuoteKey = baseKey;
      target.quote = { ...payload };
      target.timestamp = payload.ts || payload.lastTickAt || target.timestamp;
      target.checkpointId = Math.max(target.checkpointId, evCheckpoint);
      target.seq = Math.max(target.seq, evSeq);
    } else if (kind === 'candle') {
      const interval = payload.interval;
      const candle = payload.candle;
      if (!interval || !candle) {
        return { action: 'INVALID_IGNORED', needsRecovery: false, symbol };
      }
      const isFinal = Boolean(candle.isFinal);
      const candleKey = `${baseKey}:${isFinal ? 1 : 0}`;

      if (!newLeaderEpoch && target.appliedCandleKeys.get(interval) === candleKey) {
        return { action: 'DUPLICATE_IGNORED', needsRecovery: false, symbol };
      }
      target.appliedCandleKeys.set(interval, candleKey);

      if (isFinal) {
        target.finalizedCandles[interval] = { ...candle };
      } else {
        target.formingCandles[interval] = { ...candle };
      }

      target.timestamp = payload.ts || target.timestamp;
      target.checkpointId = Math.max(target.checkpointId, evCheckpoint);
      target.seq = Math.max(target.seq, evSeq);
    } else {
      return { action: 'INVALID_IGNORED', needsRecovery: false, symbol };
    }

    return {
      action: 'APPLIED',
      newLeaderEpoch,
      needsRecovery: newLeaderEpoch,
      symbol,
    };
  }

  return {
    markPending(symbols = []) {
      for (const raw of symbols) {
        const symbol = String(raw || '').trim().toUpperCase();
        if (!symbol) continue;
        pendingSymbols.add(symbol);
        if (!eventBuffers.has(symbol)) {
          eventBuffers.set(symbol, []);
        }
      }
    },

    clearPending(symbols = []) {
      for (const raw of symbols) {
        const symbol = String(raw || '').trim().toUpperCase();
        pendingSymbols.delete(symbol);
        eventBuffers.delete(symbol);
      }
    },

    markAllSubscribedPending(symbols = []) {
      pendingSymbols.clear();
      eventBuffers.clear();
      this.markPending(symbols);
    },

    receiveLiveEvent(kind, payload) {
      const symbol = String(payload?.symbol || '').trim().toUpperCase();
      if (!symbol) {
        return { action: 'INVALID_IGNORED', needsRecovery: false };
      }

      if (pendingSymbols.has(symbol)) {
        const buf = eventBuffers.get(symbol) || [];
        buf.push({ kind, payload });
        if (buf.length > maxBufferPerSymbol) {
          buf.splice(0, buf.length - maxBufferPerSymbol);
        }
        eventBuffers.set(symbol, buf);
        return { action: 'BUFFERED', needsRecovery: false, symbol };
      }

      return applyOrderedEvent(kind, payload);
    },

    applySnapshot(snapshotPayload) {
      const snaps = Array.isArray(snapshotPayload?.snapshots)
        ? snapshotPayload.snapshots
        : [];
      const changedSymbols = [];
      const recoverySymbols = [];

      for (const snap of snaps) {
        const symbol = String(snap?.symbol || '').trim().toUpperCase();
        if (!symbol) continue;

        const snapToken = Number(snap.fencingToken ?? 0);
        const snapCheckpoint = Number(snap.checkpointId ?? 0);
        const snapSeq = Number(snap.seq ?? 0);
        const cur = bySymbol.get(symbol);

        const snapIsOlderOrEqual =
          cur &&
          (snapToken < cur.fencingToken ||
            (snapToken === cur.fencingToken &&
              (snapSeq < cur.seq ||
                (snapSeq === cur.seq && snapCheckpoint <= cur.checkpointId))));

        if (!snapIsOlderOrEqual) {
          const isHigherEpoch = Boolean(cur && snapToken > cur.fencingToken);
          bySymbol.set(symbol, {
            symbol,
            fencingToken: snapToken,
            checkpointId: snapCheckpoint,
            seq: snapSeq,
            timestamp: snap.timestamp || snapshotPayload.ts || null,
            quote: snap.quote ? { ...snap.quote } : null,
            formingCandles: cloneFormingCandles(snap.formingCandles),
            finalizedCandles: {},
            lastQuoteKey: snap.quote
              ? makeEventKey(snapToken, snapCheckpoint, snapSeq)
              : null,
            appliedCandleKeys: new Map(),
          });
          changedSymbols.push(symbol);
          if (isHigherEpoch) {
            recoverySymbols.push(symbol);
          }
        }

        pendingSymbols.delete(symbol);
        const buffered = eventBuffers.get(symbol) || [];
        eventBuffers.delete(symbol);

        buffered.sort((a, b) => {
          const ta = Number(a.payload?.fencingToken ?? 0);
          const tb = Number(b.payload?.fencingToken ?? 0);
          if (ta !== tb) return ta - tb;

          const ca = Number(a.payload?.checkpointId ?? 0);
          const cb = Number(b.payload?.checkpointId ?? 0);
          if (ca !== cb) return ca - cb;

          const sa = Number(a.payload?.seq ?? 0);
          const sb = Number(b.payload?.seq ?? 0);
          if (sa !== sb) return sa - sb;

          return eventSortPriority(a) - eventSortPriority(b);
        });

        for (const item of buffered) {
          const outcome = applyOrderedEvent(item.kind, item.payload);
          if (outcome.action === 'APPLIED') {
            if (!changedSymbols.includes(symbol)) {
              changedSymbols.push(symbol);
            }
            if (outcome.needsRecovery && !recoverySymbols.includes(symbol)) {
              recoverySymbols.push(symbol);
            }
          }
        }
      }

      return {
        changedSymbols,
        recoverySymbols,
      };
    },

    getSymbolState(symbol) {
      const entry = bySymbol.get(String(symbol || '').trim().toUpperCase());
      if (!entry) return null;
      return {
        symbol: entry.symbol,
        fencingToken: entry.fencingToken,
        checkpointId: entry.checkpointId,
        seq: entry.seq,
        timestamp: entry.timestamp,
        quote: entry.quote,
        formingCandles: entry.formingCandles,
        finalizedCandles: entry.finalizedCandles,
      };
    },

    isPending(symbol) {
      return pendingSymbols.has(String(symbol || '').trim().toUpperCase());
    },

    getBufferLength(symbol) {
      return (eventBuffers.get(String(symbol || '').trim().toUpperCase()) || []).length;
    },

    getSnapshotMap() {
      const out = {};
      for (const [symbol, entry] of bySymbol.entries()) {
        out[symbol] = {
          symbol: entry.symbol,
          fencingToken: entry.fencingToken,
          checkpointId: entry.checkpointId,
          seq: entry.seq,
          timestamp: entry.timestamp,
          quote: entry.quote,
          formingCandles: entry.formingCandles,
          finalizedCandles: entry.finalizedCandles,
        };
      }
      return out;
    },

    reset() {
      bySymbol.clear();
      pendingSymbols.clear();
      eventBuffers.clear();
    },
  };
}
