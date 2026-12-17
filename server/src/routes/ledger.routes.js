import { Router } from 'express';
import { getLedgerHistory } from '../controllers/ledger.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { tradingRateLimiter } from '../middleware/rateLimit.middleware.js';
import { validateQuery } from '../middleware/validate.middleware.js';
import { listLedgerQuerySchema } from '../validators/trading.validation.js';

const router = Router();

router.use(authenticate, tradingRateLimiter);
router.get('/', validateQuery(listLedgerQuerySchema), getLedgerHistory);

export default router;
