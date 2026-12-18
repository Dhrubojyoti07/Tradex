import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';
process.env.OTP_HASH_SECRET = 'test-otp-hmac-secret-key-at-least-32-chars';
process.env.MARKET_RATE_LIMIT_MAX = '1000';

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/user.model.js');
const { default: Instrument } = await import('../src/models/instrument.model.js');
const { default: Candle } = await import('../src/models/candle.model.js');
const { default: MarketState } = await import('../src/models/marketState.model.js');
const { default: Watchlist } = await import('../src/models/watchlist.model.js');
const { SEED_INSTRUMENTS } = await import('../src/data/seedInstruments.js');
const { signAccessToken } = await import('../src/utils/token.utils.js');
const { resetMarketRateLimiters } = await import(
  '../src/middleware/rateLimit.middleware.js'
);
const {
  SIM_SEQ_RECOVERY_STRIDE,
  StaleFenceError,
  TX_PROBE_COLLECTION,
  createMarketSimulationManager,
} = await import('../src/services/marketSimulation.service.js');

function findSystemMongod() {
  if (
    process.env.MONGOMS_SYSTEM_BINARY &&
    fs.existsSync(process.env.MONGOMS_SYSTEM_BINARY)
  ) {
    return process.env.MONGOMS_SYSTEM_BINARY;
  }

  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const output = execFileSync(cmd, ['mongod'], { encoding: 'utf8' });
    const firstMatch = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (firstMatch && fs.existsSync(firstMatch)) {
      return firstMatch;
    }
  } catch {
    // Fallback to MongoMemoryServer binary download if mongod is not in PATH.
  }

  return undefined;
}

async function createVerifiedUserToken({
  name = 'Trader One',
  email = 'trader1@example.com',
} = {}) {
  const user = await User.create({
    name,
    email,
    passwordHash: '$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5E2Y5x8f5T2b6Q2rK6lL1pQ5O1C5K',
    emailVerified: true,
  });
  return {
    user,
    token: signAccessToken(user._id.toString()),
  };
}

