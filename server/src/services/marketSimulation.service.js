import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  DEFAULT_SIM_SEED,
  normalizeSeed,
} from '../engine/prng.js';
import {
  stepEquilibriumOu,
  tickIntervalToYears,
} from '../engine/gbmEngine.js';
import {
  CANDLE_INTERVALS,
  INTERVAL_DURATION_MS,
  alignBucketUtc,
  applyTickAcrossIntervals,
  computeCandleExpireAt,
} from '../engine/candleAggregator.js';
import { SEED_INSTRUMENTS } from '../data/seedInstruments.js';
import Instrument from '../models/instrument.model.js';
import Candle from '../models/candle.model.js';
import MarketState from '../models/marketState.model.js';
import { sanitizeErrorMessage } from '../middleware/errorHandler.js';

export const DEFAULT_TICK_INTERVAL_MS = 1500;
export const DEFAULT_FLUSH_INTERVAL_MS = 3000;
export const DEFAULT_LEASE_TTL_MS = 30000;
export const DEFAULT_LEASE_RENEW_MS = 5000;
export const DEFAULT_RECOVERY_RETRY_MS = 5000;
export const SIM_SEQ_RECOVERY_STRIDE = 1000;
export const TX_PROBE_COLLECTION = 'tradex_sim_tx_probes';

export const SEED_BAR_COUNTS = Object.freeze({
  '1m': 120,
  '5m': 72,
  '15m': 48,
  '1h': 48,
  '1d': 30,
});

export class StaleFenceError extends Error {
  constructor(message = 'Leadership fence superseded by a newer token') {
    super(message);
    this.name = 'StaleFenceError';
  }
}

export class IncompleteSeedCatalogError extends Error {
  constructor(message = 'Seed instrument catalog is incomplete') {
    super(message);
    this.name = 'IncompleteSeedCatalogError';
  }
}

function isPositiveInt(value, fallback) {
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? num : fallback;
}

