import { Router } from 'express';
import { getTrades } from '../controllers/trade.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { tradingRateLimiter } from '../middleware/rateLimit.middleware.js';
import { validateQuery } from '../middleware/validate.middleware.js';
import { listTradesQuerySchema } from '../validators/trading.validation.js';

const router = Router();

router.use(authenticate, tradingRateLimiter);
router.get('/', validateQuery(listTradesQuerySchema), getTrades);

export default router;
