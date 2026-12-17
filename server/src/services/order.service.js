import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Order from '../models/order.model.js';
import Instrument from '../models/instrument.model.js';
import MarketState from '../models/marketState.model.js';
import IdempotencyKey from '../models/idempotencyKey.model.js';
import { AppError } from '../utils/appError.js';
import {
  assertValidOrderTransition,
  isTerminalOrderStatus,
  ORDER_STATUS,
} from '../utils/orderStateMachine.js';
import {
  assertTickAligned,
  calculateBuyReservationMinor,
  calculateMarketBuySlippageCapMinor,
  DEFAULT_MAX_ORDER_QUANTITY,
  getFeeBps,
} from '../utils/money.utils.js';
import {
  ensureUserVirtualAccount,
  releaseCashReservation,
  releaseHoldingsReservation,
  reserveCashForOrder,
  reserveHoldingsForOrder,
  runInFinancialTransaction,
} from './account.service.js';
import { allocateOrderBookSequences } from './simulatedLiquidity.service.js';
import {
  emitTradingEventsPostCommit,
  executeOrderMatchAndSettle,
} from './execution.service.js';

function hashOrderRequest({ symbol, side, type, timeInForce, quantity, limitPriceMinor }) {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        symbol: String(symbol).toUpperCase(),
        side,
        type,
        timeInForce,
        quantity,
        limitPriceMinor: limitPriceMinor ?? null,
      }),
    )
    .digest('hex');
}

function assertMarketTradable(marketState, instrument) {
  if (!marketState || marketState.status !== 'OPEN') {
    const reason = marketState?.pauseReason ? ` (${marketState.pauseReason})` : '';
    throw new AppError(
      `Simulated market is currently paused${reason}; trading is temporarily halted`,
      409,
    );
  }
  if (
    marketState.leaderInstanceId &&
    marketState.leaseExpiresAt &&
    marketState.leaseExpiresAt.getTime() < Date.now()
  ) {
    throw new AppError(
      'Simulated market leadership lease has expired; wait for recovery before placing orders',
      409,
    );
  }
  const maxStaleMs = Number(process.env.QUOTE_MAX_STALE_MS || 0);
  if (
    maxStaleMs > 0 &&
    instrument.lastTickAt &&
    Date.now() - instrument.lastTickAt.getTime() > maxStaleMs
  ) {
    throw new AppError('Instrument market quote is stale; please retry shortly', 409);
  }
}

