import mongoose from 'mongoose';

export const MAX_WATCHLIST_SYMBOLS = 30;
const SYMBOL_PATTERN = /^[A-Z0-9]{2,12}$/;

const watchlistSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    symbols: {
      type: [String],
      default: [],
      set(values) {
        if (!Array.isArray(values)) {
          return values;
        }
        return values.map((entry) => String(entry).trim().toUpperCase());
      },
      validate: [
        {
          validator(values) {
            return Array.isArray(values) && values.length <= MAX_WATCHLIST_SYMBOLS;
          },
          message: `Watchlist cannot contain more than ${MAX_WATCHLIST_SYMBOLS} symbols`,
        },
        {
          validator(values) {
            return (
              Array.isArray(values) &&
              values.every((symbol) => typeof symbol === 'string' && SYMBOL_PATTERN.test(symbol))
            );
          },
          message: 'Every watchlist symbol must be 2-12 uppercase alphanumeric characters',
        },
        {
          validator(values) {
            return Array.isArray(values) && new Set(values).size === values.length;
          },
          message: 'Watchlist symbols must be unique',
        },
      ],
    },
  },
  {
    collection: 'tradex_watchlists',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

const Watchlist = mongoose.model('Watchlist', watchlistSchema);

export default Watchlist;
