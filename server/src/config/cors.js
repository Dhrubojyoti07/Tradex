import { AppError } from '../utils/appError.js';

export function normalizeOrigin(origin) {
  if (!origin || typeof origin !== 'string') {
    return '';
  }
  return origin.trim().replace(/\/+$/, '');
}

export function parseAllowedOrigins(rawOrigins = process.env.CLIENT_URL) {
  const source = rawOrigins || 'http://localhost:5173';
  const list = Array.isArray(source) ? source : String(source).split(',');
  const normalized = list.map(normalizeOrigin).filter(Boolean);
  return normalized.length > 0 ? normalized : ['http://localhost:5173'];
}

export function createCorsOriginChecker(rawOrigins) {
  let cachedRawKey = null;
  let cachedSet = null;

  const getAllowedSet = () => {
    const currentRaw =
      rawOrigins !== undefined ? rawOrigins : process.env.CLIENT_URL || '';
    const cacheKey = Array.isArray(currentRaw)
      ? currentRaw.join(',')
      : String(currentRaw);

    if (!cachedSet || cachedRawKey !== cacheKey) {
      cachedRawKey = cacheKey;
      cachedSet = new Set(parseAllowedOrigins(currentRaw));
    }
    return cachedSet;
  };

  return (origin, callback) => {
    // Allow non-browser / same-origin requests without an Origin header
    if (!origin) {
      callback(null, true);
      return;
    }

    const normalized = normalizeOrigin(origin);
    if (getAllowedSet().has(normalized)) {
      callback(null, true);
      return;
    }

    callback(new AppError(`Origin ${normalized} not allowed by CORS`, 403));
  };
}
