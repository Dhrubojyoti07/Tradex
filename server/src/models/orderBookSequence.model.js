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

const orderBookSequenceSchema = new mongoose.Schema(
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
      uppercase: true,
      trim: true,
    },
    nextSequence: {
      type: Number,
      required: true,
      default: 1,
      validate: positiveSafeIntValidator,
    },
    lastFencingToken: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    version: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
  },
  {
    collection: 'tradex_order_book_sequences',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

const OrderBookSequence = mongoose.model(
  'OrderBookSequence',
  orderBookSequenceSchema,
);

export default OrderBookSequence;
