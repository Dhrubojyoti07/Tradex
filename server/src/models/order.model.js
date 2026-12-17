import mongoose from 'mongoose';
import { ORDER_STATUS } from '../utils/orderStateMachine.js';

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

const orderSchema = new mongoose.Schema(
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
    orderSource: {
      type: String,
      required: true,
      enum: ['USER', 'SIM_LIQUIDITY'],
      default: 'USER',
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
    side: {
      type: String,
      required: true,
      enum: ['BUY', 'SELL'],
    },
    type: {
      type: String,
      required: true,
      enum: ['MARKET', 'LIMIT'],
    },
    timeInForce: {
      type: String,
      required: true,
      enum: ['IOC', 'GTC'],
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PENDING,
    },
    isResting: {
      type: Boolean,
      required: true,
      default: false,
    },
    quantity: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    filledQuantity: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    remainingQuantity: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    cancelledQuantity: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    limitPriceMinor: {
      type: Number,
      default: null,
      validate: {
        validator(v) {
          return v === null || (Number.isSafeInteger(v) && v > 0);
        },
        message: 'limitPriceMinor must be null or a positive safe integer',
      },
    },
    slippageCapPriceMinor: {
      type: Number,
      default: null,
      validate: {
        validator(v) {
          return v === null || (Number.isSafeInteger(v) && v > 0);
        },
        message: 'slippageCapPriceMinor must be null or a positive safe integer',
      },
    },
    averageExecutionPriceMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    executedNotionalMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    totalFeesMinor: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    reservedCashMinor: {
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
    idempotencyKey: {
      type: String,
      default: null,
      trim: true,
    },
    sequence: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    lastFencingToken: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    placedQuoteSeq: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    cancelReason: {
      type: String,
      default: null,
      maxlength: 120,
    },
    rejectionReason: {
      type: String,
      default: null,
      maxlength: 160,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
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
    collection: 'tradex_orders',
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

orderSchema.pre('validate', function validateOrderInvariant() {
  if (
    Number.isSafeInteger(this.quantity) &&
    Number.isSafeInteger(this.filledQuantity) &&
    Number.isSafeInteger(this.remainingQuantity) &&
    Number.isSafeInteger(this.cancelledQuantity)
  ) {
    if (
      this.quantity !==
      this.filledQuantity + this.remainingQuantity + this.cancelledQuantity
    ) {
      this.invalidate(
        'quantity',
        'Order invariant violated: quantity must equal filledQuantity + remainingQuantity + cancelledQuantity',
      );
    }
  }

  if (this.type === 'LIMIT' && !Number.isSafeInteger(this.limitPriceMinor)) {
    this.invalidate('limitPriceMinor', 'LIMIT orders require limitPriceMinor');
  }

  if (['FILLED', 'CANCELLED', 'REJECTED'].includes(this.status)) {
    if (this.isResting) {
      this.invalidate('isResting', 'Terminal orders cannot remain resting');
    }
    if (this.remainingQuantity !== 0) {
      this.invalidate(
        'remainingQuantity',
        'Terminal orders must have remainingQuantity = 0',
      );
    }
    if (this.reservedCashMinor !== 0 || this.reservedQuantity !== 0) {
      this.invalidate(
        'reservedCashMinor',
        'Terminal orders must release all cash and share reservations',
      );
    }
  }
});

orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      userId: { $type: 'objectId' },
      idempotencyKey: { $type: 'string' },
    },
  },
);
orderSchema.index({ instrumentId: 1, sequence: 1 }, { unique: true });
orderSchema.index({
  instrumentId: 1,
  isResting: 1,
  side: 1,
  status: 1,
  limitPriceMinor: 1,
  sequence: 1,
});
orderSchema.index({
  instrumentId: 1,
  isResting: 1,
  side: 1,
  status: 1,
  limitPriceMinor: -1,
  sequence: 1,
});
orderSchema.index({ accountId: 1, createdAt: -1 });
orderSchema.index({ userId: 1, createdAt: -1 });

const Order = mongoose.model('Order', orderSchema);

export default Order;
