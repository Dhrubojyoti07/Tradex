import { apiClient } from '@/lib/axios';

export async function fetchMarketStatus() {
  const response = await apiClient.get('/markets/status');
  return response.data;
}

export async function fetchInstruments({
  q = '',
  sector = '',
  category = '',
  page = 1,
  limit = 20,
} = {}) {
  const params = {
    page,
    limit,
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(sector ? { sector } : {}),
    ...(category ? { category } : {}),
  };
  const response = await apiClient.get('/markets/instruments', { params });
  return response.data;
}

export async function fetchInstrumentDetail(symbol) {
  const response = await apiClient.get(
    `/markets/instruments/${encodeURIComponent(symbol)}`,
  );
  return response.data?.instrument ?? null;
}

export async function fetchBatchQuotes(symbols = []) {
  if (!symbols.length) {
    return { simulated: true, quotes: [], missingSymbols: [] };
  }
  const response = await apiClient.get('/markets/quotes', {
    params: { symbols: symbols.join(',') },
  });
  return response.data;
}

export async function fetchInstrumentCandles({
  symbol,
  interval = '1m',
  limit = 120,
  before,
}) {
  const params = {
    interval,
    limit,
    ...(before ? { before } : {}),
  };
  const response = await apiClient.get(
    `/markets/instruments/${encodeURIComponent(symbol)}/candles`,
    { params },
  );
  return response.data;
}

export async function fetchWatchlist() {
  const response = await apiClient.get('/watchlist');
  return response.data;
}

export async function addWatchlistSymbol(symbol) {
  const response = await apiClient.post('/watchlist', { symbol });
  return response.data;
}

export async function removeWatchlistSymbol(symbol) {
  const response = await apiClient.delete(
    `/watchlist/${encodeURIComponent(symbol)}`,
  );
  return response.data;
}
