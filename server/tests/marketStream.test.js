import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { io as ioc } from 'socket.io-client';

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';
process.env.OTP_HASH_SECRET = 'test-otp-hmac-secret-key-at-least-32-chars';

const { default: app } = await import('../src/app.js');
const { default: User } = await import('../src/models/user.model.js');
const { default: Instrument } = await import('../src/models/instrument.model.js');
const { default: Candle } = await import('../src/models/candle.model.js');
const { default: MarketState } = await import('../src/models/marketState.model.js');
const { signAccessToken, signRefreshToken } = await import(
  '../src/utils/token.utils.js'
);
const {
  createMarketSimulationManager,
  StaleFenceError,
  TX_PROBE_COLLECTION,
} = await import('../src/services/marketSimulation.service.js');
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
    // Fallback to MongoMemoryServer binary download if mongod is not in PATH.
  }

  return undefined;
}

async function createVerifiedUser({
  name = 'Stream Trader',
  email = 'stream@example.com',
  emailVerified = true,
} = {}) {
  const user = await User.create({
    name,
    email,
    passwordHash: '$2a$10$7EqJtq98hPqEX7fNZaFWoOhi5E2Y5x8f5T2b6Q2rK6lL1pQ5O1C5K',
    emailVerified,
  });
  return {
    user,
    accessToken: signAccessToken(user._id.toString()),
  };
}

function connectSocketClient(url, { token, extraAuth = {} } = {}) {
  return new Promise((resolve, reject) => {
    const client = ioc(url, {
      transports: ['websocket'],
      autoConnect: true,
      reconnection: false,
      auth: {
        ...(token !== undefined ? { token } : {}),
        ...extraAuth,
      },
    });

    const onConnect = () => {
      cleanup();
      resolve(client);
    };
    const onError = (err) => {
      cleanup();
      client.close();
      reject(err);
    };
    function cleanup() {
      client.off('connect', onConnect);
      client.off('connect_error', onError);
    }

    client.once('connect', onConnect);
    client.once('connect_error', onError);
  });
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (response) => resolve(response));
  });
}

function waitForEvent(emitter, eventName, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(eventName, handler);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeoutMs);

    function handler(payload) {
      clearTimeout(timer);
      emitter.off(eventName, handler);
      resolve(payload);
    }

    emitter.on(eventName, handler);
  });
}

/**
 * Reference client-side snapshot-buffering & monotonic ordering consumer implementing the approved
 * sequence semantics:
 * - Jumps in seq or checkpointId alone do NOT trigger REST gap recovery
 * - Reconnect, transport interruption, or higher fencingToken triggers authoritative REST recovery
 */
function createStreamConsumerState() {
  const perSymbol = new Map();
  const pendingBuffer = [];
  let buffering = false;
  let restRecoveries = 0;

  function applyOrderedEvent(event) {
    const cur = perSymbol.get(event.symbol);
    if (!cur) {
      perSymbol.set(event.symbol, {
        fencingToken: event.fencingToken,
        checkpointId: event.checkpointId,
        seq: event.seq,
        priceMinor: event.priceMinor ?? event.candle?.closeMinor ?? null,
      });
      return 'APPLIED';
    }

    if (event.fencingToken < cur.fencingToken) {
      return 'STALE_EPOCH_IGNORED';
    }

    if (event.fencingToken > cur.fencingToken) {
      perSymbol.set(event.symbol, {
        fencingToken: event.fencingToken,
        checkpointId: event.checkpointId,
        seq: event.seq,
        priceMinor: event.priceMinor ?? event.candle?.closeMinor ?? cur.priceMinor,
      });
      restRecoveries += 1;
      return 'NEW_LEADER_RECOVERY';
    }

    if (
      event.checkpointId < cur.checkpointId ||
      (event.checkpointId === cur.checkpointId && event.seq < cur.seq) ||
      event.seq < cur.seq ||
      (event.seq === cur.seq && event.checkpointId <= cur.checkpointId)
    ) {
      return 'DUPLICATE_IGNORED';
    }

    // Jumps in seq or checkpointId within same fencingToken are valid consolidated updates (no REST recovery)
    perSymbol.set(event.symbol, {
      fencingToken: event.fencingToken,
      checkpointId: event.checkpointId,
      seq: event.seq,
      priceMinor: event.priceMinor ?? event.candle?.closeMinor ?? cur.priceMinor,
    });
    return 'APPLIED';
  }

  return {
    beginPendingSnapshot() {
      buffering = true;
    },
    receiveLive(event) {
      if (buffering) {
        pendingBuffer.push(event);
        return 'BUFFERED';
      }
      return applyOrderedEvent(event);
    },
    applySnapshot(snapshotPayload) {
      for (const snap of snapshotPayload.snapshots || []) {
        const cur = perSymbol.get(snap.symbol);
        const isOlder =
          cur &&
          (snap.fencingToken < cur.fencingToken ||
            (snap.fencingToken === cur.fencingToken && snap.seq <= cur.seq));
        if (!isOlder) {
          perSymbol.set(snap.symbol, {
            fencingToken: snap.fencingToken,
            checkpointId: snap.checkpointId,
            seq: snap.seq,
            priceMinor: snap.quote.priceMinor,
          });
        }
      }

      buffering = false;
      pendingBuffer.sort(
        (a, b) =>
          a.fencingToken - b.fencingToken ||
          a.checkpointId - b.checkpointId ||
          a.seq - b.seq,
      );
      const drainResults = pendingBuffer.splice(0).map(applyOrderedEvent);
      return drainResults;
    },
    onTransportReconnect() {
      restRecoveries += 1;
    },
    getState(symbol) {
      return perSymbol.get(symbol);
    },
    getRestRecoveryCount() {
      return restRecoveries;
    },
  };
}