describe('TradeX Sub-phase 2B — Replica Set Lifecycle, Fencing & REST APIs', () => {
  let replSet;
  const activeManagers = [];

  function trackManager(manager) {
    activeManagers.push(manager);
    return manager;
  }

  before(async () => {
    const systemBinary = findSystemMongod();
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      ...(systemBinary ? { binary: { systemBinary } } : {}),
    });
    await mongoose.connect(replSet.getUri());
    await Promise.all([
      User.syncIndexes(),
      Instrument.syncIndexes(),
      Candle.syncIndexes(),
      MarketState.syncIndexes(),
      Watchlist.syncIndexes(),
    ]);
  });

  after(async () => {
    while (activeManagers.length > 0) {
      const m = activeManagers.pop();
      await m.shutdown().catch(() => {});
    }
    await mongoose.disconnect();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    while (activeManagers.length > 0) {
      const m = activeManagers.pop();
      await m.shutdown().catch(() => {});
    }
    await resetMarketRateLimiters();
    await Promise.all([
      User.deleteMany({}),
      Instrument.deleteMany({}),
      Candle.deleteMany({}),
      MarketState.deleteMany({}),
      Watchlist.deleteMany({}),
      mongoose.connection.db
        .collection(TX_PROBE_COLLECTION)
        .deleteMany({})
        .catch(() => {}),
    ]);
  });

  it('proves replica-set transactional capability cleanly and refuses start when unavailable', async () => {
    const badManager = trackManager(
      createMarketSimulationManager({
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        autoRecoverOnDisconnect: false,
        async verifyTransactionsFn() {
          throw new Error('Transaction numbers are only allowed on a replica set member');
        },
      }),
    );

    const summary = await badManager.start();
    assert.equal(summary.lifecycleState, 'PAUSED');
    assert.equal(summary.pauseReason, 'TRANSACTIONS_UNAVAILABLE');
    assert.equal(summary.ticksEnabled, false);
    assert.equal(await MarketState.countDocuments({}), 0);
    assert.equal(await Instrument.countDocuments({}), 0);

    // Real probe against MongoMemoryReplSet commits and cleans up probe doc
    const goodManager = trackManager(
      createMarketSimulationManager({
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        autoRecoverOnDisconnect: false,
      }),
    );

    const probeResult = await goodManager.verifyReplicaSetTransactions();
    assert.equal(probeResult.ok, true);
    assert.ok(probeResult.setName);
    const leftoverProbes = await mongoose.connection.db
      .collection(TX_PROBE_COLLECTION)
      .countDocuments({});
    assert.equal(leftoverProbes, 0);
  });

  it('enforces idempotent start(), lease-first seeding of 14 instruments & 4,452 candles, and clean hydration without seq/session increments', async () => {
    const m1 = trackManager(
      createMarketSimulationManager({
        instanceId: 'leader-1',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 3_000,
        autoRecoverOnDisconnect: false,
      }),
    );
    const m2 = trackManager(
      createMarketSimulationManager({
        instanceId: 'standby-2',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 3_000,
        autoRecoverOnDisconnect: false,
      }),
    );

    // Concurrent idempotent calls on m1 do not multiply fencingToken
    const [s1a, s1b] = await Promise.all([m1.start(), m1.start()]);
    assert.equal(s1a.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(s1a.fencingToken, 1);
    assert.equal(s1b.fencingToken, 1);
    assert.equal(s1a.instrumentCount, 14);
    assert.equal(s1a.sessionNumber, 1);

    // Second process cannot acquire lease or re-seed
    const s2 = await m2.start();
    assert.equal(s2.lifecycleState, 'NON_LEADER');
    assert.equal(s2.ticksEnabled, false);

    assert.equal(await Instrument.countDocuments({}), 14);
    assert.equal(await Candle.countDocuments({ origin: 'SEED' }), 4452);

    const sampleInst = await Instrument.findOne({ symbol: 'INDV' }).lean();
    assert.equal(sampleInst.seq, 0);
    assert.equal(sampleInst.lastFencingToken, 1);

    // Clean shutdown + clean restart hydrates state without bumping seq or sessionNumber
    const shutdownRes = await m1.shutdown();
    assert.equal(shutdownRes.released, true);

    const m3 = trackManager(
      createMarketSimulationManager({
        instanceId: 'clean-next',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 3_000,
        autoRecoverOnDisconnect: false,
      }),
    );

    const s3 = await m3.start();
    assert.equal(s3.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(s3.fencingToken, 2);
    assert.equal(s3.sessionNumber, 1);
    assert.equal(s3.instrumentCount, 14);
    assert.equal(s3.ticksEnabled, true);

    const reloadedIndv = await Instrument.findOne({ symbol: 'INDV' }).lean();
    assert.equal(reloadedIndv.seq, 0);
  });

  it('halts on incomplete catalog with fenced status update and prevents superseded leader overwrite', async () => {
    await Instrument.create({
      symbol: SEED_INSTRUMENTS[0].symbol,
      name: SEED_INSTRUMENTS[0].name,
      category: SEED_INSTRUMENTS[0].category,
      sector: SEED_INSTRUMENTS[0].sector,
      tickSizeMinor: SEED_INSTRUMENTS[0].tickSizeMinor,
      initialPriceMinor: SEED_INSTRUMENTS[0].initialPriceMinor,
      currentPriceMinor: SEED_INSTRUMENTS[0].initialPriceMinor,
      previousCloseMinor: SEED_INSTRUMENTS[0].initialPriceMinor,
      sessionOpenMinor: SEED_INSTRUMENTS[0].initialPriceMinor,
      sessionHighMinor: SEED_INSTRUMENTS[0].initialPriceMinor,
      sessionLowMinor: SEED_INSTRUMENTS[0].initialPriceMinor,
      latentPrice: SEED_INSTRUMENTS[0].initialPriceMinor / 100,
      annualVolatility: SEED_INSTRUMENTS[0].annualVolatility,
      meanReversionKappa: SEED_INSTRUMENTS[0].meanReversionKappa,
      seedOffset: SEED_INSTRUMENTS[0].seedOffset,
    });

    const m1 = trackManager(
      createMarketSimulationManager({
        instanceId: 'partial-leader',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        autoRecoverOnDisconnect: false,
      }),
    );

    const res = await m1.start();
    assert.equal(res.lifecycleState, 'HALTED');
    assert.equal(res.pauseReason, 'INCOMPLETE_SEED_CATALOG');
    assert.equal(res.ticksEnabled, false);

    const stateDoc = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(stateDoc.status, 'PAUSED');
    assert.equal(stateDoc.pauseReason, 'INCOMPLETE_SEED_CATALOG');

    // Now simulate a newer active leader overwriting global MarketState; superseded status update cannot mutate it
    await MarketState.updateOne(
      { key: 'global' },
      {
        $set: {
          leaderInstanceId: 'newer-owner',
          fencingToken: 99,
          leaseExpiresAt: new Date(Date.now() + 60_000),
          status: 'OPEN',
          pauseReason: null,
        },
      },
    );

    const staleUpdate = await MarketState.findOneAndUpdate(
      {
        key: 'global',
        leaderInstanceId: 'partial-leader',
        fencingToken: 1,
        leaseExpiresAt: { $gt: new Date() },
      },
      { $set: { status: 'PAUSED', pauseReason: 'INCOMPLETE_SEED_CATALOG' } },
    ).lean();
    assert.equal(staleUpdate, null);

    const freshDoc = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(freshDoc.leaderInstanceId, 'newer-owner');
    assert.equal(freshDoc.status, 'OPEN');
  });

  it('rejects stale checkpoint writes when higher fencingToken acquired first, halts old leader, and fences Instrument & Candle documents', async () => {
    let clockMs = Date.UTC(2026, 11, 18, 10, 0, 0);
    const managerA = trackManager(
      createMarketSimulationManager({
        instanceId: 'leader-A',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 2_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
      }),
    );

    await managerA.start();
    assert.equal(await managerA.runSingleTickNow(), true);
    const indvTick1 = managerA.getSnapshotSummary();
    assert.equal(indvTick1.fencingToken, 1);

    // Advance simulated clock past A's lease TTL; B takes leadership cleanly (token=2)
    clockMs += 5_000;
    const managerB = trackManager(
      createMarketSimulationManager({
        instanceId: 'leader-B',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
      }),
    );

    const summaryB = await managerB.start();
    assert.equal(summaryB.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(summaryB.fencingToken, 2);
    assert.equal(await managerB.runSingleTickNow(), true);
    await managerB.flushCheckpointNow({ forceWrite: true });

    const candleByB = await Candle.findOne({
      symbol: 'INDV',
      interval: '1m',
      origin: 'LIVE',
    }).lean();
    assert.ok(candleByB);
    assert.equal(candleByB.lastFencingToken, 2);

    // A attempts delayed flush with stale token=1 -> aborts naturally via StaleFenceError and halts A
    await assert.rejects(() => managerA.flushCheckpointNow({ forceWrite: true }), StaleFenceError);

    const summaryA = managerA.getSnapshotSummary();
    assert.equal(summaryA.lifecycleState, 'HALTED');
    assert.equal(summaryA.pauseReason, 'FENCE_SUPERSEDED');
    assert.equal(summaryA.ticksEnabled, false);

    // B's persisted state & candle remain completely untouched
    const dbState = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(dbState.leaderInstanceId, 'leader-B');
    assert.equal(dbState.fencingToken, 2);

    const candleAfterStale = await Candle.findOne({ _id: candleByB._id }).lean();
    assert.equal(candleAfterStale.lastFencingToken, 2);
    assert.equal(candleAfterStale.closeMinor, candleByB.closeMinor);
  });

  it('serializes overlapping MarketState transaction lock & lease renewal loss halts manager immediately', async () => {
    let clockMs = Date.UTC(2026, 11, 18, 11, 0, 0);
    const managerA = trackManager(
      createMarketSimulationManager({
        instanceId: 'leader-A',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 2_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
      }),
    );

    await managerA.start();
    await managerA.runSingleTickNow();

    let enteredTxLock;
    let releaseTxLock;
    const txLockHeld = new Promise((res) => {
      enteredTxLock = res;
    });
    const allowTxContinue = new Promise((res) => {
      releaseTxLock = res;
    });

    managerA.setHooks({
      async onAfterMarketStateWrite() {
        enteredTxLock();
        await allowTxContinue;
      },
    });

    const flushPromise = managerA.flushCheckpointNow({ forceWrite: true });
    await txLockHeld;

    // While A holds an uncommitted write lock on MarketState, simulate lease TTL expiration and launch B takeover
    clockMs += 5_000;
    const managerB = trackManager(
      createMarketSimulationManager({
        instanceId: 'leader-B',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
      }),
    );

    let bSettledBeforeRelease = false;
    const bStartPromise = managerB.start().then((res) => {
      bSettledBeforeRelease = true;
      return res;
    });

    // Give event loop a brief tick to verify B waits on MongoDB lock rather than concurrent overlapping commit
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(bSettledBeforeRelease, false);

    // Release A's transaction cleanly -> A commits first, then B serializes cleanly without split-brain
    managerA.setHooks({ onAfterMarketStateWrite: null });
    releaseTxLock();

    await flushPromise;
    const resB = await bStartPromise;
    assert.equal(resB.fencingToken, 2);

    // Now simulate failed renewal on B (superseded in DB) -> B halts and blocks further ticks
    await MarketState.updateOne(
      { key: 'global' },
      { $set: { leaderInstanceId: 'external-C', fencingToken: 10 } },
    );

    const renewed = await managerB.renewLeaderLease();
    assert.equal(renewed, false);
    assert.equal(managerB.getSnapshotSummary().lifecycleState, 'HALTED');
    assert.equal(managerB.getSnapshotSummary().pauseReason, 'LEASE_UNAVAILABLE');
    assert.equal(await managerB.runSingleTickNow(), false);
  });

  it('persists recovery seq/sessionNumber atomically under higher fence before permitting resumed ticks and rolls back failed recovery cleanly', async () => {
    let clockMs = Date.UTC(2026, 11, 18, 12, 0, 0);
    const crashedLeader = trackManager(
      createMarketSimulationManager({
        instanceId: 'crashed-leader',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 2_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
      }),
    );

    await crashedLeader.start();
    await crashedLeader.runSingleTickNow();
    await crashedLeader.runSingleTickNow();
    await crashedLeader.flushCheckpointNow({ forceWrite: true });

    // Crash without release: halt locally without shutdown tx, expire lease
    crashedLeader.haltSimulation('SIMULATED_CRASH');
    clockMs += 5_000;

    // 1) Injected failure during recovery rolls back seq & sessionNumber atomically
    const failingRecoverer = trackManager(
      createMarketSimulationManager({
        instanceId: 'failing-recoverer',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 2_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
        hooks: {
          async onBeforeRecoveryCommit() {
            throw new Error('Injected disk error mid-recovery');
          },
        },
      }),
    );

    await assert.rejects(() => failingRecoverer.start(), /Injected disk error/);
    const stateAfterFailedRec = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(stateAfterFailedRec.sessionNumber, 1);
    assert.equal(stateAfterFailedRec.fencingToken, 2);
    const indvAfterFailedRec = await Instrument.findOne({ symbol: 'INDV' }).lean();
    assert.equal(indvAfterFailedRec.seq, 2);

    // 2) Healthy recoverer takes expired lease, verifies no tick allowed during recovery tx, and commits seq+1000 & sessionNumber+1
    clockMs += 5_000;
    let tickAttemptDuringRecoveryResult = null;
    const healthyRecoverer = trackManager(
      createMarketSimulationManager({
        instanceId: 'healthy-recoverer',
        tickIntervalMs: 1500,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        nowFn: () => clockMs,
      }),
    );

    healthyRecoverer.setHooks({
      async onBeforeRecoveryCommit() {
        // Verify ticks cannot execute prior to recovery tx commit
        tickAttemptDuringRecoveryResult = await healthyRecoverer.runSingleTickNow();
      },
    });

    const recoveredSummary = await healthyRecoverer.start();
    assert.equal(tickAttemptDuringRecoveryResult, false);
    assert.equal(recoveredSummary.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(recoveredSummary.fencingToken, 3);
    assert.equal(recoveredSummary.sessionNumber, 2);
    assert.equal(recoveredSummary.ticksEnabled, true);

    const committedState = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(committedState.sessionNumber, 2);
    assert.equal(committedState.fencingToken, 3);

    const committedIndv = await Instrument.findOne({ symbol: 'INDV' }).lean();
    assert.equal(committedIndv.seq, 2 + SIM_SEQ_RECOVERY_STRIDE);

    // First resumed tick after commit advances cleanly from recovered seq
    assert.equal(await healthyRecoverer.runSingleTickNow(), true);
    await healthyRecoverer.flushCheckpointNow({ forceWrite: true });
    const postTickIndv = await Instrument.findOne({ symbol: 'INDV' }).lean();
    assert.equal(postTickIndv.seq, 3 + SIM_SEQ_RECOVERY_STRIDE);
  });

  it('does not release lease when final shutdown transaction fails', async () => {
    const manager = trackManager(
      createMarketSimulationManager({
        instanceId: 'shutdown-fail-leader',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 15_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
        hooks: {
          shutdownTxHooks: {
            async onBeforeCommit() {
              throw new Error('Simulated commit failure on shutdown');
            },
          },
        },
      }),
    );

    await manager.start();
    const res = await manager.shutdown();
    assert.equal(res.released, false);

    const stateDoc = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(stateDoc.leaderInstanceId, 'shutdown-fail-leader');
    assert.ok(new Date(stateDoc.leaseExpiresAt).getTime() > Date.now());
  });

  it('serves authenticated committed REST reads, preserves PAUSED/non-leader reporting, and enforces atomic 30-symbol Watchlist isolation', async () => {
    // 1. Auth & no PATCH /api/markets/status check
    const unauthRes = await request(app).get('/api/markets/instruments');
    assert.equal(unauthRes.status, 401);

    const { user: userA, token: tokenA } = await createVerifiedUserToken({
      name: 'User A',
      email: 'usera@example.com',
    });
    const { token: tokenB } = await createVerifiedUserToken({
      name: 'User B',
      email: 'userb@example.com',
    });

    const patchRes = await request(app)
      .patch('/api/markets/status')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'PAUSED' });
    assert.equal(patchRes.status, 404);

    // 2. SIM_STATUS=PAUSED with SIM_AUTOSTART=true acquires lease & seeds cleanly without ticking
    const pausedLeader = trackManager(
      createMarketSimulationManager({
        instanceId: 'paused-config-leader',
        configuredStatus: 'PAUSED',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 10_000,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
      }),
    );
    const pausedSummary = await pausedLeader.start();
    assert.equal(pausedSummary.lifecycleState, 'PAUSED');
    assert.equal(pausedSummary.ticksEnabled, false);

    const statusRes = await request(app)
      .get('/api/markets/status')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.simulated, true);
    assert.equal(statusRes.body.status, 'PAUSED');
    assert.equal(statusRes.body.pauseReason, 'CONFIG_PAUSED');

    // Search, pagination & quote checks
    const listRes = await request(app)
      .get('/api/markets/instruments?q=IndusVeda&sector=Technology&limit=5')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.instruments.length, 1);
    assert.equal(listRes.body.instruments[0].symbol, 'INDV');
    assert.equal(listRes.body.instruments[0].simulated, true);

    const batchRes = await request(app)
      .get('/api/markets/quotes?symbols=INDV,ARVA,NOPE')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(batchRes.status, 200);
    assert.equal(batchRes.body.quotes.length, 2);
    assert.deepEqual(batchRes.body.missingSymbols, ['NOPE']);

    const candlesRes = await request(app)
      .get('/api/markets/instruments/INDV/candles?interval=1m&limit=10')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(candlesRes.status, 200);
    assert.equal(candlesRes.body.candles.length, 10);
    assert.equal(candlesRes.body.candles[0].simulated, true);
    assert.equal(candlesRes.body.candles[0].origin, 'SEED');

    const badCandles = await request(app)
      .get('/api/markets/instruments/INDV/candles?interval=2m')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(badCandles.status, 400);

    // Expired lease causes non-leader / status endpoint to report NO_ACTIVE_LEADER
    await MarketState.updateOne(
      { key: 'global' },
      { $set: { status: 'OPEN', pauseReason: null, leaseExpiresAt: new Date(Date.now() - 1000) } },
    );
    const expiredStatusRes = await request(app)
      .get('/api/markets/status')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(expiredStatusRes.status, 200);
    assert.equal(expiredStatusRes.body.status, 'PAUSED');
    assert.equal(expiredStatusRes.body.pauseReason, 'NO_ACTIVE_LEADER');

    // 3. Watchlist concurrency-safe init, duplicate/404 handling, isolation & 30-symbol cap
    const unknownAdd = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ symbol: 'FAKE' });
    assert.equal(unknownAdd.status, 404);

    // Concurrent initialization race on User A for INDV + ARVA
    const [concurrent1, concurrent2] = await Promise.all([
      request(app)
        .post('/api/watchlist')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ symbol: 'indv' }),
      request(app)
        .post('/api/watchlist')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ symbol: 'INDV' }),
    ]);
    const statuses = [concurrent1.status, concurrent2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    // User B remains isolated
    const userBList = await request(app)
      .get('/api/watchlist')
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(userBList.status, 200);
    assert.deepEqual(userBList.body.symbols, []);

    // Concurrent 29 -> 30 cap race: prefill 29 symbols then fire 4 concurrent adds for real symbols
    const extraInstDocs = Array.from({ length: 20 }, (_, i) => ({
      symbol: `SIM${String(i).padStart(2, '0')}`,
      name: `Sim Stock ${i}`,
      category: 'SIM_MID',
      sector: 'Technology',
      tickSizeMinor: 5,
      initialPriceMinor: 10000,
      currentPriceMinor: 10000,
      previousCloseMinor: 10000,
      sessionOpenMinor: 10000,
      sessionHighMinor: 10000,
      sessionLowMinor: 10000,
      latentPrice: 100,
      annualVolatility: 0.2,
      meanReversionKappa: 2.5,
      seedOffset: 500 + i,
    }));
    await Instrument.insertMany(extraInstDocs);

    const existing29 = [
      ...SEED_INSTRUMENTS.slice(0, 14).map((s) => s.symbol),
      ...extraInstDocs.slice(0, 15).map((s) => s.symbol),
    ];
    await Watchlist.updateOne({ userId: userA._id }, { $set: { symbols: existing29 } });

    const burstTargets = extraInstDocs.slice(15, 19).map((s) => s.symbol);
    const burstResults = await Promise.all(
      burstTargets.map((sym) =>
        request(app)
          .post('/api/watchlist')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ symbol: sym }),
      ),
    );

    const createdCount = burstResults.filter((r) => r.status === 201).length;
    const capRejectedCount = burstResults.filter((r) => r.status === 400).length;
    assert.equal(createdCount, 1);
    assert.equal(capRejectedCount, 3);

    const finalWatchlist = await Watchlist.findOne({ userId: userA._id }).lean();
    assert.equal(finalWatchlist.symbols.length, 30);

    const delRes = await request(app)
      .delete('/api/watchlist/INDV')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.symbols.includes('INDV'), false);
  });

  it('auto-promotes standby NON_LEADER after unreleased lease expiry and recovers from transient startup tx error', async () => {
    const managerA = trackManager(
      createMarketSimulationManager({
        instanceId: 'rolling-old-A',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 400,
        leaseRenewMs: 60_000,
        autoRecoverOnDisconnect: false,
      }),
    );

    const startA = await managerA.start();
    assert.equal(startA.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(startA.fencingToken, 1);

    // Halt A locally without releasing its MongoDB lease (simulating abrupt crash / SIGKILL)
    managerA.haltSimulation('SIMULATED_CRASH');

    const managerB = trackManager(
      createMarketSimulationManager({
        instanceId: 'rolling-new-B',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 5_000,
        leaseRenewMs: 60_000,
        recoveryRetryMs: 150,
        autoRecoverOnDisconnect: true,
      }),
    );

    const startB = await managerB.start();
    assert.equal(startB.lifecycleState, 'NON_LEADER');
    assert.equal(startB.fencingToken, 0);

    // Wait for A's 400ms lease to expire and B's 150ms standby probe to promote B
    const deadlineMs = Date.now() + 3_000;
    while (
      managerB.getSnapshotSummary().lifecycleState !== 'LEADER_ACTIVE' &&
      Date.now() < deadlineMs
    ) {
      await new Promise((resolve) => setTimeout(resolve, 60));
    }

    const summaryB = managerB.getSnapshotSummary();
    assert.equal(summaryB.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(summaryB.fencingToken, 2);
    assert.equal(summaryB.sessionNumber, 2);
    await managerB.shutdown();

    // Transient startup tx probe failure recovers automatically when autoRecoverOnDisconnect=true
    let probeCalls = 0;
    const flakyManager = trackManager(
      createMarketSimulationManager({
        instanceId: 'flaky-startup-C',
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
        leaseTtlMs: 5_000,
        leaseRenewMs: 60_000,
        recoveryRetryMs: 100,
        autoRecoverOnDisconnect: true,
        async verifyTransactionsFn() {
          probeCalls += 1;
          if (probeCalls === 1) {
            throw new Error('Transient Atlas connection hiccup');
          }
          return { ok: true, setName: 'testset' };
        },
      }),
    );

    const flakyStart = await flakyManager.start();
    assert.equal(flakyStart.lifecycleState, 'PAUSED');
    assert.equal(flakyStart.pauseReason, 'TRANSACTIONS_UNAVAILABLE');

    const flakyDeadlineMs = Date.now() + 3_000;
    while (
      flakyManager.getSnapshotSummary().lifecycleState !== 'LEADER_ACTIVE' &&
      Date.now() < flakyDeadlineMs
    ) {
      await new Promise((resolve) => setTimeout(resolve, 60));
    }

    const flakyRecovered = flakyManager.getSnapshotSummary();
    assert.equal(flakyRecovered.lifecycleState, 'LEADER_ACTIVE');
    assert.equal(flakyRecovered.fencingToken, 3);
    assert.ok(probeCalls >= 2);
  });
});
