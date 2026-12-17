import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { io as ioc } from 'socket.io-client';

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';
process.env.OTP_HASH_SECRET = 'test-otp-hmac-secret-key-at-least-32-chars';
process.env.TRADEX_INITIAL_CASH_MINOR = '10000000'; // ₹100,000.00
process.env.SIM_LIQUIDITY_CASH_BUDGET_MINOR = '1000000000'; // ₹10,000,000.00

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/user.model.js');
const { default: Instrument } = await import('../src/models/instrument.model.js');
const { default: Candle } = await import('../src/models/candle.model.js');
const { default: MarketState } = await import('../src/models/marketState.model.js');
const { default: VirtualAccount } = await import('../src/models/virtualAccount.model.js');
const { default: Holding } = await import('../src/models/holding.model.js');
const { default: Order } = await import('../src/models/order.model.js');
const { default: Execution } = await import('../src/models/execution.model.js');
const { default: Trade } = await import('../src/models/trade.model.js');
const { default: LedgerEntry } = await import('../src/models/ledgerEntry.model.js');
const { default: SimulatedLiquidity } = await import('../src/models/simulatedLiquidity.model.js');
const { default: OrderBookSequence } = await import('../src/models/orderBookSequence.model.js');
const { default: IdempotencyKey } = await import('../src/models/idempotencyKey.model.js');
const { signAccessToken } = await import('../src/utils/token.utils.js');
const { resetTradingRateLimiters } = await import('../src/middleware/rateLimit.middleware.js');
const { resetTransactionCapabilityCache, SYSTEM_LIQUIDITY_KEY } = await import(
  '../src/services/account.service.js'
);
const {
  createMarketSimulationManager,
  StaleFenceError,
} = await import('../src/services/marketSimulation.service.js');
const {
  ensureSimulatedLiquidityInitialized,
  replenishLiquidityInCheckpoint,
} = await import('../src/services/simulatedLiquidity.service.js');
const {
  setTradingEventNotifier,
  sweepRestingLimitOrders,
} = await import('../src/services/execution.service.js');
const {
  attachSocketServer,
  executeGracefulShutdown,
} = await import('../src/socket/socketServer.js');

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
    // Fallback
  }

  return undefined;
}

async function createVerifiedTrader(email, name = 'Paper Trader') {
  const user = await User.create({
    name,
    email,
    passwordHash: '$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5E2Y5x8f5T2b6Q2rK6lL1pQ5O1C5K',
    emailVerified: true,
  });
  return {
    user,
    userId: user._id.toString(),
    token: signAccessToken(user._id.toString()),
  };
}

function wireTradingHooksOnManager(manager, socketRuntime = null) {
  if (socketRuntime) {
    setTradingEventNotifier(({ userId, event, data }) => {
      socketRuntime.emitToUser(userId, event, data);
    });
  }

  manager.setHooks({
    onBeforeHydrationCommit: async ({
      session,
      fencingToken,
      instruments,
      now,
      StaleFenceErrorClass,
    }) => {
      await ensureSimulatedLiquidityInitialized({ session, instruments });
      await replenishLiquidityInCheckpoint({
        session,
        fencingToken,
        checkpointId: 0,
        instruments,
        now,
        StaleFenceErrorClass,
      });
    },
    onAfterHydrationCommit: ({ fencingToken, symbols }) => {
      void sweepRestingLimitOrders({ symbols, fencingToken });
    },
    onBeforeCheckpointCommit: async ({
      session,
      fencingToken,
      checkpointId,
      instruments,
      now,
      StaleFenceErrorClass,
    }) => {
      await replenishLiquidityInCheckpoint({
        session,
        fencingToken,
        checkpointId,
        instruments,
        now,
        StaleFenceErrorClass,
      });
    },
    onCheckpointCommitted: (payload) => {
      socketRuntime?.publishCommittedCheckpoint?.(payload);
      const symbols = payload?.symbolUpdates?.map((u) => u.symbol) || [];
      if (symbols.length > 0) {
        void sweepRestingLimitOrders({
          symbols,
          fencingToken: payload.fencingToken || 0,
        });
      }
    },
    onStatusChange: socketRuntime?.broadcastStatus,
  });
}

