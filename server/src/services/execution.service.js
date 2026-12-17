import crypto from 'node:crypto';
import Order from '../models/order.model.js';
import Execution from '../models/execution.model.js';
import Trade from '../models/trade.model.js';
import Instrument from '../models/instrument.model.js';
import MarketState from '../models/marketState.model.js';
import { AppError } from '../utils/appError.js';
import {
  assertValidOrderTransition,
  ORDER_STATUS,
} from '../utils/orderStateMachine.js';
import {
  calculateBuyReservationMinor,
  calculateFeeMinor,
  calculateGrossNotionalMinor,
  getFeeBps,
  MoneyDecimal,
} from '../utils/money.utils.js';
import {
  releaseCashReservation,
  releaseHoldingsReservation,
  runInFinancialTransaction,
  settleBuyExecution,
  settleSellExecution,
} from './account.service.js';
import { matchOrderAgainstBook } from '../engine/matchingEngine.js';

let postCommitTradingNotifier = null;

export function setTradingEventNotifier(notifierFn) {
  postCommitTradingNotifier =
    typeof notifierFn === 'function' ? notifierFn : null;
}

export function emitTradingEventsPostCommit(events = []) {
  if (!postCommitTradingNotifier || !events.length) {
    return;
  }
  queueMicrotask(() => {
    for (const event of events) {
      try {
        postCommitTradingNotifier?.(event);
      } catch {
        // Real-time event fan-out errors must never affect financial transactions
      }
    }
  });
}

function computeOrderWeightedAvgMinor(executedNotionalMinor, filledQuantity) {
  if (!filledQuantity || filledQuantity <= 0) {
    return 0;
  }
  return new MoneyDecimal(executedNotionalMinor)
    .div(filledQuantity)
    .toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_EVEN)
    .toNumber();
}

/**
 * Matches and settles `incomingOrder` inside an open MongoDB transaction session.
 * All multi-document writes (Order, Execution, Trade, VirtualAccount, Holding, LedgerEntry)
 * execute atomically inside `session`.
 */
