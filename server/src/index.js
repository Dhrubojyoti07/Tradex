import './config/env.js';
import http from 'node:http';
import mongoose from 'mongoose';
import app from './app.js';
import { connectDB } from './config/db.js';
import { sanitizeErrorMessage } from './middleware/errorHandler.js';
import { marketSimulationManager } from './services/marketSimulation.service.js';
import {
  ensureSimulatedLiquidityInitialized,
  replenishLiquidityInCheckpoint,
} from './services/simulatedLiquidity.service.js';
import {
  setTradingEventNotifier,
  sweepRestingLimitOrders,
} from './services/execution.service.js';
import {
  attachSocketServer,
  executeGracefulShutdown,
} from './socket/socketServer.js';

const PORT = process.env.PORT || 5000;
let httpServer = null;
let socketRuntime = null;
let shutdownInProgress = false;

async function handleShutdown(signal) {
  if (shutdownInProgress) {
    return;
  }
  shutdownInProgress = true;
  console.log(`Received ${signal}. Shutting down TradeX server gracefully...`);

  try {
    if (socketRuntime && httpServer) {
      await executeGracefulShutdown({
        httpServer,
        socketRuntime,
        simulationManager: marketSimulationManager,
        disconnectDb: () => mongoose.disconnect(),
      });
    } else {
      await marketSimulationManager.shutdown();
      if (httpServer?.listening) {
        await new Promise((resolve) => httpServer.close(() => resolve()));
      }
      await mongoose.disconnect();
    }
    process.exit(0);
  } catch (error) {
    console.error(
      'Error during graceful shutdown:',
      sanitizeErrorMessage(error?.message),
    );
    process.exit(1);
  }
}

async function startServer() {
  try {
    await connectDB();

    httpServer = http.createServer(app);
    socketRuntime = attachSocketServer(httpServer, {
      simulationManager: marketSimulationManager,
    });

    setTradingEventNotifier(({ userId, event, data }) => {
      socketRuntime.emitToUser(userId, event, data);
    });

    marketSimulationManager.setHooks({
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
        socketRuntime.publishCommittedCheckpoint(payload);
        const symbols = payload?.symbolUpdates?.map((u) => u.symbol) || [];
        if (symbols.length > 0) {
          void sweepRestingLimitOrders({
            symbols,
            fencingToken: payload.fencingToken || 0,
          });
        }
      },
      onStatusChange: socketRuntime.broadcastStatus,
    });

    if (process.env.NODE_ENV !== 'test') {
      await marketSimulationManager.start();
    }

    httpServer.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });

    process.once('SIGINT', () => void handleShutdown('SIGINT'));
    process.once('SIGTERM', () => void handleShutdown('SIGTERM'));
  } catch (error) {
    console.error(
      'Failed to start server:',
      sanitizeErrorMessage(error?.message),
    );
    process.exit(1);
  }
}

startServer();
