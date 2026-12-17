import { Router } from 'express';
import {
  createOrder,
  deleteOrder,
  getOrderById,
  getOrderExecutions,
  getOrders,
} from '../controllers/order.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { tradingRateLimiter } from '../middleware/rateLimit.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
} from '../validators/trading.validation.js';

const router = Router();

router.use(authenticate, tradingRateLimiter);

router.post('/', validateBody(createOrderSchema), createOrder);
router.get('/', validateQuery(listOrdersQuerySchema), getOrders);
router.get('/:orderId', validateParams(orderIdParamSchema), getOrderById);
router.get(
  '/:orderId/executions',
  validateParams(orderIdParamSchema),
  getOrderExecutions,
);
router.delete('/:orderId', validateParams(orderIdParamSchema), deleteOrder);

export default router;
