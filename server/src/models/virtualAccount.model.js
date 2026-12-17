import mongoose from 'mongoose';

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

const virtualAccountSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    accountType: {
      type: String,
      required: true,
      enum: ['USER', 'SIM_LIQUIDITY_SYSTEM'],
      default: 'USER',
    },
    systemKey: {
      type: String,
      default: null,
      trim: true,
    },
    currency: {
      type: String,
      required: true,
      enum: ['INR'],
      default: 'INR',
    },
    initialCashMinor: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    totalCashMinor: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    availableCashMinor: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    reservedCashMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    realizedPnlMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: safeIntValidator,
    },
    ledgerSequence: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
    },
    version: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    isSimulated: {
      type: Boolean,
      required: true,
      default: true,
      enum: [true],
    },
  },
  {
    collection: 'tradex_virtual_accounts',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        ret.simulated = true;
        return ret;
      },
    },
  },
);

virtualAccountSchema.pre('validate', function validateCashInvariant() {
  if (this.accountType === 'USER' && !this.userId) {
    this.invalidate('userId', 'userId is required for USER virtual accounts');
  }
  if (this.accountType === 'SIM_LIQUIDITY_SYSTEM' && !this.systemKey) {
    this.invalidate(
      'systemKey',
      'systemKey is required for SIM_LIQUIDITY_SYSTEM accounts',
    );
  }
  if (
    Number.isSafeInteger(this.totalCashMinor) &&
    Number.isSafeInteger(this.availableCashMinor) &&
    Number.isSafeInteger(this.reservedCashMinor)
  ) {
    if (this.totalCashMinor !== this.availableCashMinor + this.reservedCashMinor) {
      this.invalidate(
        'totalCashMinor',
        'Cash invariant violated: totalCashMinor must equal availableCashMinor + reservedCashMinor',
      );
    }
  }
});

virtualAccountSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $type: 'objectId' } },
  },
);

virtualAccountSchema.index(
  { systemKey: 1 },
  {
    unique: true,
    partialFilterExpression: { systemKey: { $type: 'string' } },
  },
);

const VirtualAccount = mongoose.model('VirtualAccount', virtualAccountSchema);

export default VirtualAccount;
