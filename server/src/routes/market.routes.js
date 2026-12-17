import { Router } from 'express';
import {
  getBatchQuotes,
  getInstrumentBySymbol,
  getInstrumentCandles,
  getInstruments,
  getMarketStatus,
} from '../controllers/market.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { marketRateLimiter } from '../middleware/rateLimit.middleware.js';
import {
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import {
  batchQuotesQuerySchema,
  candlesQuerySchema,
  listInstrumentsQuerySchema,
  symbolParamSchema,
} from '../validators/market.validation.js';

const router = Router();

router.use(authenticate, marketRateLimiter);

router.get('/status', getMarketStatus);
router.get('/instruments', validateQuery(listInstrumentsQuerySchema), getInstruments);
router.get('/quotes', validateQuery(batchQuotesQuerySchema), getBatchQuotes);
router.get(
  '/instruments/:symbol',
  validateParams(symbolParamSchema),
  getInstrumentBySymbol,
);
router.get(
  '/instruments/:symbol/candles',
  validateParams(symbolParamSchema),
  validateQuery(candlesQuerySchema),
  getInstrumentCandles,
);

export default router;
