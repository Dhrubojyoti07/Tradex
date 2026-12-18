import Order from '../models/order.model.js';
import Holding from '../models/holding.model.js';
import OrderBookSequence from '../models/orderBookSequence.model.js';
import SimulatedLiquidity from '../models/simulatedLiquidity.model.js';
import { AppError } from '../utils/appError.js';
import {
  assertValidOrderTransition,
  ORDER_STATUS,
} from '../utils/orderStateMachine.js';
import {
  calculateBuyReservationMinor,
  calculateGrossNotionalMinor,
  calculateFeeMinor,
  getFeeBps,
  snapPriceToTickMinor,
} from '../utils/money.utils.js';
import {
  ensureSystemLiquidityAccount,
  seedSystemInstrumentInventory,
  reserveCashForOrder,
  releaseCashReservation,
  reserveHoldingsForOrder,
  releaseHoldingsReservation,
} from './account.service.js';

export const LIQUIDITY_POLICY_DEFAULTS = Object.freeze({
  initialInstrumentInventory: 800,
  maxGeneratedOrderQty: 100,
  maxOutstandingBidQty: 400,
  maxOutstandingAskQty: 400,
  maxReplenishPerCycle: 150,
  maxCashExposureMinor: 250_000_000, // ₹2,500,000 cap per instrument
  maxInventoryExposure: 600,
  spreadTicks: 1,
  maxDeviationBps: 150, // 1.50% band before stale SIM_LIQUIDITY quotes reprice
  minReplenishIntervalMs: 0,
});

export async function allocateOrderBookSequences({
  session,
  instrumentId,
  symbol,
  count = 1,
  fencingToken = 0,
}) {
  if (!session) {
    throw new AppError('allocateOrderBookSequences requires a transaction session', 500);
  }
  if (!Number.isSafeInteger(count) || count <= 0) {
    throw new AppError('Sequence allocation count must be positive integer', 400);
  }

  const normalizedSymbol = String(symbol).toUpperCase();
  const updated = await OrderBookSequence.findOneAndUpdate(
    { instrumentId },
    {
      $inc: { nextSequence: count, version: 1 },
      $set: {
        symbol: normalizedSymbol,
        lastFencingToken: fencingToken,
      },
    },
    {
      returnDocument: 'after',
      upsert: true,
      setDefaultsOnInsert: true,
      session,
    },
  );

  // `nextSequence` after $inc is (startSeq + count). Since default is 1 on insert:
  // If inserted cleanly, default nextSequence=1 + $inc count => updated.nextSequence = 1 + count, so start = 1.
  const endExclusive = updated.nextSequence;
  const start = endExclusive - count;
  const sequences = [];
  for (let i = 0; i < count; i += 1) {
    sequences.push(start + i);
  }
  return sequences;
}

