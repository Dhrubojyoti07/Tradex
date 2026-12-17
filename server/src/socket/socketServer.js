import { Server } from 'socket.io';
import { createCorsOriginChecker } from '../config/cors.js';
import { createMarketStreamService } from '../services/marketStream.service.js';
import {
  DEFAULT_MAX_SOCKETS_PER_USER,
  createSocketAuthMiddleware,
  scheduleSocketTokenExpiry,
} from './socketAuth.middleware.js';
import {
  DEFAULT_MAX_SYMBOLS_PER_SOCKET,
  DEFAULT_SUB_RATE_MAX_OPS,
  DEFAULT_SUB_RATE_WINDOW_MS,
  registerMarketHandlers,
} from './marketHandlers.js';

export function attachSocketServer(
  httpServer,
  {
    simulationManager,
    corsOrigin = process.env.CLIENT_URL || 'http://localhost:5173',
    maxSocketsPerUser = DEFAULT_MAX_SOCKETS_PER_USER,
    maxSymbolsPerSocket = DEFAULT_MAX_SYMBOLS_PER_SOCKET,
    subRateMaxOps = DEFAULT_SUB_RATE_MAX_OPS,
    subRateWindowMs = DEFAULT_SUB_RATE_WINDOW_MS,
  } = {},
) {
  let shuttingDown = false;
  const connectionRegistry = new Map();

  const io = new Server(httpServer, {
    cors: {
      origin: createCorsOriginChecker(corsOrigin),
      credentials: true,
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 16 * 1024,
    pingTimeout: 20_000,
    pingInterval: 25_000,
    connectTimeout: 10_000,
    perMessageDeflate: false,
    serveClient: false,
  });

  const marketStream = createMarketStreamService({ io, simulationManager });

  io.use(
    createSocketAuthMiddleware({
      isShuttingDown: () => shuttingDown,
      connectionRegistry,
      maxSocketsPerUser,
    }),
  );

  io.on('connection', (socket) => {
    const expiryTimer = scheduleSocketTokenExpiry(socket);
    if (!expiryTimer && !socket.connected) {
      return;
    }

    if (socket.data?.user?.id) {
      socket.join(`user:${socket.data.user.id}`);
    }

    registerMarketHandlers({
      socket,
      marketStream,
      isShuttingDown: () => shuttingDown,
      maxSymbolsPerSocket,
      subRateMaxOps,
      subRateWindowMs,
    });

    socket.on('disconnect', () => {
      if (expiryTimer) {
        clearTimeout(expiryTimer);
      }
    });
  });

  function markShuttingDown() {
    shuttingDown = true;
  }

  async function closeSocketServer() {
    shuttingDown = true;
    io.disconnectSockets(true);
    await new Promise((resolve) => {
      io.close(() => resolve());
    });
    connectionRegistry.clear();
  }

  function emitToUser(userId, event, data) {
    if (!shuttingDown && userId && event) {
      io.to(`user:${String(userId)}`).emit(event, data);
    }
  }

  return {
    io,
    connectionRegistry,
    markShuttingDown,
    publishCommittedCheckpoint: marketStream.publishCommittedCheckpoint,
    broadcastStatus: marketStream.broadcastStatus,
    emitToUser,
    closeSocketServer,
  };
}

/**
 * Executes the strict 8-step TradeX graceful shutdown sequence:
 * 1. Mark server as shutting down
 * 2. Reject new Socket.IO connections and subscriptions
 * 3. Stop scheduling new simulation ticks
 * 4. Complete final fenced checkpoint & lease release
 * 5. Broadcast final market:status (honestly reflecting leaseReleased)
 * 6. Disconnect Socket.IO clients and close Socket.IO
 * 7. Close HTTP server
 * 8. Disconnect MongoDB (optional callback)
 */
export async function executeGracefulShutdown({
  httpServer,
  socketRuntime,
  simulationManager,
  disconnectDb,
}) {
  // Steps 1-3: mark shutting down, reject new WS connections/subs, clear sim timers
  socketRuntime.markShuttingDown();
  simulationManager.beginShutdown();

  // Step 4: complete final fenced checkpoint and lease release without workQueue deadlock
  const shutdownResult = await simulationManager.shutdown();
  const summary = simulationManager.getSnapshotSummary();

  // Step 5: broadcast final market:status and flush briefly to connected clients
  socketRuntime.broadcastStatus({
    simulated: true,
    isSimulated: true,
    status: 'PAUSED',
    pauseReason: shutdownResult.released
      ? 'SERVER_SHUTDOWN'
      : 'SERVER_SHUTDOWN_UNFLUSHED',
    leaseReleased: shutdownResult.released,
    fencingToken: summary.fencingToken,
    sessionNumber: summary.sessionNumber,
    ts: new Date().toISOString(),
  });
  await new Promise((resolve) => setTimeout(resolve, 25));

  // Step 6: disconnect Socket.IO clients and close Socket.IO
  await socketRuntime.closeSocketServer();

  // Step 7: ensure HTTP server is closed
  if (httpServer?.listening) {
    await new Promise((resolve) => {
      httpServer.close(() => resolve());
    });
  }

  // Step 8: disconnect MongoDB if provided
  if (typeof disconnectDb === 'function') {
    await disconnectDb();
  }

  return shutdownResult;
}
