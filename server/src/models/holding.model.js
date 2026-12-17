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

const holdingSchema = new mongoose.Schema(
  {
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
    instrumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Instrument',
      required: true,
    },
    symbol: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: /^[A-Z0-9]{2,12}$/,
    },
    totalQuantity: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    availableQuantity: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    reservedQuantity: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    costBasisMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    averageCostMinor: {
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
    collection: 'tradex_holdings',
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

holdingSchema.pre('validate', function validateHoldingInvariant() {
  if (
    Number.isSafeInteger(this.totalQuantity) &&
    Number.isSafeInteger(this.availableQuantity) &&
    Number.isSafeInteger(this.reservedQuantity)
  ) {
    if (this.totalQuantity !== this.availableQuantity + this.reservedQuantity) {
      this.invalidate(
        'totalQuantity',
        'Quantity invariant violated: totalQuantity must equal availableQuantity + reservedQuantity',
      );
    }
    if (this.totalQuantity === 0 && this.costBasisMinor !== 0) {
      this.invalidate(
        'costBasisMinor',
        'costBasisMinor must be 0 when totalQuantity is 0',
      );
    }
  }
});

holdingSchema.index({ accountId: 1, instrumentId: 1 }, { unique: true });
holdingSchema.index(
  { userId: 1, instrumentId: 1 },
  { partialFilterExpression: { userId: { $type: 'objectId' } } },
);
holdingSchema.index({ accountId: 1, symbol: 1 });

const Holding = mongoose.model('Holding', holdingSchema);

export default Holding;
