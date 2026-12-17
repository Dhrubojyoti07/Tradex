import mongoose from 'mongoose';
import { DEFAULT_SIM_SEED } from '../engine/prng.js';

const positiveSafeIntValidator = {
  validator(value) {
    return Number.isSafeInteger(value) && value > 0;
  },
  message: '{PATH} must be a positive safe integer',
};

const nonNegativeSafeIntValidator = {
  validator(value) {
    return Number.isSafeInteger(value) && value >= 0;
  },
  message: '{PATH} must be a non-negative safe integer',
};

const uint32Validator = {
  validator(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
  },
  message: '{PATH} must be an unsigned 32-bit integer',
};

const marketStateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      enum: ['global'],
      default: 'global',
    },
    status: {
      type: String,
      required: true,
      enum: ['OPEN', 'PAUSED'],
      default: 'OPEN',
    },
    pauseReason: {
      type: String,
      default: null,
      maxlength: 80,
    },
    tickIntervalMs: {
      type: Number,
      required: true,
      default: 1500,
      validate: positiveSafeIntValidator,
    },
    timeScale: {
      type: Number,
      required: true,
      default: 1,
      min: 0,
    },
    rngState: {
      type: Number,
      required: true,
      default: DEFAULT_SIM_SEED,
      validate: uint32Validator,
    },
    tickCounter: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    sessionNumber: {
      type: Number,
      required: true,
      default: 1,
      validate: positiveSafeIntValidator,
    },
    fencingToken: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    leaderInstanceId: {
      type: String,
      default: null,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    heartbeatAt: {
      type: Date,
      default: null,
    },
    lastFlushAt: {
      type: Date,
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
    collection: 'tradex_market_state',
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

marketStateSchema.index({ leaderInstanceId: 1, leaseExpiresAt: 1 });

const MarketState = mongoose.model('MarketState', marketStateSchema);

export default MarketState;
