import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createMarketStreamProcessor } from '../src/lib/marketStreamProcessor.js';

function makeQuote(symbol, { priceMinor = 142550, seq = 1, fencingToken = 1, checkpointId = 1 } = {}) {
  return {
    symbol,
    name: `${symbol} Corp`,
    priceMinor,
    price: Number((priceMinor / 100).toFixed(2)),
    previousCloseMinor: 142000,
    previousClose: 1420,
    changeMinor: priceMinor - 142000,
    change: Number(((priceMinor - 142000) / 100).toFixed(2)),
    changePercent: Number((((priceMinor - 142000) / 142000) * 100).toFixed(2)),
    seq,
    fencingToken,
    checkpointId,
    ts: '2026-12-18T10:00:00.000Z',
    simulated: true,
  };
}

function makeCandle(symbol, interval, { timestamp, closeMinor = 142550, isFinal = false, seq = 1, fencingToken = 1, checkpointId = 1 } = {}) {
  return {
    symbol,
    interval,
    fencingToken,
    checkpointId,
    seq,
    ts: timestamp,
    simulated: true,
    candle: {
      symbol,
      interval,
      timestamp,
      openMinor: 142500,
      highMinor: Math.max(142500, closeMinor),
      lowMinor: Math.min(142500, closeMinor),
      closeMinor,
      open: 1425,
      high: Number((Math.max(142500, closeMinor) / 100).toFixed(2)),
      low: Number((Math.min(142500, closeMinor) / 100).toFixed(2)),
      close: Number((closeMinor / 100).toFixed(2)),
      volume: 500,
      isFinal,
      origin: 'LIVE',
      simulated: true,
    },
  };
}

