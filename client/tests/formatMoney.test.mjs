import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMinorInr,
  inputRupeesToMinor,
  minorToInputRupees,
} from '../src/lib/formatMoney.js';

describe('TradeX Frontend Money Formatting', () => {
  it('formats integer paise minor units cleanly in INR', () => {
    assert.equal(formatMinorInr(10000000), '₹1,00,000.00');
    assert.equal(formatMinorInr(142550), '₹1,425.50');
    assert.equal(formatMinorInr(500, { withSign: true }), '+₹5.00');
    assert.equal(formatMinorInr(-2500, { withSign: true }), '-₹25.00');
    assert.equal(formatMinorInr(null), '—');
  });

  it('converts between rupee input strings and integer minor units without floats', () => {
    assert.equal(minorToInputRupees(142550), '1425.50');
    assert.equal(inputRupeesToMinor('1425.50'), 142550);
    assert.equal(inputRupeesToMinor('100'), 10000);
    assert.equal(inputRupeesToMinor('10.123'), null);
    assert.equal(inputRupeesToMinor('-5'), null);
  });
});
