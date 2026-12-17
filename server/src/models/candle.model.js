import mongoose from 'mongoose';
import { CANDLE_INTERVALS } from '../engine/candleAggregator.js';

const positiveSafeIntValidator = {
  validator(value) {
    return Number.isSafeInteger(value) && value > 0;
  },
  message: '{PATH} must be a positive safe integer (minor units)',
};

const nonNegativeSafeIntValidator = {
  validator(value) {
    return Number.isSafeInteger(value) && value >= 0;
  },
  message: '{PATH} must be a non-negative safe integer',
};

const candleSchema = new mongoose.Schema(
  {
    symbol: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 2,
      maxlength: 12,
      match: /^[A-Z0-9]+$/,
    },
    interval: {
      type: String,
      required: true,
      enum: CANDLE_INTERVALS,
    },
    timestamp: {
      type: Date,
      required: true,
    },
    openMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    highMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    lowMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    closeMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    volume: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    isFinal: {
      type: Boolean,
      required: true,
      default: false,
    },
    isSimulated: {
      type: Boolean,
      required: true,
      default: true,
      enum: [true],
    },
    origin: {
      type: String,
      required: true,
      enum: ['SEED', 'LIVE'],
      default: 'LIVE',
    },
    lastFencingToken: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    expireAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'tradex_candles',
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

candleSchema.pre('validate', function validateOhlcBounds() {
  if (
    Number.isSafeInteger(this.openMinor) &&
    Number.isSafeInteger(this.highMinor) &&
    Number.isSafeInteger(this.lowMinor) &&
    Number.isSafeInteger(this.closeMinor)
  ) {
    const maxEdge = Math.max(this.openMinor, this.closeMinor);
    const minEdge = Math.min(this.openMinor, this.closeMinor);

    if (this.highMinor < maxEdge) {
      this.invalidate('highMinor', 'highMinor must be >= max(openMinor, closeMinor)');
    }
    if (this.lowMinor > minEdge) {
      this.invalidate('lowMinor', 'lowMinor must be <= min(openMinor, closeMinor)');
    }
    if (this.lowMinor > this.highMinor) {
      this.invalidate('lowMinor', 'lowMinor cannot exceed highMinor');
    }
  }
});

candleSchema.index({ symbol: 1, interval: 1, timestamp: -1 }, { unique: true });
candleSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

const Candle = mongoose.model('Candle', candleSchema);

export default Candle;
