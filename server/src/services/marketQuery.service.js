import { minorToDecimal } from '../engine/gbmEngine.js';
import Instrument from '../models/instrument.model.js';
import Candle from '../models/candle.model.js';
import MarketState from '../models/marketState.model.js';
import { AppError } from '../utils/appError.js';
import { marketSimulationManager } from './marketSimulation.service.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeInstrumentQuote(doc) {
  const precision = doc.precision ?? 2;
  const scale = doc.minorUnitScale ?? 100;
  const changeMinor = doc.currentPriceMinor - doc.previousCloseMinor;
  const changePercent =
    doc.previousCloseMinor > 0
      ? Number(((changeMinor / doc.previousCloseMinor) * 100).toFixed(2))
      : 0;

  return {
    symbol: doc.symbol,
    name: doc.name,
    category: doc.category,
    sector: doc.sector,
    precision,
    minorUnitScale: scale,
    tickSizeMinor: doc.tickSizeMinor,
    priceMinor: doc.currentPriceMinor,
    price: minorToDecimal(doc.currentPriceMinor, precision, scale),
    previousCloseMinor: doc.previousCloseMinor,
    previousClose: minorToDecimal(doc.previousCloseMinor, precision, scale),
    changeMinor,
    change: minorToDecimal(changeMinor, precision, scale),
    changePercent,
    sessionOpenMinor: doc.sessionOpenMinor,
    sessionOpen: minorToDecimal(doc.sessionOpenMinor, precision, scale),
    sessionHighMinor: doc.sessionHighMinor,
    sessionHigh: minorToDecimal(doc.sessionHighMinor, precision, scale),
    sessionLowMinor: doc.sessionLowMinor,
    sessionLow: minorToDecimal(doc.sessionLowMinor, precision, scale),
    sessionVolume: doc.sessionVolume,
    tradingStatus: doc.tradingStatus,
    seq: doc.seq,
    lastTickAt: doc.lastTickAt || null,
    simulated: true,
    isSimulated: true,
    source: doc.source || 'TRADEX_SIM',
  };
}

export function serializeCandle(doc, precision = 2, scale = 100) {
  return {
    symbol: doc.symbol,
    interval: doc.interval,
    timestamp: doc.timestamp,
    openMinor: doc.openMinor,
    highMinor: doc.highMinor,
    lowMinor: doc.lowMinor,
    closeMinor: doc.closeMinor,
    open: minorToDecimal(doc.openMinor, precision, scale),
    high: minorToDecimal(doc.highMinor, precision, scale),
    low: minorToDecimal(doc.lowMinor, precision, scale),
    close: minorToDecimal(doc.closeMinor, precision, scale),
    volume: doc.volume,
    isFinal: Boolean(doc.isFinal),
    origin: doc.origin || 'LIVE',
    simulated: true,
    isSimulated: true,
  };
}

export async function getMarketStatusSnapshot() {
  const doc = await MarketState.findOne({ key: 'global' }).lean();
  const localSummary = marketSimulationManager.getSnapshotSummary();
  const now = new Date();

  const hasValidLease = Boolean(
    doc &&
      doc.leaderInstanceId &&
      doc.leaseExpiresAt &&
      new Date(doc.leaseExpiresAt).getTime() > now.getTime(),
  );

  let effectiveStatus = 'PAUSED';
  let pauseReason = doc?.pauseReason || null;

  if (!doc && localSummary.pauseReason === 'TRANSACTIONS_UNAVAILABLE') {
    pauseReason = 'TRANSACTIONS_UNAVAILABLE';
  } else if (!hasValidLease) {
    pauseReason = pauseReason || 'NO_ACTIVE_LEADER';
  } else if (doc.status === 'OPEN') {
    effectiveStatus = 'OPEN';
    pauseReason = null;
  }

  return {
    simulated: true,
    isSimulated: true,
    status: effectiveStatus,
    pauseReason,
    tickIntervalMs: doc?.tickIntervalMs ?? 1500,
    sessionNumber: doc?.sessionNumber ?? 1,
    lastFlushAt: doc?.lastFlushAt || null,
    serverTime: now.toISOString(),
  };
}

export async function listInstrumentsFromDb({ q = '', sector, category, page = 1, limit = 20 }) {
  const filter = { tradingStatus: 'ACTIVE' };

  if (sector) {
    filter.sector = sector;
  }
  if (category) {
    filter.category = category;
  }
  if (q) {
    const pattern = new RegExp(escapeRegExp(q), 'i');
    filter.$or = [{ symbol: pattern }, { name: pattern }];
  }

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    Instrument.find(filter).sort({ symbol: 1 }).skip(skip).limit(limit).lean(),
    Instrument.countDocuments(filter),
  ]);

  return {
    simulated: true,
    instruments: docs.map(serializeInstrumentQuote),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getInstrumentQuoteFromDb(symbol) {
  const doc = await Instrument.findOne({ symbol }).lean();
  if (!doc) {
    throw new AppError(`Simulated instrument ${symbol} not found`, 404);
  }
  return serializeInstrumentQuote(doc);
}

export async function getBatchQuotesFromDb(symbols) {
  const docs = await Instrument.find({ symbol: { $in: symbols } }).lean();
  const bySymbol = new Map(docs.map((doc) => [doc.symbol, serializeInstrumentQuote(doc)]));

  const quotes = [];
  const missingSymbols = [];

  for (const symbol of symbols) {
    const quote = bySymbol.get(symbol);
    if (quote) {
      quotes.push(quote);
    } else {
      missingSymbols.push(symbol);
    }
  }

  return {
    simulated: true,
    quotes,
    missingSymbols,
  };
}

export async function getCandleHistoryFromDb({ symbol, interval, limit = 120, before }) {
  const instrument = await Instrument.findOne({ symbol }).lean();
  if (!instrument) {
    throw new AppError(`Simulated instrument ${symbol} not found`, 404);
  }

  const filter = { symbol, interval };
  if (before) {
    filter.timestamp = { $lt: new Date(before) };
  }

  const docs = await Candle.find(filter)
    .sort({ timestamp: -1 })
    .limit(limit)
    .lean();

  const chronological = docs
    .reverse()
    .map((doc) =>
      serializeCandle(doc, instrument.precision, instrument.minorUnitScale),
    );

  return {
    simulated: true,
    symbol,
    interval,
    candles: chronological,
  };
}
