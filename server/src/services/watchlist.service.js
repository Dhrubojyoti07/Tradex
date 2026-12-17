import Instrument from '../models/instrument.model.js';
import Watchlist, { MAX_WATCHLIST_SYMBOLS } from '../models/watchlist.model.js';
import { AppError } from '../utils/appError.js';
import { serializeInstrumentQuote } from './marketQuery.service.js';

async function hydrateWatchlistResponse(watchlistDoc) {
  const symbols = watchlistDoc?.symbols || [];
  if (symbols.length === 0) {
    return {
      simulated: true,
      symbols: [],
      items: [],
    };
  }

  const instruments = await Instrument.find({ symbol: { $in: symbols } }).lean();
  const bySymbol = new Map(
    instruments.map((doc) => [doc.symbol, serializeInstrumentQuote(doc)]),
  );

  const items = symbols
    .map((symbol) => bySymbol.get(symbol))
    .filter(Boolean);

  return {
    simulated: true,
    symbols,
    items,
  };
}

export async function getUserWatchlist(userId) {
  const watchlist = await Watchlist.findOne({ userId }).lean();
  return hydrateWatchlistResponse(watchlist);
}

export async function addSymbolToWatchlist(userId, rawSymbol) {
  const symbol = String(rawSymbol).trim().toUpperCase();

  const exists = await Instrument.exists({
    symbol,
    tradingStatus: 'ACTIVE',
  });
  if (!exists) {
    throw new AppError(`Simulated instrument ${symbol} not found`, 404);
  }

  // Concurrent-safe watchlist document initialization
  try {
    await Watchlist.updateOne(
      { userId },
      { $setOnInsert: { userId, symbols: [] } },
      { upsert: true },
    );
  } catch (err) {
    if (err?.code !== 11000) {
      throw err;
    }
    await Watchlist.findOne({ userId }).lean();
  }

  // Atomic conditional push enforcing uniqueness and max 30 symbols at DB level
  const updated = await Watchlist.findOneAndUpdate(
    {
      userId,
      symbols: { $ne: symbol },
      $expr: { $lt: [{ $size: '$symbols' }, MAX_WATCHLIST_SYMBOLS] },
    },
    { $push: { symbols: symbol } },
    { returnDocument: 'after', runValidators: true },
  ).lean();

  if (!updated) {
    const existing = await Watchlist.findOne({ userId }).lean();
    if (existing?.symbols?.includes(symbol)) {
      throw new AppError(`${symbol} is already in your watchlist`, 409);
    }
    if ((existing?.symbols?.length ?? 0) >= MAX_WATCHLIST_SYMBOLS) {
      throw new AppError(
        `Watchlist cannot exceed ${MAX_WATCHLIST_SYMBOLS} symbols`,
        400,
      );
    }
    throw new AppError('Unable to update watchlist', 409);
  }

  return hydrateWatchlistResponse(updated);
}

export async function removeSymbolFromWatchlist(userId, rawSymbol) {
  const symbol = String(rawSymbol).trim().toUpperCase();
  const updated = await Watchlist.findOneAndUpdate(
    { userId },
    { $pull: { symbols: symbol } },
    { returnDocument: 'after' },
  ).lean();

  return hydrateWatchlistResponse(updated);
}