export async function placeUserOrder({
  userId,
  payload,
  idempotencyKey = null,
}) {
  const normalizedUserId = new mongoose.Types.ObjectId(userId);
  const symbol = String(payload.symbol).trim().toUpperCase();
  const side = payload.side;
  const type = payload.type;
  const quantity = Number(payload.quantity);
  const timeInForce = type === 'MARKET' ? 'IOC' : 'GTC';
  const limitPriceMinor = type === 'LIMIT' ? Number(payload.limitPriceMinor) : null;

  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > DEFAULT_MAX_ORDER_QUANTITY) {
    throw new AppError(
      `Order quantity must be an integer between 1 and ${DEFAULT_MAX_ORDER_QUANTITY}`,
      400,
    );
  }

  if (type === 'MARKET' && payload.limitPriceMinor !== undefined && payload.limitPriceMinor !== null) {
    throw new AppError('Market orders must not include limitPriceMinor', 400);
  }
  if (type === 'MARKET' && payload.timeInForce && payload.timeInForce !== 'IOC') {
    throw new AppError('Market orders support only IOC time-in-force', 400);
  }
  if (type === 'LIMIT' && payload.timeInForce && payload.timeInForce !== 'GTC') {
    throw new AppError('Limit orders support only GTC time-in-force', 400);
  }

  const effectiveIdemKey = idempotencyKey ? String(idempotencyKey).trim() : null;
  const requestHash = effectiveIdemKey
    ? hashOrderRequest({
        symbol,
        side,
        type,
        timeInForce,
        quantity,
        limitPriceMinor,
      })
    : null;

  // Fast pre-check for existing idempotent response
  if (effectiveIdemKey) {
    const existingIdem = await IdempotencyKey.findOne({
      userId: normalizedUserId,
      scope: 'CREATE_ORDER',
      key: effectiveIdemKey,
    }).lean();

    if (existingIdem) {
      if (existingIdem.requestHash !== requestHash) {
        throw new AppError(
          'Idempotency-Key was already used with a different order payload',
          409,
        );
      }
      return {
        statusCode: existingIdem.statusCode,
        body: {
          ...existingIdem.responsePayload,
          idempotentReplay: true,
        },
        pendingEvents: [],
      };
    }
  }

  let txResult;
  try {
    txResult = await runInFinancialTransaction(async (session) => {
      if (effectiveIdemKey) {
        const txIdem = await IdempotencyKey.findOne({
          userId: normalizedUserId,
          scope: 'CREATE_ORDER',
          key: effectiveIdemKey,
        }).session(session);

        if (txIdem) {
          if (txIdem.requestHash !== requestHash) {
            throw new AppError(
              'Idempotency-Key was already used with a different order payload',
              409,
            );
          }
          return {
            statusCode: txIdem.statusCode,
            body: {
              ...txIdem.responsePayload,
              idempotentReplay: true,
            },
            pendingEvents: [],
          };
        }
      }

      const marketState = await MarketState.findOne({ key: 'global' }).session(session);
      const instrument = await Instrument.findOne({ symbol }).session(session);
      if (!instrument) {
        throw new AppError(`Simulated instrument "${symbol}" not found`, 404);
      }
      if (instrument.tradingStatus !== 'ACTIVE') {
        throw new AppError(`Trading is currently halted for ${symbol}`, 409);
      }

      assertMarketTradable(marketState, instrument);

      if (type === 'LIMIT') {
        assertTickAligned(limitPriceMinor, instrument.tickSizeMinor || 5, 'limitPriceMinor');
      }

      const { account } = await ensureUserVirtualAccount({
        userId: normalizedUserId,
        session,
      });

      if (account.status !== 'ACTIVE') {
        throw new AppError('Virtual trading account is suspended', 403);
      }

      const [orderSeq] = await allocateOrderBookSequences({
        session,
        instrumentId: instrument._id,
        symbol: instrument.symbol,
        count: 1,
        fencingToken: marketState.fencingToken || 0,
      });

      const feeBps = getFeeBps();
      let slippageCapPriceMinor = null;
      let reservedCashMinor = 0;
      let reservedQuantity = 0;

      if (side === 'BUY') {
        if (type === 'LIMIT') {
          reservedCashMinor = calculateBuyReservationMinor({
            limitPriceMinor,
            quantity,
            feeBps,
          });
        } else {
          slippageCapPriceMinor = calculateMarketBuySlippageCapMinor({
            referencePriceMinor: instrument.currentPriceMinor,
            tickSizeMinor: instrument.tickSizeMinor || 5,
          });
          reservedCashMinor = calculateBuyReservationMinor({
            limitPriceMinor: slippageCapPriceMinor,
            quantity,
            feeBps,
          });
        }
      } else {
        reservedQuantity = quantity;
      }

      const [createdOrder] = await Order.create(
        [
          {
            accountId: account._id,
            userId: normalizedUserId,
            orderSource: 'USER',
            instrumentId: instrument._id,
            symbol: instrument.symbol,
            side,
            type,
            timeInForce,
            status: ORDER_STATUS.PENDING,
            isResting: false,
            quantity,
            filledQuantity: 0,
            remainingQuantity: quantity,
            cancelledQuantity: 0,
            limitPriceMinor,
            slippageCapPriceMinor,
            averageExecutionPriceMinor: 0,
            executedNotionalMinor: 0,
            totalFeesMinor: 0,
            reservedCashMinor,
            reservedQuantity,
            idempotencyKey: effectiveIdemKey,
            sequence: orderSeq,
            lastFencingToken: marketState.fencingToken || 0,
            placedQuoteSeq: instrument.seq || 0,
            isSimulated: true,
          },
        ],
        { session },
      );

      // Reserve funds or holdings BEFORE matching (atomic guarded updates + immutable ledger entry)
      if (side === 'BUY') {
        await reserveCashForOrder({
          accountId: account._id,
          amountMinor: reservedCashMinor,
          orderId: createdOrder._id,
          symbol: instrument.symbol,
          idempotencyKey: `ORDER_RESERVE_BUY:${String(createdOrder._id)}`,
          description: `Reserved cash for ${type} BUY ${quantity} ${instrument.symbol}`,
          session,
        });
      } else {
        await reserveHoldingsForOrder({
          accountId: account._id,
          instrumentId: instrument._id,
          symbol: instrument.symbol,
          quantity,
          orderId: createdOrder._id,
          idempotencyKey: `ORDER_RESERVE_SELL:${String(createdOrder._id)}`,
          description: `Reserved holdings for ${type} SELL ${quantity} ${instrument.symbol}`,
          session,
        });
      }

      // Transition PENDING -> OPEN prior to immediate matching
      assertValidOrderTransition(createdOrder.status, ORDER_STATUS.OPEN);
      createdOrder.status = ORDER_STATUS.OPEN;
      createdOrder.isResting = true;

      const settled = await executeOrderMatchAndSettle({
        session,
        incomingOrder: createdOrder,
        marketSnapshotSeq: instrument.seq || 0,
        fencingToken: marketState.fencingToken || 0,
      });

      const responsePayload = {
        simulated: true,
        order: settled.order.toJSON(),
        executions: settled.executions.map((ex) => ex.toJSON()),
        trades: settled.trades.map((tr) => tr.toJSON()),
      };

      if (effectiveIdemKey) {
        const expireAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await IdempotencyKey.create(
          [
            {
              userId: normalizedUserId,
              scope: 'CREATE_ORDER',
              key: effectiveIdemKey,
              requestHash,
              status: 'COMPLETED',
              statusCode: 201,
              responsePayload,
              expireAt,
            },
          ],
          { session },
        );
      }

      return {
        statusCode: 201,
        body: responsePayload,
        pendingEvents: settled.pendingEvents,
      };
    });
  } catch (err) {
    if (err?.code === 11000 && effectiveIdemKey) {
      const raced = await IdempotencyKey.findOne({
        userId: normalizedUserId,
        scope: 'CREATE_ORDER',
        key: effectiveIdemKey,
      }).lean();
      if (raced) {
        if (raced.requestHash !== requestHash) {
          throw new AppError(
            'Idempotency-Key was already used with a different order payload',
            409,
          );
        }
        return {
          statusCode: raced.statusCode,
          body: {
            ...raced.responsePayload,
            idempotentReplay: true,
          },
          pendingEvents: [],
        };
      }
    }
    throw err;
  }

  emitTradingEventsPostCommit(txResult.pendingEvents);
  return {
    statusCode: txResult.statusCode,
    body: txResult.body,
  };
}

