import mongoose from 'mongoose';
import VirtualAccount from '../models/virtualAccount.model.js';
import Holding from '../models/holding.model.js';
import { AppError } from '../utils/appError.js';
import {
  assertNonNegativeSafeInteger,
  assertPositiveSafeInteger,
  calculateProRataSoldCostBasisMinor,
  calculateWeightedAverageCostMinor,
  getConfiguredInitialCashMinor,
  getConfiguredSystemCashBudgetMinor,
} from '../utils/money.utils.js';
import { recordLedgerEntry } from './ledger.service.js';

export const SYSTEM_LIQUIDITY_KEY = 'global_liquidity_provider';

let txSupportVerified = false;

export async function assertReplicaSetTransactionSupport() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new AppError('Database connection is unavailable', 503);
  }
  if (txSupportVerified) {
    return true;
  }
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const hasReplSet = Boolean(hello?.setName);
    const isPrimary = hello?.isWritablePrimary === true || hello?.ismaster === true;
    if (!hasReplSet || !isPrimary) {
      throw new AppError(
        'MongoDB replica-set primary with transaction support is required for financial operations',
        503,
      );
    }
    txSupportVerified = true;
    return true;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      'Unable to verify MongoDB transaction capability',
      503,
    );
  }
}

export function resetTransactionCapabilityCache() {
  txSupportVerified = false;
}

export async function runInFinancialTransaction(workFn, { session: existingSession = null } = {}) {
  await assertReplicaSetTransactionSupport();

  if (existingSession) {
    return workFn(existingSession);
  }

  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(
      async (txSession) => {
        result = await workFn(txSession);
      },
      {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      },
    );
    return result;
  } finally {
    await session.endSession();
  }
}

export async function ensureUserVirtualAccount({ userId, session }) {
  if (!session) {
    throw new AppError('ensureUserVirtualAccount requires a transaction session', 500);
  }

  const existing = await VirtualAccount.findOne({
    userId,
    accountType: 'USER',
  }).session(session);

  if (existing) {
    return { account: existing, created: false };
  }

  const initialCashMinor = getConfiguredInitialCashMinor();

  const [account] = await VirtualAccount.create(
    [
      {
        userId,
        accountType: 'USER',
        systemKey: null,
        currency: 'INR',
        initialCashMinor,
        totalCashMinor: initialCashMinor,
        availableCashMinor: initialCashMinor,
        reservedCashMinor: 0,
        realizedPnlMinor: 0,
        ledgerSequence: 1,
        status: 'ACTIVE',
        version: 1,
        isSimulated: true,
      },
    ],
    { session },
  );

  await recordLedgerEntry({
    session,
    account,
    type: 'ACCOUNT_INITIALIZATION',
    amountMinor: initialCashMinor,
    availableCashDeltaMinor: initialCashMinor,
    reservedCashDeltaMinor: 0,
    totalCashDeltaMinor: initialCashMinor,
    referenceType: 'ACCOUNT',
    referenceId: String(account._id),
    idempotencyKey: `INIT_USER_ACCOUNT:${String(userId)}`,
    description: 'Initial simulated virtual INR cash allocation',
    metadata: { simulated: true, initialCashMinor },
  });

  return { account, created: true };
}

export async function getOrCreateUserAccount(userId) {
  const normalizedUserId = new mongoose.Types.ObjectId(userId);
  const existing = await VirtualAccount.findOne({
    userId: normalizedUserId,
    accountType: 'USER',
  }).lean();

  if (existing) {
    return {
      ...existing,
      simulated: true,
    };
  }

  try {
    const createdAccount = await runInFinancialTransaction(async (txSession) => {
      const { account } = await ensureUserVirtualAccount({
        userId: normalizedUserId,
        session: txSession,
      });
      return account.toJSON();
    });
    return {
      ...createdAccount,
      simulated: true,
    };
  } catch (err) {
    if (err?.code === 11000) {
      const raced = await VirtualAccount.findOne({
        userId: normalizedUserId,
        accountType: 'USER',
      }).lean();
      if (raced) {
        return {
          ...raced,
          simulated: true,
        };
      }
    }
    throw err;
  }
}

