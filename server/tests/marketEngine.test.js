import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import {
  DEFAULT_SIM_SEED,
  createPrng,
  nextStandardNormal,
  nextUint32,
  nextUniform01,
  normalizeSeed,
} from '../src/engine/prng.js';
import {
  SIM_SECONDS_PER_YEAR,
  computeSafetyCorridor,
  minorToDecimal,
  quantizePriceToMinor,
  stepEquilibriumOu,
  tickIntervalToYears,
} from '../src/engine/gbmEngine.js';
import {
  CANDLE_INTERVALS,
  alignBucketUtc,
  applyTickAcrossIntervals,
  applyTickToBucket,
} from '../src/engine/candleAggregator.js';
import { SEED_INSTRUMENTS } from '../src/data/seedInstruments.js';
import Instrument from '../src/models/instrument.model.js';
import Candle from '../src/models/candle.model.js';
import MarketState from '../src/models/marketState.model.js';
import Watchlist, { MAX_WATCHLIST_SYMBOLS } from '../src/models/watchlist.model.js';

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

describe('TradeX Sub-phase 2A — Pure Simulation Engine', () => {
  describe('PRNG (Mulberry32 & stateless Box-Muller)', () => {
    it('produces identical deterministic sequences for identical seeds', () => {
      const a = createPrng(123456789);
      const b = createPrng(123456789);
      const c = createPrng(987654321);

      const seqA = Array.from({ length: 12 }, () => a.nextUint32());
      const seqB = Array.from({ length: 12 }, () => b.nextUint32());
      const seqC = Array.from({ length: 12 }, () => c.nextUint32());

      assert.deepEqual(seqA, seqB);
      assert.notDeepEqual(seqA, seqC);
      assert.equal(a.getState(), b.getState());
    });

    it('saves and restores RNG state cleanly including two-draw Box-Muller normals', () => {
      const primary = createPrng(424242);
      for (let i = 0; i < 15; i += 1) {
        primary.nextFloat();
      }
      const checkpointState = primary.getState();

      const expectedTail = Array.from({ length: 10 }, () => primary.nextNormal());

      const restored = createPrng(1);
      restored.setState(checkpointState);
      const actualTail = Array.from({ length: 10 }, () => restored.nextNormal());

      assert.deepEqual(actualTail, expectedTail);
      assert.equal(restored.getState(), primary.getState());

      // Pure functional API matches stateful wrapper state advancement by 2 draws
      const functional = nextStandardNormal(checkpointState);
      const step1 = nextUint32(checkpointState);
      const step2 = nextUint32(step1.nextState);
      assert.equal(functional.nextState, step2.nextState);
      assert.equal(functional.value, actualTail[0]);
      assert.throws(() => normalizeSeed(Number.NaN), TypeError);
      assert.ok(nextUniform01(checkpointState).value >= 0);
    });
  });

  describe('Equilibrium-centred log-price OU price engine', () => {
    it('converts tick interval to simulated market years accurately and freezes when PAUSED', () => {
      const dt = tickIntervalToYears(1500, 1);
      assert.equal(dt, 1.5 / SIM_SECONDS_PER_YEAR);

      const paused = stepEquilibriumOu({
        latentPrice: 1425.5,
        initialPriceMinor: 142550,
        annualVolatility: 0.24,
        meanReversionKappa: 2.5,
        dtYears: dt,
        tickSizeMinor: 5,
        marketStatus: 'PAUSED',
        rngState: 999,
      });

      assert.equal(paused.latentPrice, 1425.5);
      assert.equal(paused.priceMinor, 142550);
      assert.equal(paused.volumeDelta, 0);
      assert.equal(paused.dtAppliedYears, 0);
      assert.equal(paused.rngState, 999);
    });

    it('reverts expected log-price ratio monotonically toward zero from both above and below P0', () => {
      const initialPriceMinor = 100000; // P0 = 1000.00
      const p0 = 1000.0;
      const kappa = 2.5;
      const sigma = 0.22;
      const dt = 0.01;
      const steps = 60;
      const paths = 350;

      function simulateMeanFinalLogRatio(startRatio) {
        let sumLogRatio = 0;
        for (let p = 0; p < paths; p += 1) {
          let latentPrice = p0 * startRatio;
          let rngState = (1000 + p * 7919) >>> 0;
          for (let s = 0; s < steps; s += 1) {
            const res = stepEquilibriumOu({
              latentPrice,
              initialPriceMinor,
              annualVolatility: sigma,
              meanReversionKappa: kappa,
              dtYears: dt,
              tickSizeMinor: 5,
              marketStatus: 'OPEN',
              rngState,
            });
            latentPrice = res.latentPrice;
            rngState = res.rngState;
          }
          sumLogRatio += Math.log(latentPrice / p0);
        }
        return sumLogRatio / paths;
      }

      const startAbove = Math.log(1.5); // ~ +0.4055
      const meanAbove = simulateMeanFinalLogRatio(1.5);
      // Theoretical expectation after T = 0.6 yr: startAbove * exp(-2.5 * 0.6) ~= 0.4055 * 0.2231 ~= +0.0905
      const expectedAbove = startAbove * Math.exp(-kappa * (dt * steps));
      assert.ok(meanAbove > 0 && meanAbove < startAbove * 0.4);
      assert.ok(Math.abs(meanAbove - expectedAbove) < 0.03);

      const startBelow = Math.log(0.6); // ~ -0.5108
      const meanBelow = simulateMeanFinalLogRatio(0.6);
      const expectedBelow = startBelow * Math.exp(-kappa * (dt * steps));
      assert.ok(meanBelow < 0 && meanBelow > startBelow * 0.4);
      assert.ok(Math.abs(meanBelow - expectedBelow) < 0.03);
    });

    it('matches theoretical long-run log-price stationary mean (0) and variance (sigma^2 / 2*kappa)', () => {
      const initialPriceMinor = 100000;
      const p0 = 1000.0;
      const kappa = 3.0;
      const sigma = 0.24;
      const dt = 0.01;
      const burnInSteps = 120;
      const sampleSteps = 120;
      const paths = 250;

      const samples = [];
      for (let p = 0; p < paths; p += 1) {
        let latentPrice = p0;
        let rngState = (50000 + p * 104729) >>> 0;

        for (let s = 0; s < burnInSteps + sampleSteps; s += 1) {
          const res = stepEquilibriumOu({
            latentPrice,
            initialPriceMinor,
            annualVolatility: sigma,
            meanReversionKappa: kappa,
            dtYears: dt,
            tickSizeMinor: 5,
            marketStatus: 'OPEN',
            rngState,
          });
          latentPrice = res.latentPrice;
          rngState = res.rngState;
          if (s >= burnInSteps) {
            samples.push(Math.log(latentPrice / p0));
          }
        }
      }

      const sampleMean = samples.reduce((acc, x) => acc + x, 0) / samples.length;
      const sampleVar =
        samples.reduce((acc, x) => acc + (x - sampleMean) ** 2, 0) / samples.length;
      const theoreticalVar = (sigma ** 2) / (2 * kappa); // 0.0576 / 6 = 0.0096

      assert.ok(
        Math.abs(sampleMean) < 0.015,
        `Expected stationary log-ratio mean near 0, got ${sampleMean}`,
      );
      assert.ok(
        Math.abs(sampleVar - theoreticalVar) / theoreticalVar < 0.15,
        `Expected stationary variance ~${theoreticalVar}, got ${sampleVar}`,
      );
    });

    it('is distributionally consistent between 1 large OU step (10*dt) and 10 smaller steps (dt)', () => {
      const initialPriceMinor = 100000;
      const p0 = 1000.0;
      const startLatent = 1250.0;
      const kappa = 2.5;
      const sigma = 0.25;
      const dt = 0.005;
      const paths = 600;

      const singleStepLogs = [];
      const multiStepLogs = [];

      for (let p = 0; p < paths; p += 1) {
        const single = stepEquilibriumOu({
          latentPrice: startLatent,
          initialPriceMinor,
          annualVolatility: sigma,
          meanReversionKappa: kappa,
          dtYears: dt * 10,
          tickSizeMinor: 5,
          marketStatus: 'OPEN',
          rngState: (7000 + p * 313) >>> 0,
        });
        singleStepLogs.push(Math.log(single.latentPrice / p0));

        let curLatent = startLatent;
        let curState = (990000 + p * 617) >>> 0;
        for (let s = 0; s < 10; s += 1) {
          const stepRes = stepEquilibriumOu({
            latentPrice: curLatent,
            initialPriceMinor,
            annualVolatility: sigma,
            meanReversionKappa: kappa,
            dtYears: dt,
            tickSizeMinor: 5,
            marketStatus: 'OPEN',
            rngState: curState,
          });
          curLatent = stepRes.latentPrice;
          curState = stepRes.rngState;
        }
        multiStepLogs.push(Math.log(curLatent / p0));
      }

      const mean1 = singleStepLogs.reduce((a, b) => a + b, 0) / paths;
      const mean10 = multiStepLogs.reduce((a, b) => a + b, 0) / paths;
      const var1 =
        singleStepLogs.reduce((a, x) => a + (x - mean1) ** 2, 0) / paths;
      const var10 =
        multiStepLogs.reduce((a, x) => a + (x - mean10) ** 2, 0) / paths;

      assert.ok(Math.abs(mean1 - mean10) < 0.015);
      assert.ok(Math.abs(var1 - var10) / var10 < 0.2);
    });

    it('enforces integer tick snapping and safety corridor bounds under extreme shocks', () => {
      const corridor = computeSafetyCorridor({
        initialPriceMinor: 50000, // 500.00 -> corridor [10000, 250000]
        tickSizeMinor: 5,
      });
      assert.equal(corridor.minPriceMinor, 10000);
      assert.equal(corridor.maxPriceMinor, 250000);

      let rngState = 12345;
      let latent = 500;
      for (let i = 0; i < 100; i += 1) {
        const res = stepEquilibriumOu({
          latentPrice: latent,
          initialPriceMinor: 50000,
          annualVolatility: 1.9,
          meanReversionKappa: 0.5,
          dtYears: 0.25,
          tickSizeMinor: 5,
          marketStatus: 'OPEN',
          rngState,
        });
        latent = res.latentPrice;
        rngState = res.rngState;

        assert.ok(Number.isSafeInteger(res.priceMinor));
        assert.equal(res.priceMinor % 5, 0);
        assert.ok(res.priceMinor >= corridor.minPriceMinor);
        assert.ok(res.priceMinor <= corridor.maxPriceMinor);
      }

      assert.equal(quantizePriceToMinor({ latentPrice: 142.53, tickSizeMinor: 5 }), 14255);
      assert.equal(minorToDecimal(14255), 142.55);
    });
  });

  describe('Candle aggregator', () => {
    it('aligns UTC buckets accurately across 1m, 5m, 15m, 1h, and 1d', () => {
      const ts = Date.UTC(2026, 11, 18, 14, 37, 42, 900); // 2026-12-18T14:37:42.900Z

      assert.equal(alignBucketUtc(ts, '1m'), Date.UTC(2026, 11, 18, 14, 37, 0, 0));
      assert.equal(alignBucketUtc(ts, '5m'), Date.UTC(2026, 11, 18, 14, 35, 0, 0));
      assert.equal(alignBucketUtc(ts, '15m'), Date.UTC(2026, 11, 18, 14, 30, 0, 0));
      assert.equal(alignBucketUtc(ts, '1h'), Date.UTC(2026, 11, 18, 14, 0, 0, 0));
      assert.equal(alignBucketUtc(ts, '1d'), Date.UTC(2026, 11, 18, 0, 0, 0, 0));
    });

    it('accumulates OHLCV, rolls over on new buckets, rejects floats, and stays deterministic', () => {
      const t0 = Date.UTC(2026, 11, 18, 9, 15, 5, 0);
      const t1 = Date.UTC(2026, 11, 18, 9, 15, 35, 0);
      const t2 = Date.UTC(2026, 11, 18, 9, 15, 55, 0);
      const tNextMin = Date.UTC(2026, 11, 18, 9, 16, 2, 0);

      assert.throws(
        () =>
          applyTickToBucket({
            activeBucket: null,
            symbol: 'INDV',
            interval: '1m',
            timestamp: t0,
            priceMinor: 1425.55,
            volumeDelta: 10,
          }),
        TypeError,
      );

      let bucketsA = {};
      let bucketsB = {};
      const ticks = [
        { ts: t0, priceMinor: 142550, volumeDelta: 100 },
        { ts: t1, priceMinor: 142700, volumeDelta: 150 },
        { ts: t2, priceMinor: 142400, volumeDelta: 200 },
        { ts: tNextMin, priceMinor: 142650, volumeDelta: 80 },
      ];

      const finalsA = [];
      const finalsB = [];

      for (const tick of ticks) {
        const resA = applyTickAcrossIntervals({
          activeBucketsByInterval: bucketsA,
          symbol: 'INDV',
          timestamp: tick.ts,
          priceMinor: tick.priceMinor,
          volumeDelta: tick.volumeDelta,
        });
        bucketsA = resA.activeBucketsByInterval;
        finalsA.push(...resA.finalizedCandles);

        const resB = applyTickAcrossIntervals({
          activeBucketsByInterval: bucketsB,
          symbol: 'INDV',
          timestamp: tick.ts,
          priceMinor: tick.priceMinor,
          volumeDelta: tick.volumeDelta,
        });
        bucketsB = resB.activeBucketsByInterval;
        finalsB.push(...resB.finalizedCandles);
      }

      assert.deepEqual(bucketsA, bucketsB);
      assert.deepEqual(finalsA, finalsB);

      // 09:16 rolled over only the 1m candle; 5m/15m/1h/1d remain open
      assert.equal(finalsA.length, 1);
      assert.equal(finalsA[0].interval, '1m');
      assert.equal(finalsA[0].isFinal, true);
      assert.equal(finalsA[0].openMinor, 142550);
      assert.equal(finalsA[0].highMinor, 142700);
      assert.equal(finalsA[0].lowMinor, 142400);
      assert.equal(finalsA[0].closeMinor, 142400);
      assert.equal(finalsA[0].volume, 450);

      for (const interval of CANDLE_INTERVALS) {
        assert.equal(bucketsA[interval].closeMinor, 142650);
      }
      assert.equal(bucketsA['5m'].volume, 530);
    });
  });
});