export async function ensureSimulatedLiquidityInitialized({
  session,
  instruments = [],
}) {
  if (!session) {
    throw new AppError(
      'ensureSimulatedLiquidityInitialized requires a transaction session',
      500,
    );
  }

  const { account: systemAccount } = await ensureSystemLiquidityAccount({ session });
  const validInstruments = instruments.filter((inst) => Boolean(inst?._id));
  if (!validInstruments.length) {
    return systemAccount;
  }

  const instIds = validInstruments.map((inst) => inst._id);
  const existingHoldings = await Holding.find({
    accountId: systemAccount._id,
    instrumentId: { $in: instIds },
  }).session(session);
  const existingConfigs = await SimulatedLiquidity.find({
    instrumentId: { $in: instIds },
  }).session(session);
  const existingSeqs = await OrderBookSequence.find({
    instrumentId: { $in: instIds },
  }).session(session);

  const holdingSet = new Set(existingHoldings.map((doc) => String(doc.instrumentId)));
  const configSet = new Set(existingConfigs.map((doc) => String(doc.instrumentId)));
  const seqSet = new Set(existingSeqs.map((doc) => String(doc.instrumentId)));

  const missingConfigs = [];
  const missingSeqs = [];

  for (const instrument of validInstruments) {
    const instKey = String(instrument._id);

    if (!holdingSet.has(instKey)) {
      await seedSystemInstrumentInventory({
        session,
        systemAccountId: systemAccount._id,
        instrument,
        quantity: LIQUIDITY_POLICY_DEFAULTS.initialInstrumentInventory,
        unitPriceMinor: instrument.initialPriceMinor || instrument.currentPriceMinor,
      });
    }

    if (!configSet.has(instKey)) {
      missingConfigs.push({
        instrumentId: instrument._id,
        symbol: instrument.symbol,
        systemAccountId: systemAccount._id,
        maxGeneratedOrderQty: LIQUIDITY_POLICY_DEFAULTS.maxGeneratedOrderQty,
        maxOutstandingBidQty: LIQUIDITY_POLICY_DEFAULTS.maxOutstandingBidQty,
        maxOutstandingAskQty: LIQUIDITY_POLICY_DEFAULTS.maxOutstandingAskQty,
        maxReplenishPerCycle: LIQUIDITY_POLICY_DEFAULTS.maxReplenishPerCycle,
        maxCashExposureMinor: LIQUIDITY_POLICY_DEFAULTS.maxCashExposureMinor,
        maxInventoryExposure: LIQUIDITY_POLICY_DEFAULTS.maxInventoryExposure,
        spreadTicks: LIQUIDITY_POLICY_DEFAULTS.spreadTicks,
        maxDeviationBps: LIQUIDITY_POLICY_DEFAULTS.maxDeviationBps,
        minReplenishIntervalMs: LIQUIDITY_POLICY_DEFAULTS.minReplenishIntervalMs,
        lastQuoteSeq: 0,
        lastCheckpointId: 0,
        lastFencingToken: 0,
        lastReplenishId: null,
        lastReplenishedAt: null,
        replenishmentCount: 0,
        replenishmentHistory: [],
        isSimulated: true,
      });
    }

    if (!seqSet.has(instKey)) {
      missingSeqs.push({
        instrumentId: instrument._id,
        symbol: instrument.symbol,
        nextSequence: 1,
        lastFencingToken: 0,
        version: 0,
      });
    }
  }

  if (missingConfigs.length > 0) {
    await SimulatedLiquidity.insertMany(missingConfigs, { session });
  }
  if (missingSeqs.length > 0) {
    await OrderBookSequence.insertMany(missingSeqs, { session });
  }

  return systemAccount;
}

function isQuoteOutsideBand(orderPriceMinor, midPriceMinor, maxDeviationBps) {
  const diff = Math.abs(orderPriceMinor - midPriceMinor);
  return diff * 10_000 > midPriceMinor * maxDeviationBps;
}

/**
 * Runs inside MarketSimulationManager's fenced checkpoint transaction.
 * Rejects stale fences, preserves idempotency via replenishId, cancels stale out-of-band
 * SIM_LIQUIDITY orders, and generates finite, account-backed SIM_LIQUIDITY bids & asks.
 */
