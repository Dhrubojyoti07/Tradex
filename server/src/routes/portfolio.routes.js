import { Router } from 'express';
import { getPortfolio } from '../controllers/portfolio.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { tradingRateLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

router.use(authenticate, tradingRateLimiter);
router.get('/', getPortfolio);

export default router;
