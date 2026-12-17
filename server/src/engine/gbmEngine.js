import { nextStandardNormal, nextUniform01, normalizeSeed } from './prng.js';

export const SIM_SECONDS_PER_YEAR = 252 * 6.25 * 3600; // 5,670,000 active simulated seconds/year
export const DEFAULT_TIME_SCALE = 1;
export const DEFAULT_KAPPA = 2.5;
export const DEFAULT_MINOR_UNIT_SCALE = 100;
export const DEFAULT_PRECISION = 2;
export const MIN_CORRIDOR_RATIO = 0.2;
export const MAX_CORRIDOR_RATIO = 5.0;

function assertPositiveSafeInteger(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive safe integer`);
  }
}

function assertFinitePositive(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a finite positive number`);
  }
}

/**
 * Convert tick interval in milliseconds into normalized active simulated market years.
 */
export function tickIntervalToYears(tickIntervalMs, timeScale = DEFAULT_TIME_SCALE) {
  assertFinitePositive(tickIntervalMs, 'tickIntervalMs');
  if (typeof timeScale !== 'number' || !Number.isFinite(timeScale) || timeScale < 0) {
    throw new RangeError('timeScale must be a finite non-negative number');
  }
  return (tickIntervalMs / (1000 * SIM_SECONDS_PER_YEAR)) * timeScale;
}

/**
 * Compute tick-aligned integer minor-unit and latent decimal safety bounds for an instrument.
 */
export function computeSafetyCorridor({
  initialPriceMinor,
  tickSizeMinor,
  minorUnitScale = DEFAULT_MINOR_UNIT_SCALE,
}) {
  assertPositiveSafeInteger(initialPriceMinor, 'initialPriceMinor');
  assertPositiveSafeInteger(tickSizeMinor, 'tickSizeMinor');
  assertPositiveSafeInteger(minorUnitScale, 'minorUnitScale');

  const rawMinMinor = Math.max(
    tickSizeMinor,
    Math.floor(initialPriceMinor * MIN_CORRIDOR_RATIO),
  );
  const minPriceMinor = Math.min(
    initialPriceMinor,
    Math.max(tickSizeMinor, Math.ceil(rawMinMinor / tickSizeMinor) * tickSizeMinor),
  );

  const rawMaxMinor = Math.floor(initialPriceMinor * MAX_CORRIDOR_RATIO);
  const maxPriceMinor = Math.max(
    minPriceMinor,
    Math.floor(rawMaxMinor / tickSizeMinor) * tickSizeMinor,
  );

  return {
    minPriceMinor,
    maxPriceMinor,
    minLatentPrice: minPriceMinor / minorUnitScale,
    maxLatentPrice: maxPriceMinor / minorUnitScale,
  };
}

/**
 * Quantize a continuous latent price into integer minor units snapped to tickSizeMinor.
 */
export function quantizePriceToMinor({
  latentPrice,
  tickSizeMinor,
  minorUnitScale = DEFAULT_MINOR_UNIT_SCALE,
  minPriceMinor,
  maxPriceMinor,
}) {
  assertFinitePositive(latentPrice, 'latentPrice');
  assertPositiveSafeInteger(tickSizeMinor, 'tickSizeMinor');
  assertPositiveSafeInteger(minorUnitScale, 'minorUnitScale');

  const rawMinor = latentPrice * minorUnitScale;
  const snappedTicks = Math.max(1, Math.round(rawMinor / tickSizeMinor));
  let snappedMinor = snappedTicks * tickSizeMinor;

  if (Number.isSafeInteger(minPriceMinor)) {
    snappedMinor = Math.max(minPriceMinor, snappedMinor);
  }
  if (Number.isSafeInteger(maxPriceMinor)) {
    snappedMinor = Math.min(maxPriceMinor, snappedMinor);
  }

  if (!Number.isSafeInteger(snappedMinor) || snappedMinor <= 0) {
    throw new RangeError('Quantized minor price exceeded safe integer bounds');
  }

  return snappedMinor;
}

/**
 * Deterministically convert integer minor units into a rounded decimal representation for display.
 */
export function minorToDecimal(
  priceMinor,
  precision = DEFAULT_PRECISION,
  minorUnitScale = DEFAULT_MINOR_UNIT_SCALE,
) {
  if (!Number.isSafeInteger(priceMinor)) {
    throw new RangeError('priceMinor must be a safe integer');
  }
  assertPositiveSafeInteger(minorUnitScale, 'minorUnitScale');
  return Number((priceMinor / minorUnitScale).toFixed(precision));
}

