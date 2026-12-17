export const CANDLE_INTERVALS = Object.freeze(['1m', '5m', '15m', '1h', '1d']);

export const INTERVAL_DURATION_MS = Object.freeze({
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '1d': 86_400_000,
});

export const CANDLE_RETENTION_MS = Object.freeze({
  '1m': 7 * 86_400_000,
  '5m': 14 * 86_400_000,
  '15m': 30 * 86_400_000,
  '1h': 90 * 86_400_000,
  '1d': 365 * 86_400_000,
});

function toEpochMs(timestamp) {
  const ms = timestamp instanceof Date ? timestamp.getTime() : timestamp;
  if (!Number.isSafeInteger(ms) || ms < 0) {
    throw new RangeError('timestamp must be a valid Date or non-negative integer epoch ms');
  }
  return ms;
}

function assertValidInterval(interval) {
  if (!Object.hasOwn(INTERVAL_DURATION_MS, interval)) {
    throw new RangeError(`Unsupported candle interval: ${String(interval)}`);
  }
}

function assertValidPriceMinor(priceMinor) {
  if (!Number.isSafeInteger(priceMinor) || priceMinor <= 0) {
    throw new TypeError('Candle priceMinor must be a positive safe integer (minor units)');
  }
}

function assertValidVolume(volume) {
  if (!Number.isSafeInteger(volume) || volume < 0) {
    throw new TypeError('Candle volume must be a non-negative safe integer');
  }
}

/**
 * Align any UTC timestamp to the exact start millisecond of the requested candle bucket.
 * For 1d, aligns explicitly to 00:00:00.000 UTC of that calendar day.
 */
export function alignBucketUtc(timestamp, interval) {
  assertValidInterval(interval);
  const ms = toEpochMs(timestamp);

  if (interval === '1d') {
    const d = new Date(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
  }

  const duration = INTERVAL_DURATION_MS[interval];
  return Math.floor(ms / duration) * duration;
}

/**
 * Compute TTL expiration Date for a candle bucket based on configured interval retention.
 */
export function computeCandleExpireAt(timestamp, interval) {
  assertValidInterval(interval);
  const bucketMs = alignBucketUtc(timestamp, interval);
  return new Date(bucketMs + CANDLE_RETENTION_MS[interval]);
}

/**
 * Construct an immutable forming candle bucket initialized from integer minor units.
 */
export function createCandleBucket({
  symbol,
  interval,
  timestamp,
  priceMinor,
  volume = 0,
  origin = 'LIVE',
}) {
  assertValidInterval(interval);
  assertValidPriceMinor(priceMinor);
  assertValidVolume(volume);

  const normalizedSymbol = String(symbol || '').trim().toUpperCase();
  if (!normalizedSymbol) {
    throw new TypeError('Candle symbol is required');
  }

  const bucketMs = alignBucketUtc(timestamp, interval);

  return {
    symbol: normalizedSymbol,
    interval,
    timestamp: new Date(bucketMs),
    timestampMs: bucketMs,
    openMinor: priceMinor,
    highMinor: priceMinor,
    lowMinor: priceMinor,
    closeMinor: priceMinor,
    volume,
    isFinal: false,
    isSimulated: true,
    origin,
  };
}

/**
 * Apply one tick (integer priceMinor + volumeDelta) to a single active bucket.
 * Handles in-bucket OHLCV accumulation and bucket rollover finalization deterministically.
 */
export function applyTickToBucket({
  activeBucket,
  symbol,
  interval,
  timestamp,
  priceMinor,
  volumeDelta = 0,
  origin = 'LIVE',
}) {
  assertValidInterval(interval);
  assertValidPriceMinor(priceMinor);
  assertValidVolume(volumeDelta);

  const bucketMs = alignBucketUtc(timestamp, interval);

  if (!activeBucket) {
    return {
      activeBucket: createCandleBucket({
        symbol,
        interval,
        timestamp: bucketMs,
        priceMinor,
        volume: volumeDelta,
        origin,
      }),
      finalizedBucket: null,
      rolledOver: false,
    };
  }

  if (bucketMs < activeBucket.timestampMs) {
    throw new RangeError(
      `Out-of-order candle timestamp ${bucketMs} < active ${activeBucket.timestampMs} (${interval})`,
    );
  }

  if (bucketMs > activeBucket.timestampMs) {
    const finalizedBucket = {
      ...activeBucket,
      isFinal: true,
    };
    const nextBucket = createCandleBucket({
      symbol,
      interval,
      timestamp: bucketMs,
      priceMinor,
      volume: volumeDelta,
      origin,
    });

    return {
      activeBucket: nextBucket,
      finalizedBucket,
      rolledOver: true,
    };
  }

  return {
    activeBucket: {
      ...activeBucket,
      highMinor: Math.max(activeBucket.highMinor, priceMinor),
      lowMinor: Math.min(activeBucket.lowMinor, priceMinor),
      closeMinor: priceMinor,
      volume: activeBucket.volume + volumeDelta,
    },
    finalizedBucket: null,
    rolledOver: false,
  };
}

/**
 * Apply a single tick across all requested UTC candle intervals simultaneously.
 */
export function applyTickAcrossIntervals({
  activeBucketsByInterval = {},
  symbol,
  timestamp,
  priceMinor,
  volumeDelta = 0,
  intervals = CANDLE_INTERVALS,
  origin = 'LIVE',
}) {
  const nextBuckets = { ...activeBucketsByInterval };
  const finalizedCandles = [];

  for (const interval of intervals) {
    const { activeBucket, finalizedBucket } = applyTickToBucket({
      activeBucket: nextBuckets[interval] || null,
      symbol,
      interval,
      timestamp,
      priceMinor,
      volumeDelta,
      origin,
    });

    nextBuckets[interval] = activeBucket;
    if (finalizedBucket) {
      finalizedCandles.push(finalizedBucket);
    }
  }

  return {
    activeBucketsByInterval: nextBuckets,
    finalizedCandles,
  };
}
