import { useEffect, useState } from 'react';

function probeWebGLSupport() {
  if (typeof document === 'undefined') {
    return { supported: false, hardwareAccelerated: false };
  }

  let canvas = null;
  let gl = null;

  try {
    canvas = document.createElement('canvas');

    gl =
      canvas.getContext('webgl2', {
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: true,
      }) ||
      canvas.getContext('webgl', {
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: true,
      });

    if (gl) {
      return { supported: true, hardwareAccelerated: true };
    }

    gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      return { supported: true, hardwareAccelerated: false };
    }

    return { supported: false, hardwareAccelerated: false };
  } catch {
    return { supported: false, hardwareAccelerated: false };
  } finally {
    if (gl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    canvas = null;
    gl = null;
  }
}

function evaluateCapability() {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      hardwareAccelerated: false,
      isLowPower: true,
      isMobile: false,
      prefersReducedMotion: false,
      canRun3D: false,
      mode: 'fallback2d',
    };
  }

  const prefersReducedMotion = Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const isMobile = Boolean(
    window.matchMedia?.('(max-width: 767px)').matches,
  );
  const cores =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;
  const memory =
    typeof navigator !== 'undefined' &&
    typeof navigator.deviceMemory === 'number'
      ? navigator.deviceMemory
      : 4;
  const saveData = Boolean(
    typeof navigator !== 'undefined' && navigator.connection?.saveData,
  );

  const webgl = prefersReducedMotion
    ? { supported: false, hardwareAccelerated: false }
    : probeWebGLSupport();

  const isLowPower =
    cores <= 2 ||
    memory <= 2 ||
    saveData ||
    (webgl.supported && !webgl.hardwareAccelerated);

  let mode = '3d-full';
  if (prefersReducedMotion) {
    mode = 'disabled';
  } else if (!webgl.supported || isLowPower) {
    mode = 'fallback2d';
  } else if (isMobile) {
    mode = '3d-lite';
  }

  return {
    supported: webgl.supported,
    hardwareAccelerated: webgl.hardwareAccelerated,
    isLowPower,
    isMobile,
    prefersReducedMotion,
    canRun3D: mode === '3d-full' || mode === '3d-lite',
    mode,
  };
}

export function useWebGLCapability() {
  const [capability, setCapability] = useState(evaluateCapability);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobileQuery = window.matchMedia('(max-width: 767px)');

    const handleEnvironmentChange = () => {
      setCapability(evaluateCapability());
    };

    motionQuery.addEventListener('change', handleEnvironmentChange);
    mobileQuery.addEventListener('change', handleEnvironmentChange);

    return () => {
      motionQuery.removeEventListener('change', handleEnvironmentChange);
      mobileQuery.removeEventListener('change', handleEnvironmentChange);
    };
  }, []);

  return capability;
}
