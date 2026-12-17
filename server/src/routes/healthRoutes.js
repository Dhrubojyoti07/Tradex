import { Router } from 'express';

const router = Router();

router.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'TradeX API',
    timestamp: new Date().toISOString(),
  });
});

export default router;