export async function ensureSystemLiquidityAccount({
  session,
  initialCashMinor = getConfiguredSystemCashBudgetMinor(),
} = {}) {
  if (!session) {
    throw new AppError(
      'ensureSystemLiquidityAccount requires a transaction session',
      500,
    );
  }

  const existing = await VirtualAccount.findOne({
    accountType: 'SIM_LIQUIDITY_SYSTEM',
    systemKey: SYSTEM_LIQUIDITY_KEY,
  }).session(session);

  if (existing) {
    return { account: existing, created: false };
  }

  assertPositiveSafeInteger(initialCashMinor, 'systemInitialCashMinor');

  const [account] = await VirtualAccount.create(
    [
      {
        userId: null,
        accountType: 'SIM_LIQUIDITY_SYSTEM',
        systemKey: SYSTEM_LIQUIDITY_KEY,
        currency: 'INR',
        initialCashMinor,
        totalCashMinor: initialCashMinor,
        availableCashMinor: initialCashMinor,
        reservedCashMinor: 0,
        realizedPnlMinor: 0,
        ledgerSequence: 1,
        status: 'ACTIVE',
        version: 1,
        isSimulated: true,
      },
    ],
    { session },
  );

  await recordLedgerEntry({
    session,
    account,
    type: 'ACCOUNT_INITIALIZATION',
    amountMinor: initialCashMinor,
    availableCashDeltaMinor: initialCashMinor,
    reservedCashDeltaMinor: 0,
    totalCashDeltaMinor: initialCashMinor,
    referenceType: 'SYSTEM',
    referenceId: String(account._id),
    idempotencyKey: `INIT_SYSTEM_ACCOUNT:${SYSTEM_LIQUIDITY_KEY}`,
    description: 'Initial simulated liquidity provider virtual cash budget',
    metadata: { simulated: true, systemKey: SYSTEM_LIQUIDITY_KEY },
  });

  return { account, created: true };
}

export async function seedSystemInstrumentInventory({
  session,
  systemAccountId,
  instrument,
  quantity,
  unitPriceMinor,
}) {
  if (!session) {
    throw new AppError(
      'seedSystemInstrumentInventory requires a transaction session',
      500,
    );
  }
  assertPositiveSafeInteger(quantity, 'seedQuantity');
  assertPositiveSafeInteger(unitPriceMinor, 'seedUnitPriceMinor');

  const existingHolding = await Holding.findOne({
    accountId: systemAccountId,
    instrumentId: instrument._id,
  }).session(session);

  if (existingHolding) {
    return existingHolding;
  }

  const costBasisMinor = quantity * unitPriceMinor;

  const account = await VirtualAccount.findOneAndUpdate(
    { _id: systemAccountId, status: 'ACTIVE' },
    { $inc: { ledgerSequence: 1, version: 1 } },
    { returnDocument: 'after', session },
  );
  if (!account) {
    throw new AppError('System liquidity account unavailable for seeding', 500);
  }

  const [holding] = await Holding.create(
    [
      {
        accountId: systemAccountId,
        userId: null,
        instrumentId: instrument._id,
        symbol: instrument.symbol,
        totalQuantity: quantity,
        availableQuantity: quantity,
        reservedQuantity: 0,
        costBasisMinor,
        averageCostMinor: unitPriceMinor,
        realizedPnlMinor: 0,
        version: 1,
        isSimulated: true,
      },
    ],
    { session },
  );

  await recordLedgerEntry({
    session,
    account,
    type: 'LIQUIDITY_SEED',
    amountMinor: 0,
    qtyDeltaAvailable: quantity,
    qtyDeltaReserved: 0,
    qtyDeltaTotal: quantity,
    symbol: instrument.symbol,
    referenceType: 'SYSTEM',
    referenceId: String(holding._id),
    idempotencyKey: `LIQUIDITY_SEED:${String(systemAccountId)}:${instrument.symbol}`,
    description: `Initial simulated inventory seed for ${instrument.symbol}`,
    metadata: {
      simulated: true,
      symbol: instrument.symbol,
      quantity,
      unitPriceMinor,
    },
  });

  return holding;
}

