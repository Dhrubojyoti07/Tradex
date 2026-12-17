import { ORDER_STATUS } from '../utils/orderStateMachine.js';
import { AppError } from '../utils/appError.js';

export function sortCounterpartiesForSide(incomingSide, orders = []) {
  const copy = [...orders];
  copy.sort((a, b) => {
    if (incomingSide === 'BUY') {
      // Lowest ask price first, FIFO tie-break
      const priceDiff = a.limitPriceMinor - b.limitPriceMinor;
      if (priceDiff !== 0) {
        return priceDiff;
      }
      return a.sequence - b.sequence;
    }
    // SELL incoming -> Highest bid price first, FIFO tie-break
    const priceDiff = b.limitPriceMinor - a.limitPriceMinor;
    if (priceDiff !== 0) {
      return priceDiff;
    }
    return a.sequence - b.sequence;
  });
  return copy;
}

export function isSameAccountOrUser(orderA, orderB) {
  if (String(orderA.accountId) === String(orderB.accountId)) {
    return true;
  }
  if (orderA.userId && orderB.userId && String(orderA.userId) === String(orderB.userId)) {
    return true;
  }
  return false;
}

export function doesOrderCross(incomingOrder, makerOrder) {
  if (!makerOrder?.isResting || makerOrder.remainingQuantity <= 0) {
    return false;
  }
  if (makerOrder.side === incomingOrder.side) {
    return false;
  }
  if (
    makerOrder.limitPriceMinor === null ||
    makerOrder.limitPriceMinor === undefined
  ) {
    return false;
  }

  if (incomingOrder.type === 'MARKET') {
    if (
      incomingOrder.side === 'BUY' &&
      incomingOrder.slippageCapPriceMinor !== null &&
      incomingOrder.slippageCapPriceMinor !== undefined
    ) {
      return makerOrder.limitPriceMinor <= incomingOrder.slippageCapPriceMinor;
    }
    return true;
  }

  if (incomingOrder.type === 'LIMIT') {
    if (incomingOrder.side === 'BUY') {
      return makerOrder.limitPriceMinor <= incomingOrder.limitPriceMinor;
    }
    return makerOrder.limitPriceMinor >= incomingOrder.limitPriceMinor;
  }

  throw new AppError(`Unsupported order type: ${incomingOrder.type}`, 400);
}

/**
 * Pure FIFO price-time matching function.
 * Execution price is ALWAYS the resting maker's limitPriceMinor.
 * Strict self-trade prevention skips counterparty orders from the same account/user.
 * For IOC / MARKET orders, any unfilled remainder transitions to CANCELLED while
 * preserving filledQuantity and cancelledQuantity independently.
 */
export function matchOrderAgainstBook({
  incomingOrder,
  restingOppositeOrders = [],
  selfTradePolicy = 'SKIP',
}) {
  if (!incomingOrder || !Number.isSafeInteger(incomingOrder.remainingQuantity)) {
    throw new AppError('Valid incoming order is required for matching', 400);
  }
  if (incomingOrder.remainingQuantity <= 0) {
    throw new AppError('Incoming order has no remaining quantity to match', 400);
  }

  const sortedBook = sortCounterpartiesForSide(
    incomingOrder.side,
    restingOppositeOrders,
  );

  let incomingRemaining = incomingOrder.remainingQuantity;
  let totalFilledNow = 0;
  const fills = [];
  let skippedSelfTrades = 0;

  for (const maker of sortedBook) {
    if (incomingRemaining <= 0) {
      break;
    }

    if (!doesOrderCross(incomingOrder, maker)) {
      continue;
    }

    if (isSameAccountOrUser(incomingOrder, maker)) {
      skippedSelfTrades += 1;
      if (selfTradePolicy === 'REJECT') {
        throw new AppError('Self-trade prevented against resting order', 409);
      }
      continue;
    }

    const fillQty = Math.min(incomingRemaining, maker.remainingQuantity);
    if (fillQty <= 0) {
      continue;
    }

    const executionPriceMinor = maker.limitPriceMinor;
    const makerRemainingAfter = maker.remainingQuantity - fillQty;
    const makerNewStatus =
      makerRemainingAfter === 0
        ? ORDER_STATUS.FILLED
        : ORDER_STATUS.PARTIALLY_FILLED;

    fills.push({
      makerOrderId: maker._id,
      makerAccountId: maker.accountId,
      makerUserId: maker.userId ?? null,
      makerOrderSource: maker.orderSource || 'USER',
      liquiditySource:
        maker.orderSource === 'SIM_LIQUIDITY' ? 'SIM_LIQUIDITY' : 'USER_BOOK',
      quantity: fillQty,
      executionPriceMinor,
      makerSequence: maker.sequence,
      makerNewFilledQuantity: (maker.filledQuantity || 0) + fillQty,
      makerNewRemainingQuantity: makerRemainingAfter,
      makerNewStatus,
      makerIsResting: makerRemainingAfter > 0,
    });

    incomingRemaining -= fillQty;
    totalFilledNow += fillQty;
  }

  const totalOrderFilledAfter =
    (incomingOrder.filledQuantity || 0) + totalFilledNow;
  const isIoc =
    incomingOrder.type === 'MARKET' || incomingOrder.timeInForce === 'IOC';

  let incomingFinalStatus;
  let incomingRemainingAfter = incomingRemaining;
  let incomingCancelledQtyAfter = incomingOrder.cancelledQuantity || 0;
  let incomingIsResting = false;
  let cancelReason = incomingOrder.cancelReason || null;

  if (incomingRemaining === 0) {
    incomingFinalStatus = ORDER_STATUS.FILLED;
    incomingIsResting = false;
  } else if (isIoc) {
    // IOC orders NEVER remain OPEN or PARTIALLY_FILLED; remainder is always CANCELLED
    incomingFinalStatus = ORDER_STATUS.CANCELLED;
    incomingCancelledQtyAfter += incomingRemaining;
    incomingRemainingAfter = 0;
    incomingIsResting = false;
    cancelReason =
      totalOrderFilledAfter > 0
        ? 'IOC_PARTIAL_REMAINDER_CANCELLED'
        : skippedSelfTrades > 0
          ? 'SELF_TRADE_PREVENTED_NO_LIQUIDITY'
          : 'INSUFFICIENT_LIQUIDITY';
  } else {
    incomingFinalStatus =
      totalOrderFilledAfter > 0
        ? ORDER_STATUS.PARTIALLY_FILLED
        : ORDER_STATUS.OPEN;
    incomingIsResting = true;
  }

  return {
    fills,
    filledQuantityDelta: totalFilledNow,
    incomingFilledQuantityAfter: totalOrderFilledAfter,
    incomingRemainingQuantityAfter: incomingRemainingAfter,
    incomingCancelledQuantityAfter: incomingCancelledQtyAfter,
    incomingFinalStatus,
    incomingIsResting,
    cancelReason,
    skippedSelfTrades,
  };
}
