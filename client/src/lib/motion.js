export const MOTION_TIMING = {
  fast: 0.35,
  base: 0.6,
  slow: 1.25,
  stagger: 0.07,
};

export const MOTION_EASE = {
  entrance: 'power3.out',
  draw: 'power2.out',
  ambient: 'sine.inOut',
};

export const SCROLL_TRIGGER_DEFAULTS = {
  start: 'top 88%',
  once: true,
};

export const INTRO_TIMING = {
  totalDuration: 11.6,
  fallbackDuration: 2.1,
  fadeDuration: 0.35,
  skipFadeDuration: 0.25,
  failsafeTimeoutMs: 14500,
  fallbackFailsafeMs: 4500,
};

export const INTRO_PHASES = {
  universe: { start: 0.0, end: 2.1 },
  graphsAssemble: { start: 1.8, end: 4.9 },
  graphsAlive: { start: 4.6, end: 7.2 },
  dissolveConverge: { start: 6.9, end: 9.2 },
  identityForm: { start: 8.8, end: 11.1 },
  transitionOut: { start: 10.9, end: 11.6 },
};

export const INTRO_CAMERA_WAYPOINTS = {
  startZ: 24.5,
  universeZ: 17.5,
  graphsZ: 14.8,
  aliveZ: 13.6,
  convergeZ: 11.4,
  revealZ: 13.4,
  exitZ: 7.8,
};