export async function executeOrderMatchAndSettle({
  session,
  incomingOrder,
  marketSnapshotSeq = 0,
  fencingToken = 0,
}) {
  if (!session) {
    throw new AppError(
      'executeOrderMatchAndSettle requires an active MongoDB transaction session',
      500,
    );
  }

  const oppositeSide = incomingOrder.side === 'BUY' ? 'SELL' : 'BUY';
  const sortSpec =
    incomingOrder.side === 'BUY'
      ? { limitPriceMinor: 1, sequence: 1 }
      : { limitPriceMinor: -1, sequence: 1 };

  const restingOppositeOrders = await Order.find({
    instrumentId: incomingOrder.instrumentId,
    side: oppositeSide,
    isResting: true,
    status: { $in: [ORDER_STATUS.OPEN, ORDER_STATUS.PARTIALLY_FILLED] },
    remainingQuantity: { $gt: 0 },
  })
    .sort(sortSpec)
    .limit(100)
    .session(session);

  const matchResult = matchOrderAgainstBook({
    incomingOrder,
    restingOppositeOrders,
  });

  const feeBps = getFeeBps();
  const createdExecutions = [];
  const createdUserTrades = [];
  const pendingEvents = [];
  const affectedUserIds = new Set();

  if (incomingOrder.userId) {
    affectedUserIds.add(String(incomingOrder.userId));
  }

  for (const fill of matchResult.fills) {
    const makerOrder = await Order.findOne({
      _id: fill.makerOrderId,
      isResting: true,
      remainingQuantity: { $gte: fill.quantity },
    }).session(session);

    if (!makerOrder) {
      throw new AppError('Counterparty order state changed concurrently', 409);
    }

    const grossMinor = calculateGrossNotionalMinor(
      fill.executionPriceMinor,
      fill.quantity,
    );
    const rawFeeMinor = calculateFeeMinor(grossMinor, feeBps);

    const buyOrder = incomingOrder.side === 'BUY' ? incomingOrder : makerOrder;
    const sellOrder = incomingOrder.side === 'SELL' ? incomingOrder : makerOrder;

    // Guarantee BUY rounding on tiny partial fills never exceeds already-reserved cash
    const maxAffordableBuyFee = Math.max(0, buyOrder.reservedCashMinor - grossMinor);
    const buyerFeeMinor = Math.min(rawFeeMinor, maxAffordableBuyFee);
    const sellerFeeMinor = rawFeeMinor;

    const executionId = `EXE-${crypto.randomUUID()}`;
    const [executionDoc] = await Execution.create(
      [
        {
          executionId,
          buyOrderId: buyOrder._id,
          sellOrderId: sellOrder._id,
          instrumentId: incomingOrder.instrumentId,
          symbol: incomingOrder.symbol,
          quantity: fill.quantity,
          executionPriceMinor: fill.executionPriceMinor,
          buyerAccountId: buyOrder.accountId,
          sellerAccountId: sellOrder.accountId,
          makerOrderId: makerOrder._id,
          takerOrderId: incomingOrder._id,
          liquiditySource: fill.liquiditySource,
          marketSnapshotSeq,
          fencingToken,
          isSimulated: true,
        },
      ],
      { session },
    );

    createdExecutions.push(executionDoc);

    // Update buyOrder accounting before calling account settlement
    const buyerSpendMinor = grossMinor + buyerFeeMinor;
    buyOrder.reservedCashMinor -= buyerSpendMinor;
    buyOrder.executedNotionalMinor += grossMinor;
    buyOrder.totalFeesMinor += buyerFeeMinor;

    // Compute exact remaining reserved cash release for BUY maker if it is completely filled now
    let buyerReleaseUnusedMinor = 0;
    if (makerOrder._id.equals(buyOrder._id) && fill.makerNewRemainingQuantity === 0) {
      buyerReleaseUnusedMinor = buyOrder.reservedCashMinor;
      buyOrder.reservedCashMinor = 0;
    }

    await settleBuyExecution({
      accountId: buyOrder.accountId,
      userId: buyOrder.userId ?? null,
      instrumentId: incomingOrder.instrumentId,
      symbol: incomingOrder.symbol,
      quantity: fill.quantity,
      grossMinor,
      feeMinor: buyerFeeMinor,
      executionId,
      orderId: buyOrder._id,
      releaseUnusedMinor: buyerReleaseUnusedMinor,
      session,
    });

    sellOrder.reservedQuantity -= fill.quantity;
    sellOrder.executedNotionalMinor += grossMinor;
    sellOrder.totalFeesMinor += sellerFeeMinor;

    const sellSettleResult = await settleSellExecution({
      accountId: sellOrder.accountId,
      instrumentId: incomingOrder.instrumentId,
      symbol: incomingOrder.symbol,
      quantity: fill.quantity,
      grossMinor,
      feeMinor: sellerFeeMinor,
      executionId,
      orderId: sellOrder._id,
      session,
    });

    const tradeDocs = [
      {
        executionId,
        accountId: buyOrder.accountId,
        userId: buyOrder.userId ?? null,
        instrumentId: incomingOrder.instrumentId,
        symbol: incomingOrder.symbol,
        orderId: buyOrder._id,
        side: 'BUY',
        liquiditySource: fill.liquiditySource,
        quantity: fill.quantity,
        priceMinor: fill.executionPriceMinor,
        grossAmountMinor: grossMinor,
        feeMinor: buyerFeeMinor,
        netAmountMinor: -(grossMinor + buyerFeeMinor),
        realizedPnlMinor: 0,
        isSimulated: true,
      },
      {
        executionId,
        accountId: sellOrder.accountId,
        userId: sellOrder.userId ?? null,
        instrumentId: incomingOrder.instrumentId,
        symbol: incomingOrder.symbol,
        orderId: sellOrder._id,
        side: 'SELL',
        liquiditySource: fill.liquiditySource,
        quantity: fill.quantity,
        priceMinor: fill.executionPriceMinor,
        grossAmountMinor: grossMinor,
        feeMinor: sellerFeeMinor,
        netAmountMinor: sellSettleResult.netProceedsMinor,
        realizedPnlMinor: sellSettleResult.realizedPnlMinor,
        isSimulated: true,
      },
    ];

    const insertedTrades = await Trade.create(tradeDocs, {
      session,
      ordered: true,
    });
    for (const t of insertedTrades) {
      if (t.userId) {
        createdUserTrades.push(t);
        affectedUserIds.add(String(t.userId));
        pendingEvents.push({
          userId: String(t.userId),
          event: 'order:fill',
          data: {
            simulated: true,
            trade: t.toJSON(),
            executionId,
            symbol: incomingOrder.symbol,
            ts: new Date().toISOString(),
          },
        });
      }
    }

    assertValidOrderTransition(makerOrder.status, fill.makerNewStatus);
    makerOrder.filledQuantity = fill.makerNewFilledQuantity;
    makerOrder.remainingQuantity = fill.makerNewRemainingQuantity;
    makerOrder.status = fill.makerNewStatus;
    makerOrder.isResting = fill.makerIsResting;
    makerOrder.averageExecutionPriceMinor = computeOrderWeightedAvgMinor(
      makerOrder.executedNotionalMinor,
      makerOrder.filledQuantity,
    );
    if (fill.makerNewStatus === ORDER_STATUS.FILLED) {
      makerOrder.completedAt = new Date();
    }
    await makerOrder.save({ session });

    if (makerOrder.userId) {
      pendingEvents.push({
        userId: String(makerOrder.userId),
        event: 'order:update',
        data: {
          simulated: true,
          order: makerOrder.toJSON(),
          ts: new Date().toISOString(),
        },
      });
    }
  }

  // Finalize incomingOrder status & release excess reservations atomically
  if (incomingOrder.side === 'BUY') {
    if (!matchResult.incomingIsResting) {
      if (incomingOrder.reservedCashMinor > 0) {
        const unusedCash = incomingOrder.reservedCashMinor;
        incomingOrder.reservedCashMinor = 0;
        await releaseCashReservation({
          accountId: incomingOrder.accountId,
          amountMinor: unusedCash,
          orderId: incomingOrder._id,
          symbol: incomingOrder.symbol,
          idempotencyKey: `ORDER_BUY_RELEASE_FINAL:${String(incomingOrder._id)}:${incomingOrder.filledQuantity + matchResult.filledQuantityDelta}`,
          description: `Released unused cash for ${incomingOrder.symbol} BUY`,
          session,
        });
      }
    } else if (incomingOrder.limitPriceMinor) {
      // Price improvement release for resting LIMIT BUY that partially filled cheaper
      const requiredRemainingMinor = calculateBuyReservationMinor({
        limitPriceMinor: incomingOrder.limitPriceMinor,
        quantity: matchResult.incomingRemainingQuantityAfter,
        feeBps,
      });
      if (incomingOrder.reservedCashMinor > requiredRemainingMinor) {
        const excessCash = incomingOrder.reservedCashMinor - requiredRemainingMinor;
        incomingOrder.reservedCashMinor = requiredRemainingMinor;
        await releaseCashReservation({
          accountId: incomingOrder.accountId,
          amountMinor: excessCash,
          orderId: incomingOrder._id,
          symbol: incomingOrder.symbol,
          idempotencyKey: `ORDER_BUY_RELEASE_PARTIAL:${String(incomingOrder._id)}:${matchResult.incomingFilledQuantityAfter}`,
          description: `Released price-improvement cash for ${incomingOrder.symbol} BUY`,
          session,
        });
      }
    }
  } else if (!matchResult.incomingIsResting && incomingOrder.reservedQuantity > 0) {
    const unusedShares = incomingOrder.reservedQuantity;
    incomingOrder.reservedQuantity = 0;
    await releaseHoldingsReservation({
      accountId: incomingOrder.accountId,
      instrumentId: incomingOrder.instrumentId,
      symbol: incomingOrder.symbol,
      quantity: unusedShares,
      orderId: incomingOrder._id,
      idempotencyKey: `ORDER_SELL_RELEASE_FINAL:${String(incomingOrder._id)}:${matchResult.incomingFilledQuantityAfter}`,
      description: `Released unfilled shares for ${incomingOrder.symbol} SELL`,
      session,
    });
  }

  if (
    incomingOrder.status !== matchResult.incomingFinalStatus ||
    matchResult.incomingFinalStatus !== ORDER_STATUS.OPEN
  ) {
    assertValidOrderTransition(
      incomingOrder.status,
      matchResult.incomingFinalStatus,
    );
  }
  incomingOrder.filledQuantity = matchResult.incomingFilledQuantityAfter;
  incomingOrder.remainingQuantity = matchResult.incomingRemainingQuantityAfter;
  incomingOrder.cancelledQuantity = matchResult.incomingCancelledQuantityAfter;
  incomingOrder.status = matchResult.incomingFinalStatus;
  incomingOrder.isResting = matchResult.incomingIsResting;
  incomingOrder.cancelReason = matchResult.cancelReason;
  incomingOrder.averageExecutionPriceMinor = computeOrderWeightedAvgMinor(
    incomingOrder.executedNotionalMinor,
    incomingOrder.filledQuantity,
  );
  if (matchResult.incomingFinalStatus === ORDER_STATUS.FILLED) {
    incomingOrder.completedAt = new Date();
  } else if (matchResult.incomingFinalStatus === ORDER_STATUS.CANCELLED) {
    incomingOrder.cancelledAt = new Date();
  }

  await incomingOrder.save({ session });

  if (incomingOrder.userId) {
    pendingEvents.push({
      userId: String(incomingOrder.userId),
      event: 'order:update',
      data: {
        simulated: true,
        order: incomingOrder.toJSON(),
        ts: new Date().toISOString(),
      },
    });
  }

  for (const uid of affectedUserIds) {
    pendingEvents.push({
      userId: uid,
      event: 'account:update',
      data: { simulated: true, ts: new Date().toISOString() },
    });
    pendingEvents.push({
      userId: uid,
      event: 'portfolio:update',
      data: { simulated: true, ts: new Date().toISOString() },
    });
  }

  return {
    order: incomingOrder,
    executions: createdExecutions,
    trades: createdUserTrades,
    pendingEvents,
  };
}