export async function replenishLiquidityInCheckpoint({
  session,
  fencingToken,
  checkpointId,
  instruments = [],
  now = new Date(),
  StaleFenceErrorClass = null,
}) {
  if (!session) {
    throw new AppError(
      'replenishLiquidityInCheckpoint requires an active MongoDB transaction session',
      500,
    );
  }
  if (!instruments.length) {
    return { replenishedSymbols: 0 };
  }

  const systemAccountResult = await ensureSystemLiquidityAccount({ session });
  let systemAccount = systemAccountResult.account;
  if (systemAccount.status !== 'ACTIVE') {
    return { replenishedSymbols: 0, skippedReason: 'SYSTEM_ACCOUNT_SUSPENDED' };
  }

  const feeBps = getFeeBps();
  let replenishedSymbols = 0;

  const activeInstIds = instruments
    .filter((i) => i?._id && i.tradingStatus !== 'HALTED')
    .map((i) => i._id);

  if (!activeInstIds.length) {
    return { replenishedSymbols: 0 };
  }

  // Batch-read SimulatedLiquidity configs, system Holdings, and open SIM_LIQUIDITY Orders
  // sequentially on this transaction session to minimize network round-trips under Atlas latency.
  const allLiqs = await SimulatedLiquidity.find({
    instrumentId: { $in: activeInstIds },
  }).session(session);
  const liqByInstId = new Map(allLiqs.map((doc) => [String(doc.instrumentId), doc]));

  const allHoldings = await Holding.find({
    accountId: systemAccount._id,
    instrumentId: { $in: activeInstIds },
  }).session(session);
  const holdingByInstId = new Map(allHoldings.map((doc) => [String(doc.instrumentId), doc]));

  const allRestingOrders = await Order.find({
    accountId: systemAccount._id,
    instrumentId: { $in: activeInstIds },
    orderSource: 'SIM_LIQUIDITY',
    isResting: true,
    status: { $in: [ORDER_STATUS.OPEN, ORDER_STATUS.PARTIALLY_FILLED] },
  }).session(session);
  const restingByInstId = new Map();
  for (const ord of allRestingOrders) {
    const key = String(ord.instrumentId);
    let bucket = restingByInstId.get(key);
    if (!bucket) {
      bucket = [];
      restingByInstId.set(key, bucket);
    }
    bucket.push(ord);
  }

  for (const inst of instruments) {
    if (!inst?._id || inst.tradingStatus === 'HALTED') {
      continue;
    }

    const tickSizeMinor = inst.tickSizeMinor || 5;
    const midPriceMinor = inst.currentPriceMinor;
    if (!Number.isSafeInteger(midPriceMinor) || midPriceMinor <= 0) {
      continue;
    }

    const instKey = String(inst._id);
    let systemHolding = holdingByInstId.get(instKey) || null;
    if (!systemHolding) {
      systemHolding = await seedSystemInstrumentInventory({
        session,
        systemAccountId: systemAccount._id,
        instrument: inst,
        quantity: LIQUIDITY_POLICY_DEFAULTS.initialInstrumentInventory,
        unitPriceMinor: inst.initialPriceMinor || midPriceMinor,
      });
      holdingByInstId.set(instKey, systemHolding);
    }

    let liq = liqByInstId.get(instKey) || null;
    if (!liq) {
      const [created] = await SimulatedLiquidity.create(
        [
          {
            instrumentId: inst._id,
            symbol: inst.symbol,
            systemAccountId: systemAccount._id,
            maxGeneratedOrderQty: LIQUIDITY_POLICY_DEFAULTS.maxGeneratedOrderQty,
            maxOutstandingBidQty: LIQUIDITY_POLICY_DEFAULTS.maxOutstandingBidQty,
            maxOutstandingAskQty: LIQUIDITY_POLICY_DEFAULTS.maxOutstandingAskQty,
            maxReplenishPerCycle: LIQUIDITY_POLICY_DEFAULTS.maxReplenishPerCycle,
            maxCashExposureMinor: LIQUIDITY_POLICY_DEFAULTS.maxCashExposureMinor,
            maxInventoryExposure: LIQUIDITY_POLICY_DEFAULTS.maxInventoryExposure,
            spreadTicks: LIQUIDITY_POLICY_DEFAULTS.spreadTicks,
            maxDeviationBps: LIQUIDITY_POLICY_DEFAULTS.maxDeviationBps,
            minReplenishIntervalMs: LIQUIDITY_POLICY_DEFAULTS.minReplenishIntervalMs,
            lastQuoteSeq: 0,
            lastCheckpointId: 0,
            lastFencingToken: 0,
            replenishmentCount: 0,
            replenishmentHistory: [],
            isSimulated: true,
          },
        ],
        { session },
      );
      liq = created;
      liqByInstId.set(instKey, liq);
    }

    if (liq.lastFencingToken > fencingToken) {
      if (StaleFenceErrorClass) {
        throw new StaleFenceErrorClass(
          `Stale fencing token ${fencingToken} for liquidity (${inst.symbol}, active=${liq.lastFencingToken})`,
        );
      }
      throw new AppError('Stale leader fencing token during liquidity replenishment', 409);
    }

    const replenishId = `${fencingToken}:${checkpointId}:${inst.symbol}:replenish`;
    if (liq.lastReplenishId === replenishId) {
      continue;
    }

    if (
      liq.minReplenishIntervalMs > 0 &&
      liq.lastReplenishedAt &&
      now.getTime() - liq.lastReplenishedAt.getTime() < liq.minReplenishIntervalMs
    ) {
      continue;
    }

    const spreadMinor = Math.max(tickSizeMinor, (liq.spreadTicks || 1) * tickSizeMinor);
    const targetBidPriceMinor = snapPriceToTickMinor(
      Math.max(tickSizeMinor, midPriceMinor - spreadMinor),
      tickSizeMinor,
      'floor',
    );
    const targetAskPriceMinor = snapPriceToTickMinor(
      midPriceMinor + spreadMinor,
      tickSizeMinor,
      'ceil',
    );

    const restingOrders = restingByInstId.get(instKey) || [];

    let openBidQty = 0;
    let openAskQty = 0;
    let openBidCashExposureMinor = 0;
    let cancelledStaleOrders = 0;

    for (const order of restingOrders) {
      const outsideBand = isQuoteOutsideBand(
        order.limitPriceMinor,
        midPriceMinor,
        liq.maxDeviationBps,
      );
      const invertedAgainstTarget =
        (order.side === 'BUY' && order.limitPriceMinor >= targetAskPriceMinor) ||
        (order.side === 'SELL' && order.limitPriceMinor <= targetBidPriceMinor);

      if (outsideBand || invertedAgainstTarget) {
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
        order.cancelReason = 'SIM_LIQUIDITY_REPRICE';
        order.cancelledAt = now;
        order.lastFencingToken = fencingToken;
        await order.save({ session });

        if (order.side === 'BUY' && cashToRelease > 0) {
          systemAccount =
            (await releaseCashReservation({
              accountId: systemAccount._id,
              amountMinor: cashToRelease,
              orderId: order._id,
              symbol: inst.symbol,
              idempotencyKey: `LIQ_RELEASE:${replenishId}:${String(order._id)}`,
              description: `Cancelled stale SIM_LIQUIDITY BID ${inst.symbol}`,
              session,
            })) || systemAccount;
        } else if (order.side === 'SELL' && sharesToRelease > 0) {
          const released = await releaseHoldingsReservation({
            accountId: systemAccount._id,
            instrumentId: inst._id,
            symbol: inst.symbol,
            quantity: sharesToRelease,
            orderId: order._id,
            idempotencyKey: `LIQ_RELEASE:${replenishId}:${String(order._id)}`,
            description: `Cancelled stale SIM_LIQUIDITY ASK ${inst.symbol}`,
            session,
          });
          if (released?.account) {
            systemAccount = released.account;
          }
          if (released?.holding) {
            systemHolding = released.holding;
          }
        }
        cancelledStaleOrders += 1;
      } else if (order.side === 'BUY') {
        openBidQty += order.remainingQuantity;
        openBidCashExposureMinor += order.reservedCashMinor;
      } else {
        openAskQty += order.remainingQuantity;
      }
    }

    const targetDepthPerSide = Math.min(
      liq.maxGeneratedOrderQty,
      liq.maxOutstandingBidQty,
      liq.maxOutstandingAskQty,
    );

    let bidQtyPosted = 0;
    let askQtyPosted = 0;

    // 1. Replenish BID side when depleted below targetDepthPerSide, bounded by policy & virtual cash
    const desiredBidQty =
      openBidQty >= targetDepthPerSide
        ? 0
        : Math.min(
            liq.maxGeneratedOrderQty,
            liq.maxReplenishPerCycle,
            Math.max(0, liq.maxOutstandingBidQty - openBidQty),
          );

    const remainingCashExposureRoom = Math.max(
      0,
      liq.maxCashExposureMinor - openBidCashExposureMinor,
    );
    const usableCashBudget = Math.min(
      systemAccount.availableCashMinor,
      remainingCashExposureRoom,
    );

    if (desiredBidQty > 0 && usableCashBudget > targetBidPriceMinor) {
      // Binary-safe exact affordable quantity check accounting for 0.10% fee
      let candidateQty = Math.min(
        desiredBidQty,
        Math.floor(usableCashBudget / targetBidPriceMinor),
      );
      while (
        candidateQty > 0 &&
        calculateBuyReservationMinor({
          limitPriceMinor: targetBidPriceMinor,
          quantity: candidateQty,
          feeBps,
        }) > usableCashBudget
      ) {
        candidateQty -= 1;
      }

      if (candidateQty > 0) {
        const reserveMinor = calculateBuyReservationMinor({
          limitPriceMinor: targetBidPriceMinor,
          quantity: candidateQty,
          feeBps,
        });
        const [bidSeq] = await allocateOrderBookSequences({
          session,
          instrumentId: inst._id,
          symbol: inst.symbol,
          count: 1,
          fencingToken,
        });

        const [bidOrder] = await Order.create(
          [
            {
              accountId: systemAccount._id,
              userId: null,
              orderSource: 'SIM_LIQUIDITY',
              instrumentId: inst._id,
              symbol: inst.symbol,
              side: 'BUY',
              type: 'LIMIT',
              timeInForce: 'GTC',
              status: ORDER_STATUS.OPEN,
              isResting: true,
              quantity: candidateQty,
              filledQuantity: 0,
              remainingQuantity: candidateQty,
              cancelledQuantity: 0,
              limitPriceMinor: targetBidPriceMinor,
              slippageCapPriceMinor: null,
              reservedCashMinor: reserveMinor,
              reservedQuantity: 0,
              idempotencyKey: `${replenishId}:BID`,
              sequence: bidSeq,
              lastFencingToken: fencingToken,
              placedQuoteSeq: inst.seq || 0,
              isSimulated: true,
            },
          ],
          { session },
        );

        systemAccount = await reserveCashForOrder({
          accountId: systemAccount._id,
          amountMinor: reserveMinor,
          orderId: bidOrder._id,
          symbol: inst.symbol,
          idempotencyKey: `LIQ_RESERVE_BID:${replenishId}`,
          description: `SIM_LIQUIDITY BID ${candidateQty} ${inst.symbol} @ ${targetBidPriceMinor}`,
          session,
        });

        bidQtyPosted = candidateQty;
      }
    }

    // 2. Replenish ASK side when depleted below targetDepthPerSide, bounded by policy & available shares
    const availableShares = systemHolding?.availableQuantity || 0;
    const candidateAskQty =
      openAskQty >= targetDepthPerSide
        ? 0
        : Math.min(
            liq.maxGeneratedOrderQty,
            liq.maxReplenishPerCycle,
            Math.max(0, liq.maxOutstandingAskQty - openAskQty),
            Math.max(0, liq.maxInventoryExposure - openAskQty),
            availableShares,
          );

    if (candidateAskQty > 0) {
      const [askSeq] = await allocateOrderBookSequences({
        session,
        instrumentId: inst._id,
        symbol: inst.symbol,
        count: 1,
        fencingToken,
      });

      const [askOrder] = await Order.create(
        [
          {
            accountId: systemAccount._id,
            userId: null,
            orderSource: 'SIM_LIQUIDITY',
            instrumentId: inst._id,
            symbol: inst.symbol,
            side: 'SELL',
            type: 'LIMIT',
            timeInForce: 'GTC',
            status: ORDER_STATUS.OPEN,
            isResting: true,
            quantity: candidateAskQty,
            filledQuantity: 0,
            remainingQuantity: candidateAskQty,
            cancelledQuantity: 0,
            limitPriceMinor: targetAskPriceMinor,
            slippageCapPriceMinor: null,
            reservedCashMinor: 0,
            reservedQuantity: candidateAskQty,
            idempotencyKey: `${replenishId}:ASK`,
            sequence: askSeq,
            lastFencingToken: fencingToken,
            placedQuoteSeq: inst.seq || 0,
            isSimulated: true,
          },
        ],
        { session },
      );

      const reservedAsk = await reserveHoldingsForOrder({
        accountId: systemAccount._id,
        instrumentId: inst._id,
        symbol: inst.symbol,
        quantity: candidateAskQty,
        orderId: askOrder._id,
        idempotencyKey: `LIQ_RESERVE_ASK:${replenishId}`,
        description: `SIM_LIQUIDITY ASK ${candidateAskQty} ${inst.symbol} @ ${targetAskPriceMinor}`,
        session,
      });
      if (reservedAsk?.account) {
        systemAccount = reservedAsk.account;
      }

      askQtyPosted = candidateAskQty;
    }

    // Skip persisting SimulatedLiquidity write when open quotes remain valid & stocked (unless initial hydration syncs fence)
    const didChange =
      bidQtyPosted > 0 || askQtyPosted > 0 || cancelledStaleOrders > 0;
    const needsInitialFenceSync =
      checkpointId === 0 && liq.lastFencingToken < fencingToken;

    if (didChange || needsInitialFenceSync) {
      const updatedLiq = await SimulatedLiquidity.findOneAndUpdate(
        {
          instrumentId: inst._id,
          lastFencingToken: { $lte: fencingToken },
        },
        {
          $set: {
            lastQuoteSeq: inst.seq || 0,
            lastCheckpointId: checkpointId,
            lastFencingToken: fencingToken,
            lastReplenishId: replenishId,
            lastReplenishedAt: now,
          },
          ...(didChange ? { $inc: { replenishmentCount: 1 } } : {}),
          ...(didChange
            ? {
                $push: {
                  replenishmentHistory: {
                    $each: [
                      {
                        replenishId,
                        fencingToken,
                        checkpointId,
                        quoteSeq: inst.seq || 0,
                        bidQtyPosted,
                        askQtyPosted,
                        bidPriceMinor: bidQtyPosted > 0 ? targetBidPriceMinor : null,
                        askPriceMinor: askQtyPosted > 0 ? targetAskPriceMinor : null,
                        cancelledStaleOrders,
                        createdAt: now,
                      },
                    ],
                    $slice: -25,
                  },
                },
              }
            : {}),
        },
        { returnDocument: 'after', session },
      );

      if (!updatedLiq) {
        if (StaleFenceErrorClass) {
          throw new StaleFenceErrorClass(
            `Concurrent fencing token supersede while updating SimulatedLiquidity for ${inst.symbol}`,
          );
        }
        throw new AppError('Fencing conflict during liquidity update', 409);
      }
    }

    if (didChange) {
      replenishedSymbols += 1;
    }
  }

  // Keep variable referenced cleanly for gross/fee calculation verification
  void calculateGrossNotionalMinor;
  void calculateFeeMinor;

  return { replenishedSymbols };
}
