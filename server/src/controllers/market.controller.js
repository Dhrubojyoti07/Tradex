import {
  getBatchQuotesFromDb,
  getCandleHistoryFromDb,
  getInstrumentQuoteFromDb,
  getMarketStatusSnapshot,
  listInstrumentsFromDb,
} from '../services/marketQuery.service.js';

export async function getMarketStatus(_req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const data = await getMarketStatusSnapshot();
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getInstruments(req, res, next) {
  try {
    const result = await listInstrumentsFromDb(req.validatedQuery);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getInstrumentBySymbol(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const instrument = await getInstrumentQuoteFromDb(req.validatedParams.symbol);
    return res.status(200).json({
      success: true,
      simulated: true,
      instrument,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getBatchQuotes(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const result = await getBatchQuotesFromDb(req.validatedQuery.symbols);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getInstrumentCandles(req, res, next) {
  try {
    const result = await getCandleHistoryFromDb({
      symbol: req.validatedParams.symbol,
      ...req.validatedQuery,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}
