import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertTickAligned,
  calculateBuyReservationMinor,
  calculateFeeMinor,
  calculateGrossNotionalMinor,
  calculateMarketBuySlippageCapMinor,
  calculateProRataSoldCostBasisMinor,
  calculateWeightedAverageCostMinor,
  minorToDecimalString,
  rupeesToMinor,
  snapPriceToTickMinor,
} from '../src/utils/money.utils.js';
import {
  assertValidOrderTransition,
  isTerminalOrderStatus,
  ORDER_STATUS,
} from '../src/utils/orderStateMachine.js';
import { matchOrderAgainstBook } from '../src/engine/matchingEngine.js';

describe('TradeX Phase 2E — Pure Money Math, Order FSM & Matching Engine', () => {
  it('computes decimal.js minor units with ROUND_HALF_EVEN and tick alignment cleanly', () => {
    assert.equal(rupeesToMinor('125.45'), 12545);
    assert.equal(rupeesToMinor(100.1), 10010);
    assert.equal(minorToDecimalString(12545), '125.45');

    // Half-even tie breaking on fee (0.10% = 10 bps): 2505 * 10 / 10000 = 2.505 -> 3; 2500 * 10 / 10000 = 2.5 -> 2 (even!)
    assert.equal(calculateFeeMinor(2500, 10), 2);
    assert.equal(calculateFeeMinor(3500, 10), 4);
    assert.equal(calculateFeeMinor(100_000, 10), 100);

    assert.equal(calculateGrossNotionalMinor(25000, 4), 100_000);
    assert.equal(
      calculateBuyReservationMinor({ limitPriceMinor: 25000, quantity: 4, feeBps: 10 }),
      100_100,
    );

    const cap = calculateMarketBuySlippageCapMinor({
      referencePriceMinor: 10_000,
      tickSizeMinor: 5,
      slippageBps: 200,
    });
    assert.equal(cap, 10_200);
    assert.equal(cap % 5, 0);

    assert.equal(snapPriceToTickMinor(10_003, 5, 'nearest'), 10_005);
    assert.equal(snapPriceToTickMinor(10_003, 5, 'floor'), 10_000);
    assert.equal(snapPriceToTickMinor(10_001, 5, 'ceil'), 10_005);

    assert.equal(assertTickAligned(10_005, 5), 10_005);
    assert.throws(() => assertTickAligned(10_003, 5), /tick size/);

    assert.equal(calculateWeightedAverageCostMinor(100_334, 3), 33_445);
    assert.equal(calculateWeightedAverageCostMinor(0, 0), 0);
    assert.equal(
      calculateProRataSoldCostBasisMinor({
        totalCostBasisMinor: 100_000,
        totalQuantity: 10,
        soldQuantity: 4,
      }),
      40_000,
    );
    assert.equal(
      calculateProRataSoldCostBasisMinor({
        totalCostBasisMinor: 100_000,
        totalQuantity: 10,
        soldQuantity: 10,
      }),
      100_000,
    );
  });

  it('enforces strict order state transitions and terminal immutability', () => {
    assertValidOrderTransition(ORDER_STATUS.PENDING, ORDER_STATUS.OPEN);
    assertValidOrderTransition(ORDER_STATUS.OPEN, ORDER_STATUS.PARTIALLY_FILLED);
    assertValidOrderTransition(ORDER_STATUS.PARTIALLY_FILLED, ORDER_STATUS.FILLED);
    assertValidOrderTransition(ORDER_STATUS.PARTIALLY_FILLED, ORDER_STATUS.CANCELLED);

    assert.equal(isTerminalOrderStatus(ORDER_STATUS.FILLED), true);
    assert.equal(isTerminalOrderStatus(ORDER_STATUS.CANCELLED), true);
    assert.equal(isTerminalOrderStatus(ORDER_STATUS.REJECTED), true);
    assert.equal(isTerminalOrderStatus(ORDER_STATUS.OPEN), false);

    assert.throws(
      () => assertValidOrderTransition(ORDER_STATUS.FILLED, ORDER_STATUS.CANCELLED),
      /Illegal order status transition/,
    );
    assert.throws(
      () => assertValidOrderTransition(ORDER_STATUS.CANCELLED, ORDER_STATUS.OPEN),
      /Illegal order status transition/,
    );
    assert.throws(
      () => assertValidOrderTransition(ORDER_STATUS.PENDING, ORDER_STATUS.FILLED),
      /Illegal order status transition/,
    );
  });

  it('matches limit orders via FIFO price-time priority at maker execution price', () => {
    const incomingBuy = {
      _id: 'buy-1',
      accountId: 'acc-taker',
      userId: 'user-taker',
      side: 'BUY',
      type: 'LIMIT',
      timeInForce: 'GTC',
      quantity: 12,
      filledQuantity: 0,
      remainingQuantity: 12,
      cancelledQuantity: 0,
      limitPriceMinor: 10_200,
      isResting: true,
    };

    const bookAsks = [
      {
        _id: 'ask-late-cheap',
        accountId: 'acc-m2',
        userId: 'user-m2',
        orderSource: 'USER',
        side: 'SELL',
        limitPriceMinor: 10_100,
        sequence: 20,
        remainingQuantity: 5,
        filledQuantity: 0,
        isResting: true,
      },
      {
        _id: 'ask-early-cheap',
        accountId: 'acc-m1',
        userId: 'user-m1',
        orderSource: 'SIM_LIQUIDITY',
        side: 'SELL',
        limitPriceMinor: 10_100,
        sequence: 10,
        remainingQuantity: 4,
        filledQuantity: 0,
        isResting: true,
      },
      {
        _id: 'ask-higher',
        accountId: 'acc-m3',
        userId: 'user-m3',
        orderSource: 'USER',
        side: 'SELL',
        limitPriceMinor: 10_150,
        sequence: 5,
        remainingQuantity: 10,
        filledQuantity: 0,
        isResting: true,
      },
      {
        _id: 'ask-above-limit',
        accountId: 'acc-m4',
        userId: 'user-m4',
        orderSource: 'USER',
        side: 'SELL',
        limitPriceMinor: 10_300,
        sequence: 1,
        remainingQuantity: 10,
        filledQuantity: 0,
        isResting: true,
      },
    ];

    const result = matchOrderAgainstBook({
      incomingOrder: incomingBuy,
      restingOppositeOrders: bookAsks,
    });

    assert.equal(result.fills.length, 3);
    assert.equal(result.fills[0].makerOrderId, 'ask-early-cheap');
    assert.equal(result.fills[0].quantity, 4);
    assert.equal(result.fills[0].executionPriceMinor, 10_100);
    assert.equal(result.fills[0].liquiditySource, 'SIM_LIQUIDITY');

    assert.equal(result.fills[1].makerOrderId, 'ask-late-cheap');
    assert.equal(result.fills[1].quantity, 5);
    assert.equal(result.fills[1].executionPriceMinor, 10_100);
    assert.equal(result.fills[1].liquiditySource, 'USER_BOOK');

    assert.equal(result.fills[2].makerOrderId, 'ask-higher');
    assert.equal(result.fills[2].quantity, 3);
    assert.equal(result.fills[2].executionPriceMinor, 10_150);
    assert.equal(result.fills[2].makerNewStatus, ORDER_STATUS.PARTIALLY_FILLED);
    assert.equal(result.fills[2].makerNewRemainingQuantity, 7);

    assert.equal(result.incomingFinalStatus, ORDER_STATUS.FILLED);
    assert.equal(result.incomingFilledQuantityAfter, 12);
    assert.equal(result.incomingRemainingQuantityAfter, 0);
    assert.equal(result.incomingIsResting, false);
  });

  it('enforces IOC cancellation semantics and self-trade prevention accurately', () => {
    // 1. IOC partially fills and cancels remainder -> CANCELLED preserving filledQuantity + cancelledQuantity
    const incomingMarketBuy = {
      _id: 'mkt-1',
      accountId: 'acc-user',
      userId: 'user-1',
      side: 'BUY',
      type: 'MARKET',
      timeInForce: 'IOC',
      quantity: 10,
      filledQuantity: 0,
      remainingQuantity: 10,
      cancelledQuantity: 0,
      slippageCapPriceMinor: 10_500,
      isResting: true,
    };

    const resultPartial = matchOrderAgainstBook({
      incomingOrder: incomingMarketBuy,
      restingOppositeOrders: [
        {
          _id: 'own-sell',
          accountId: 'acc-user',
          userId: 'user-1',
          orderSource: 'USER',
          side: 'SELL',
          limitPriceMinor: 10_000,
          sequence: 1,
          remainingQuantity: 50,
          filledQuantity: 0,
          isResting: true,
        },
        {
          _id: 'other-sell',
          accountId: 'acc-other',
          userId: 'user-2',
          orderSource: 'USER',
          side: 'SELL',
          limitPriceMinor: 10_100,
          sequence: 2,
          remainingQuantity: 4,
          filledQuantity: 0,
          isResting: true,
        },
      ],
    });

    assert.equal(resultPartial.skippedSelfTrades, 1);
    assert.equal(resultPartial.fills.length, 1);
    assert.equal(resultPartial.incomingFinalStatus, ORDER_STATUS.CANCELLED);
    assert.equal(resultPartial.incomingFilledQuantityAfter, 4);
    assert.equal(resultPartial.incomingCancelledQuantityAfter, 6);
    assert.equal(resultPartial.incomingRemainingQuantityAfter, 0);
    assert.equal(resultPartial.incomingIsResting, false);
    assert.equal(resultPartial.cancelReason, 'IOC_PARTIAL_REMAINDER_CANCELLED');

    // 2. Zero available opposite liquidity cancels IOC immediately
    const resultZero = matchOrderAgainstBook({
      incomingOrder: incomingMarketBuy,
      restingOppositeOrders: [],
    });
    assert.equal(resultZero.incomingFinalStatus, ORDER_STATUS.CANCELLED);
    assert.equal(resultZero.incomingFilledQuantityAfter, 0);
    assert.equal(resultZero.incomingCancelledQuantityAfter, 10);
    assert.equal(resultZero.cancelReason, 'INSUFFICIENT_LIQUIDITY');
  });
});