export async function reserveCashForOrder({
  accountId,
  amountMinor,
  orderId,
  symbol,
  idempotencyKey,
  description = '',
  session,
}) {
  if (!session) {
    throw new AppError('reserveCashForOrder requires a transaction session', 500);
  }
  assertPositiveSafeInteger(amountMinor, 'reserveAmountMinor');

  const account = await VirtualAccount.findOneAndUpdate(
    {
      _id: accountId,
      status: 'ACTIVE',
      availableCashMinor: { $gte: amountMinor },
    },
    {
      $inc: {
        availableCashMinor: -amountMinor,
        reservedCashMinor: amountMinor,
        ledgerSequence: 1,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!account) {
    const existing = await VirtualAccount.findById(accountId).session(session);
    if (!existing) {
      throw new AppError('Virtual account not found', 404);
    }
    if (existing.status !== 'ACTIVE') {
      throw new AppError('Virtual account is suspended', 403);
    }
    throw new AppError('Insufficient virtual cash available for this order', 400);
  }

  await recordLedgerEntry({
    session,
    account,
    type: 'BUY_RESERVATION',
    amountMinor,
    availableCashDeltaMinor: -amountMinor,
    reservedCashDeltaMinor: amountMinor,
    totalCashDeltaMinor: 0,
    symbol,
    referenceType: 'ORDER',
    referenceId: String(orderId),
    idempotencyKey,
    description: description || `Reserved virtual cash for BUY ${symbol}`,
    metadata: { simulated: true, orderId: String(orderId) },
  });

  return account;
}

export async function releaseCashReservation({
  accountId,
  amountMinor,
  orderId,
  symbol,
  idempotencyKey,
  description = '',
  session,
}) {
  if (!session) {
    throw new AppError('releaseCashReservation requires a transaction session', 500);
  }
  assertNonNegativeSafeInteger(amountMinor, 'releaseAmountMinor');
  if (amountMinor === 0) {
    return null;
  }

  const account = await VirtualAccount.findOneAndUpdate(
    {
      _id: accountId,
      reservedCashMinor: { $gte: amountMinor },
    },
    {
      $inc: {
        availableCashMinor: amountMinor,
        reservedCashMinor: -amountMinor,
        ledgerSequence: 1,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!account) {
    throw new AppError('Unable to release reserved virtual cash safely', 409);
  }

  await recordLedgerEntry({
    session,
    account,
    type: 'BUY_RELEASE',
    amountMinor,
    availableCashDeltaMinor: amountMinor,
    reservedCashDeltaMinor: -amountMinor,
    totalCashDeltaMinor: 0,
    symbol,
    referenceType: 'ORDER',
    referenceId: String(orderId),
    idempotencyKey,
    description: description || `Released unused cash reservation for BUY ${symbol}`,
    metadata: { simulated: true, orderId: String(orderId) },
  });

  return account;
}

export async function reserveHoldingsForOrder({
  accountId,
  instrumentId,
  symbol,
  quantity,
  orderId,
  idempotencyKey,
  description = '',
  session,
}) {
  if (!session) {
    throw new AppError('reserveHoldingsForOrder requires a transaction session', 500);
  }
  assertPositiveSafeInteger(quantity, 'reserveQuantity');

  const holding = await Holding.findOneAndUpdate(
    {
      accountId,
      instrumentId,
      availableQuantity: { $gte: quantity },
    },
    {
      $inc: {
        availableQuantity: -quantity,
        reservedQuantity: quantity,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!holding) {
    throw new AppError(`Insufficient ${symbol} holdings available to sell`, 400);
  }

  const account = await VirtualAccount.findOneAndUpdate(
    { _id: accountId, status: 'ACTIVE' },
    { $inc: { ledgerSequence: 1, version: 1 } },
    { returnDocument: 'after', session },
  );
  if (!account) {
    throw new AppError('Virtual account is unavailable or suspended', 403);
  }

  await recordLedgerEntry({
    session,
    account,
    type: 'SELL_RESERVATION',
    amountMinor: 0,
    qtyDeltaAvailable: -quantity,
    qtyDeltaReserved: quantity,
    qtyDeltaTotal: 0,
    symbol,
    referenceType: 'ORDER',
    referenceId: String(orderId),
    idempotencyKey,
    description: description || `Reserved ${quantity} ${symbol} shares for SELL order`,
    metadata: { simulated: true, orderId: String(orderId), quantity },
  });

  return { holding, account };
}

export async function releaseHoldingsReservation({
  accountId,
  instrumentId,
  symbol,
  quantity,
  orderId,
  idempotencyKey,
  description = '',
  session,
}) {
  if (!session) {
    throw new AppError('releaseHoldingsReservation requires a transaction session', 500);
  }
  assertNonNegativeSafeInteger(quantity, 'releaseQuantity');
  if (quantity === 0) {
    return null;
  }

  const holding = await Holding.findOneAndUpdate(
    {
      accountId,
      instrumentId,
      reservedQuantity: { $gte: quantity },
    },
    {
      $inc: {
        availableQuantity: quantity,
        reservedQuantity: -quantity,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!holding) {
    throw new AppError('Unable to release reserved holdings safely', 409);
  }

  const account = await VirtualAccount.findOneAndUpdate(
    { _id: accountId },
    { $inc: { ledgerSequence: 1, version: 1 } },
    { returnDocument: 'after', session },
  );
  if (!account) {
    throw new AppError('Virtual account not found during holding release', 404);
  }

  await recordLedgerEntry({
    session,
    account,
    type: 'SELL_RELEASE',
    amountMinor: 0,
    qtyDeltaAvailable: quantity,
    qtyDeltaReserved: -quantity,
    qtyDeltaTotal: 0,
    symbol,
    referenceType: 'ORDER',
    referenceId: String(orderId),
    idempotencyKey,
    description: description || `Released ${quantity} ${symbol} shares from SELL order`,
    metadata: { simulated: true, orderId: String(orderId), quantity },
  });

  return { holding, account };
}

export async function settleBuyExecution({
  accountId,
  userId,
  instrumentId,
  symbol,
  quantity,
  grossMinor,
  feeMinor,
  executionId,
  orderId,
  releaseUnusedMinor = 0,
  session,
}) {
  if (!session) {
    throw new AppError('settleBuyExecution requires a transaction session', 500);
  }
  assertPositiveSafeInteger(quantity, 'quantity');
  assertPositiveSafeInteger(grossMinor, 'grossMinor');
  assertNonNegativeSafeInteger(feeMinor, 'feeMinor');
  assertNonNegativeSafeInteger(releaseUnusedMinor, 'releaseUnusedMinor');

  const spendFromReserved = grossMinor + feeMinor;
  const totalReservedDecrement = spendFromReserved + releaseUnusedMinor;

  const account = await VirtualAccount.findOneAndUpdate(
    {
      _id: accountId,
      reservedCashMinor: { $gte: totalReservedDecrement },
      totalCashMinor: { $gte: spendFromReserved },
    },
    {
      $inc: {
        reservedCashMinor: -totalReservedDecrement,
        availableCashMinor: releaseUnusedMinor,
        totalCashMinor: -spendFromReserved,
        ledgerSequence: 1,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!account) {
    throw new AppError('Insufficient reserved cash to settle BUY execution', 409);
  }

  const existingHolding = await Holding.findOne({
    accountId,
    instrumentId,
  }).session(session);

  let holding;
  const totalPurchaseCostMinor = grossMinor + feeMinor;

  if (!existingHolding) {
    const avgCostMinor = calculateWeightedAverageCostMinor(
      totalPurchaseCostMinor,
      quantity,
    );
    const [created] = await Holding.create(
      [
        {
          accountId,
          userId: userId ?? null,
          instrumentId,
          symbol,
          totalQuantity: quantity,
          availableQuantity: quantity,
          reservedQuantity: 0,
          costBasisMinor: totalPurchaseCostMinor,
          averageCostMinor: avgCostMinor,
          realizedPnlMinor: 0,
          version: 1,
          isSimulated: true,
        },
      ],
      { session },
    );
    holding = created;
  } else {
    const newTotalQty = existingHolding.totalQuantity + quantity;
    const newAvailableQty = existingHolding.availableQuantity + quantity;
    const newCostBasisMinor = existingHolding.costBasisMinor + totalPurchaseCostMinor;
    const newAverageCostMinor = calculateWeightedAverageCostMinor(
      newCostBasisMinor,
      newTotalQty,
    );

    holding = await Holding.findOneAndUpdate(
      { _id: existingHolding._id, version: existingHolding.version },
      {
        $set: {
          totalQuantity: newTotalQty,
          availableQuantity: newAvailableQty,
          costBasisMinor: newCostBasisMinor,
          averageCostMinor: newAverageCostMinor,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after', session },
    );

    if (!holding) {
      throw new AppError('Concurrent holding modification conflict', 409);
    }
  }

  await recordLedgerEntry({
    session,
    account,
    type: 'BUY_FILL',
    amountMinor: spendFromReserved,
    availableCashDeltaMinor: releaseUnusedMinor,
    reservedCashDeltaMinor: -totalReservedDecrement,
    totalCashDeltaMinor: -spendFromReserved,
    qtyDeltaAvailable: quantity,
    qtyDeltaReserved: 0,
    qtyDeltaTotal: quantity,
    symbol,
    referenceType: 'EXECUTION',
    referenceId: executionId,
    idempotencyKey: `BUY_FILL:${executionId}:${String(accountId)}`,
    description: `Settled BUY ${quantity} ${symbol}`,
    metadata: {
      simulated: true,
      orderId: String(orderId),
      executionId,
      grossMinor,
      feeMinor,
      releaseUnusedMinor,
    },
  });

  return { account, holding };
}

export async function settleSellExecution({
  accountId,
  instrumentId,
  symbol,
  quantity,
  grossMinor,
  feeMinor,
  executionId,
  orderId,
  session,
}) {
  if (!session) {
    throw new AppError('settleSellExecution requires a transaction session', 500);
  }
  assertPositiveSafeInteger(quantity, 'quantity');
  assertPositiveSafeInteger(grossMinor, 'grossMinor');
  assertNonNegativeSafeInteger(feeMinor, 'feeMinor');

  const existingHolding = await Holding.findOne({
    accountId,
    instrumentId,
    reservedQuantity: { $gte: quantity },
    totalQuantity: { $gte: quantity },
  }).session(session);

  if (!existingHolding) {
    throw new AppError(`Insufficient reserved ${symbol} holdings to settle SELL execution`, 409);
  }

  const soldCostBasisMinor = calculateProRataSoldCostBasisMinor({
    totalCostBasisMinor: existingHolding.costBasisMinor,
    totalQuantity: existingHolding.totalQuantity,
    soldQuantity: quantity,
  });

  const netProceedsMinor = grossMinor - feeMinor;
  const realizedPnlMinor = netProceedsMinor - soldCostBasisMinor;

  const newTotalQty = existingHolding.totalQuantity - quantity;
  const newReservedQty = existingHolding.reservedQuantity - quantity;
  const newCostBasisMinor =
    newTotalQty === 0 ? 0 : existingHolding.costBasisMinor - soldCostBasisMinor;
  const newAverageCostMinor =
    newTotalQty === 0
      ? 0
      : calculateWeightedAverageCostMinor(newCostBasisMinor, newTotalQty);

  const holding = await Holding.findOneAndUpdate(
    {
      _id: existingHolding._id,
      version: existingHolding.version,
      reservedQuantity: { $gte: quantity },
    },
    {
      $set: {
        totalQuantity: newTotalQty,
        reservedQuantity: newReservedQty,
        costBasisMinor: newCostBasisMinor,
        averageCostMinor: newAverageCostMinor,
      },
      $inc: {
        realizedPnlMinor,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!holding) {
    throw new AppError('Concurrent holding settlement conflict', 409);
  }

  const account = await VirtualAccount.findOneAndUpdate(
    { _id: accountId },
    {
      $inc: {
        availableCashMinor: netProceedsMinor,
        totalCashMinor: netProceedsMinor,
        realizedPnlMinor,
        ledgerSequence: 1,
        version: 1,
      },
    },
    { returnDocument: 'after', session },
  );

  if (!account) {
    throw new AppError('Seller virtual account not found during settlement', 404);
  }

  await recordLedgerEntry({
    session,
    account,
    type: 'SELL_FILL',
    amountMinor: netProceedsMinor,
    availableCashDeltaMinor: netProceedsMinor,
    reservedCashDeltaMinor: 0,
    totalCashDeltaMinor: netProceedsMinor,
    qtyDeltaAvailable: 0,
    qtyDeltaReserved: -quantity,
    qtyDeltaTotal: -quantity,
    symbol,
    referenceType: 'EXECUTION',
    referenceId: executionId,
    idempotencyKey: `SELL_FILL:${executionId}:${String(accountId)}`,
    description: `Settled SELL ${quantity} ${symbol}`,
    metadata: {
      simulated: true,
      orderId: String(orderId),
      executionId,
      grossMinor,
      feeMinor,
      netProceedsMinor,
      soldCostBasisMinor,
      realizedPnlMinor,
    },
  });

  return { account, holding, netProceedsMinor, realizedPnlMinor };
}