function getUtcDayKey(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Generate bounded deterministic historical SEED candles (318 per instrument, 4,452 total for 14 instruments)
 * plus initial quote state synchronized cleanly with the seeded path.
 */
export function buildSeedCatalogPayload({
  anchorNowMs = Date.now(),
  baseSeed = DEFAULT_SIM_SEED,
  fencingToken = 1,
}) {
  const anchorMinuteMs = alignBucketUtc(anchorNowMs, '1m');
  const todayUtcDayMs = alignBucketUtc(anchorNowMs, '1d');
  const instrumentDocs = [];
  const candleDocs = [];

  for (const spec of SEED_INSTRUMENTS) {
    let prngState = normalizeSeed((baseSeed + spec.seedOffset * 7919) >>> 0);
    let latent = spec.initialPriceMinor / spec.minorUnitScale;
    let currentMinor = spec.initialPriceMinor;

    // 1. Build 30 1d bars ending at today's UTC midnight bucket
    const dailyDuration = INTERVAL_DURATION_MS['1d'];
    const dailyCount = SEED_BAR_COUNTS['1d'];
    const dailyDtSub = tickIntervalToYears(dailyDuration / 4, 1);
    const dailyBars = [];

    for (let i = dailyCount - 1; i >= 0; i -= 1) {
      const bucketMs = todayUtcDayMs - i * dailyDuration;
      let openMinor = currentMinor;
      let highMinor = currentMinor;
      let lowMinor = currentMinor;
      let closeMinor = currentMinor;
      let volume = 0;

      for (let sub = 0; sub < 4; sub += 1) {
        const step = stepEquilibriumOu({
          latentPrice: latent,
          initialPriceMinor: spec.initialPriceMinor,
          annualVolatility: spec.annualVolatility,
          meanReversionKappa: spec.meanReversionKappa,
          dtYears: dailyDtSub,
          tickSizeMinor: spec.tickSizeMinor,
          minorUnitScale: spec.minorUnitScale,
          marketStatus: 'OPEN',
          rngState: prngState,
          baseVolume: 1800,
        });
        latent = step.latentPrice;
        currentMinor = step.priceMinor;
        prngState = step.rngState;
        if (sub === 0) openMinor = currentMinor;
        highMinor = Math.max(highMinor, currentMinor);
        lowMinor = Math.min(lowMinor, currentMinor);
        closeMinor = currentMinor;
        volume += step.volumeDelta;
      }

      dailyBars.push({
        symbol: spec.symbol,
        interval: '1d',
        timestamp: new Date(bucketMs),
        openMinor,
        highMinor,
        lowMinor,
        closeMinor,
        volume,
        isFinal: i > 0,
        isSimulated: true,
        origin: 'SEED',
        lastFencingToken: fencingToken,
        expireAt: computeCandleExpireAt(bucketMs, '1d'),
      });
    }

    const previousDayBar = dailyBars[dailyBars.length - 2];
    const currentDayBar = dailyBars[dailyBars.length - 1];
    const previousCloseMinor = previousDayBar.closeMinor;
    const sessionOpenMinor = currentDayBar.openMinor;
    let sessionHighMinor = currentDayBar.highMinor;
    let sessionLowMinor = currentDayBar.lowMinor;
    let sessionVolume = currentDayBar.volume;

    candleDocs.push(...dailyBars);

    // 2. Build intraday intervals (1h, 15m, 5m, 1m) strictly prior to live minute so live ticks never collide
    const intradaySpecs = [
      { interval: '1h', count: SEED_BAR_COUNTS['1h'] },
      { interval: '15m', count: SEED_BAR_COUNTS['15m'] },
      { interval: '5m', count: SEED_BAR_COUNTS['5m'] },
      { interval: '1m', count: SEED_BAR_COUNTS['1m'] },
    ];

    for (const { interval, count } of intradaySpecs) {
      const duration = INTERVAL_DURATION_MS[interval];
      const intervalAnchor = alignBucketUtc(anchorMinuteMs - 60_000, interval);
      const subDt = tickIntervalToYears(duration / 4, 1);

      for (let i = count - 1; i >= 0; i -= 1) {
        const bucketMs = intervalAnchor - i * duration;
        let openMinor = currentMinor;
        let highMinor = currentMinor;
        let lowMinor = currentMinor;
        let closeMinor = currentMinor;
        let volume = 0;

        for (let sub = 0; sub < 4; sub += 1) {
          const step = stepEquilibriumOu({
            latentPrice: latent,
            initialPriceMinor: spec.initialPriceMinor,
            annualVolatility: spec.annualVolatility,
            meanReversionKappa: spec.meanReversionKappa,
            dtYears: subDt,
            tickSizeMinor: spec.tickSizeMinor,
            minorUnitScale: spec.minorUnitScale,
            marketStatus: 'OPEN',
            rngState: prngState,
            baseVolume: interval === '1m' ? 220 : 650,
          });
          latent = step.latentPrice;
          currentMinor = step.priceMinor;
          prngState = step.rngState;
          if (sub === 0) openMinor = currentMinor;
          highMinor = Math.max(highMinor, currentMinor);
          lowMinor = Math.min(lowMinor, currentMinor);
          closeMinor = currentMinor;
          volume += step.volumeDelta;
        }

        if (interval === '1m' && bucketMs >= todayUtcDayMs) {
          sessionHighMinor = Math.max(sessionHighMinor, highMinor);
          sessionLowMinor = Math.min(sessionLowMinor, lowMinor);
        }

        candleDocs.push({
          symbol: spec.symbol,
          interval,
          timestamp: new Date(bucketMs),
          openMinor,
          highMinor,
          lowMinor,
          closeMinor,
          volume,
          isFinal: true,
          isSimulated: true,
          origin: 'SEED',
          lastFencingToken: fencingToken,
          expireAt: computeCandleExpireAt(bucketMs, interval),
        });
      }
    }

    // Keep today's 1d candle synchronized cleanly with final seeded intraday close
    currentDayBar.highMinor = Math.max(currentDayBar.highMinor, currentMinor, sessionHighMinor);
    currentDayBar.lowMinor = Math.min(currentDayBar.lowMinor, currentMinor, sessionLowMinor);
    currentDayBar.closeMinor = currentMinor;
    sessionHighMinor = currentDayBar.highMinor;
    sessionLowMinor = currentDayBar.lowMinor;

    instrumentDocs.push({
      symbol: spec.symbol,
      name: spec.name,
      category: spec.category,
      sector: spec.sector,
      precision: spec.precision,
      minorUnitScale: spec.minorUnitScale,
      tickSizeMinor: spec.tickSizeMinor,
      initialPriceMinor: spec.initialPriceMinor,
      currentPriceMinor: currentMinor,
      previousCloseMinor,
      sessionOpenMinor,
      sessionHighMinor,
      sessionLowMinor,
      sessionVolume,
      latentPrice: latent,
      annualVolatility: spec.annualVolatility,
      meanReversionKappa: spec.meanReversionKappa,
      seedOffset: spec.seedOffset,
      seq: 0,
      tradingStatus: 'ACTIVE',
      lastTickAt: new Date(anchorMinuteMs - 60_000),
      lastFencingToken: fencingToken,
      isSimulated: true,
      source: spec.source,
    });
  }

  return { instrumentDocs, candleDocs };
}

export function createMarketSimulationManager(options = {}) {
  const instanceId = options.instanceId || crypto.randomUUID();
  const initialSeed = normalizeSeed(
    options.rngSeed ?? isPositiveInt(process.env.SIM_SEED, DEFAULT_SIM_SEED),
  );
  const tickIntervalMs = isPositiveInt(
    options.tickIntervalMs ?? process.env.SIM_TICK_MS,
    DEFAULT_TICK_INTERVAL_MS,
  );
  const flushIntervalMs = isPositiveInt(
    options.flushIntervalMs ?? process.env.SIM_FLUSH_MS,
    DEFAULT_FLUSH_INTERVAL_MS,
  );
  const leaseTtlMs = isPositiveInt(
    options.leaseTtlMs ?? process.env.SIM_LEASE_TTL_MS,
    DEFAULT_LEASE_TTL_MS,
  );
  const leaseRenewMs = isPositiveInt(
    options.leaseRenewMs ?? process.env.SIM_LEASE_RENEW_MS,
    DEFAULT_LEASE_RENEW_MS,
  );
  const recoveryRetryMs = isPositiveInt(
    options.recoveryRetryMs ?? process.env.SIM_LEASE_RETRY_MS,
    DEFAULT_RECOVERY_RETRY_MS,
  );
  const configuredStatus =
    (options.configuredStatus ?? process.env.SIM_STATUS) === 'PAUSED'
      ? 'PAUSED'
      : 'OPEN';
  const autoStart =
    options.autoStart !== undefined
      ? Boolean(options.autoStart)
      : process.env.SIM_AUTOSTART !== 'false';
  const autoRecoverOnDisconnect =
    options.autoRecoverOnDisconnect !== undefined
      ? Boolean(options.autoRecoverOnDisconnect)
      : true;
  const nowFn = options.nowFn || (() => Date.now());
  const txProbeOverride = options.verifyTransactionsFn || null;
  const hooks = options.hooks || {};

  let lifecycleState = 'IDLE'; // IDLE | STARTING | LEADER_ACTIVE | NON_LEADER | PAUSED | HALTED | STOPPING | STOPPED
  let startPromise = null;
  let recoveryPromise = null;
  let workQueue = Promise.resolve();
  let activeFencingToken = 0;
  let localLeaseExpiresAtMs = 0;
  let lastCommittedCheckpointId = 0;
  let committedSnapshot = null;
  let marketStatus = configuredStatus;
  let pauseReason = null;
  let lastError = null;
  let lastHaltAt = null;
  let ticksEnabled = false;
  let isShuttingDown = false;
  let isHalted = false;

  // Authoritative in-memory state (leader only, hydrated before ticksEnabled = true)
  let rngState = initialSeed;
  let tickCounter = 0;
  let sessionNumber = 1;
  const instrumentsBySymbol = new Map();
  const dirtyInstrumentSymbols = new Set();
  const formingBucketsBySymbol = new Map();
  const dirtyCandleKeys = new Map(); // key `${symbol}|${interval}|${timestampMs}` -> candleDoc

  let tickTimer = null;
  let flushTimer = null;
  let leaseTimer = null;
  let recoveryTimer = null;
  let dbDisconnectListener = null;

  function clearAllTimers() {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (leaseTimer) {
      clearTimeout(leaseTimer);
      leaseTimer = null;
    }
    if (recoveryTimer) {
      clearTimeout(recoveryTimer);
      recoveryTimer = null;
    }
  }

  function detachConnectionListeners() {
    if (dbDisconnectListener && mongoose.connection) {
      mongoose.connection.off('disconnected', dbDisconnectListener);
      mongoose.connection.off('error', dbDisconnectListener);
      dbDisconnectListener = null;
    }
  }

  function enqueueWork(taskFn) {
    const run = workQueue.then(() => taskFn());
    workQueue = run.catch(() => {});
    return run;
  }

  function notifyStatusChange(payload) {
    if (!hooks.onStatusChange) {
      return;
    }
    const frozen = Object.freeze({
      simulated: true,
      isSimulated: true,
      status: payload.status,
      pauseReason: payload.pauseReason ?? null,
      fencingToken: payload.fencingToken ?? activeFencingToken,
      sessionNumber: payload.sessionNumber ?? sessionNumber,
      tickIntervalMs,
      ts: payload.ts || new Date(nowFn()).toISOString(),
      ...(payload.leaseReleased !== undefined
        ? { leaseReleased: payload.leaseReleased }
        : {}),
    });
    queueMicrotask(() => {
      try {
        hooks.onStatusChange?.(frozen);
      } catch {
        // Stream listener failures must never affect simulation state
      }
    });
  }

  function haltSimulation(
    reason = 'LEASE_UNAVAILABLE',
    { scheduleRecovery = false, errorMessage = null } = {},
  ) {
    isHalted = true;
    ticksEnabled = false;
    localLeaseExpiresAtMs = 0;
    committedSnapshot = null;
    marketStatus = 'PAUSED';
    pauseReason = reason;
    lastHaltAt = new Date(nowFn()).toISOString();
    if (errorMessage) {
      lastError = sanitizeErrorMessage(errorMessage);
    }
    if (lifecycleState !== 'STOPPING' && lifecycleState !== 'STOPPED') {
      lifecycleState = 'HALTED';
    }
    clearAllTimers();
    notifyStatusChange({
      status: 'PAUSED',
      pauseReason: reason,
    });

    if (process.env.NODE_ENV !== 'test') {
      console.warn(
        `[TradeX Sim] Halted (${reason}), scheduleRecovery=${Boolean(scheduleRecovery && autoRecoverOnDisconnect && !isShuttingDown)}${lastError ? `, detail=${lastError}` : ''}`,
      );
    }

    if (scheduleRecovery && autoRecoverOnDisconnect && !isShuttingDown) {
      scheduleRecoveryProbe();
    }
  }

  function scheduleRecoveryProbe() {
    if (isShuttingDown || !autoRecoverOnDisconnect || recoveryTimer) {
      return;
    }
    recoveryTimer = setTimeout(() => {
      recoveryTimer = null;
      if (isShuttingDown) {
        return;
      }
      void attemptRecovery().catch(() => {
        if (!isShuttingDown && autoRecoverOnDisconnect) {
          scheduleRecoveryProbe();
        }
      });
    }, recoveryRetryMs);
  }

  async function verifyReplicaSetTransactions() {
    if (txProbeOverride) {
      return txProbeOverride();
    }

    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      throw new Error('MongoDB connection is not active');
    }

    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const hasReplSet = Boolean(hello?.setName);
    const isPrimary = hello?.isWritablePrimary === true || hello?.ismaster === true;
    if (!hasReplSet || !isPrimary) {
      throw new Error('MongoDB replica set primary is required for simulation transactions');
    }

    const probes = mongoose.connection.db.collection(TX_PROBE_COLLECTION);
    const probeId = new mongoose.Types.ObjectId();
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(
        async (txSession) => {
          await probes.insertOne(
            { _id: probeId, instanceId, createdAt: new Date(nowFn()) },
            { session: txSession },
          );
        },
        {
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
        },
      );

      // Verify committed write is durable and visible outside the transaction
      const committed = await probes.findOne({ _id: probeId });
      if (!committed) {
        throw new Error('Transactional probe write not visible after commit');
      }
    } finally {
      await probes.deleteOne({ _id: probeId }).catch(() => {});
      await session.endSession().catch(() => {});
    }

    return { ok: true, setName: hello.setName };
  }

  async function ensureSingletonMarketStateDoc() {
    try {
      await MarketState.updateOne(
        { key: 'global' },
        {
          $setOnInsert: {
            key: 'global',
            status: configuredStatus,
            pauseReason: configuredStatus === 'PAUSED' ? 'CONFIG_PAUSED' : null,
            tickIntervalMs,
            timeScale: 1,
            rngState: initialSeed,
            tickCounter: 0,
            sessionNumber: 1,
            fencingToken: 0,
            leaderInstanceId: null,
            leaseExpiresAt: null,
            isSimulated: true,
          },
        },
        { upsert: true },
      );
    } catch (err) {
      if (err?.code !== 11000) {
        throw err;
      }
    }
  }

  async function acquireLeaderLease() {
    await ensureSingletonMarketStateDoc();
    const now = new Date(nowFn());
    const nextLeaseExpiry = new Date(now.getTime() + leaseTtlMs);

    const prevDoc = await MarketState.findOneAndUpdate(
      {
        key: 'global',
        $or: [
          { leaderInstanceId: null },
          { leaderInstanceId: instanceId },
          { leaseExpiresAt: { $lte: now } },
        ],
      },
      {
        $set: {
          leaderInstanceId: instanceId,
          leaseExpiresAt: nextLeaseExpiry,
          heartbeatAt: now,
        },
        $inc: { fencingToken: 1 },
      },
      { returnDocument: 'before' },
    ).lean();

    if (!prevDoc) {
      return { acquired: false, needsRecovery: false, prevDoc: null };
    }

    activeFencingToken = prevDoc.fencingToken + 1;
    localLeaseExpiresAtMs = nextLeaseExpiry.getTime();
    lastCommittedCheckpointId = 0;
    committedSnapshot = null;
    const needsRecovery = prevDoc.leaderInstanceId !== null;

    return {
      acquired: true,
      needsRecovery,
      prevDoc,
      fencingToken: activeFencingToken,
    };
  }

  async function renewLeaderLease() {
    if (isShuttingDown || isHalted || lifecycleState !== 'LEADER_ACTIVE') {
      return false;
    }

    if (mongoose.connection.readyState !== 1) {
      haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
      return false;
    }

    const attemptRenew = () => {
      const attemptNow = new Date(nowFn());
      const nextExpiry = new Date(attemptNow.getTime() + leaseTtlMs);
      return MarketState.findOneAndUpdate(
        {
          key: 'global',
          leaderInstanceId: instanceId,
          fencingToken: activeFencingToken,
          leaseExpiresAt: { $gt: attemptNow },
        },
        {
          $set: {
            leaseExpiresAt: nextExpiry,
            heartbeatAt: attemptNow,
          },
        },
        { returnDocument: 'after' },
      ).lean();
    };

    try {
      let updated;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          updated = await attemptRenew();
          break;
        } catch (err) {
          const isTransientConflict =
            err?.code === 112 ||
            err?.errorLabels?.includes?.('TransientTransactionError');
          if (isTransientConflict && attempt < 2) {
            await new Promise((resolve) =>
              setTimeout(resolve, 200 * (attempt + 1)),
            );
            continue;
          }
          throw err;
        }
      }

      if (!updated) {
        haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
        return false;
      }

      localLeaseExpiresAtMs = new Date(updated.leaseExpiresAt).getTime();
      return true;
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.warn(
          '[TradeX Sim] Lease renewal error:',
          sanitizeErrorMessage(err?.message),
        );
      }
      haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
      return false;
    }
  }

  async function assertMarketStateFenceUpdate(session, fieldsToSet = {}) {
    const now = new Date(nowFn());
    const doc = await MarketState.findOneAndUpdate(
      {
        key: 'global',
        leaderInstanceId: instanceId,
        fencingToken: activeFencingToken,
        leaseExpiresAt: { $gt: now },
      },
      { $set: fieldsToSet },
      { session, returnDocument: 'after' },
    ).lean();

    if (!doc) {
      throw new StaleFenceError(
        `Lease fence invalid or superseded for instance ${instanceId} (token=${activeFencingToken})`,
      );
    }
    return doc;
  }

  async function runFencedBulkInstrumentWrite(ops, session) {
    if (ops.length === 0) {
      return;
    }
    const res = await Instrument.bulkWrite(ops, { session, ordered: true });
    if (res.matchedCount !== ops.length) {
      throw new StaleFenceError(
        `Instrument write fence mismatch: matched ${res.matchedCount} of ${ops.length}`,
      );
    }
  }

  async function runFencedBulkCandleWrite(ops, session) {
    if (ops.length === 0) {
      return;
    }
    try {
      const res = await Candle.bulkWrite(ops, { session, ordered: true });
      if (res.matchedCount + res.upsertedCount !== ops.length) {
        throw new StaleFenceError(
          `Candle write fence mismatch: applied ${res.matchedCount + res.upsertedCount} of ${ops.length}`,
        );
      }
    } catch (err) {
      if (err?.code === 11000 || err?.writeErrors?.some((w) => w?.code === 11000)) {
        throw new StaleFenceError(
          'Candle write rejected by higher fencing token or existing unique bucket',
        );
      }
      throw err;
    }
  }

  function refreshCommittedSnapshotView(fencingToken, checkpointId, committedAtMs) {
    const instCopy = new Map();
    for (const [symbol, inst] of instrumentsBySymbol.entries()) {
      instCopy.set(symbol, { ...inst });
    }
    const bucketsCopy = new Map();
    for (const [symbol, intervalsMap] of formingBucketsBySymbol.entries()) {
      const clonedIntervals = {};
      for (const [interval, bucket] of Object.entries(intervalsMap || {})) {
        clonedIntervals[interval] = bucket ? { ...bucket } : null;
      }
      bucketsCopy.set(symbol, clonedIntervals);
    }

    committedSnapshot = {
      fencingToken,
      checkpointId,
      committedAtMs,
      instrumentsBySymbol: instCopy,
      formingBucketsBySymbol: bucketsCopy,
    };
  }

  function hydrateMemoryState({ stateDoc, instrumentDocs, formingCandleDocs }) {
    const nowMs = nowFn();
    rngState = normalizeSeed(stateDoc.rngState);
    tickCounter = stateDoc.tickCounter;
    sessionNumber = stateDoc.sessionNumber;
    marketStatus = stateDoc.status;
    pauseReason = stateDoc.pauseReason || null;

    instrumentsBySymbol.clear();
    dirtyInstrumentSymbols.clear();
    formingBucketsBySymbol.clear();
    dirtyCandleKeys.clear();

    for (const inst of instrumentDocs) {
      instrumentsBySymbol.set(inst.symbol, { ...inst });
      formingBucketsBySymbol.set(inst.symbol, {});
    }

    for (const candle of formingCandleDocs) {
      const symbolBuckets = formingBucketsBySymbol.get(candle.symbol);
      if (!symbolBuckets) {
        continue;
      }
      const expectedBucketMs = alignBucketUtc(nowMs, candle.interval);
      const candleMs = new Date(candle.timestamp).getTime();
      if (candleMs === expectedBucketMs) {
        symbolBuckets[candle.interval] = {
          symbol: candle.symbol,
          interval: candle.interval,
          timestamp: new Date(candleMs),
          timestampMs: candleMs,
          openMinor: candle.openMinor,
          highMinor: candle.highMinor,
          lowMinor: candle.lowMinor,
          closeMinor: candle.closeMinor,
          volume: candle.volume,
          isFinal: Boolean(candle.isFinal),
          isSimulated: true,
          origin: candle.origin || 'LIVE',
        };
      }
    }
  }

  async function loadLatestFormingCandles(symbols, session) {
    if (symbols.length === 0) {
      return [];
    }
    const nowMs = nowFn();
    const bucketDates = CANDLE_INTERVALS.map((interval) => ({
      interval,
      timestamp: new Date(alignBucketUtc(nowMs, interval)),
    }));

    return Candle.find(
      {
        symbol: { $in: symbols },
        $or: bucketDates,
      },
      null,
      session ? { session } : undefined,
    ).lean();
  }

  async function seedOrRecoverAndHydrate({ needsRecovery }) {
    const now = new Date(nowFn());
    const nowMs = now.getTime();
    const session = await mongoose.startSession();
    let committedSnapshot = null;

    try {
      await session.withTransaction(
        async (txSession) => {
          const stateDoc = await assertMarketStateFenceUpdate(txSession, {
            heartbeatAt: now,
          });

          const existingInstruments = await Instrument.find({}, null, {
            session: txSession,
          })
            .sort({ symbol: 1 })
            .lean();

          let workingState = stateDoc;
          let workingInstruments = existingInstruments;

          if (existingInstruments.length === 0) {
            const { instrumentDocs, candleDocs } = buildSeedCatalogPayload({
              anchorNowMs: nowMs,
              baseSeed: stateDoc.rngState,
              fencingToken: activeFencingToken,
            });

            await Instrument.insertMany(instrumentDocs, { session: txSession });
            await Candle.insertMany(candleDocs, { session: txSession });

            workingInstruments = await Instrument.find({}, null, { session: txSession })
              .sort({ symbol: 1 })
              .lean();

            workingState = await assertMarketStateFenceUpdate(txSession, {
              status: configuredStatus,
              pauseReason: configuredStatus === 'PAUSED' ? 'CONFIG_PAUSED' : null,
              lastFlushAt: now,
            });
          } else {
            const existingSymbols = new Set(existingInstruments.map((i) => i.symbol));
            const allPresent =
              existingInstruments.length >= SEED_INSTRUMENTS.length &&
              SEED_INSTRUMENTS.every((s) => existingSymbols.has(s.symbol));

            if (!allPresent) {
              throw new IncompleteSeedCatalogError(
                `Expected ${SEED_INSTRUMENTS.length} seed instruments, found ${existingInstruments.length}`,
              );
            }
          }

          if (needsRecovery) {
            const nextSessionNumber = workingState.sessionNumber + 1;
            const todayUtcDay = getUtcDayKey(nowMs);
            const bulkOps = [];

            workingInstruments = workingInstruments.map((inst) => {
              const nextSeq = inst.seq + SIM_SEQ_RECOVERY_STRIDE;
              const lastTickDay = inst.lastTickAt
                ? getUtcDayKey(new Date(inst.lastTickAt).getTime())
                : todayUtcDay;
              const dayRolledOver = lastTickDay < todayUtcDay;

              const previousCloseMinor = dayRolledOver
                ? inst.currentPriceMinor
                : inst.previousCloseMinor;
              const sessionOpenMinor = dayRolledOver
                ? inst.currentPriceMinor
                : inst.sessionOpenMinor;
              const sessionHighMinor = dayRolledOver
                ? inst.currentPriceMinor
                : inst.sessionHighMinor;
              const sessionLowMinor = dayRolledOver
                ? inst.currentPriceMinor
                : inst.sessionLowMinor;
              const sessionVolume = dayRolledOver ? 0 : inst.sessionVolume;

              bulkOps.push({
                updateOne: {
                  filter: {
                    symbol: inst.symbol,
                    $or: [
                      { lastFencingToken: { $lte: activeFencingToken } },
                      { lastFencingToken: { $exists: false } },
                    ],
                  },
                  update: {
                    $set: {
                      seq: nextSeq,
                      previousCloseMinor,
                      sessionOpenMinor,
                      sessionHighMinor,
                      sessionLowMinor,
                      sessionVolume,
                      lastFencingToken: activeFencingToken,
                    },
                  },
                },
              });

              return {
                ...inst,
                seq: nextSeq,
                previousCloseMinor,
                sessionOpenMinor,
                sessionHighMinor,
                sessionLowMinor,
                sessionVolume,
                lastFencingToken: activeFencingToken,
              };
            });

            await runFencedBulkInstrumentWrite(bulkOps, txSession);

            if (hooks.onBeforeRecoveryCommit) {
              await hooks.onBeforeRecoveryCommit({
                session: txSession,
                fencingToken: activeFencingToken,
                marketState: workingState,
                instruments: workingInstruments,
              });
            }

            workingState = await assertMarketStateFenceUpdate(txSession, {
              sessionNumber: nextSessionNumber,
              status: configuredStatus,
              pauseReason: configuredStatus === 'PAUSED' ? 'CONFIG_PAUSED' : null,
              lastFlushAt: now,
            });
          } else {
            workingState = await assertMarketStateFenceUpdate(txSession, {
              status: configuredStatus,
              pauseReason: configuredStatus === 'PAUSED' ? 'CONFIG_PAUSED' : null,
            });
          }

          if (hooks.onBeforeHydrationCommit) {
            await hooks.onBeforeHydrationCommit({
              session: txSession,
              fencingToken: activeFencingToken,
              marketState: workingState,
              instruments: workingInstruments,
              needsRecovery,
              now,
              StaleFenceErrorClass: StaleFenceError,
            });
          }

          const freshNow = new Date(nowFn());
          workingState = await assertMarketStateFenceUpdate(txSession, {
            heartbeatAt: freshNow,
            leaseExpiresAt: new Date(freshNow.getTime() + leaseTtlMs),
          });
          localLeaseExpiresAtMs = new Date(workingState.leaseExpiresAt).getTime();

          const formingCandleDocs = await loadLatestFormingCandles(
            workingInstruments.map((i) => i.symbol),
            txSession,
          );

          committedSnapshot = {
            stateDoc: workingState,
            instrumentDocs: workingInstruments,
            formingCandleDocs,
          };
        },
        {
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
        },
      );
    } catch (err) {
      if (err instanceof IncompleteSeedCatalogError) {
        // Attempt a fenced pause status update; superseded leaders must not overwrite current owner
        await MarketState.findOneAndUpdate(
          {
            key: 'global',
            leaderInstanceId: instanceId,
            fencingToken: activeFencingToken,
            leaseExpiresAt: { $gt: new Date(nowFn()) },
          },
          {
            $set: {
              status: 'PAUSED',
              pauseReason: 'INCOMPLETE_SEED_CATALOG',
            },
          },
        ).catch(() => {});
        haltSimulation('INCOMPLETE_SEED_CATALOG');
        return { ok: false, reason: 'INCOMPLETE_SEED_CATALOG' };
      }

      if (err instanceof StaleFenceError) {
        haltSimulation('FENCE_SUPERSEDED', {
          scheduleRecovery: autoRecoverOnDisconnect,
          errorMessage: err?.message,
        });
        return { ok: false, reason: 'FENCE_SUPERSEDED' };
      }

      throw err;
    } finally {
      await session.endSession().catch(() => {});
    }

    hydrateMemoryState(committedSnapshot);

    if (configuredStatus === 'PAUSED') {
      lifecycleState = 'PAUSED';
      ticksEnabled = false;
    } else {
      lifecycleState = 'LEADER_ACTIVE';
      ticksEnabled = true;
    }

    refreshCommittedSnapshotView(
      activeFencingToken,
      lastCommittedCheckpointId,
      nowMs,
    );
    notifyStatusChange({
      status: marketStatus,
      pauseReason,
    });

    if (hooks.onAfterHydrationCommit) {
      queueMicrotask(() => {
        try {
          hooks.onAfterHydrationCommit?.({
            fencingToken: activeFencingToken,
            needsRecovery,
            symbols: committedSnapshot.instrumentDocs.map((i) => i.symbol),
          });
        } catch {
          // Hook failures must never block leader hydration
        }
      });
    }

    return { ok: true, stateDoc: committedSnapshot.stateDoc };
  }

  function scheduleNextTick() {
    if (
      isShuttingDown ||
      isHalted ||
      !ticksEnabled ||
      marketStatus !== 'OPEN' ||
      lifecycleState !== 'LEADER_ACTIVE'
    ) {
      return;
    }

    tickTimer = setTimeout(() => {
      tickTimer = null;
      void enqueueWork(() => executeTick())
        .catch(() => {})
        .finally(() => {
          scheduleNextTick();
        });
    }, tickIntervalMs);
  }

  function scheduleNextFlush() {
    if (isShuttingDown || isHalted || lifecycleState !== 'LEADER_ACTIVE') {
      return;
    }

    flushTimer = setTimeout(() => {
      flushTimer = null;
      void enqueueWork(() => flushCheckpoint())
        .catch(() => {})
        .finally(() => {
          scheduleNextFlush();
        });
    }, flushIntervalMs);
  }

  function scheduleNextLeaseRenewal() {
    if (isShuttingDown || isHalted || lifecycleState !== 'LEADER_ACTIVE') {
      return;
    }

    leaseTimer = setTimeout(() => {
      leaseTimer = null;
      void renewLeaderLease()
        .then((renewed) => {
          if (renewed) {
            scheduleNextLeaseRenewal();
          }
        })
        .catch(() => {});
    }, leaseRenewMs);
  }

  async function executeTick() {
    if (
      isShuttingDown ||
      isHalted ||
      !ticksEnabled ||
      marketStatus !== 'OPEN' ||
      lifecycleState !== 'LEADER_ACTIVE'
    ) {
      return false;
    }

    if (mongoose.connection.readyState !== 1) {
      haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
      return false;
    }

    const tickTimestampMs = nowFn();
    const tickTimestampDate = new Date(tickTimestampMs);
    const todayUtcDay = getUtcDayKey(tickTimestampMs);
    const dtYears = tickIntervalToYears(tickIntervalMs, 1);

    const sortedSymbols = Array.from(instrumentsBySymbol.keys()).sort();

    for (const symbol of sortedSymbols) {
      const inst = instrumentsBySymbol.get(symbol);
      if (!inst || inst.tradingStatus !== 'ACTIVE') {
        continue;
      }

      const prevTickDay = inst.lastTickAt
        ? getUtcDayKey(new Date(inst.lastTickAt).getTime())
        : todayUtcDay;
      if (prevTickDay < todayUtcDay) {
        inst.previousCloseMinor = inst.currentPriceMinor;
        inst.sessionOpenMinor = inst.currentPriceMinor;
        inst.sessionHighMinor = inst.currentPriceMinor;
        inst.sessionLowMinor = inst.currentPriceMinor;
        inst.sessionVolume = 0;
      }

      const step = stepEquilibriumOu({
        latentPrice: inst.latentPrice,
        initialPriceMinor: inst.initialPriceMinor,
        annualVolatility: inst.annualVolatility,
        meanReversionKappa: inst.meanReversionKappa,
        dtYears,
        tickSizeMinor: inst.tickSizeMinor,
        minorUnitScale: inst.minorUnitScale,
        marketStatus: 'OPEN',
        rngState,
      });

      rngState = step.rngState;
      inst.latentPrice = step.latentPrice;
      inst.currentPriceMinor = step.priceMinor;
      inst.sessionHighMinor = Math.max(inst.sessionHighMinor, step.priceMinor);
      inst.sessionLowMinor = Math.min(inst.sessionLowMinor, step.priceMinor);
      inst.sessionVolume += step.volumeDelta;
      inst.seq += 1;
      inst.lastTickAt = tickTimestampDate;
      dirtyInstrumentSymbols.add(symbol);

      const currentBuckets = formingBucketsBySymbol.get(symbol) || {};
      const candleResult = applyTickAcrossIntervals({
        activeBucketsByInterval: currentBuckets,
        symbol,
        timestamp: tickTimestampMs,
        priceMinor: step.priceMinor,
        volumeDelta: step.volumeDelta,
        origin: 'LIVE',
      });
      formingBucketsBySymbol.set(symbol, candleResult.activeBucketsByInterval);

      for (const finalized of candleResult.finalizedCandles) {
        const key = `${finalized.symbol}|${finalized.interval}|${finalized.timestampMs}`;
        dirtyCandleKeys.set(key, {
          ...finalized,
          isFinal: true,
          expireAt: computeCandleExpireAt(finalized.timestampMs, finalized.interval),
        });
      }

      for (const interval of CANDLE_INTERVALS) {
        const activeBucket = candleResult.activeBucketsByInterval[interval];
        if (activeBucket) {
          const key = `${activeBucket.symbol}|${activeBucket.interval}|${activeBucket.timestampMs}`;
          dirtyCandleKeys.set(key, {
            ...activeBucket,
            isFinal: false,
            expireAt: computeCandleExpireAt(activeBucket.timestampMs, activeBucket.interval),
          });
        }
      }
    }

    tickCounter += 1;
    return true;
  }

  function buildCheckpointSnapshot() {
    const instList = Array.from(dirtyInstrumentSymbols).map((symbol) => ({
      ...instrumentsBySymbol.get(symbol),
    }));
    const candleList = Array.from(dirtyCandleKeys.values()).map((candle) => ({
      ...candle,
    }));

    return {
      checkpointId: lastCommittedCheckpointId + 1,
      rngState,
      tickCounter,
      status: marketStatus,
      pauseReason,
      sessionNumber,
      fencingToken: activeFencingToken,
      instruments: instList,
      candles: candleList,
      candleKeysToClear: Array.from(dirtyCandleKeys.keys()),
      instrumentSymbolsToClear: Array.from(dirtyInstrumentSymbols),
    };
  }

  function buildConsolidatedCommittedPayload(snapshot, committedAtMs) {
    const candlesBySymbol = new Map();
    for (const candle of snapshot.candles) {
      let entry = candlesBySymbol.get(candle.symbol);
      if (!entry) {
        entry = { finalizedCandles: [], formingCandles: [] };
        candlesBySymbol.set(candle.symbol, entry);
      }
      const frozenCandle = Object.freeze({
        symbol: candle.symbol,
        interval: candle.interval,
        timestamp: candle.timestamp,
        openMinor: candle.openMinor,
        highMinor: candle.highMinor,
        lowMinor: candle.lowMinor,
        closeMinor: candle.closeMinor,
        volume: candle.volume,
        isFinal: Boolean(candle.isFinal),
        origin: candle.origin || 'LIVE',
        simulated: true,
        isSimulated: true,
      });
      if (frozenCandle.isFinal) {
        entry.finalizedCandles.push(frozenCandle);
      } else {
        entry.formingCandles.push(frozenCandle);
      }
    }

    const sortedInstruments = [...snapshot.instruments].sort((a, b) =>
      a.symbol.localeCompare(b.symbol),
    );

    const symbolUpdates = sortedInstruments.map((inst) => {
      const candleGroup = candlesBySymbol.get(inst.symbol) || {
        finalizedCandles: [],
        formingCandles: [],
      };
      return Object.freeze({
        symbol: inst.symbol,
        fencingToken: snapshot.fencingToken,
        checkpointId: snapshot.checkpointId,
        seq: inst.seq,
        quote: Object.freeze({ ...inst }),
        finalizedCandles: Object.freeze(candleGroup.finalizedCandles),
        formingCandles: Object.freeze(candleGroup.formingCandles),
      });
    });

    return Object.freeze({
      fencingToken: snapshot.fencingToken,
      checkpointId: snapshot.checkpointId,
      ts: new Date(committedAtMs).toISOString(),
      symbolUpdates: Object.freeze(symbolUpdates),
    });
  }

  async function commitCheckpointSnapshot(
    snapshot,
    { releaseLease = false, txHooks = {} } = {},
  ) {
    const now = new Date(nowFn());
    const session = await mongoose.startSession();

    const instOps = snapshot.instruments.map((inst) => ({
      updateOne: {
        filter: {
          symbol: inst.symbol,
          $or: [
            { lastFencingToken: { $lte: snapshot.fencingToken } },
            { lastFencingToken: { $exists: false } },
          ],
        },
        update: {
          $set: {
            latentPrice: inst.latentPrice,
            currentPriceMinor: inst.currentPriceMinor,
            previousCloseMinor: inst.previousCloseMinor,
            sessionOpenMinor: inst.sessionOpenMinor,
            sessionHighMinor: inst.sessionHighMinor,
            sessionLowMinor: inst.sessionLowMinor,
            sessionVolume: inst.sessionVolume,
            seq: inst.seq,
            lastTickAt: inst.lastTickAt,
            lastFencingToken: snapshot.fencingToken,
          },
        },
      },
    }));

    const candleOps = snapshot.candles.map((candle) => ({
      updateOne: {
        filter: {
          symbol: candle.symbol,
          interval: candle.interval,
          timestamp: candle.timestamp,
          $or: [
            { lastFencingToken: { $lte: snapshot.fencingToken } },
            { lastFencingToken: { $exists: false } },
          ],
        },
        update: {
          $set: {
            openMinor: candle.openMinor,
            highMinor: candle.highMinor,
            lowMinor: candle.lowMinor,
            closeMinor: candle.closeMinor,
            volume: candle.volume,
            isFinal: Boolean(candle.isFinal),
            isSimulated: true,
            origin: candle.origin || 'LIVE',
            lastFencingToken: snapshot.fencingToken,
            expireAt: candle.expireAt,
          },
        },
        upsert: true,
      },
    }));

    const marketStateSet = {
      rngState: snapshot.rngState,
      tickCounter: snapshot.tickCounter,
      status: snapshot.status,
      pauseReason: snapshot.pauseReason,
      lastFlushAt: now,
      heartbeatAt: now,
      ...(releaseLease
        ? {
            leaderInstanceId: null,
            leaseExpiresAt: new Date(0),
          }
        : {
            leaseExpiresAt: new Date(now.getTime() + leaseTtlMs),
          }),
    };

    try {
      await session.withTransaction(
        async (txSession) => {
          if (txHooks.onBeforeMarketStateWrite) {
            await txHooks.onBeforeMarketStateWrite({ session: txSession });
          }

          const committedState = await assertMarketStateFenceUpdate(
            txSession,
            marketStateSet,
          );
          if (!releaseLease && committedState?.leaseExpiresAt) {
            localLeaseExpiresAtMs = new Date(
              committedState.leaseExpiresAt,
            ).getTime();
          }

          if (txHooks.onAfterMarketStateWrite) {
            await txHooks.onAfterMarketStateWrite({ session: txSession });
          }

          await runFencedBulkInstrumentWrite(instOps, txSession);
          await runFencedBulkCandleWrite(candleOps, txSession);

          if (
            !releaseLease &&
            hooks.onBeforeCheckpointCommit &&
            snapshot.instruments.length > 0
          ) {
            await hooks.onBeforeCheckpointCommit({
              session: txSession,
              fencingToken: snapshot.fencingToken,
              checkpointId: snapshot.checkpointId,
              instruments: snapshot.instruments,
              now,
              StaleFenceErrorClass: StaleFenceError,
            });
          }

          if (txHooks.onBeforeCommit) {
            await txHooks.onBeforeCommit({ session: txSession });
          }
        },
        {
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
        },
      );

      lastCommittedCheckpointId = snapshot.checkpointId;
      for (const symbol of snapshot.instrumentSymbolsToClear) {
        dirtyInstrumentSymbols.delete(symbol);
      }
      for (const key of snapshot.candleKeysToClear) {
        dirtyCandleKeys.delete(key);
      }

      if (!releaseLease) {
        const committedAtMs = nowFn();
        refreshCommittedSnapshotView(
          snapshot.fencingToken,
          snapshot.checkpointId,
          committedAtMs,
        );

        if (hooks.onCheckpointCommitted && snapshot.instruments.length > 0) {
          const committedPayload = buildConsolidatedCommittedPayload(
            snapshot,
            committedAtMs,
          );
          queueMicrotask(() => {
            try {
              hooks.onCheckpointCommitted?.(committedPayload);
            } catch {
              // Publishing failures must never disturb checkpoint/simulation loop
            }
          });
        }
      } else {
        localLeaseExpiresAtMs = 0;
        committedSnapshot = null;
      }

      return true;
    } catch (err) {
      if (err instanceof StaleFenceError) {
        haltSimulation('FENCE_SUPERSEDED', {
          scheduleRecovery: autoRecoverOnDisconnect,
          errorMessage: err?.message,
        });
        throw err;
      }
      throw err;
    } finally {
      await session.endSession().catch(() => {});
    }
  }

  async function flushCheckpoint(txHooks = {}) {
    if (isHalted || (lifecycleState !== 'LEADER_ACTIVE' && lifecycleState !== 'PAUSED')) {
      return false;
    }
    if (
      dirtyInstrumentSymbols.size === 0 &&
      dirtyCandleKeys.size === 0 &&
      !txHooks.forceWrite
    ) {
      return true;
    }

    const snapshot = buildCheckpointSnapshot();
    return commitCheckpointSnapshot(snapshot, {
      releaseLease: false,
      txHooks: { ...hooks, ...txHooks },
    });
  }

  function attachConnectionListeners() {
    if (dbDisconnectListener) {
      return;
    }
    dbDisconnectListener = () => {
      if (!isShuttingDown && lifecycleState === 'LEADER_ACTIVE') {
        haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
      }
    };
    mongoose.connection.on('disconnected', dbDisconnectListener);
    mongoose.connection.on('error', dbDisconnectListener);
  }

  async function executeStart() {
    if (!autoStart) {
      lifecycleState = 'NON_LEADER';
      ticksEnabled = false;
      return getSnapshotSummary();
    }

    try {
      await verifyReplicaSetTransactions();
    } catch (error) {
      console.error(
        '[TradeX Sim] MongoDB replica-set transaction support unavailable:',
        sanitizeErrorMessage(error?.message),
      );
      haltSimulation('TRANSACTIONS_UNAVAILABLE', {
        scheduleRecovery: autoRecoverOnDisconnect,
      });
      lifecycleState = 'PAUSED';
      return getSnapshotSummary();
    }

    let leaseResult;
    try {
      leaseResult = await acquireLeaderLease();
    } catch (error) {
      if (!autoRecoverOnDisconnect) {
        throw error;
      }
      console.warn(
        '[TradeX Sim] Startup lease acquisition failed; scheduling recovery:',
        sanitizeErrorMessage(error?.message),
      );
      haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
      return getSnapshotSummary();
    }

    if (!leaseResult.acquired) {
      lifecycleState = 'NON_LEADER';
      ticksEnabled = false;
      if (process.env.NODE_ENV !== 'test') {
        console.log(
          `[TradeX Sim] Started in NON_LEADER standby mode (instance=${instanceId}); autoRecover=${autoRecoverOnDisconnect}`,
        );
      }
      if (autoRecoverOnDisconnect && !isShuttingDown) {
        scheduleRecoveryProbe();
      }
      return getSnapshotSummary();
    }

    let initResult;
    try {
      initResult = await seedOrRecoverAndHydrate({
        needsRecovery: leaseResult.needsRecovery,
      });
    } catch (error) {
      if (!autoRecoverOnDisconnect) {
        throw error;
      }
      console.warn(
        '[TradeX Sim] Startup hydration failed; scheduling recovery:',
        sanitizeErrorMessage(error?.message),
      );
      haltSimulation('LEASE_UNAVAILABLE', { scheduleRecovery: true });
      return getSnapshotSummary();
    }
    if (!initResult.ok) {
      if (
        autoRecoverOnDisconnect &&
        !isShuttingDown &&
        initResult.reason === 'FENCE_SUPERSEDED'
      ) {
        scheduleRecoveryProbe();
      }
      return getSnapshotSummary();
    }

    attachConnectionListeners();

    if (lifecycleState === 'LEADER_ACTIVE') {
      if (process.env.NODE_ENV !== 'test') {
        console.log(
          `[TradeX Sim] Leader active (instance=${instanceId}, fencingToken=${activeFencingToken}, session=${sessionNumber}, recovery=${leaseResult.needsRecovery})`,
        );
      }
      scheduleNextLeaseRenewal();
      scheduleNextFlush();
      scheduleNextTick();
    } else if (lifecycleState === 'PAUSED') {
      scheduleNextLeaseRenewal();
    }

    return getSnapshotSummary();
  }

  async function start() {
    if (isShuttingDown || lifecycleState === 'STOPPING' || lifecycleState === 'STOPPED') {
      return getSnapshotSummary();
    }
    if (startPromise) {
      return startPromise;
    }
    if (
      lifecycleState === 'LEADER_ACTIVE' ||
      lifecycleState === 'NON_LEADER' ||
      lifecycleState === 'PAUSED'
    ) {
      return getSnapshotSummary();
    }

    lifecycleState = 'STARTING';
    startPromise = executeStart().finally(() => {
      startPromise = null;
    });

    return startPromise;
  }

  async function executeRecoveryAttempt() {
    if (isShuttingDown || lifecycleState === 'STOPPING' || lifecycleState === 'STOPPED') {
      return { recovered: false, reason: 'STOPPED' };
    }
    if (startPromise) {
      await startPromise;
    }
    if (isShuttingDown || lifecycleState === 'STOPPING' || lifecycleState === 'STOPPED') {
      return { recovered: false, reason: 'STOPPED' };
    }
    if (lifecycleState === 'LEADER_ACTIVE') {
      return { recovered: true, alreadyActive: true };
    }

    try {
      await verifyReplicaSetTransactions();
    } catch (error) {
      haltSimulation('TRANSACTIONS_UNAVAILABLE', { scheduleRecovery: true });
      return { recovered: false, reason: 'TRANSACTIONS_UNAVAILABLE', error };
    }

    const leaseResult = await acquireLeaderLease();
    if (!leaseResult.acquired) {
      lifecycleState = 'NON_LEADER';
      ticksEnabled = false;
      if (autoRecoverOnDisconnect && !isShuttingDown) {
        scheduleRecoveryProbe();
      }
      return { recovered: false, reason: 'NON_LEADER' };
    }

    isHalted = false;
    const recResult = await seedOrRecoverAndHydrate({
      needsRecovery: true,
    });
    if (!recResult.ok) {
      if (
        autoRecoverOnDisconnect &&
        !isShuttingDown &&
        recResult.reason === 'FENCE_SUPERSEDED'
      ) {
        scheduleRecoveryProbe();
      }
      return { recovered: false, reason: recResult.reason };
    }

    attachConnectionListeners();
    if (lifecycleState === 'LEADER_ACTIVE') {
      if (process.env.NODE_ENV !== 'test') {
        console.log(
          `[TradeX Sim] Recovered leader lease (instance=${instanceId}, fencingToken=${activeFencingToken}, session=${sessionNumber})`,
        );
      }
      scheduleNextLeaseRenewal();
      scheduleNextFlush();
      scheduleNextTick();
    }

    return {
      recovered: true,
      fencingToken: activeFencingToken,
      sessionNumber,
    };
  }

  async function attemptRecovery() {
    if (isShuttingDown || lifecycleState === 'STOPPING' || lifecycleState === 'STOPPED') {
      return { recovered: false, reason: 'STOPPED' };
    }
    if (recoveryPromise) {
      return recoveryPromise;
    }
    recoveryPromise = executeRecoveryAttempt().finally(() => {
      recoveryPromise = null;
    });
    return recoveryPromise;
  }

  function beginShutdown() {
    isShuttingDown = true;
    ticksEnabled = false;
    localLeaseExpiresAtMs = 0;
    committedSnapshot = null;
    clearAllTimers();
  }

  function getLeaderCommittedSnapshots(symbols = []) {
    if (
      isShuttingDown ||
      isHalted ||
      lifecycleState !== 'LEADER_ACTIVE' ||
      activeFencingToken <= 0 ||
      !committedSnapshot ||
      committedSnapshot.fencingToken !== activeFencingToken ||
      nowFn() >= localLeaseExpiresAtMs
    ) {
      return null;
    }

    const timestamp = new Date(committedSnapshot.committedAtMs).toISOString();
    const snapshots = [];

    for (const rawSymbol of symbols) {
      const symbol = String(rawSymbol).trim().toUpperCase();
      const inst = committedSnapshot.instrumentsBySymbol.get(symbol);
      if (!inst) {
        continue;
      }
      const buckets = committedSnapshot.formingBucketsBySymbol.get(symbol) || {};
      const formingCandles = {};
      for (const interval of CANDLE_INTERVALS) {
        formingCandles[interval] = buckets[interval] ? { ...buckets[interval] } : null;
      }

      snapshots.push({
        symbol,
        fencingToken: committedSnapshot.fencingToken,
        checkpointId: committedSnapshot.checkpointId,
        seq: inst.seq,
        timestamp,
        instrument: { ...inst },
        formingCandles,
      });
    }

    return {
      fencingToken: committedSnapshot.fencingToken,
      checkpointId: committedSnapshot.checkpointId,
      timestamp,
      snapshots,
    };
  }

  async function shutdown() {
    if (lifecycleState === 'STOPPED') {
      return { released: false };
    }
    isShuttingDown = true;
    ticksEnabled = false;
    clearAllTimers();

    if (startPromise) {
      await startPromise.catch(() => {});
    }
    if (recoveryPromise) {
      await recoveryPromise.catch(() => {});
    }

    const wasLeader = lifecycleState === 'LEADER_ACTIVE' || lifecycleState === 'PAUSED';
    lifecycleState = 'STOPPING';
    clearAllTimers();
    detachConnectionListeners();

    let released = false;
    if (wasLeader && !isHalted && activeFencingToken > 0) {
      try {
        released = await enqueueWork(async () => {
          const snapshot = buildCheckpointSnapshot();
          await commitCheckpointSnapshot(snapshot, {
            releaseLease: true,
            txHooks: hooks.shutdownTxHooks || {},
          });
          return true;
        });
      } catch {
        // Failure-safe: never issue an unfenced lease release; let lease expire naturally
        released = false;
      }
    }

    isHalted = true;
    lifecycleState = 'STOPPED';
    return { released };
  }

  function getSnapshotSummary() {
    return {
      instanceId,
      lifecycleState,
      marketStatus,
      pauseReason,
      lastError,
      lastHaltAt,
      fencingToken: activeFencingToken,
      ticksEnabled,
      tickCounter,
      sessionNumber,
      rngState,
      instrumentCount: instrumentsBySymbol.size,
    };
  }

  return {
    start,
    beginShutdown,
    shutdown,
    attemptRecovery,
    renewLeaderLease,
    verifyReplicaSetTransactions,
    getSnapshotSummary,
    getLeaderCommittedSnapshots,
    // Deterministic queue-serialized helpers useful for lifecycle integration tests
    runSingleTickNow: () => enqueueWork(() => executeTick()),
    flushCheckpointNow: (txHooks) => enqueueWork(() => flushCheckpoint(txHooks)),
    haltSimulation: (reason) => haltSimulation(reason, { scheduleRecovery: false }),
    setHooks(nextHooks = {}) {
      Object.assign(hooks, nextHooks);
    },
  };
}

export const marketSimulationManager = createMarketSimulationManager();
