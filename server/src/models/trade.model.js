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

const safeIntValidator = {
  validator(v) {
    return Number.isSafeInteger(v);
  },
  message: '{PATH} must be a safe integer',
};

const tradeSchema = new mongoose.Schema(
  {
    executionId: {
      type: String,
      required: true,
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
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    side: {
      type: String,
      required: true,
      enum: ['BUY', 'SELL'],
    },
    liquiditySource: {
      type: String,
      required: true,
      enum: ['USER_BOOK', 'SIM_LIQUIDITY'],
    },
    quantity: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    priceMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    grossAmountMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    feeMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    netAmountMinor: {
      type: Number,
      required: true,
      validate: safeIntValidator,
    },
    realizedPnlMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: safeIntValidator,
    },
    isSimulated: {
      type: Boolean,
      required: true,
      default: true,
      enum: [true],
    },
  },
  {
    collection: 'tradex_trades',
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
  throw new AppError('Trade records are immutable', 403);
}

tradeSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'replaceOne'],
  rejectImmutableMutation,
);

tradeSchema.index({ executionId: 1, accountId: 1 }, { unique: true });
tradeSchema.index({ userId: 1, createdAt: -1 });
tradeSchema.index({ orderId: 1, createdAt: 1 });

const Trade = mongoose.model('Trade', tradeSchema);

export default Trade;
