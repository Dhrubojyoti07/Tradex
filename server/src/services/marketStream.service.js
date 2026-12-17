import { CANDLE_INTERVALS, alignBucketUtc } from '../engine/candleAggregator.js';
import Instrument from '../models/instrument.model.js';
import Candle from '../models/candle.model.js';
import MarketState from '../models/marketState.model.js';
import {
  serializeCandle,
  serializeInstrumentQuote,
} from './marketQuery.service.js';

export function symbolRoomName(symbol) {
  return `symbol:${String(symbol).trim().toUpperCase()}`;
}

export function createMarketStreamService({ io, simulationManager }) {
  function hasActiveSubscribers(roomName) {
    const room = io.sockets?.adapter?.rooms?.get(roomName);
    return Boolean(room && room.size > 0);
  }

  function publishCommittedCheckpoint(committedPayload) {
    if (!committedPayload || !Array.isArray(committedPayload.symbolUpdates)) {
      return;
    }

    const { fencingToken, checkpointId, ts, symbolUpdates } = committedPayload;

    for (const update of symbolUpdates) {
      const room = symbolRoomName(update.symbol);
      if (!hasActiveSubscribers(room)) {
        continue;
      }

      const precision = update.quote?.precision ?? 2;
      const scale = update.quote?.minorUnitScale ?? 100;
      const meta = {
        fencingToken,
        checkpointId,
        seq: update.seq,
        ts,
        simulated: true,
        isSimulated: true,
      };

      // Strict per-symbol rollover event ordering:
      // 1. Finalized previous candles
      for (const finalCandle of update.finalizedCandles) {
        io.to(room).emit('market:candle', {
          symbol: update.symbol,
          interval: finalCandle.interval,
          candle: serializeCandle(finalCandle, precision, scale),
          ...meta,
        });
      }

      // 2. Latest committed forming candles
      for (const formingCandle of update.formingCandles) {
        io.to(room).emit('market:candle', {
          symbol: update.symbol,
          interval: formingCandle.interval,
          candle: serializeCandle(formingCandle, precision, scale),
          ...meta,
        });
      }

      // 3. Corresponding latest committed quote
      io.to(room).emit('market:quote', {
        ...serializeInstrumentQuote(update.quote),
        ...meta,
      });
    }
  }

  function broadcastStatus(statusPayload) {
    if (!statusPayload) {
      return;
    }
    io.emit('market:status', {
      simulated: true,
      isSimulated: true,
      status: statusPayload.status,
      pauseReason: statusPayload.pauseReason ?? null,
      fencingToken: statusPayload.fencingToken ?? 0,
      sessionNumber: statusPayload.sessionNumber ?? 1,
      tickIntervalMs: statusPayload.tickIntervalMs ?? 1500,
      ts: statusPayload.ts || new Date().toISOString(),
      ...(statusPayload.leaseReleased !== undefined
        ? { leaseReleased: statusPayload.leaseReleased }
        : {}),
    });
  }

  async function getAuthoritativeSubscriptionSnapshot(symbols) {
    // Active leader fast path only returns already-committed checkpoint state under valid fence
    const leaderData = simulationManager.getLeaderCommittedSnapshots(symbols);
    if (leaderData) {
      return {
        simulated: true,
        isSimulated: true,
        ts: leaderData.timestamp,
        snapshots: leaderData.snapshots.map((item) => {
          const precision = item.instrument.precision ?? 2;
          const scale = item.instrument.minorUnitScale ?? 100;
          const formingCandles = {};

          for (const interval of CANDLE_INTERVALS) {
            const rawCandle = item.formingCandles[interval];
            formingCandles[interval] = rawCandle
              ? serializeCandle(rawCandle, precision, scale)
              : null;
          }

          return {
            symbol: item.symbol,
            fencingToken: item.fencingToken,
            checkpointId: item.checkpointId,
            seq: item.seq,
            timestamp: item.timestamp,
            quote: serializeInstrumentQuote(item.instrument),
            formingCandles,
            simulated: true,
            isSimulated: true,
          };
        }),
      };
    }

    // Passive, paused, or stale instances read committed MongoDB state only
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const bucketConditions = CANDLE_INTERVALS.map((interval) => ({
      interval,
      timestamp: new Date(alignBucketUtc(nowMs, interval)),
    }));

    const [stateDoc, instDocs, candleDocs] = await Promise.all([
      MarketState.findOne({ key: 'global' }).lean(),
      Instrument.find({
        symbol: { $in: symbols },
        tradingStatus: 'ACTIVE',
      }).lean(),
      Candle.find({
        symbol: { $in: symbols },
        $or: bucketConditions,
      }).lean(),
    ]);

    const fencingToken = stateDoc?.fencingToken ?? 0;
    const candlesBySymbol = new Map();
    for (const c of candleDocs) {
      let entry = candlesBySymbol.get(c.symbol);
      if (!entry) {
        entry = {};
        candlesBySymbol.set(c.symbol, entry);
      }
      entry[c.interval] = c;
    }

    const instBySymbol = new Map(instDocs.map((d) => [d.symbol, d]));
    const snapshots = [];

    for (const symbol of symbols) {
      const inst = instBySymbol.get(symbol);
      if (!inst) {
        continue;
      }
      const precision = inst.precision ?? 2;
      const scale = inst.minorUnitScale ?? 100;
      const symCandles = candlesBySymbol.get(symbol) || {};
      const formingCandles = {};

      for (const interval of CANDLE_INTERVALS) {
        const raw = symCandles[interval];
        formingCandles[interval] = raw ? serializeCandle(raw, precision, scale) : null;
      }

      snapshots.push({
        symbol,
        fencingToken,
        checkpointId: 0,
        seq: inst.seq,
        timestamp: nowIso,
        quote: serializeInstrumentQuote(inst),
        formingCandles,
        simulated: true,
        isSimulated: true,
      });
    }

    return {
      simulated: true,
      isSimulated: true,
      ts: nowIso,
      snapshots,
    };
  }

  return {
    publishCommittedCheckpoint,
    broadcastStatus,
    getAuthoritativeSubscriptionSnapshot,
  };
}