describe('TradeX Sub-phase 2C — Real-Time Market Streaming (Socket.IO)', () => {
  let replSet;
  const activeResources = [];

  async function startTestRuntime({
    managerOptions = {},
    socketOptions = {},
  } = {}) {
    const httpServer = http.createServer(app);
    const sim = createMarketSimulationManager({
      tickIntervalMs: 60_000,
      flushIntervalMs: 60_000,
      leaseTtlMs: 15_000,
      leaseRenewMs: 60_000,
      autoRecoverOnDisconnect: false,
      ...managerOptions,
    });

    const socketRuntime = attachSocketServer(httpServer, {
      simulationManager: sim,
      ...socketOptions,
    });

    sim.setHooks({
      onCheckpointCommitted: socketRuntime.publishCommittedCheckpoint,
      onStatusChange: socketRuntime.broadcastStatus,
    });

    await sim.start();

    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    const url = `http://127.0.0.1:${port}`;

    const entry = { httpServer, sim, socketRuntime, url, clients: [] };
    activeResources.push(entry);
    return entry;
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
    ]);
  });

  after(async () => {
    while (activeResources.length > 0) {
      const r = activeResources.pop();
      r.clients.forEach((c) => c.close());
      await r.socketRuntime.closeSocketServer().catch(() => {});
      await r.sim.shutdown().catch(() => {});
      if (r.httpServer.listening) {
        await new Promise((resolve) => r.httpServer.close(resolve));
      }
    }
    await mongoose.disconnect();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    while (activeResources.length > 0) {
      const r = activeResources.pop();
      r.clients.forEach((c) => c.close());
      await r.socketRuntime.closeSocketServer().catch(() => {});
      await r.sim.shutdown().catch(() => {});
      if (r.httpServer.listening) {
        await new Promise((resolve) => r.httpServer.close(resolve));
      }
    }
    await Promise.all([
      User.deleteMany({}),
      Instrument.deleteMany({}),
      Candle.deleteMany({}),
      MarketState.deleteMany({}),
      mongoose.connection.db
        .collection(TX_PROBE_COLLECTION)
        .deleteMany({})
        .catch(() => {}),
    ]);
  });

  it('enforces handshake JWT authentication, active token expiry, identity binding, and atomic process-local connection limits', async () => {
    const runtime = await startTestRuntime({
      socketOptions: { maxSocketsPerUser: 3 },
    });

    const { user, accessToken } = await createVerifiedUser({
      email: 'auth@example.com',
    });
    const { accessToken: unverifiedToken } = await createVerifiedUser({
      email: 'unverified@example.com',
      emailVerified: false,
    });
    const { token: refreshToken } = signRefreshToken(user._id.toString());
    const expiredToken = jwt.sign(
      { sub: user._id.toString(), type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '-5s' },
    );

    // Reject missing, malformed, refresh, unverified, and expired tokens
    await assert.rejects(() => connectSocketClient(runtime.url), /Authentication required/);
    await assert.rejects(
      () => connectSocketClient(runtime.url, { token: 'not.a.jwt' }),
      /Invalid authentication credentials/,
    );
    await assert.rejects(
      () => connectSocketClient(runtime.url, { token: refreshToken }),
      /Invalid authentication credentials/,
    );
    await assert.rejects(
      () => connectSocketClient(runtime.url, { token: unverifiedToken }),
      /Invalid authentication session/,
    );
    await assert.rejects(
      () => connectSocketClient(runtime.url, { token: expiredToken }),
      /Access token expired/,
    );

    // Spoofed userId in handshake is ignored; atomic per-user limit enforces exact 3 of 5 concurrent connects
    const spoofedOtherId = new mongoose.Types.ObjectId().toString();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        connectSocketClient(runtime.url, {
          token: accessToken,
          extraAuth: { userId: spoofedOtherId },
        }),
      ),
    );

    const accepted = results
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value);
    const rejected = results.filter((r) => r.status === 'rejected');

    runtime.clients.push(...accepted);
    assert.equal(accepted.length, 3);
    assert.equal(rejected.length, 2);
    assert.equal(
      runtime.socketRuntime.connectionRegistry.get(user._id.toString()).size,
      3,
    );

    // Server sockets carry strictly JWT-verified user.id, not spoofed userId
    for (const serverSocket of runtime.socketRuntime.io.sockets.sockets.values()) {
      assert.equal(serverSocket.data.user.id, user._id.toString());
    }

    // Disconnecting one frees a connection slot cleanly
    const disconnectDone = waitForEvent(accepted[0], 'disconnect');
    accepted[0].close();
    await disconnectDone;
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(
      runtime.socketRuntime.connectionRegistry.get(user._id.toString()).size,
      2,
    );

    const replacement = await connectSocketClient(runtime.url, { token: accessToken });
    runtime.clients.push(replacement);
    assert.equal(
      runtime.socketRuntime.connectionRegistry.get(user._id.toString()).size,
      3,
    );

    // Active connection expiry disconnects mid-session with AUTH_EXPIRED
    const shortUser = await createVerifiedUser({ email: 'short@example.com' });
    const shortLivedToken = jwt.sign(
      { sub: shortUser.user._id.toString(), type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '1s' },
    );
    const shortClient = await connectSocketClient(runtime.url, {
      token: shortLivedToken,
    });
    runtime.clients.push(shortClient);

    const authErr = await waitForEvent(shortClient, 'market:auth_error', 2500);
    assert.equal(authErr.code, 'AUTH_EXPIRED');
  });

  it('enforces all-or-nothing subscriptions, symbol limits, shared rate limits, and isolated room delivery', async () => {
    const runtime = await startTestRuntime({
      socketOptions: {
        maxSymbolsPerSocket: 3,
        subRateMaxOps: 4,
        subRateWindowMs: 5000,
      },
    });
    const { accessToken } = await createVerifiedUser();
    const client = await connectSocketClient(runtime.url, { token: accessToken });
    runtime.clients.push(client);

    const receivedQuotes = [];
    client.on('market:quote', (q) => receivedQuotes.push(q));

    // All-or-nothing invalid symbol fails without joining INDV
    const badAck = await emitWithAck(client, 'market:subscribe', {
      symbols: ['INDV', 'FAKE99'],
    });
    assert.equal(badAck.success, false);
    assert.equal(badAck.code, 'SUBSCRIPTION_REJECTED');
    assert.equal(badAck.errors.length, 1);
    assert.equal(badAck.errors[0].symbol, 'FAKE99');

    await runtime.sim.runSingleTickNow();
    await runtime.sim.flushCheckpointNow();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(receivedQuotes.length, 0);

    // Valid subscription joins INDV only, emits snapshot with fencingToken/checkpointId/seq/formingCandles
    const goodAck = await emitWithAck(client, 'market:subscribe', {
      symbols: ['indv', 'INDV'],
    });
    assert.equal(goodAck.success, true);
    assert.deepEqual(goodAck.subscribedSymbols, ['INDV']);
    assert.equal(goodAck.snapshot.snapshots[0].symbol, 'INDV');
    assert.equal(goodAck.snapshot.snapshots[0].fencingToken, 1);
    assert.equal(goodAck.snapshot.snapshots[0].seq, 1);
    assert.ok(goodAck.snapshot.snapshots[0].formingCandles);

    // Exceeding maxSymbolsPerSocket (3) rejects all-or-nothing
    const limitAck = await emitWithAck(client, 'market:subscribe', {
      symbols: ['ARVA', 'KAVB', 'SRYA'],
    });
    assert.equal(limitAck.success, false);
    assert.equal(limitAck.code, 'SUBSCRIPTION_LIMIT_EXCEEDED');
    assert.equal(receivedQuotes.length, 0);

    // Unsubscribe + rate limiting across subscribe/unsubscribe combined (op #5 exceeds cap 4)
    const unsubAck = await emitWithAck(client, 'market:unsubscribe', {
      symbols: ['INDV'],
    });
    assert.equal(unsubAck.success, true);
    assert.deepEqual(unsubAck.subscribedSymbols, []);

    const rateAck = await emitWithAck(client, 'market:subscribe', {
      symbols: ['ARVA'],
    });
    assert.equal(rateAck.success, false);
    assert.equal(rateAck.code, 'RATE_LIMITED');
  });

  it('publishes only consolidated post-commit state, never before commit, never on failed checkpoint, and once on tx retry', async () => {
    const runtime = await startTestRuntime();
    const { accessToken } = await createVerifiedUser();
    const client = await connectSocketClient(runtime.url, { token: accessToken });
    runtime.clients.push(client);

    await emitWithAck(client, 'market:subscribe', { symbols: ['INDV'] });

    const quotes = [];
    const candles = [];
    client.on('market:quote', (q) => quotes.push(q));
    client.on('market:candle', (c) => candles.push(c));

    // 1. Multiple ticks before checkpoint -> consolidated latest state only, zero events before tx commit
    await runtime.sim.runSingleTickNow(); // seq 1
    await runtime.sim.runSingleTickNow(); // seq 2
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(quotes.length, 0);

    let pauseGateResolve;
    let enteredCommitHook;
    const hookEntered = new Promise((r) => {
      enteredCommitHook = r;
    });
    const commitGate = new Promise((r) => {
      pauseGateResolve = r;
    });

    const flushPromise = runtime.sim.flushCheckpointNow({
      async onBeforeCommit() {
        enteredCommitHook();
        await commitGate;
      },
    });
    await hookEntered;
    await new Promise((r) => setTimeout(r, 30));
    // Still inside uncommitted transaction -> zero events emitted
    assert.equal(quotes.length, 0);

    pauseGateResolve();
    await flushPromise;
    await new Promise((r) => setTimeout(r, 40));

    // Single consolidated quote published for seq=2 (not intermediate seq=1)
    assert.equal(quotes.length, 1);
    assert.equal(quotes[0].symbol, 'INDV');
    assert.equal(quotes[0].seq, 2);
    assert.equal(quotes[0].fencingToken, 1);
    assert.equal(quotes[0].checkpointId, 1);
    assert.ok(candles.length >= 1);

    // 2. Transaction retry via MongoServerError(TransientTransactionError) publishes exactly once
    let injectedAttempts = 0;
    await runtime.sim.runSingleTickNow(); // seq 3
    await runtime.sim.flushCheckpointNow({
      async onBeforeCommit() {
        injectedAttempts += 1;
        if (injectedAttempts === 1) {
          const retryErr = new mongoose.mongo.MongoServerError({
            message: 'Simulated WriteConflict',
            code: 112,
          });
          retryErr.addErrorLabel('TransientTransactionError');
          throw retryErr;
        }
      },
    });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(injectedAttempts, 2);
    assert.equal(quotes.length, 2);
    assert.equal(quotes[1].seq, 3);
    assert.equal(quotes[1].checkpointId, 2);

    // 3. Failed / StaleFenceError checkpoint publishes ZERO events
    await runtime.sim.runSingleTickNow(); // seq 4
    await assert.rejects(
      () =>
        runtime.sim.flushCheckpointNow({
          async onBeforeCommit() {
            throw new StaleFenceError('Simulated stale leader abort');
          },
        }),
      StaleFenceError,
    );
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(quotes.length, 2);
  });

  it('enforces candle rollover ordering and snapshot buffering + sequence semantics across seq/checkpointId jumps and leader takeover', async () => {
    let clockMs = Date.UTC(2026, 11, 18, 14, 0, 10);
    const runtime = await startTestRuntime({
      managerOptions: {
        instanceId: 'rollover-leader-1',
        leaseTtlMs: 120_000,
        nowFn: () => clockMs,
      },
    });
    const { accessToken } = await createVerifiedUser();
    const client = await connectSocketClient(runtime.url, { token: accessToken });
    runtime.clients.push(client);

    // Minute 1 tick + commit
    await runtime.sim.runSingleTickNow();
    await runtime.sim.flushCheckpointNow();

    // Test snapshot buffering protocol during subscription + overlapping commit
    const consumer = createStreamConsumerState();
    consumer.beginPendingSnapshot();

    const orderedStream = [];
    client.on('market:candle', (c) => {
      orderedStream.push({ type: 'candle', isFinal: c.candle.isFinal, ...c });
      if (c.interval === '1m') consumer.receiveLive(c);
    });
    client.on('market:quote', (q) => {
      orderedStream.push({ type: 'quote', ...q });
      consumer.receiveLive(q);
    });

    const subAck = await emitWithAck(client, 'market:subscribe', {
      symbols: ['INDV'],
    });

    // Cross 1m boundary (14:00 -> 14:01) to trigger candle rollover + quote in one committed checkpoint
    clockMs += 60_000;
    await runtime.sim.runSingleTickNow();
    await runtime.sim.flushCheckpointNow();
    await new Promise((r) => setTimeout(r, 50));

    // Apply initial snapshot after live events were buffered -> verify draining works and older snapshot does not downgrade state
    const drained = consumer.applySnapshot(subAck.snapshot);
    assert.ok(drained.includes('APPLIED'));
    assert.equal(consumer.getState('INDV').seq, 2);
    assert.equal(consumer.getState('INDV').fencingToken, 1);

    // Verify rollover event ordering for checkpoint #2: finalized 1m candle -> forming candles -> quote (sharing exact identity)
    const batch2 = orderedStream.filter((e) => e.checkpointId === 2);
    const firstQuoteIdx = batch2.findIndex((e) => e.type === 'quote');
    const final1mIdx = batch2.findIndex(
      (e) => e.type === 'candle' && e.interval === '1m' && e.isFinal === true,
    );
    const forming1mIdx = batch2.findIndex(
      (e) => e.type === 'candle' && e.interval === '1m' && e.isFinal === false,
    );

    assert.ok(final1mIdx >= 0);
    assert.ok(forming1mIdx > final1mIdx);
    assert.ok(firstQuoteIdx > forming1mIdx);
    assert.equal(batch2[final1mIdx].seq, 2);
    assert.equal(batch2[firstQuoteIdx].seq, 2);
    assert.equal(batch2[final1mIdx].fencingToken, batch2[firstQuoteIdx].fencingToken);

    // Verify jumps in seq (2 -> 5) and checkpointId (2 -> 6) within same fencingToken do NOT trigger REST gap recovery
    const prevRecoveries = consumer.getRestRecoveryCount();
    assert.equal(
      consumer.receiveLive({
        symbol: 'INDV',
        fencingToken: 1,
        checkpointId: 6,
        seq: 5,
        priceMinor: 143000,
      }),
      'APPLIED',
    );
    assert.equal(consumer.getRestRecoveryCount(), prevRecoveries);

    // Duplicate & stale epoch rejection
    assert.equal(
      consumer.receiveLive({
        symbol: 'INDV',
        fencingToken: 1,
        checkpointId: 6,
        seq: 5,
        priceMinor: 143000,
      }),
      'DUPLICATE_IGNORED',
    );
    assert.equal(
      consumer.receiveLive({
        symbol: 'INDV',
        fencingToken: 0,
        checkpointId: 99,
        seq: 9999,
        priceMinor: 1000,
      }),
      'STALE_EPOCH_IGNORED',
    );

    // Stale halted manager returns null local snapshots so stream falls back safely to MongoDB
    runtime.sim.haltSimulation('LEASE_UNAVAILABLE');
    assert.equal(runtime.sim.getLeaderCommittedSnapshots(['INDV']), null);

    // Leader takeover with higher fencingToken=2 resumes and client detects new leader recovery
    clockMs += 125_000;
    const leader2Runtime = await startTestRuntime({
      managerOptions: {
        instanceId: 'rollover-leader-2',
        nowFn: () => clockMs,
      },
    });
    assert.equal(leader2Runtime.sim.getSnapshotSummary().fencingToken, 2);

    const client2 = await connectSocketClient(leader2Runtime.url, {
      token: accessToken,
    });
    runtime.clients.push(client2);
    await emitWithAck(client2, 'market:subscribe', { symbols: ['INDV'] });

    const leader2QuotePromise = waitForEvent(client2, 'market:quote');
    await leader2Runtime.sim.runSingleTickNow();
    await leader2Runtime.sim.flushCheckpointNow();
    const leader2Quote = await leader2QuotePromise;

    assert.equal(leader2Quote.fencingToken, 2);
    assert.ok(leader2Quote.seq >= 1003);
    assert.equal(consumer.receiveLive(leader2Quote), 'NEW_LEADER_RECOVERY');
    assert.equal(consumer.getRestRecoveryCount(), prevRecoveries + 1);
  });

  it('executes 8-step graceful shutdown without workQueue deadlock and reports failed shutdown tx honestly', async () => {
    // 1. Clean shutdown with queued tick
    const runtime1 = await startTestRuntime({
      managerOptions: { instanceId: 'graceful-1' },
    });
    const { accessToken } = await createVerifiedUser({ email: 'shut1@example.com' });
    const client1 = await connectSocketClient(runtime1.url, { token: accessToken });
    runtime1.clients.push(client1);

    const statusPromise = waitForEvent(client1, 'market:status');
    const disconnectPromise = waitForEvent(client1, 'disconnect');

    // Queue a tick immediately before triggering graceful shutdown
    const queuedTick = runtime1.sim.runSingleTickNow();
    const shutdownResult = await executeGracefulShutdown({
      httpServer: runtime1.httpServer,
      socketRuntime: runtime1.socketRuntime,
      simulationManager: runtime1.sim,
    });
    await queuedTick;

    assert.equal(shutdownResult.released, true);
    const finalStatus = await statusPromise;
    await disconnectPromise;

    assert.equal(finalStatus.status, 'PAUSED');
    assert.equal(finalStatus.pauseReason, 'SERVER_SHUTDOWN');
    assert.equal(finalStatus.leaseReleased, true);

    const dbState1 = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(dbState1.leaderInstanceId, null);

    // 2. Failed shutdown checkpoint preserves lease until expiry and reports leaseReleased: false
    await MarketState.deleteMany({});
    await Instrument.deleteMany({});
    await Candle.deleteMany({});

    const runtime2 = await startTestRuntime({
      managerOptions: {
        instanceId: 'graceful-fail-2',
        hooks: {
          shutdownTxHooks: {
            async onBeforeCommit() {
              throw new Error('Forced shutdown commit failure');
            },
          },
        },
      },
    });

    const client2 = await connectSocketClient(runtime2.url, { token: accessToken });
    runtime2.clients.push(client2);

    const failStatusPromise = waitForEvent(client2, 'market:status');
    const failRes = await executeGracefulShutdown({
      httpServer: runtime2.httpServer,
      socketRuntime: runtime2.socketRuntime,
      simulationManager: runtime2.sim,
    });

    assert.equal(failRes.released, false);
    const failStatus = await failStatusPromise;
    assert.equal(failStatus.status, 'PAUSED');
    assert.equal(failStatus.pauseReason, 'SERVER_SHUTDOWN_UNFLUSHED');
    assert.equal(failStatus.leaseReleased, false);

    const dbState2 = await MarketState.findOne({ key: 'global' }).lean();
    assert.equal(dbState2.leaderInstanceId, 'graceful-fail-2');

    // Confirm existing REST health remains cleanly verifiable when fresh runtime runs
    const healthRes = await request(app).get('/api/health');
    assert.equal(healthRes.status, 200);
  });
});