function connectSocketClient(url, token) {
  return new Promise((resolve, reject) => {
    const client = ioc(url, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    client.once('connect', () => resolve(client));
    client.once('connect_error', (err) => reject(err));
  });
}

describe('TradeX Phase 2E — Transactional Paper Trading Integration (MongoMemoryReplSet)', () => {
  let replSet;

  before(async () => {
    const systemBinary = findSystemMongod();
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
      ...(systemBinary ? { binary: { systemBinary } } : {}),
    });
    await mongoose.connect(replSet.getUri());
  });

  after(async () => {
    setTradingEventNotifier(null);
    await mongoose.disconnect();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    resetTradingRateLimiters();
    resetTransactionCapabilityCache();
    setTradingEventNotifier(null);
    const db = mongoose.connection.db;
    await Promise.all([
      User.deleteMany({}),
      Instrument.deleteMany({}),
      Candle.deleteMany({}),
      MarketState.deleteMany({}),
      VirtualAccount.deleteMany({}),
      Holding.deleteMany({}),
      Order.deleteMany({}),
      db.collection('tradex_executions').deleteMany({}),
      db.collection('tradex_trades').deleteMany({}),
      db.collection('tradex_ledger_entries').deleteMany({}),
      SimulatedLiquidity.deleteMany({}),
      OrderBookSequence.deleteMany({}),
      IdempotencyKey.deleteMany({}),
    ]);
  });

  it('lazily initializes VirtualAccount + LedgerEntry once even under concurrent GET /api/account requests', async () => {
    const trader = await createVerifiedTrader('lazy@example.com');

    // Concurrent calls should create exactly one VirtualAccount + one ACCOUNT_INITIALIZATION ledger row
    const responses = await Promise.all([
      request(app).get('/api/account').set('Authorization', `Bearer ${trader.token}`),
      request(app).get('/api/account').set('Authorization', `Bearer ${trader.token}`),
      request(app).get('/api/account').set('Authorization', `Bearer ${trader.token}`),
    ]);

    for (const res of responses) {
      assert.equal(res.status, 200);
      assert.equal(res.body.simulated, true);
      assert.equal(res.body.account.availableCashMinor, 10_000_000);
      assert.equal(res.body.account.reservedCashMinor, 0);
      assert.equal(res.body.account.totalCashMinor, 10_000_000);
    }

    const accountCount = await VirtualAccount.countDocuments({ userId: trader.user._id });
    assert.equal(accountCount, 1);

    const ledgerRes = await request(app)
      .get('/api/ledger')
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(ledgerRes.status, 200);
    assert.equal(ledgerRes.body.items.length, 1);
    assert.equal(ledgerRes.body.items[0].type, 'ACCOUNT_INITIALIZATION');
    assert.equal(ledgerRes.body.items[0].sequence, 1);
  });

  it('enforces immutable financial audit records and strict REST validation & isolation', async () => {
    const traderA = await createVerifiedTrader('sec-a@example.com');
    const traderB = await createVerifiedTrader('sec-b@example.com');

    const unauth = await request(app).get('/api/portfolio');
    assert.equal(unauth.status, 401);

    // Unknown fields rejected by Zod .strict()
    const badFieldRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${traderA.token}`)
      .send({
        symbol: 'SOLARIX',
        side: 'BUY',
        type: 'MARKET',
        quantity: 5,
        executionPriceMinor: 100,
      });
    assert.equal(badFieldRes.status, 400);

    // Boot simulation leader briefly to seed catalog & system liquidity
    const manager = createMarketSimulationManager({ autoStart: true, tickIntervalMs: 60_000, flushIntervalMs: 60_000 });
    wireTradingHooksOnManager(manager);
    await manager.start();

    try {
      // Non-tick-aligned limit price rejected cleanly
      const badTickRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .send({
          symbol: 'INDV',
          side: 'BUY',
          type: 'LIMIT',
          quantity: 1,
          limitPriceMinor: 10_003,
        });
      assert.equal(badTickRes.status, 400);

      // Market order without limit buys against finite SIM_LIQUIDITY
      const buyRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .set('Idempotency-Key', 'idem-sec-buy-order-0001')
        .send({
          symbol: 'INDV',
          side: 'BUY',
          type: 'MARKET',
          quantity: 2,
        });
      assert.equal(buyRes.status, 201);
      assert.equal(buyRes.body.order.status, 'FILLED');

      // Trader B cannot read or cancel Trader A's order
      const otherOrderRead = await request(app)
        .get(`/api/orders/${buyRes.body.order._id}`)
        .set('Authorization', `Bearer ${traderB.token}`);
      assert.equal(otherOrderRead.status, 404);

      const otherCancel = await request(app)
        .delete(`/api/orders/${buyRes.body.order._id}`)
        .set('Authorization', `Bearer ${traderB.token}`);
      assert.equal(otherCancel.status, 404);

      // Immutable models reject direct mutations
      const ledgerDoc = await LedgerEntry.findOne({ userId: traderA.user._id });
      assert.ok(ledgerDoc);
      await assert.rejects(
        () => LedgerEntry.updateOne({ _id: ledgerDoc._id }, { $set: { amountMinor: 999999 } }),
        /immutable/i,
      );
      await assert.rejects(
        () => LedgerEntry.deleteOne({ _id: ledgerDoc._id }),
        /immutable/i,
      );

      const execDoc = await Execution.findOne({});
      assert.ok(execDoc);
      await assert.rejects(
        () => Execution.deleteOne({ _id: execDoc._id }),
        /immutable/i,
      );

      const tradeDoc = await Trade.findOne({ userId: traderA.user._id });
      assert.ok(tradeDoc);
      await assert.rejects(
        () => Trade.updateOne({ _id: tradeDoc._id }, { $set: { priceMinor: 1 } }),
        /immutable/i,
      );
    } finally {
      await manager.shutdown();
    }
  });

  it('executes BUY/SELL lifecycle against SIM_LIQUIDITY, handles IOC partial cancellation & FIFO matching, and settles portfolio P&L', async () => {
    const traderA = await createVerifiedTrader('flow-a@example.com');
    const traderB = await createVerifiedTrader('flow-b@example.com');

    const manager = createMarketSimulationManager({ autoStart: true, tickIntervalMs: 60_000, flushIntervalMs: 60_000 });
    wireTradingHooksOnManager(manager);
    await manager.start();

    try {
      const inst = await Instrument.findOne({ symbol: 'ARVA' }).lean();
      assert.ok(inst);

      // 1. Trader A places MARKET BUY for 10 shares against SIM_LIQUIDITY ASK
      const buyRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .set('Idempotency-Key', 'idem-flow-buy-10-shares')
        .send({
          symbol: 'ARVA',
          side: 'BUY',
          type: 'MARKET',
          quantity: 10,
        });
      assert.equal(buyRes.status, 201);
      assert.equal(buyRes.body.order.status, 'FILLED');
      assert.equal(buyRes.body.order.filledQuantity, 10);
      assert.equal(buyRes.body.trades.length, 1);

      // Replay with exact same Idempotency-Key returns same order without double debit
      const replayRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .set('Idempotency-Key', 'idem-flow-buy-10-shares')
        .send({
          symbol: 'ARVA',
          side: 'BUY',
          type: 'MARKET',
          quantity: 10,
        });
      assert.equal(replayRes.status, 201);
      assert.equal(replayRes.body.idempotentReplay, true);
      assert.equal(replayRes.body.order._id, buyRes.body.order._id);

      // Reusing key with DIFFERENT payload rejects 409
      const mismatchRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .set('Idempotency-Key', 'idem-flow-buy-10-shares')
        .send({
          symbol: 'ARVA',
          side: 'BUY',
          type: 'MARKET',
          quantity: 11,
        });
      assert.equal(mismatchRes.status, 409);

      // 2. Trader A rests LIMIT SELL for 5 shares slightly below current price? Wait: place above SIM_LIQUIDITY ASK to rest, OR place at inst.currentPriceMinor (which matches neither side of SIM_LIQUIDITY bid/ask!)
      const restingPriceMinor = inst.currentPriceMinor; // strictly between bidTarget and askTarget
      const limitSellRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .send({
          symbol: 'ARVA',
          side: 'SELL',
          type: 'LIMIT',
          quantity: 5,
          limitPriceMinor: restingPriceMinor,
        });
      assert.equal(limitSellRes.status, 201);
      assert.equal(limitSellRes.body.order.status, 'OPEN');
      assert.equal(limitSellRes.body.order.isResting, true);

      // Self-trade test: Trader A tries MARKET BUY -> self-trade protection skips own sell order at restingPriceMinor and hits higher SIM_LIQUIDITY ASK instead!
      const selfAttemptRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .send({
          symbol: 'ARVA',
          side: 'BUY',
          type: 'MARKET',
          quantity: 1,
        });
      assert.equal(selfAttemptRes.status, 201);
      assert.equal(selfAttemptRes.body.trades[0].liquiditySource, 'SIM_LIQUIDITY');

      // 3. Trader B sends LIMIT BUY for 8 shares at restingPriceMinor -> matches Trader A's 5 shares at maker price, leaves 3 remaining OPEN!
      const bLimitBuy = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderB.token}`)
        .send({
          symbol: 'ARVA',
          side: 'BUY',
          type: 'LIMIT',
          quantity: 8,
          limitPriceMinor: restingPriceMinor,
        });
      assert.equal(bLimitBuy.status, 201);
      assert.equal(bLimitBuy.body.order.status, 'PARTIALLY_FILLED');
      assert.equal(bLimitBuy.body.order.filledQuantity, 5);
      assert.equal(bLimitBuy.body.order.remainingQuantity, 3);
      assert.equal(bLimitBuy.body.trades[0].liquiditySource, 'USER_BOOK');
      assert.equal(bLimitBuy.body.trades[0].priceMinor, restingPriceMinor);

      // 4. Trader B cancels remaining 3 shares -> releases reserved cash back to available
      const cancelB = await request(app)
        .delete(`/api/orders/${bLimitBuy.body.order._id}`)
        .set('Authorization', `Bearer ${traderB.token}`);
      assert.equal(cancelB.status, 200);
      assert.equal(cancelB.body.order.status, 'CANCELLED');
      assert.equal(cancelB.body.order.filledQuantity, 5);
      assert.equal(cancelB.body.order.cancelledQuantity, 3);
      assert.equal(cancelB.body.order.reservedCashMinor, 0);

      // 5. Partial fill on IOC MARKET order: cancel SIM_LIQUIDITY asks so only Trader A's small ask (2 shares @ restingPriceMinor) remains
      await Order.updateMany(
        { orderSource: 'SIM_LIQUIDITY', instrumentId: inst._id, side: 'SELL', isResting: true },
        { $set: { status: 'CANCELLED', isResting: false, remainingQuantity: 0 } },
      );
      await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .send({
          symbol: 'ARVA',
          side: 'SELL',
          type: 'LIMIT',
          quantity: 2,
          limitPriceMinor: restingPriceMinor,
        });

      const bPartialIoc = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderB.token}`)
        .send({
          symbol: 'ARVA',
          side: 'BUY',
          type: 'MARKET',
          quantity: 10,
        });
      assert.equal(bPartialIoc.status, 201);
      // Mandatory IOC semantics: partially filled MARKET/IOC order becomes CANCELLED preserving filledQuantity=2 and cancelledQuantity=8
      assert.equal(bPartialIoc.body.order.status, 'CANCELLED');
      assert.equal(bPartialIoc.body.order.filledQuantity, 2);
      assert.equal(bPartialIoc.body.order.cancelledQuantity, 8);
      assert.equal(bPartialIoc.body.order.remainingQuantity, 0);
      assert.equal(bPartialIoc.body.order.reservedCashMinor, 0);

      // Check Trader B portfolio invariants
      const portB = await request(app)
        .get('/api/portfolio')
        .set('Authorization', `Bearer ${traderB.token}`);
      assert.equal(portB.status, 200);
      assert.equal(portB.body.holdings[0].symbol, 'ARVA');
      assert.equal(portB.body.holdings[0].totalQuantity, 7);
      assert.equal(
        portB.body.account.totalCashMinor,
        portB.body.account.availableCashMinor + portB.body.account.reservedCashMinor,
      );
      assert.equal(portB.body.account.reservedCashMinor, 0);
    } finally {
      await manager.shutdown();
    }
  });

  it('prevents concurrent cash overspending, holding overselling, and double cancellations', async () => {
    const trader = await createVerifiedTrader('race@example.com');

    const manager = createMarketSimulationManager({ autoStart: true, tickIntervalMs: 60_000, flushIntervalMs: 60_000 });
    wireTradingHooksOnManager(manager);
    await manager.start();

    try {
      const inst = await Instrument.findOne({ symbol: 'KAVB' }).lean();
      assert.ok(inst);

      // Shrink trader cash to afford only ONE limit BUY of 1 share @ currentPriceMinor (e.g. price + 15% < price*2)
      const acctRes = await request(app)
        .get('/api/account')
        .set('Authorization', `Bearer ${trader.token}`);
      assert.equal(acctRes.status, 200);

      const singlePrice = inst.currentPriceMinor;
      const tightCash = Math.floor(singlePrice * 1.4);
      await VirtualAccount.updateOne(
        { userId: trader.user._id },
        { $set: { initialCashMinor: tightCash, totalCashMinor: tightCash, availableCashMinor: tightCash } },
      );

      // Fire 4 concurrent BUY orders each wanting 1 share @ singlePrice -> ONLY ONE can ever reserve funds & succeed!
      const buyRaces = await Promise.all(
        [1, 2, 3, 4].map((n) =>
          request(app)
            .post('/api/orders')
            .set('Authorization', `Bearer ${trader.token}`)
            .set('Idempotency-Key', `race-buy-attempt-${n}-${Date.now()}`)
            .send({
              symbol: 'KAVB',
              side: 'BUY',
              type: 'LIMIT',
              quantity: 1,
              limitPriceMinor: singlePrice,
            }),
        ),
      );

      const successes = buyRaces.filter((r) => r.status === 201);
      assert.equal(successes.length, 1);

      const afterAcct = await VirtualAccount.findOne({ userId: trader.user._id }).lean();
      assert.ok(afterAcct.availableCashMinor >= 0);
      assert.equal(
        afterAcct.totalCashMinor,
        afterAcct.availableCashMinor + afterAcct.reservedCashMinor,
      );

      // Concurrent double-cancel on the winning OPEN order succeeds ONLY once
      const orderId = successes[0].body.order._id;
      const cancels = await Promise.all([
        request(app).delete(`/api/orders/${orderId}`).set('Authorization', `Bearer ${trader.token}`),
        request(app).delete(`/api/orders/${orderId}`).set('Authorization', `Bearer ${trader.token}`),
      ]);
      const cancel200s = cancels.filter((r) => r.status === 200);
      assert.equal(cancel200s.length, 1);
    } finally {
      await manager.shutdown();
    }
  });

  it('rejects orders when market PAUSED, enforces finite liquidity exhaustion & fenced replenishment, and isolates user sockets', async () => {
    const traderA = await createVerifiedTrader('ws-a@example.com');
    const traderB = await createVerifiedTrader('ws-b@example.com');

    const httpServer = http.createServer(app);
    const manager = createMarketSimulationManager({
      autoStart: true,
      tickIntervalMs: 60_000,
      flushIntervalMs: 60_000,
    });
    const socketRuntime = attachSocketServer(httpServer, { simulationManager: manager });
    wireTradingHooksOnManager(manager, socketRuntime);

    await new Promise((resolve) => httpServer.listen(0, resolve));
    const port = httpServer.address().port;
    const baseUrl = `http://localhost:${port}`;

    let sockA;
    let sockB;

    try {
      await manager.start();
      const summaryBefore = manager.getSnapshotSummary();

      // Test socket isolation: Trader A joins, Trader B joins
      sockA = await connectSocketClient(baseUrl, traderA.token);
      sockB = await connectSocketClient(baseUrl, traderB.token);

      const eventsA = [];
      const eventsB = [];
      sockA.on('order:fill', (p) => eventsA.push({ event: 'order:fill', p }));
      sockA.on('order:update', (p) => eventsA.push({ event: 'order:update', p }));
      sockB.on('order:fill', (p) => eventsB.push({ event: 'order:fill', p }));
      sockB.on('order:update', (p) => eventsB.push({ event: 'order:update', p }));

      // Stale fencing rejection inside replenishment tx
      const indv = await Instrument.findOne({ symbol: 'INDV' }).lean();
      await assert.rejects(
        async () => {
          const sess = await mongoose.startSession();
          try {
            await sess.withTransaction(async (tx) => {
              await replenishLiquidityInCheckpoint({
                session: tx,
                fencingToken: Math.max(0, summaryBefore.fencingToken - 1),
                checkpointId: 999,
                instruments: [indv],
                StaleFenceErrorClass: StaleFenceError,
              });
            });
          } finally {
            await sess.endSession();
          }
        },
        (err) => err instanceof StaleFenceError,
      );

      // Finite budget exhaustion: drain unreserved SIM_LIQUIDITY cash & inventory cleanly
      // while preserving existing reserved backing for already-open orders
      const sysAcct = await VirtualAccount.findOne({
        accountType: 'SIM_LIQUIDITY_SYSTEM',
        systemKey: SYSTEM_LIQUIDITY_KEY,
      });
      assert.ok(sysAcct);
      await VirtualAccount.updateOne(
        { _id: sysAcct._id },
        { $set: { availableCashMinor: 0, totalCashMinor: sysAcct.reservedCashMinor } },
      );
      const sysHolding = await Holding.findOne({ accountId: sysAcct._id, symbol: 'INDV' }).lean();
      assert.ok(sysHolding);
      await Holding.updateOne(
        { accountId: sysAcct._id, symbol: 'INDV' },
        {
          $set: {
            availableQuantity: 0,
            totalQuantity: sysHolding.reservedQuantity,
          },
        },
      );

      // Run a fresh fenced replenishment cycle with exhausted funds -> must create 0 new bids/asks
      const sessRep = await mongoose.startSession();
      try {
        await sessRep.withTransaction(async (tx) => {
          const repRes = await replenishLiquidityInCheckpoint({
            session: tx,
            fencingToken: summaryBefore.fencingToken,
            checkpointId: 50,
            instruments: [indv],
            StaleFenceErrorClass: StaleFenceError,
          });
          assert.equal(repRes.replenishedSymbols, 0);
        });
      } finally {
        await sessRep.endSession();
      }

      const orderRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .send({
          symbol: 'INDV',
          side: 'BUY',
          type: 'MARKET',
          quantity: 5,
        });
      assert.equal(orderRes.status, 201);
      assert.equal(orderRes.body.order.status, 'FILLED'); // Filled from previously seeded SIM_LIQUIDITY ask

      // Wait briefly for microtask socket emit & verify Trader B NEVER received Trader A's private order events
      await new Promise((resolve) => setTimeout(resolve, 80));
      assert.ok(eventsA.length >= 1, 'Trader A must receive private order events');
      assert.equal(eventsB.length, 0, 'Trader B must remain completely isolated');

      // Pause market in DB & verify new orders fail safely with 409
      await MarketState.updateOne({ key: 'global' }, { $set: { status: 'PAUSED', pauseReason: 'MAINT' } });
      const pausedOrder = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${traderA.token}`)
        .send({
          symbol: 'INDV',
          side: 'BUY',
          type: 'MARKET',
          quantity: 1,
        });
      assert.equal(pausedOrder.status, 409);

      // Simulate restart recovery: unclean expiry -> new manager starts -> persisted order book & sequences remain intact!
      const countOrdersBefore = await Order.countDocuments({});
      await MarketState.updateOne(
        { key: 'global' },
        { $set: { status: 'OPEN', pauseReason: null, leaseExpiresAt: new Date(Date.now() - 10_000) } },
      );
      manager.haltSimulation('SIMULATED_CRASH');

      const manager2 = createMarketSimulationManager({
        autoStart: true,
        tickIntervalMs: 60_000,
        flushIntervalMs: 60_000,
      });
      wireTradingHooksOnManager(manager2, socketRuntime);
      await manager2.start();
      try {
        const countOrdersAfter = await Order.countDocuments({});
        assert.ok(countOrdersAfter >= countOrdersBefore);
      } finally {
        await manager2.shutdown();
      }
    } finally {
      sockA?.disconnect();
      sockB?.disconnect();
      await executeGracefulShutdown({
        httpServer,
        socketRuntime,
        simulationManager: manager,
      });
    }
  });
});
