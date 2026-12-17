import { listUserTrades } from '../services/trade.service.js';

export async function getTrades(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const result = await listUserTrades({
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
