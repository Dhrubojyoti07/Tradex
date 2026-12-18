import { Router } from 'express';
import { marketSimulationManager } from '../services/marketSimulation.service.js';

const router = Router();

router.get('/', (_req, res) => {
  const sim = marketSimulationManager.getSnapshotSummary();
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'TradeX API',
    timestamp: new Date().toISOString(),
    simulation: {
      lifecycleState: sim.lifecycleState,
      marketStatus: sim.marketStatus,
      pauseReason: sim.pauseReason,
      lastError: sim.lastError,
      lastHaltAt: sim.lastHaltAt,
      fencingToken: sim.fencingToken,
      tickCounter: sim.tickCounter,
    },
  });
});

export default router;
