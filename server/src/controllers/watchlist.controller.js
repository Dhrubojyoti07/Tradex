import {
  addSymbolToWatchlist,
  getUserWatchlist,
  removeSymbolFromWatchlist,
} from '../services/watchlist.service.js';

export async function getWatchlist(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    const result = await getUserWatchlist(req.user.id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function addWatchlistSymbol(req, res, next) {
  try {
    const result = await addSymbolToWatchlist(
      req.user.id,
      req.validatedBody.symbol,
    );
    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeWatchlistSymbol(req, res, next) {
  try {
    const result = await removeSymbolFromWatchlist(
      req.user.id,
      req.validatedParams.symbol,
    );
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}
