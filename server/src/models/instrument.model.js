import mongoose from 'mongoose';

function isPositiveSafeInt(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInt(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

const positiveSafeIntValidator = {
  validator: isPositiveSafeInt,
  message: '{PATH} must be a positive safe integer (minor units)',
};

const nonNegativeSafeIntValidator = {
  validator: isNonNegativeSafeInt,
  message: '{PATH} must be a non-negative safe integer',
};

const MINOR_PRICE_FIELDS = [
  'initialPriceMinor',
  'currentPriceMinor',
  'previousCloseMinor',
  'sessionOpenMinor',
  'sessionHighMinor',
  'sessionLowMinor',
];

const instrumentSchema = new mongoose.Schema(
  {
    symbol: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      minlength: 2,
      maxlength: 12,
      match: /^[A-Z0-9]+$/,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    category: {
      type: String,
      required: true,
      enum: ['SIM_LARGE', 'SIM_MID', 'SIM_GROWTH'],
    },
    sector: {
      type: String,
      required: true,
      enum: [
        'Technology',
        'Energy',
        'Financials',
        'Infrastructure',
        'Healthcare',
        'Automotive',
        'Consumer',
      ],
    },
    precision: {
      type: Number,
      required: true,
      default: 2,
      enum: [2],
    },
    minorUnitScale: {
      type: Number,
      required: true,
      default: 100,
      enum: [100],
    },
    tickSizeMinor: {
      type: Number,
      required: true,
      default: 5,
      validate: positiveSafeIntValidator,
    },
    initialPriceMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    currentPriceMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    previousCloseMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    sessionOpenMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    sessionHighMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    sessionLowMinor: {
      type: Number,
      required: true,
      validate: positiveSafeIntValidator,
    },
    sessionVolume: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    latentPrice: {
      type: Number,
      required: true,
      validate: {
        validator(v) {
          return typeof v === 'number' && Number.isFinite(v) && v > 0;
        },
        message: 'latentPrice must be a finite positive number',
      },
    },
    annualVolatility: {
      type: Number,
      required: true,
      min: 0.01,
      max: 2.0,
    },
    meanReversionKappa: {
      type: Number,
      required: true,
      default: 2.5,
      min: 0.05,
      max: 20.0,
    },
    seedOffset: {
      type: Number,
      required: true,
      validate: nonNegativeSafeIntValidator,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      validate: nonNegativeSafeIntValidator,
    },
    tradingStatus: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'HALTED'],
      default: 'ACTIVE',
    },
    lastTickAt: {
      type: Date,
      default: null,
    },
    lastFencingToken: {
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
    source: {
      type: String,
      required: true,
      default: 'TRADEX_SIM',
      enum: ['TRADEX_SIM'],
    },
  },
  {
    collection: 'tradex_instruments',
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

instrumentSchema.pre('validate', function validateInstrumentConsistency() {
  if (isPositiveSafeInt(this.tickSizeMinor)) {
    for (const field of MINOR_PRICE_FIELDS) {
      const value = this[field];
      if (isPositiveSafeInt(value) && value % this.tickSizeMinor !== 0) {
        this.invalidate(
          field,
          `${field} (${value}) must be an integer multiple of tickSizeMinor (${this.tickSizeMinor})`,
        );
      }
    }
  }

  if (
    isPositiveSafeInt(this.sessionLowMinor) &&
    isPositiveSafeInt(this.sessionHighMinor) &&
    this.sessionLowMinor > this.sessionHighMinor
  ) {
    this.invalidate(
      'sessionLowMinor',
      'sessionLowMinor cannot exceed sessionHighMinor',
    );
  }
});

instrumentSchema.index({ sector: 1, tradingStatus: 1 });
instrumentSchema.index({ category: 1 });
instrumentSchema.index({ name: 1, symbol: 1 });

const Instrument = mongoose.model('Instrument', instrumentSchema);

export default Instrument;
