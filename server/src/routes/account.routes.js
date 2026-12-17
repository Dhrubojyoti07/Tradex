import { Router } from 'express';
import { getVirtualAccount } from '../controllers/account.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { tradingRateLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

router.use(authenticate, tradingRateLimiter);
router.get('/', getVirtualAccount);

export default router;