/**
 * Post-commit / post-recovery sweep of resting LIMIT orders whose prices now cross
 * after simulated liquidity replenishment or recovery. Never runs outside a transaction.
 */
export async function sweepRestingLimitOrders({
  symbols = [],
  fencingToken = 0,
  maxOrders = 25,
} = {}) {
  const eventsToEmit = [];

  try {
    await runInFinancialTransaction(async (session) => {
      const marketState = await MarketState.findOne({ key: 'global' }).session(session);
      if (!marketState || marketState.status !== 'OPEN') {
        return;
      }

      const instFilter = symbols.length
        ? {
            symbol: { $in: symbols.map((s) => String(s).toUpperCase()) },
            tradingStatus: 'ACTIVE',
          }
        : { tradingStatus: 'ACTIVE' };
      const instruments = await Instrument.find(instFilter).session(session);

      let processed = 0;
      for (const inst of instruments) {
        if (processed >= maxOrders) {
          break;
        }

        // Check whether top resting USER limit orders might cross resting opposite book
        const bestBid = await Order.findOne({
          instrumentId: inst._id,
          side: 'BUY',
          type: 'LIMIT',
          isResting: true,
          status: { $in: [ORDER_STATUS.OPEN, ORDER_STATUS.PARTIALLY_FILLED] },
          remainingQuantity: { $gt: 0 },
        })
          .sort({ limitPriceMinor: -1, sequence: 1 })
          .session(session);

        const bestAsk = await Order.findOne({
          instrumentId: inst._id,
          side: 'SELL',
          type: 'LIMIT',
          isResting: true,
          status: { $in: [ORDER_STATUS.OPEN, ORDER_STATUS.PARTIALLY_FILLED] },
          remainingQuantity: { $gt: 0 },
        })
          .sort({ limitPriceMinor: 1, sequence: 1 })
          .session(session);

        if (!bestBid || !bestAsk || bestBid.limitPriceMinor < bestAsk.limitPriceMinor) {
          continue;
        }

        // Deterministic aggressive side: newest sequence crosses into older resting maker
        const incomingOrder =
          bestBid.sequence >= bestAsk.sequence ? bestBid : bestAsk;

        const matchOutcome = await executeOrderMatchAndSettle({
          session,
          incomingOrder,
          marketSnapshotSeq: inst.seq || 0,
          fencingToken,
        });

        eventsToEmit.push(...matchOutcome.pendingEvents);
        processed += 1;
      }
    });

    emitTradingEventsPostCommit(eventsToEmit);
  } catch {
    // Non-fatal: next committed checkpoint or user order will retry any uncrossed resting limits
  }
}
