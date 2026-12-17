import { AppError } from '../utils/appError.js';
import {
  cancelUserOrder,
  getUserOrderById,
  listUserOrders,
  placeUserOrder,
} from '../services/order.service.js';
import { getUserOrderExecutions } from '../services/trade.service.js';

export async function createOrder(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const rawIdemKey = req.get('idempotency-key') || req.get('x-idempotency-key') || null;
    if (rawIdemKey !== null) {
      const trimmed = rawIdemKey.trim();
      if (trimmed.length < 12 || trimmed.length > 80) {
        throw new AppError(
          'Idempotency-Key header must be between 12 and 80 characters',
          400,
        );
      }
    }

    const result = await placeUserOrder({
      userId: req.user.id,
      payload: req.validatedBody,
      idempotencyKey: rawIdemKey ? rawIdemKey.trim() : null,
    });

    return res.status(result.statusCode).json({
      success: true,
      ...result.body,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getOrders(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const result = await listUserOrders({
      userId: req.user.id,
      ...req.validatedQuery,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getOrderById(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const order = await getUserOrderById({
      userId: req.user.id,
      orderId: req.validatedParams.orderId,
    });
    return res.status(200).json({
      success: true,
      simulated: true,
      order,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getOrderExecutions(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const result = await getUserOrderExecutions({
      userId: req.user.id,
      orderId: req.validatedParams.orderId,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteOrder(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const result = await cancelUserOrder({
      userId: req.user.id,
      orderId: req.validatedParams.orderId,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}
