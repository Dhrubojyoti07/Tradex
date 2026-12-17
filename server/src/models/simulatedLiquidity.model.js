import mongoose from 'mongoose';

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

const simulatedLiquiditySchema = new mongoose.Schema(
  {
    instrumentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Instrument',
      required: true,
      unique: true,
    },
    symbol: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    systemAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VirtualAccount',
      required: true,
    },
    maxGeneratedOrderQty: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    maxOutstandingBidQty: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    maxOutstandingAskQty: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    maxReplenishPerCycle: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    maxCashExposureMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    maxInventoryExposure: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    spreadTicks: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    maxDeviationBps: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    minReplenishIntervalMs: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    lastQuoteSeq: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    lastCheckpointId: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    lastFencingToken: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    lastReplenishId: {
      type: String,
      default: null,
    },
    lastReplenishedAt: {
      type: Date,
      default: null,
    },
    replenishmentCount: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    replenishmentHistory: {
      type: [
        {
          replenishId: { type: String, required: true },
          fencingToken: { type: Number, required: true },
          checkpointId: { type: Number, required: true },
          quoteSeq: { type: Number, required: true },
          bidQtyPosted: { type: Number, required: true },
          askQtyPosted: { type: Number, required: true },
          bidPriceMinor: { type: Number, default: null },
          askPriceMinor: { type: Number, default: null },
          cancelledStaleOrders: { type: Number, required: true, default: 0 },
          createdAt: { type: Date, required: true },
        },
      ],
      default: [],
    },
    isSimulated: {
      type: Boolean,
      required: true,
      default: true,
      enum: [true],
    },
  },
  {
    collection: 'tradex_simulated_liquidity',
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

simulatedLiquiditySchema.index({ lastReplenishId: 1 }, { sparse: true });

const SimulatedLiquidity = mongoose.model(
  'SimulatedLiquidity',
  simulatedLiquiditySchema,
);

export default SimulatedLiquidity;