export async function cancelUserOrder({ userId, orderId }) {
  const normalizedUserId = new mongoose.Types.ObjectId(userId);
  if (!mongoose.isValidObjectId(orderId)) {
    throw new AppError('Invalid orderId', 400);
  }

  const txResult = await runInFinancialTransaction(async (session) => {
    const order = await Order.findOne({
      _id: orderId,
      userId: normalizedUserId,
      orderSource: 'USER',
    }).session(session);

    if (!order) {
      throw new AppError('Order not found', 404);
    }

    if (isTerminalOrderStatus(order.status)) {
      throw new AppError(
        `Order cannot be cancelled because it is already ${order.status}`,
        409,
      );
    }

    assertValidOrderTransition(order.status, ORDER_STATUS.CANCELLED);

    const qtyToCancel = order.remainingQuantity;
    const cashToRelease = order.reservedCashMinor;
    const sharesToRelease = order.reservedQuantity;

    order.status = ORDER_STATUS.CANCELLED;
    order.isResting = false;
    order.cancelledQuantity += qtyToCancel;
    order.remainingQuantity = 0;
    order.reservedCashMinor = 0;
    order.reservedQuantity = 0;
    order.cancelReason = 'USER_CANCELLED';
    order.cancelledAt = new Date();
    await order.save({ session });

    if (order.side === 'BUY' && cashToRelease > 0) {
      await releaseCashReservation({
        accountId: order.accountId,
        amountMinor: cashToRelease,
        orderId: order._id,
        symbol: order.symbol,
        idempotencyKey: `USER_CANCEL_BUY:${String(order._id)}`,
        description: `User cancelled BUY order for ${order.symbol}`,
        session,
      });
    } else if (order.side === 'SELL' && sharesToRelease > 0) {
      await releaseHoldingsReservation({
        accountId: order.accountId,
        instrumentId: order.instrumentId,
        symbol: order.symbol,
        quantity: sharesToRelease,
        orderId: order._id,
        idempotencyKey: `USER_CANCEL_SELL:${String(order._id)}`,
        description: `User cancelled SELL order for ${order.symbol}`,
        session,
      });
    }

    const orderJson = order.toJSON();
    const uid = String(normalizedUserId);

    return {
      order: orderJson,
      pendingEvents: [
        {
          userId: uid,
          event: 'order:update',
          data: { simulated: true, order: orderJson, ts: new Date().toISOString() },
        },
        {
          userId: uid,
          event: 'account:update',
          data: { simulated: true, ts: new Date().toISOString() },
        },
        {
          userId: uid,
          event: 'portfolio:update',
          data: { simulated: true, ts: new Date().toISOString() },
        },
      ],
    };
  });

  emitTradingEventsPostCommit(txResult.pendingEvents);
  return {
    simulated: true,
    order: txResult.order,
  };
}

export async function listUserOrders({
  userId,
  status = null,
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
    orderSource: 'USER',
  };

  if (status) {
    filter.status = String(status).toUpperCase();
  }
  if (symbol) {
    filter.symbol = String(symbol).toUpperCase();
  }
  if (side) {
    filter.side = String(side).toUpperCase();
  }

  const [items, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1, sequence: -1 })
      .skip(skip)
      .limit(normalizedLimit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  return {
    items: items.map((o) => ({ ...o, simulated: true })),
    pagination: {
      page: normalizedPage,
      limit: normalizedLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / normalizedLimit)),
    },
    simulated: true,
  };
}

export async function getUserOrderById({ userId, orderId }) {
  if (!mongoose.isValidObjectId(orderId)) {
    throw new AppError('Invalid orderId', 400);
  }
  const order = await Order.findOne({
    _id: orderId,
    userId: new mongoose.Types.ObjectId(userId),
    orderSource: 'USER',
  }).lean();

  if (!order) {
    throw new AppError('Order not found', 404);
  }

  return {
    ...order,
    simulated: true,
  };
}
