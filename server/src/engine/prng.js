const MULBERRY32_INCREMENT = 0x6d2b79f5;
const UINT32_RANGE = 4294967296;
const MIN_BOX_MULLER_U1 = 1e-12;

export const DEFAULT_SIM_SEED = 0x51a7b3d1;

/**
 * Normalize a seed or state value into an unsigned 32-bit integer.
 * Rejects non-numeric / non-finite values so corrupt PRNG state cannot fail silently.
 */
export function normalizeSeed(seed) {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    throw new TypeError('PRNG seed/state must be a finite number');
  }
  return seed >>> 0;
}

/**
 * Advance Mulberry32 state by one deterministic uint32 draw without side effects.
 */
export function nextUint32(state) {
  const nextState = (normalizeSeed(state) + MULBERRY32_INCREMENT) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = (t ^ (t >>> 14)) >>> 0;

  return { value, nextState };
}

/**
 * Draw a deterministic uniform floating-point variate in [0, 1).
 */
export function nextUniform01(state) {
  const { value, nextState } = nextUint32(state);
  return {
    value: value / UINT32_RANGE,
    nextState,
  };
}

/**
 * Draw a standard normal variate Z ~ N(0, 1) using stateless two-draw Box-Muller.
 * Always consumes exactly two PRNG steps so state restores cleanly with zero spare-cache.
 */
export function nextStandardNormal(state) {
  const draw1 = nextUniform01(state);
  const draw2 = nextUniform01(draw1.nextState);

  const u1 = Math.max(draw1.value, MIN_BOX_MULLER_U1);
  const u2 = draw2.value;
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

  return {
    value: z,
    nextState: draw2.nextState,
  };
}

/**
 * Create a stateful Mulberry32 PRNG instance with save/restore state helpers.
 */
export function createPrng(initialSeed = DEFAULT_SIM_SEED) {
  let state = normalizeSeed(initialSeed);

  return {
    getState() {
      return state;
    },
    setState(savedState) {
      state = normalizeSeed(savedState);
      return state;
    },
    nextUint32() {
      const result = nextUint32(state);
      state = result.nextState;
      return result.value;
    },
    nextFloat() {
      const result = nextUniform01(state);
      state = result.nextState;
      return result.value;
    },
    nextNormal() {
      const result = nextStandardNormal(state);
      state = result.nextState;
      return result.value;
    },
  };
}
