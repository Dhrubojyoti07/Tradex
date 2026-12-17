import mongoose from 'mongoose';
import { AppError } from '../utils/appError.js';

export const LEDGER_ENTRY_TYPES = Object.freeze([
  'ACCOUNT_INITIALIZATION',
  'LIQUIDITY_SEED',
  'BUY_RESERVATION',
  'BUY_FILL',
  'BUY_RELEASE',
  'SELL_RESERVATION',
  'SELL_FILL',
  'SELL_RELEASE',
  'COMPENSATING_ENTRY',
]);

const positiveSafeIntValidator = {
  validator(v) {
    return Number.isSafeInteger(v) && v > 0;
  },
  message: '{PATH} must be a positive safe integer',
};

const nonNegativeSafeIntValidator = {
  validator(v) {
    return Number.isSafeInteger(v) && v >= 0;
  },
  message: '{PATH} must be a non-negative safe integer',
};

const safeIntValidator = {
  validator(v) {
    return Number.isSafeInteger(v);
  },
  message: '{PATH} must be a safe integer',
};

const ledgerEntrySchema = new mongoose.Schema(
  {
    entryId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VirtualAccount',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    sequence: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    type: {
      type: String,
      required: true,
      enum: LEDGER_ENTRY_TYPES,
    },
    currency: {
      type: String,
      required: true,
      enum: ['INR'],
      default: 'INR',
    },
    amountMinor: {
      type: Number,
      required: true,
      validate: safeIntValidator,
    },
    availableCashDeltaMinor: {
      type: Number,
      required: true,
      validate: safeIntValidator,
    },
    reservedCashDeltaMinor: {
      type: Number,
      required: true,
      validate: safeIntValidator,
    },
    totalCashDeltaMinor: {
      type: Number,
      required: true,
      validate: safeIntValidator,
    },
    balanceAfterAvailableMinor: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    balanceAfterReservedMinor: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    balanceAfterTotalMinor: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    qtyDeltaAvailable: {
      type: Number,
      required: true,
      default: 0,
      validate: safeIntValidator,
    },
    qtyDeltaReserved: {
      type: Number,
      required: true,
      default: 0,
      validate: safeIntValidator,
    },
    qtyDeltaTotal: {
      type: Number,
      required: true,
      default: 0,
      validate: safeIntValidator,
    },
    symbol: {
      type: String,
      default: null,
      uppercase: true,
      trim: true,
    },
    referenceType: {
      type: String,
      required: true,
      enum: ['ACCOUNT', 'ORDER', 'EXECUTION', 'LIQUIDITY_CYCLE', 'SYSTEM'],
    },
    referenceId: {
      type: String,
      default: null,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      maxlength: 240,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isSimulated: {
      type: Boolean,
      required: true,
      default: true,
      enum: [true],
    },
  },
  {
    collection: 'tradex_ledger_entries',
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        ret.simulated = true;
        return ret;
      },
    },
  },
);

ledgerEntrySchema.pre('validate', function validateLedgerInvariants() {
  if (
    Number.isSafeInteger(this.availableCashDeltaMinor) &&
    Number.isSafeInteger(this.reservedCashDeltaMinor) &&
    Number.isSafeInteger(this.totalCashDeltaMinor)
  ) {
    if (
      this.availableCashDeltaMinor + this.reservedCashDeltaMinor !==
      this.totalCashDeltaMinor
    ) {
      this.invalidate(
        'totalCashDeltaMinor',
        'Ledger invariant violated: availableCashDeltaMinor + reservedCashDeltaMinor must equal totalCashDeltaMinor',
      );
    }
  }

  if (
    Number.isSafeInteger(this.balanceAfterAvailableMinor) &&
    Number.isSafeInteger(this.balanceAfterReservedMinor) &&
    Number.isSafeInteger(this.balanceAfterTotalMinor)
  ) {
    if (
      this.balanceAfterAvailableMinor + this.balanceAfterReservedMinor !==
      this.balanceAfterTotalMinor
    ) {
      this.invalidate(
        'balanceAfterTotalMinor',
        'Ledger balance-after invariant violated',
      );
    }
  }
});

function rejectImmutableMutation() {
  throw new AppError('Financial ledger entries are immutable', 403);
}

ledgerEntrySchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'replaceOne'],
  rejectImmutableMutation,
);

ledgerEntrySchema.index({ accountId: 1, sequence: 1 }, { unique: true });
ledgerEntrySchema.index({ accountId: 1, idempotencyKey: 1 }, { unique: true });
ledgerEntrySchema.index({ accountId: 1, createdAt: -1 });
ledgerEntrySchema.index({ userId: 1, createdAt: -1 });

const LedgerEntry = mongoose.model('LedgerEntry', ledgerEntrySchema);

export default LedgerEntry;
