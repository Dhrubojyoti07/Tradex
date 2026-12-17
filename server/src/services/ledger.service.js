import crypto from 'node:crypto';
import mongoose from 'mongoose';
import LedgerEntry from '../models/ledgerEntry.model.js';
import { AppError } from '../utils/appError.js';
import {
  assertNonNegativeSafeInteger,
  assertPositiveSafeInteger,
  assertSafeInteger,
} from '../utils/money.utils.js';

function assertSession(session, operation) {
  if (!session) {
    throw new AppError(
      `${operation} requires an active MongoDB transaction session`,
      500,
    );
  }
}

export async function recordLedgerEntry({
  session,
  account,
  type,
  amountMinor = 0,
  availableCashDeltaMinor = 0,
  reservedCashDeltaMinor = 0,
  totalCashDeltaMinor = 0,
  qtyDeltaAvailable = 0,
  qtyDeltaReserved = 0,
  qtyDeltaTotal = 0,
  symbol = null,
  referenceType,
  referenceId = null,
  idempotencyKey,
  description = '',
  metadata = null,
}) {
  assertSession(session, 'recordLedgerEntry');
  if (!account?._id) {
    throw new AppError('Valid VirtualAccount is required for ledger entry', 500);
  }

  assertPositiveSafeInteger(account.ledgerSequence, 'account.ledgerSequence');
  assertSafeInteger(amountMinor, 'amountMinor');
  assertSafeInteger(availableCashDeltaMinor, 'availableCashDeltaMinor');
  assertSafeInteger(reservedCashDeltaMinor, 'reservedCashDeltaMinor');
  assertSafeInteger(totalCashDeltaMinor, 'totalCashDeltaMinor');
  assertSafeInteger(qtyDeltaAvailable, 'qtyDeltaAvailable');
  assertSafeInteger(qtyDeltaReserved, 'qtyDeltaReserved');
  assertSafeInteger(qtyDeltaTotal, 'qtyDeltaTotal');

  if (availableCashDeltaMinor + reservedCashDeltaMinor !== totalCashDeltaMinor) {
    throw new AppError('Cash delta invariant violation in ledger entry', 500);
  }
  if (qtyDeltaAvailable + qtyDeltaReserved !== qtyDeltaTotal) {
    throw new AppError('Quantity delta invariant violation in ledger entry', 500);
  }

  assertNonNegativeSafeInteger(
    account.availableCashMinor,
    'account.availableCashMinor',
  );
  assertNonNegativeSafeInteger(
    account.reservedCashMinor,
    'account.reservedCashMinor',
  );
  assertNonNegativeSafeInteger(account.totalCashMinor, 'account.totalCashMinor');

  if (account.availableCashMinor + account.reservedCashMinor !== account.totalCashMinor) {
    throw new AppError('Account cash balance invariant violation', 500);
  }

  const resolvedKey = idempotencyKey || `${type}:${referenceType}:${account._id}:${account.ledgerSequence}`;
  const entryId = `LDG-${crypto.randomUUID()}`;

  const [entry] = await LedgerEntry.create(
    [
      {
        entryId,
        accountId: account._id,
        userId: account.userId ?? null,
        sequence: account.ledgerSequence,
        type,
        currency: account.currency || 'INR',
        amountMinor,
        availableCashDeltaMinor,
        reservedCashDeltaMinor,
        totalCashDeltaMinor,
        balanceAfterAvailableMinor: account.availableCashMinor,
        balanceAfterReservedMinor: account.reservedCashMinor,
        balanceAfterTotalMinor: account.totalCashMinor,
        qtyDeltaAvailable,
        qtyDeltaReserved,
        qtyDeltaTotal,
        symbol: symbol ? String(symbol).toUpperCase() : null,
        referenceType,
        referenceId: referenceId ? String(referenceId) : null,
        idempotencyKey: resolvedKey,
        description,
        metadata,
        isSimulated: true,
      },
    ],
    { session },
  );

  return entry;
}

export async function getUserLedgerHistory({
  userId,
  page = 1,
  limit = 25,
  type = null,
  symbol = null,
}) {
  const normalizedPage = Math.max(1, Number(page) || 1);
  const normalizedLimit = Math.min(100, Math.max(1, Number(limit) || 25));
  const skip = (normalizedPage - 1) * normalizedLimit;

  const filter = {
    userId: new mongoose.Types.ObjectId(userId),
  };

  if (type) {
    filter.type = String(type).toUpperCase();
  }
  if (symbol) {
    filter.symbol = String(symbol).toUpperCase();
  }

  const [items, total] = await Promise.all([
    LedgerEntry.find(filter)
      .sort({ sequence: -1, createdAt: -1 })
      .skip(skip)
      .limit(normalizedLimit)
      .lean(),
    LedgerEntry.countDocuments(filter),
  ]);

  return {
    items: items.map((entry) => ({ ...entry, simulated: true })),
    pagination: {
      page: normalizedPage,
      limit: normalizedLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / normalizedLimit)),
    },
    simulated: true,
  };
}
