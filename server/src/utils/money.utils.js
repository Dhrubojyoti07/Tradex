import Decimal from 'decimal.js';
import { AppError } from './appError.js';

export const MoneyDecimal = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_EVEN,
});

export const MINOR_UNIT_SCALE = 100;
export const DEFAULT_INITIAL_CASH_MINOR = 10_000_000; // ₹100,000.00 virtual INR
export const DEFAULT_SYSTEM_CASH_BUDGET_MINOR = 1_000_000_000; // ₹10,000,000.00 virtual INR
export const DEFAULT_FEE_BPS = 10; // 0.10% simulated brokerage/fee
export const DEFAULT_MARKET_SLIPPAGE_BPS = 200; // 2.00% simulated market buy collar
export const DEFAULT_MAX_ORDER_QUANTITY = 100_000;

export function getConfiguredInitialCashMinor() {
  const raw = process.env.TRADEX_INITIAL_CASH_MINOR;
  if (raw === undefined || raw === '') {
    return DEFAULT_INITIAL_CASH_MINOR;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new AppError(
      'TRADEX_INITIAL_CASH_MINOR must be a positive safe integer',
      500,
    );
  }
  return parsed;
}

export function getConfiguredSystemCashBudgetMinor() {
  const raw = process.env.SIM_LIQUIDITY_CASH_BUDGET_MINOR;
  if (raw === undefined || raw === '') {
    return DEFAULT_SYSTEM_CASH_BUDGET_MINOR;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new AppError(
      'SIM_LIQUIDITY_CASH_BUDGET_MINOR must be a positive safe integer',
      500,
    );
  }
  return parsed;
}

export function getFeeBps() {
  const raw = process.env.TRADEX_FEE_BPS;
  if (raw === undefined || raw === '') {
    return DEFAULT_FEE_BPS;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 1000) {
    throw new AppError(
      'TRADEX_FEE_BPS must be an integer between 0 and 1000',
      500,
    );
  }
  return parsed;
}

export function getMarketSlippageBps() {
  const raw = process.env.TRADEX_MARKET_SLIPPAGE_BPS;
  if (raw === undefined || raw === '') {
    return DEFAULT_MARKET_SLIPPAGE_BPS;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 2000) {
    throw new AppError(
      'TRADEX_MARKET_SLIPPAGE_BPS must be an integer between 0 and 2000',
      500,
    );
  }
  return parsed;
}

export function assertSafeInteger(value, label = 'value') {
  if (!Number.isSafeInteger(value)) {
    throw new AppError(`${label} must be a safe integer`, 400);
  }
  return value;
}

export function assertPositiveSafeInteger(value, label = 'value') {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(`${label} must be a positive safe integer`, 400);
  }
  return value;
}

export function assertNonNegativeSafeInteger(value, label = 'value') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError(`${label} must be a non-negative safe integer`, 400);
  }
  return value;
}

export function minorToDecimalString(minor) {
  assertSafeInteger(minor, 'minor');
  return new MoneyDecimal(minor).div(MINOR_UNIT_SCALE).toFixed(2);
}

export function minorToRupees(minor) {
  assertSafeInteger(minor, 'minor');
  return new MoneyDecimal(minor).div(MINOR_UNIT_SCALE).toNumber();
}

export function rupeesToMinor(rupees) {
  if (rupees === null || rupees === undefined || rupees === '') {
    throw new AppError('Price value is required', 400);
  }
  let dec;
  try {
    dec = new MoneyDecimal(rupees);
  } catch {
    throw new AppError('Invalid numeric monetary amount', 400);
  }
  if (!dec.isFinite()) {
    throw new AppError('Monetary amount must be finite', 400);
  }
  const minor = dec
    .mul(MINOR_UNIT_SCALE)
    .toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_EVEN)
    .toNumber();
  return assertSafeInteger(minor, 'rupeesToMinor');
}

export function snapPriceToTickMinor(priceMinor, tickSizeMinor = 5, mode = 'nearest') {
  assertPositiveSafeInteger(priceMinor, 'priceMinor');
  assertPositiveSafeInteger(tickSizeMinor, 'tickSizeMinor');
  const ratio = new MoneyDecimal(priceMinor).div(tickSizeMinor);
  let ticks;
  if (mode === 'ceil') {
    ticks = ratio.ceil();
  } else if (mode === 'floor') {
    ticks = ratio.floor();
  } else {
    ticks = ratio.toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_EVEN);
  }
  const snapped = Math.max(tickSizeMinor, ticks.mul(tickSizeMinor).toNumber());
  return assertPositiveSafeInteger(snapped, 'snappedPriceMinor');
}

