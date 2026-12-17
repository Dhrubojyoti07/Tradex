import { Component, useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight } from 'lucide-react';
import { INTRO_TIMING } from '@/lib/motion';
import { useUiStore } from '@/stores/useUiStore';
import { useWebGLCapability } from '@/components/intro/hooks/useWebGLCapability';
import { IntroScene } from '@/components/intro/IntroScene';
import { IntroFallback2D } from '@/components/intro/fallback/IntroFallback2D';

const INIT_TIMEOUT_MS = 4500;

class IntroErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

export function CinematicIntro({
  forceFallback2D = false,
  initTimeoutMs = INIT_TIMEOUT_MS,
  failsafeTimeoutMs = INTRO_TIMING.failsafeTimeoutMs,
}) {
  const capability = useWebGLCapability();
  const startIntro = useUiStore((state) => state.startIntro);
  const markIntroComplete = useUiStore((state) => state.markIntroComplete);
  const skipIntro = useUiStore((state) => state.skipIntro);
  const closeIntroOverlay = useUiStore((state) => state.closeIntroOverlay);

  const [dismissed, setDismissed] = useState(false);
  const [useFallback2D, setUseFallback2D] = useState(forceFallback2D);

  const overlayRef = useRef(null);
  const skipButtonRef = useRef(null);
  const sceneControlRef = useRef(null);
  const sceneReadyRef = useRef(false);
  const finishedRef = useRef(false);
  const previousFocusRef = useRef(null);

  const showFallback =
    forceFallback2D || useFallback2D || capability.mode === 'fallback2d';

  const restoreFocus = useCallback(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const prev = previousFocusRef.current;
    if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
      prev.focus({ preventScroll: true });
      return;
    }
    const main = document.querySelector('main');
    if (main) {
      if (!main.hasAttribute('tabindex')) {
        main.setAttribute('tabindex', '-1');
      }
      main.focus({ preventScroll: true });
    }
  }, []);

  const finishAndDismiss = useCallback(
    (skipped = false) => {
      if (finishedRef.current) {
        return;
      }
      finishedRef.current = true;
      if (skipped) {
        skipIntro();
      } else {
        markIntroComplete();
      }
      setDismissed(true);
      closeIntroOverlay();
      window.requestAnimationFrame(restoreFocus);
    },
    [closeIntroOverlay, markIntroComplete, restoreFocus, skipIntro],
  );

  const handleRevealLanding = useCallback(() => {
    if (!finishedRef.current) {
      markIntroComplete();
    }
  }, [markIntroComplete]);

  const handleComplete = useCallback(() => {
    finishAndDismiss(false);
  }, [finishAndDismiss]);

  const handleFallbackSkip = useCallback(() => {
    finishAndDismiss(true);
  }, [finishAndDismiss]);

  const handleSkip = useCallback(() => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    skipIntro();

    const root = overlayRef.current;
    sceneControlRef.current?.skip();

    if (!root) {
      setDismissed(true);
      closeIntroOverlay();
      window.requestAnimationFrame(restoreFocus);
      return;
    }

    root.style.pointerEvents = 'none';
    gsap.to(root, {
      opacity: 0,
      duration: INTRO_TIMING.skipFadeDuration,
      ease: 'power2.out',
      onComplete: () => {
        setDismissed(true);
        closeIntroOverlay();
        restoreFocus();
      },
    });
  }, [closeIntroOverlay, restoreFocus, skipIntro]);

  const triggerFallback2D = useCallback(() => {
    if (!finishedRef.current) {
      setUseFallback2D(true);
    }
  }, []);

  const handleSceneReady = useCallback((controls) => {
    sceneReadyRef.current = true;
    sceneControlRef.current = controls;
  }, []);

  // Bypass immediately if reduced motion is enabled
  useEffect(() => {
    if (capability.mode === 'disabled') {
      finishAndDismiss(false);
    }
  }, [capability.mode, finishAndDismiss]);

  // Set store mode & focus management + global fail-safe timer measured from mount
  useEffect(() => {
    if (dismissed || capability.mode === 'disabled') {
      return undefined;
    }

    if (typeof document !== 'undefined') {
      previousFocusRef.current = document.activeElement;
    }

    if (!showFallback) {
      startIntro(capability.mode);
    }

    const focusRaf = window.requestAnimationFrame(() => {
      skipButtonRef.current?.focus({ preventScroll: true });
    });

    const initTimer = window.setTimeout(() => {
      if (!sceneReadyRef.current && !showFallback && !finishedRef.current) {
        setUseFallback2D(true);
      }
    }, initTimeoutMs);

    const failsafeTimer = window.setTimeout(() => {
      finishAndDismiss(false);
    }, failsafeTimeoutMs);

    return () => {
      window.cancelAnimationFrame(focusRaf);
      window.clearTimeout(initTimer);
      window.clearTimeout(failsafeTimer);
    };
  }, [
    capability.mode,
    dismissed,
    failsafeTimeoutMs,
    finishAndDismiss,
    initTimeoutMs,
    showFallback,
    startIntro,
  ]);

  // Keyboard handling: Escape skips, Tab remains locked inside intro dialog
  useEffect(() => {
    if (dismissed || showFallback || capability.mode === 'disabled') {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleSkip();
        return;
      }

      if (event.key === 'Tab' && skipButtonRef.current) {
        event.preventDefault();
        skipButtonRef.current.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [capability.mode, dismissed, handleSkip, showFallback]);

  if (dismissed || capability.mode === 'disabled') {
    return null;
  }

  if (showFallback) {
    return (
      <IntroFallback2D
        forceVisible
        onComplete={handleComplete}
        onSkip={handleFallbackSkip}
      />
    );
  }

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="TradeX 3D introduction"
      className="fixed inset-0 z-[100] bg-[#0B0E11]"
    >
      <IntroErrorBoundary
        onError={triggerFallback2D}
        fallback={
          <IntroFallback2D
            forceVisible
            onComplete={handleComplete}
            onSkip={handleFallbackSkip}
          />
        }
      >
        <IntroScene
          mode={capability.mode}
          prefersReducedMotion={capability.prefersReducedMotion}
          endAfterPhase="full"
          scopeRef={overlayRef}
          onSceneReady={handleSceneReady}
          onContextLost={triggerFallback2D}
          onRevealLanding={handleRevealLanding}
          onComplete={handleComplete}
          fallback={
            <div
              aria-hidden="true"
              className="h-full w-full bg-[#0B0E11]"
            />
          }
        />
      </IntroErrorBoundary>

      <div
        data-intro-wordmark-group
        className="pointer-events-none absolute inset-x-0 bottom-[15%] z-10 flex flex-col items-center px-4 text-center opacity-0 sm:bottom-[13%]"
      >
        <h2 className="font-[family-name:var(--font-heading)] text-4xl font-bold tracking-[0.22em] text-[#F5F7F8] sm:text-5xl">
          TRADE<span className="text-[#B8FF65]">X</span>
        </h2>
        <p className="mt-2.5 font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.28em] text-[#8A929D]">
          THE MARKET AWAKENS
        </p>
      </div>

      <button
        ref={skipButtonRef}
        type="button"
        onClick={handleSkip}
        aria-label="Skip intro"
        className="absolute right-5 bottom-6 z-20 inline-flex items-center gap-1.5 rounded-md border border-[#232A33] bg-[#171D23]/90 px-3.5 py-2 font-[family-name:var(--font-mono)] text-xs font-medium text-[#F5F7F8] transition-colors hover:border-[#B8FF65]/60 hover:text-[#B8FF65] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:right-8 sm:bottom-8"
      >
        <span>Skip Intro</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export default CinematicIntro;
