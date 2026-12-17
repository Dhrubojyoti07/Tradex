import mongoose from 'mongoose';

const idempotencyKeySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    scope: {
      type: String,
      required: true,
      enum: ['CREATE_ORDER'],
      default: 'CREATE_ORDER',
    },
    key: {
      type: String,
      required: true,
      trim: true,
      minlength: 12,
      maxlength: 80,
    },
    requestHash: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['COMPLETED'],
      default: 'COMPLETED',
    },
    statusCode: {
      type: Number,
      required: true,
    },
    responsePayload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    expireAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'tradex_idempotency_keys',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

idempotencyKeySchema.index({ userId: 1, scope: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

const IdempotencyKey = mongoose.model('IdempotencyKey', idempotencyKeySchema);

export default IdempotencyKey;