export function assertTickAligned(priceMinor, tickSizeMinor = 5, label = 'limitPriceMinor') {
  assertPositiveSafeInteger(priceMinor, label);
  assertPositiveSafeInteger(tickSizeMinor, 'tickSizeMinor');
  if (priceMinor % tickSizeMinor !== 0) {
    throw new AppError(
      `${label} must be aligned to the instrument tick size (${tickSizeMinor} minor units)`,
      400,
    );
  }
  return priceMinor;
}

export function calculateGrossNotionalMinor(priceMinor, quantity) {
  assertPositiveSafeInteger(priceMinor, 'priceMinor');
  assertPositiveSafeInteger(quantity, 'quantity');
  const gross = new MoneyDecimal(priceMinor).mul(quantity);
  if (gross.gt(Number.MAX_SAFE_INTEGER)) {
    throw new AppError('Order notional exceeds safe arithmetic bounds', 400);
  }
  return gross.toNumber();
}

export function calculateFeeMinor(grossMinor, feeBps = getFeeBps()) {
  assertNonNegativeSafeInteger(grossMinor, 'grossMinor');
  if (!Number.isSafeInteger(feeBps) || feeBps < 0) {
    throw new AppError('feeBps must be a non-negative integer', 400);
  }
  if (grossMinor === 0 || feeBps === 0) {
    return 0;
  }
  const fee = new MoneyDecimal(grossMinor)
    .mul(feeBps)
    .div(10_000)
    .toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_EVEN)
    .toNumber();
  return assertNonNegativeSafeInteger(fee, 'feeMinor');
}

export function calculateBuyReservationMinor({
  limitPriceMinor,
  quantity,
  feeBps = getFeeBps(),
}) {
  const gross = calculateGrossNotionalMinor(limitPriceMinor, quantity);
  const fee = calculateFeeMinor(gross, feeBps);
  const total = new MoneyDecimal(gross).plus(fee);
  if (total.gt(Number.MAX_SAFE_INTEGER)) {
    throw new AppError('Order reservation exceeds safe arithmetic bounds', 400);
  }
  return total.toNumber();
}

export function calculateMarketBuySlippageCapMinor({
  referencePriceMinor,
  tickSizeMinor = 5,
  slippageBps = getMarketSlippageBps(),
}) {
  assertPositiveSafeInteger(referencePriceMinor, 'referencePriceMinor');
  assertPositiveSafeInteger(tickSizeMinor, 'tickSizeMinor');
  if (!Number.isSafeInteger(slippageBps) || slippageBps < 0) {
    throw new AppError('slippageBps must be a non-negative integer', 400);
  }
  const rawCap = new MoneyDecimal(referencePriceMinor)
    .mul(10_000 + slippageBps)
    .div(10_000)
    .ceil()
    .toNumber();
  return snapPriceToTickMinor(Math.max(referencePriceMinor, rawCap), tickSizeMinor, 'ceil');
}

export function calculateWeightedAverageCostMinor(totalCostBasisMinor, totalQuantity) {
  assertNonNegativeSafeInteger(totalCostBasisMinor, 'totalCostBasisMinor');
  assertNonNegativeSafeInteger(totalQuantity, 'totalQuantity');
  if (totalQuantity === 0) {
    return 0;
  }
  const avg = new MoneyDecimal(totalCostBasisMinor)
    .div(totalQuantity)
    .toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_EVEN)
    .toNumber();
  return assertNonNegativeSafeInteger(avg, 'averageCostMinor');
}

export function calculateProRataSoldCostBasisMinor({
  totalCostBasisMinor,
  totalQuantity,
  soldQuantity,
}) {
  assertNonNegativeSafeInteger(totalCostBasisMinor, 'totalCostBasisMinor');
  assertPositiveSafeInteger(totalQuantity, 'totalQuantity');
  assertPositiveSafeInteger(soldQuantity, 'soldQuantity');
  if (soldQuantity > totalQuantity) {
    throw new AppError('Cannot sell more shares than currently held', 409);
  }
  if (soldQuantity === totalQuantity) {
    return totalCostBasisMinor;
  }
  const basis = new MoneyDecimal(totalCostBasisMinor)
    .mul(soldQuantity)
    .div(totalQuantity)
    .toDecimalPlaces(0, MoneyDecimal.ROUND_HALF_EVEN)
    .toNumber();
  return Math.min(totalCostBasisMinor, Math.max(0, basis));
}
