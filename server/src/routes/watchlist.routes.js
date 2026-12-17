import { Router } from 'express';
import {
  addWatchlistSymbol,
  getWatchlist,
  removeWatchlistSymbol,
} from '../controllers/watchlist.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { marketRateLimiter } from '../middleware/rateLimit.middleware.js';
import {
  validateBody,
  validateParams,
} from '../middleware/validate.middleware.js';
import {
  addWatchlistBodySchema,
  watchlistSymbolParamSchema,
} from '../validators/watchlist.validation.js';

const router = Router();

router.use(authenticate, marketRateLimiter);

router.get('/', getWatchlist);
router.post('/', validateBody(addWatchlistBodySchema), addWatchlistSymbol);
router.delete(
  '/:symbol',
  validateParams(watchlistSymbolParamSchema),
  removeWatchlistSymbol,
);

export default router;