/**
 * Exact equilibrium-centred log-price Ornstein-Uhlenbeck step:
 *   d ln(S) = -kappa * ln(S / P0) dt + sigma * dW
 * Exact transition:
 *   S_{t+dt} = P0 * exp(exp(-kappa*dt) * ln(S_t/P0) + sigma * sqrt((1 - exp(-2*kappa*dt)) / (2*kappa)) * Z)
 * Advances simulated time strictly when marketStatus === 'OPEN'.
 */
export function stepEquilibriumOu({
  latentPrice,
  initialPriceMinor,
  annualVolatility,
  meanReversionKappa = DEFAULT_KAPPA,
  dtYears,
  tickSizeMinor,
  minorUnitScale = DEFAULT_MINOR_UNIT_SCALE,
  marketStatus = 'OPEN',
  rngState,
  baseVolume = 250,
}) {
  assertFinitePositive(latentPrice, 'latentPrice');
  assertPositiveSafeInteger(initialPriceMinor, 'initialPriceMinor');
  assertFinitePositive(annualVolatility, 'annualVolatility');
  assertFinitePositive(meanReversionKappa, 'meanReversionKappa');
  assertPositiveSafeInteger(tickSizeMinor, 'tickSizeMinor');
  assertPositiveSafeInteger(minorUnitScale, 'minorUnitScale');
  if (typeof dtYears !== 'number' || !Number.isFinite(dtYears) || dtYears < 0) {
    throw new RangeError('dtYears must be a finite non-negative number');
  }

  const normalizedRngState = normalizeSeed(rngState);
  const corridor = computeSafetyCorridor({
    initialPriceMinor,
    tickSizeMinor,
    minorUnitScale,
  });

  const clampedInputLatent = Math.min(
    corridor.maxLatentPrice,
    Math.max(corridor.minLatentPrice, latentPrice),
  );

  if (marketStatus !== 'OPEN' || dtYears === 0) {
    const unchangedMinor = quantizePriceToMinor({
      latentPrice: clampedInputLatent,
      tickSizeMinor,
      minorUnitScale,
      minPriceMinor: corridor.minPriceMinor,
      maxPriceMinor: corridor.maxPriceMinor,
    });
    return {
      latentPrice: clampedInputLatent,
      priceMinor: unchangedMinor,
      volumeDelta: 0,
      dtAppliedYears: 0,
      rngState: normalizedRngState,
    };
  }

  const normalDraw = nextStandardNormal(normalizedRngState);
  const volumeDraw = nextUniform01(normalDraw.nextState);

  const p0 = initialPriceMinor / minorUnitScale;
  const logDeviation = Math.log(clampedInputLatent / p0);
  const decay = Math.exp(-meanReversionKappa * dtYears);
  const varianceFactor =
    (1 - Math.exp(-2 * meanReversionKappa * dtYears)) / (2 * meanReversionKappa);
  const stepStd = annualVolatility * Math.sqrt(Math.max(0, varianceFactor));
  const nextLogDeviation = decay * logDeviation + stepStd * normalDraw.value;

  const candidateLatent = p0 * Math.exp(nextLogDeviation);
  const safeLatent =
    Number.isFinite(candidateLatent) && candidateLatent > 0
      ? Math.min(corridor.maxLatentPrice, Math.max(corridor.minLatentPrice, candidateLatent))
      : clampedInputLatent;

  const priceMinor = quantizePriceToMinor({
    latentPrice: safeLatent,
    tickSizeMinor,
    minorUnitScale,
    minPriceMinor: corridor.minPriceMinor,
    maxPriceMinor: corridor.maxPriceMinor,
  });

  const safeBaseVolume =
    Number.isFinite(baseVolume) && baseVolume > 0 ? baseVolume : 250;
  const activityMultiplier = 0.35 + Math.abs(normalDraw.value) * 0.65 + volumeDraw.value;
  const volumeDelta = Math.max(1, Math.round(safeBaseVolume * activityMultiplier));

  return {
    latentPrice: safeLatent,
    priceMinor,
    volumeDelta,
    dtAppliedYears: dtYears,
    rngState: volumeDraw.nextState,
  };
}
