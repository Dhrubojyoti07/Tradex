import { create } from 'zustand';

const LOADER_SESSION_KEY = 'tradex_intro_seen';

function persistIntroSeen() {
  try {
    window.sessionStorage.setItem(LOADER_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function shouldRunInitialLoader() {
  if (typeof window === 'undefined') {
    return false;
  }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  try {
    return window.sessionStorage.getItem(LOADER_SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

export function shouldRunIntroForRoute(pathname) {
  return pathname === '/' && shouldRunInitialLoader();
}

export const useUiStore = create((set) => {
  const initialRun = shouldRunInitialLoader();

  return {
    introComplete: !initialRun,
    introOverlayOpen: initialRun,
    introStatus: initialRun ? 'idle' : 'completed',
    introMode: 'none',
    startIntro: (mode = '3d-full') =>
      set({
        introStatus: 'playing',
        introMode: mode,
      }),
    markIntroComplete: () => {
      persistIntroSeen();
      set({
        introComplete: true,
        introStatus: 'completed',
      });
    },
    skipIntro: () => {
      persistIntroSeen();
      set({
        introComplete: true,
        introStatus: 'skipped',
      });
    },
    closeIntroOverlay: () =>
      set({
        introOverlayOpen: false,
      }),
  };
});
