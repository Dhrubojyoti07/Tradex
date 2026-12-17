import Instrument from '../models/instrument.model.js';
import { symbolRoomName } from '../services/marketStream.service.js';
import { parseSubscriptionPayload } from '../validators/socket.validation.js';

export const DEFAULT_MAX_SYMBOLS_PER_SOCKET = 20;
export const DEFAULT_SUB_RATE_MAX_OPS = 20;
export const DEFAULT_SUB_RATE_WINDOW_MS = 10_000;

export function registerMarketHandlers({
  socket,
  marketStream,
  isShuttingDown,
  maxSymbolsPerSocket = DEFAULT_MAX_SYMBOLS_PER_SOCKET,
  subRateMaxOps = DEFAULT_SUB_RATE_MAX_OPS,
  subRateWindowMs = DEFAULT_SUB_RATE_WINDOW_MS,
}) {
  const subscribedSymbols = new Set();
  const rateTimestamps = [];
  socket.data.subscribedSymbols = subscribedSymbols;

  function safeAck(ack, response) {
    if (typeof ack === 'function') {
      ack(response);
    }
  }

  function checkAndRecordRateLimit() {
    const now = Date.now();
    const cutoff = now - subRateWindowMs;
    while (rateTimestamps.length > 0 && rateTimestamps[0] <= cutoff) {
      rateTimestamps.shift();
    }
    if (rateTimestamps.length >= subRateMaxOps) {
      return false;
    }
    rateTimestamps.push(now);
    return true;
  }

  function enforceActiveSession(ack) {
    if (isShuttingDown()) {
      safeAck(ack, {
        success: false,
        code: 'SERVER_SHUTDOWN',
        message: 'Server is shutting down',
      });
      return false;
    }

    if (Date.now() >= (socket.data?.tokenExpMs ?? 0)) {
      socket.emit('market:auth_error', {
        code: 'AUTH_EXPIRED',
        message: 'Access token expired',
      });
      safeAck(ack, {
        success: false,
        code: 'AUTH_EXPIRED',
        message: 'Access token expired',
      });
      socket.disconnect(true);
      return false;
    }

    if (!checkAndRecordRateLimit()) {
      const errPayload = {
        success: false,
        code: 'RATE_LIMITED',
        message: 'Too many subscription requests. Please slow down.',
      };
      socket.emit('market:error', errPayload);
      safeAck(ack, errPayload);
      return false;
    }

    return true;
  }

  socket.on('market:subscribe', async (payload, ack) => {
    if (!enforceActiveSession(ack)) {
      return;
    }

    const parsed = parseSubscriptionPayload(payload);
    if (!parsed.ok) {
      socket.emit('market:error', parsed);
      safeAck(ack, parsed);
      return;
    }

    try {
      const requestedSymbols = parsed.symbols;
      const newSymbols = requestedSymbols.filter((s) => !subscribedSymbols.has(s));

      if (subscribedSymbols.size + newSymbols.length > maxSymbolsPerSocket) {
        const limitError = {
          success: false,
          code: 'SUBSCRIPTION_LIMIT_EXCEEDED',
          message: `Cannot subscribe to more than ${maxSymbolsPerSocket} symbols per connection`,
          errors: newSymbols.map((symbol) => ({
            symbol,
            code: 'SUBSCRIPTION_LIMIT_EXCEEDED',
            message: 'Per-connection subscription limit exceeded',
          })),
        };
        socket.emit('market:error', limitError);
        safeAck(ack, limitError);
        return;
      }

      // All-or-nothing validation against active simulated catalog before joining any room
      const activeDocs = await Instrument.find({
        symbol: { $in: requestedSymbols },
        tradingStatus: 'ACTIVE',
      })
        .select('symbol')
        .lean();

      const activeSet = new Set(activeDocs.map((doc) => doc.symbol));
      const invalidSymbols = requestedSymbols.filter((s) => !activeSet.has(s));

      if (invalidSymbols.length > 0) {
        const rejection = {
          success: false,
          code: 'SUBSCRIPTION_REJECTED',
          message: 'One or more requested symbols are unavailable',
          errors: invalidSymbols.map((symbol) => ({
            symbol,
            code: 'SYMBOL_NOT_FOUND',
            message: 'Symbol is invalid or not actively simulated',
          })),
        };
        socket.emit('market:error', rejection);
        safeAck(ack, rejection);
        return;
      }

      if (isShuttingDown() || !socket.connected) {
        return;
      }

      // Join rooms before reading committed snapshot so live commits during read are not missed
      for (const symbol of newSymbols) {
        await socket.join(symbolRoomName(symbol));
        subscribedSymbols.add(symbol);
      }

      const snapshotPayload =
        await marketStream.getAuthoritativeSubscriptionSnapshot(requestedSymbols);

      socket.emit('market:snapshot', snapshotPayload);
      safeAck(ack, {
        success: true,
        subscribedSymbols: Array.from(subscribedSymbols),
        snapshot: snapshotPayload,
      });
    } catch {
      const genericErr = {
        success: false,
        code: 'SUBSCRIPTION_ERROR',
        message: 'Unable to complete market subscription',
      };
      socket.emit('market:error', genericErr);
      safeAck(ack, genericErr);
    }
  });

  socket.on('market:unsubscribe', async (payload, ack) => {
    if (!enforceActiveSession(ack)) {
      return;
    }

    const parsed = parseSubscriptionPayload(payload);
    if (!parsed.ok) {
      socket.emit('market:error', parsed);
      safeAck(ack, parsed);
      return;
    }

    try {
      for (const symbol of parsed.symbols) {
        if (subscribedSymbols.has(symbol)) {
          await socket.leave(symbolRoomName(symbol));
          subscribedSymbols.delete(symbol);
        }
      }

      safeAck(ack, {
        success: true,
        subscribedSymbols: Array.from(subscribedSymbols),
      });
    } catch {
      const genericErr = {
        success: false,
        code: 'UNSUBSCRIBE_ERROR',
        message: 'Unable to unsubscribe from market symbols',
      };
      socket.emit('market:error', genericErr);
      safeAck(ack, genericErr);
    }
  });

  socket.on('disconnect', () => {
    subscribedSymbols.clear();
    rateTimestamps.length = 0;
  });
}
