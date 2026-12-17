import mongoose from 'mongoose';
import { AppError } from '../utils/appError.js';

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

const executionSchema = new mongoose.Schema(
  {
    executionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    buyOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    sellOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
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
    },
    quantity: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    executionPriceMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    buyerAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VirtualAccount',
      required: true,
    },
    sellerAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VirtualAccount',
      required: true,
    },
    makerOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    takerOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    liquiditySource: {
      type: String,
      required: true,
      enum: ['USER_BOOK', 'SIM_LIQUIDITY'],
    },
    marketSnapshotSeq: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    fencingToken: {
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
    collection: 'tradex_executions',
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

function rejectImmutableMutation() {
  throw new AppError('Execution records are immutable', 403);
}

executionSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'replaceOne'],
  rejectImmutableMutation,
);

executionSchema.index({ instrumentId: 1, createdAt: -1 });
executionSchema.index({ buyOrderId: 1, createdAt: 1 });
executionSchema.index({ sellOrderId: 1, createdAt: 1 });

const Execution = mongoose.model('Execution', executionSchema);

export default Execution;