describe('TradeX Phase 2D — marketStreamProcessor', () => {
  it('buffers live events arriving before snapshot and drains in strict rollover + seq order without losing updates', () => {
    const processor = createMarketStreamProcessor();
    processor.markPending(['INDV', 'ARVA']);

    assert.equal(processor.isPending('INDV'), true);

    // Live events arrive out-of-order / before snapshot
    assert.equal(
      processor.receiveLiveEvent(
        'quote',
        makeQuote('INDV', { priceMinor: 143000, fencingToken: 1, checkpointId: 2, seq: 5 }),
      ).action,
      'BUFFERED',
    );
    assert.equal(
      processor.receiveLiveEvent(
        'candle',
        makeCandle('INDV', '1m', {
          timestamp: '2026-12-18T10:01:00.000Z',
          closeMinor: 143000,
          isFinal: false,
          fencingToken: 1,
          checkpointId: 2,
          seq: 5,
        }),
      ).action,
      'BUFFERED',
    );
    assert.equal(
      processor.receiveLiveEvent(
        'candle',
        makeCandle('INDV', '1m', {
          timestamp: '2026-12-18T10:00:00.000Z',
          closeMinor: 142800,
          isFinal: true,
          fencingToken: 1,
          checkpointId: 2,
          seq: 5,
        }),
      ).action,
      'BUFFERED',
    );
    assert.equal(
      processor.receiveLiveEvent(
        'quote',
        makeQuote('ARVA', { priceMinor: 68900, fencingToken: 1, checkpointId: 2, seq: 3 }),
      ).action,
      'BUFFERED',
    );

    assert.equal(processor.getBufferLength('INDV'), 3);
    assert.equal(processor.getBufferLength('ARVA'), 1);

    // Authoritative older baseline snapshot arrives (seq=3, checkpointId=1)
    const result = processor.applySnapshot({
      snapshots: [
        {
          symbol: 'INDV',
          fencingToken: 1,
          checkpointId: 1,
          seq: 3,
          timestamp: '2026-12-18T10:00:00.000Z',
          quote: makeQuote('INDV', { priceMinor: 142600, seq: 3 }),
          formingCandles: {
            '1m': makeCandle('INDV', '1m', { timestamp: '2026-12-18T10:00:00.000Z', closeMinor: 142600 }).candle,
          },
        },
      ],
    });

    assert.deepEqual(result.changedSymbols, ['INDV']);
    assert.deepEqual(result.recoverySymbols, []);
    assert.equal(processor.isPending('INDV'), false);
    assert.equal(processor.isPending('ARVA'), true);

    const indv = processor.getSymbolState('INDV');
    assert.equal(indv.seq, 5);
    assert.equal(indv.checkpointId, 2);
    assert.equal(indv.quote.priceMinor, 143000);
    assert.equal(indv.finalizedCandles['1m'].closeMinor, 142800);
    assert.equal(indv.formingCandles['1m'].closeMinor, 143000);
  });

  it('prevents older snapshot from overwriting strictly newer committed local state', () => {
    const processor = createMarketStreamProcessor();

    processor.receiveLiveEvent(
      'quote',
      makeQuote('INDV', { priceMinor: 145000, fencingToken: 2, checkpointId: 5, seq: 1020 }),
    );

    // Delayed / older snapshot with fencingToken=2, seq=1010 arrives (e.g. from redundant ack/re-read)
    processor.applySnapshot({
      snapshots: [
        {
          symbol: 'INDV',
          fencingToken: 2,
          checkpointId: 4,
          seq: 1010,
          quote: makeQuote('INDV', { priceMinor: 141000, fencingToken: 2, seq: 1010 }),
          formingCandles: {},
        },
      ],
    });

    const indv = processor.getSymbolState('INDV');
    assert.equal(indv.seq, 1020);
    assert.equal(indv.quote.priceMinor, 145000);

    // Even lower fencingToken snapshot cannot downgrade state
    processor.applySnapshot({
      snapshots: [
        {
          symbol: 'INDV',
          fencingToken: 1,
          checkpointId: 99,
          seq: 99999,
          quote: makeQuote('INDV', { priceMinor: 100000, fencingToken: 1, seq: 99999 }),
          formingCandles: {},
        },
      ],
    });
    assert.equal(processor.getSymbolState('INDV').fencingToken, 2);
    assert.equal(processor.getSymbolState('INDV').quote.priceMinor, 145000);
  });

  it('rejects stale epochs, suppresses duplicates, allows seq/checkpointId jumps without recovery, and triggers recovery on higher fencingToken', () => {
    const processor = createMarketStreamProcessor();

    processor.applySnapshot({
      snapshots: [
        {
          symbol: 'INDV',
          fencingToken: 1,
          checkpointId: 1,
          seq: 2,
          quote: makeQuote('INDV', { priceMinor: 142550, fencingToken: 1, checkpointId: 1, seq: 2 }),
          formingCandles: {},
        },
      ],
    });

    // Duplicate echo of snapshot's exact (fencingToken, checkpointId, seq) suppressed cleanly for quote
    assert.equal(
      processor.receiveLiveEvent(
        'quote',
        makeQuote('INDV', { priceMinor: 142550, fencingToken: 1, checkpointId: 1, seq: 2 }),
      ).action,
      'DUPLICATE_IGNORED',
    );

    // Valid jump in both seq (2 -> 6) and checkpointId (1 -> 4) within same fencingToken must NOT trigger recovery
    const jumpOutcome = processor.receiveLiveEvent(
      'quote',
      makeQuote('INDV', { priceMinor: 142900, fencingToken: 1, checkpointId: 4, seq: 6 }),
    );
    assert.equal(jumpOutcome.action, 'APPLIED');
    assert.equal(jumpOutcome.needsRecovery, false);
    assert.equal(processor.getSymbolState('INDV').seq, 6);
    assert.equal(processor.getSymbolState('INDV').checkpointId, 4);

    // Stale fencingToken rejected
    assert.equal(
      processor.receiveLiveEvent(
        'quote',
        makeQuote('INDV', { priceMinor: 100000, fencingToken: 0, checkpointId: 99, seq: 999 }),
      ).action,
      'STALE_EPOCH_REJECTED',
    );

    // Stale seq inside same epoch ignored
    assert.equal(
      processor.receiveLiveEvent(
        'quote',
        makeQuote('INDV', { priceMinor: 100000, fencingToken: 1, checkpointId: 5, seq: 5 }),
      ).action,
      'STALE_EVENT_IGNORED',
    );

    // Higher fencingToken indicates new leader epoch -> resets dedup state and triggers recovery
    const newLeaderOutcome = processor.receiveLiveEvent(
      'quote',
      makeQuote('INDV', { priceMinor: 143100, fencingToken: 2, checkpointId: 1, seq: 1007 }),
    );
    assert.equal(newLeaderOutcome.action, 'APPLIED');
    assert.equal(newLeaderOutcome.newLeaderEpoch, true);
    assert.equal(newLeaderOutcome.needsRecovery, true);
    assert.equal(processor.getSymbolState('INDV').fencingToken, 2);
    assert.equal(processor.getSymbolState('INDV').checkpointId, 1);
    assert.equal(processor.getSymbolState('INDV').seq, 1007);
  });

  it('bounds pending buffer length per symbol to prevent unbounded growth', () => {
    const processor = createMarketStreamProcessor({ maxBufferPerSymbol: 3 });
    processor.markPending(['INDV']);

    for (let i = 1; i <= 5; i += 1) {
      processor.receiveLiveEvent(
        'quote',
        makeQuote('INDV', { priceMinor: 142500 + i * 5, fencingToken: 1, checkpointId: i, seq: i }),
      );
    }
    assert.equal(processor.getBufferLength('INDV'), 3);

    processor.applySnapshot({
      snapshots: [
        {
          symbol: 'INDV',
          fencingToken: 1,
          checkpointId: 0,
          seq: 0,
          quote: makeQuote('INDV', { priceMinor: 142500, seq: 0 }),
          formingCandles: {},
        },
      ],
    });
    assert.equal(processor.getSymbolState('INDV').seq, 5);
  });
});