describe('TradeX Sub-phase 2A — Seed Catalog & Mongoose Models', () => {
  let mongoServer;

  before(async () => {
    const systemBinary = findSystemMongod();
    mongoServer = await MongoMemoryServer.create(
      systemBinary ? { binary: { systemBinary } } : undefined,
    );
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      Instrument.syncIndexes(),
      Candle.syncIndexes(),
      MarketState.syncIndexes(),
      Watchlist.syncIndexes(),
    ]);
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      Instrument.deleteMany({}),
      Candle.deleteMany({}),
      MarketState.deleteMany({}),
      Watchlist.deleteMany({}),
    ]);
  });

  it('provides 12-15 valid fictional simulated seed instruments without annualDrift', () => {
    assert.ok(SEED_INSTRUMENTS.length >= 12 && SEED_INSTRUMENTS.length <= 15);
    const symbols = new Set();

    for (const inst of SEED_INSTRUMENTS) {
      assert.equal(inst.isSimulated, true);
      assert.equal(inst.source, 'TRADEX_SIM');
      assert.equal(Object.hasOwn(inst, 'annualDrift'), false);
      assert.ok(Number.isSafeInteger(inst.initialPriceMinor) && inst.initialPriceMinor > 0);
      assert.equal(inst.initialPriceMinor % inst.tickSizeMinor, 0);
      assert.ok(!symbols.has(inst.symbol));
      symbols.add(inst.symbol);
    }
  });

  it('validates Instrument schema constraints, tick alignment, simulated metadata, and unique symbol index', async () => {
    const valid = await Instrument.create({
      symbol: 'indv',
      name: 'IndusVeda Technologies Ltd',
      category: 'SIM_LARGE',
      sector: 'Technology',
      tickSizeMinor: 5,
      initialPriceMinor: 142550,
      currentPriceMinor: 142550,
      previousCloseMinor: 142000,
      sessionOpenMinor: 142100,
      sessionHighMinor: 143000,
      sessionLowMinor: 141900,
      latentPrice: 1425.5,
      annualVolatility: 0.24,
      meanReversionKappa: 2.5,
      seedOffset: 101,
    });

    assert.equal(valid.symbol, 'INDV');
    assert.equal(valid.isSimulated, true);
    assert.equal(Instrument.schema.path('annualDrift'), undefined);

    // Reject duplicate symbol via unique index
    await assert.rejects(
      () =>
        Instrument.create({
          symbol: 'INDV',
          name: 'Duplicate Symbol',
          category: 'SIM_LARGE',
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
          seedOffset: 1,
        }),
      (err) => err.code === 11000,
    );

    // Reject unaligned minor price (not divisible by tickSizeMinor = 5)
    await assert.rejects(
      () =>
        Instrument.create({
          symbol: 'ARVA',
          name: 'Aravalli Grid',
          category: 'SIM_LARGE',
          sector: 'Energy',
          tickSizeMinor: 5,
          initialPriceMinor: 68402,
          currentPriceMinor: 68400,
          previousCloseMinor: 68400,
          sessionOpenMinor: 68400,
          sessionHighMinor: 68400,
          sessionLowMinor: 68400,
          latentPrice: 684,
          annualVolatility: 0.22,
          seedOffset: 2,
        }),
      mongoose.Error.ValidationError,
    );

    const indexes = await Instrument.collection.indexes();
    assert.ok(indexes.some((idx) => idx.key.symbol === 1 && idx.unique));
  });

  it('validates Candle OHLC bounds, TTL/unique compound indexes, and integer storage', async () => {
    const ts = new Date(alignBucketUtc(Date.UTC(2026, 11, 18, 10, 0, 0), '1m'));
    const expireAt = new Date(ts.getTime() + 7 * 86_400_000);

    const candle = await Candle.create({
      symbol: 'INDV',
      interval: '1m',
      timestamp: ts,
      openMinor: 142500,
      highMinor: 142700,
      lowMinor: 142400,
      closeMinor: 142650,
      volume: 1200,
      origin: 'SEED',
      expireAt,
    });
    assert.equal(candle.isSimulated, true);

    // Reject duplicate (symbol, interval, timestamp)
    await assert.rejects(
      () =>
        Candle.create({
          symbol: 'INDV',
          interval: '1m',
          timestamp: ts,
          openMinor: 142500,
          highMinor: 142700,
          lowMinor: 142400,
          closeMinor: 142650,
          volume: 100,
          expireAt,
        }),
      (err) => err.code === 11000,
    );

    // Reject invalid OHLC (high < open) and floating-point price
    await assert.rejects(
      () =>
        Candle.create({
          symbol: 'INDV',
          interval: '5m',
          timestamp: ts,
          openMinor: 142500,
          highMinor: 142400,
          lowMinor: 142300,
          closeMinor: 142450,
          expireAt,
        }),
      mongoose.Error.ValidationError,
    );

    await assert.rejects(
      () =>
        Candle.create({
          symbol: 'INDV',
          interval: '5m',
          timestamp: ts,
          openMinor: 1425.5,
          highMinor: 1426.5,
          lowMinor: 1425.0,
          closeMinor: 1426.0,
          expireAt,
        }),
      mongoose.Error.ValidationError,
    );

    const indexes = await Candle.collection.indexes();
    assert.ok(
      indexes.some(
        (idx) =>
          idx.key.symbol === 1 &&
          idx.key.interval === 1 &&
          idx.key.timestamp === -1 &&
          idx.unique,
      ),
    );
    assert.ok(
      indexes.some((idx) => idx.key.expireAt === 1 && idx.expireAfterSeconds === 0),
    );
  });

  it('validates MarketState singleton key and uint32 rngState', async () => {
    const state = await MarketState.create({
      key: 'global',
      status: 'OPEN',
      rngState: DEFAULT_SIM_SEED,
    });
    assert.equal(state.tickIntervalMs, 1500);
    assert.equal(state.isSimulated, true);

    await assert.rejects(
      () => MarketState.create({ key: 'global', rngState: 123 }),
      (err) => err.code === 11000,
    );

    await assert.rejects(
      () =>
        MarketState.validate({
          key: 'global',
          rngState: -1,
        }),
      mongoose.Error.ValidationError,
    );
  });

  it('validates Watchlist user uniqueness, symbol normalization, and 30-symbol limit', async () => {
    const userId = new mongoose.Types.ObjectId();
    const wl = await Watchlist.create({
      userId,
      symbols: [' indv ', 'arva'],
    });
    assert.deepEqual(wl.symbols, ['INDV', 'ARVA']);

    // Duplicate symbols rejected
    await assert.rejects(
      () =>
        Watchlist.validate({
          userId: new mongoose.Types.ObjectId(),
          symbols: ['INDV', 'indv'],
        }),
      mongoose.Error.ValidationError,
    );

    // More than 30 symbols rejected
    const tooMany = Array.from(
      { length: MAX_WATCHLIST_SYMBOLS + 1 },
      (_, i) => `SYM${String(i).padStart(2, '0')}`,
    );
    await assert.rejects(
      () =>
        Watchlist.validate({
          userId: new mongoose.Types.ObjectId(),
          symbols: tooMany,
        }),
      mongoose.Error.ValidationError,
    );

    const indexes = await Watchlist.collection.indexes();
    assert.ok(indexes.some((idx) => idx.key.userId === 1 && idx.unique));
  });
});
