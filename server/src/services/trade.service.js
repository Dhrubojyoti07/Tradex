import mongoose from 'mongoose';
import Order from '../models/order.model.js';
import Execution from '../models/execution.model.js';
import Trade from '../models/trade.model.js';
import { AppError } from '../utils/appError.js';

export async function listUserTrades({
  userId,
  symbol = null,
  side = null,
  page = 1,
  limit = 25,
}) {
  const normalizedUserId = new mongoose.Types.ObjectId(userId);
  const normalizedPage = Math.max(1, Number(page) || 1);
  const normalizedLimit = Math.min(100, Math.max(1, Number(limit) || 25));
  const skip = (normalizedPage - 1) * normalizedLimit;

  const filter = {
    userId: normalizedUserId,
  };

  if (symbol) {
    filter.symbol = String(symbol).toUpperCase();
  }
  if (side) {
    filter.side = String(side).toUpperCase();
  }

  const [items, total] = await Promise.all([
    Trade.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(normalizedLimit)
      .lean(),
    Trade.countDocuments(filter),
  ]);

  return {
    items: items.map((t) => ({ ...t, simulated: true })),
    pagination: {
      page: normalizedPage,
      limit: normalizedLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / normalizedLimit)),
    },
    simulated: true,
  };
}

export async function getUserOrderExecutions({ userId, orderId }) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw new AppError('Invalid orderId', 400);
  }

  const normalizedUserId = new mongoose.Types.ObjectId(userId);
  const order = await Order.findOne({
    _id: orderId,
    userId: normalizedUserId,
    orderSource: 'USER',
  }).lean();

  if (!order) {
    throw new AppError('Order not found', 404);
  }

  const [trades, rawExecutions] = await Promise.all([
    Trade.find({ orderId: order._id, userId: normalizedUserId })
      .sort({ createdAt: 1 })
      .lean(),
    Execution.find({
      $or: [{ buyOrderId: order._id }, { sellOrderId: order._id }],
    })
      .select('executionId symbol quantity executionPriceMinor liquiditySource marketSnapshotSeq fencingToken createdAt isSimulated')
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  return {
    simulated: true,
    order: { ...order, simulated: true },
    trades: trades.map((t) => ({ ...t, simulated: true })),
    executions: rawExecutions.map((ex) => ({ ...ex, simulated: true })),
  };
}
