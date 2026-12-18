import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight } from 'lucide-react';
import { INTRO_TIMING, MOTION_EASE } from '@/lib/motion';
import { shouldRunInitialLoader, useUiStore } from '@/stores/useUiStore';

export function IntroFallback2D({ onComplete, onSkip, forceVisible = false }) {
  const [visible, setVisible] = useState(
    () => forceVisible || shouldRunInitialLoader(),
  );
  const startIntro = useUiStore((state) => state.startIntro);
  const markIntroComplete = useUiStore((state) => state.markIntroComplete);
  const skipIntro = useUiStore((state) => state.skipIntro);

  const overlayRef = useRef(null);
  const timelineRef = useRef(null);
  const finishedRef = useRef(false);
  const notifiedRef = useRef(false);

  const finishIntro = useCallback(
    (skipped = false) => {
      if (finishedRef.current) {
        return;
      }
      finishedRef.current = true;

      if (!notifiedRef.current) {
        notifiedRef.current = true;
        const finishAction = skipped
          ? (onSkip ?? skipIntro)
          : (onComplete ?? markIntroComplete);
        finishAction();
      }
      setVisible(false);
    },
    [markIntroComplete, onComplete, onSkip, skipIntro],
  );

  const handleSkip = useCallback(() => {
    if (finishedRef.current) {
      return;
    }

    const root = overlayRef.current;
    timelineRef.current?.kill();

    if (!root) {
      finishIntro(true);
      return;
    }

    root.style.pointerEvents = 'none';
    gsap.to(root, {
      opacity: 0,
      duration: INTRO_TIMING.skipFadeDuration,
      ease: 'power2.out',
      onComplete: () => finishIntro(true),
    });
  }, [finishIntro]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      finishIntro(false);
      return undefined;
    }

    startIntro('2d');

    let previousOverflow = '';
    if (typeof document !== 'undefined') {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    const failsafeTimer = window.setTimeout(() => {
      finishIntro(false);
    }, INTRO_TIMING.fallbackFailsafeMs);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const root = overlayRef.current;
    if (!root) {
      return () => {
        window.clearTimeout(failsafeTimer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }

    const ctx = gsap.context(() => {
      const strokes = root.querySelectorAll('[data-fallback-stroke]');
      const wave = root.querySelector('[data-fallback-wave]');

      for (const path of strokes) {
        const len = path.getTotalLength();
        gsap.set(path, { strokeDasharray: len, strokeDashoffset: len });
      }

      if (wave) {
        const waveLen = wave.getTotalLength();
        gsap.set(wave, { strokeDasharray: waveLen, strokeDashoffset: waveLen });
      }

      gsap.set('[data-fallback-wordmark], [data-fallback-subtitle]', {
        opacity: 0,
        y: 8,
      });

      const tl = gsap.timeline({
        onComplete: () => {
          finishIntro(false);
        },
      });
      timelineRef.current = tl;

      tl.to(strokes, {
        strokeDashoffset: 0,
        duration: 0.42,
        stagger: 0.12,
        ease: MOTION_EASE.draw,
      })
        .to(
          '[data-fallback-wordmark]',
          {
            opacity: 1,
            y: 0,
            duration: 0.34,
            ease: MOTION_EASE.entrance,
          },
          '-=0.14',
        )
        .to(
          '[data-fallback-subtitle]',
          {
            opacity: 1,
            y: 0,
            duration: 0.28,
            ease: MOTION_EASE.draw,
          },
          '-=0.16',
        )
        .to(
          wave,
          {
            strokeDashoffset: 0,
            duration: 0.55,
            ease: MOTION_EASE.draw,
          },
          '-=0.12',
        )
        .to(root, {
          opacity: 0,
          duration: INTRO_TIMING.fadeDuration,
          delay: 0.28,
          ease: 'power2.inOut',
          onStart: () => {
            root.style.pointerEvents = 'none';
            if (!notifiedRef.current) {
              notifiedRef.current = true;
              const completeAction = onComplete ?? markIntroComplete;
              completeAction();
            }
          },
        });
    }, overlayRef);

    return () => {
      window.clearTimeout(failsafeTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (typeof document !== 'undefined') {
        document.body.style.overflow = previousOverflow;
      }
      timelineRef.current = null;
      ctx.revert();
    };
  }, [finishIntro, handleSkip, markIntroComplete, onComplete, startIntro, visible]);

  if (!visible) {
    return null;
  }

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="TradeX introductory animation"
      className="fixed inset-0 z-[100] flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden touch-none select-none bg-[#0B0E11] px-4"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(35, 42, 51, 0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(35, 42, 51, 0.4) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex w-full max-w-[340px] flex-col items-center gap-3.5 rounded-xl border border-[#232A33]/90 bg-[#12171E]/80 px-5 py-6 text-center shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-md sm:max-w-md sm:gap-4 sm:px-8 sm:py-7">
        <div className="flex items-center gap-3 sm:gap-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#232A33] bg-[#171D23] sm:h-12 sm:w-12">
            <svg
              className="h-5 w-5 sm:h-[26px] sm:w-[26px]"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                data-fallback-stroke
                d="M5 5L19 19"
                stroke="#F5F7F8"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                data-fallback-stroke
                d="M5 19L19 5"
                stroke="#B8FF65"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <span
            data-fallback-wordmark
            className="font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-[#F5F7F8] sm:text-3xl"
          >
            Trade<span className="text-[#B8FF65]">X</span>
          </span>
        </div>

        <p
          data-fallback-subtitle
          className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-[#8A929D] sm:text-[11px] sm:tracking-[0.2em]"
        >
          The Market Awakens &bull; Simulated Visual
        </p>

        <svg
          className="h-6 w-36 sm:w-44"
          viewBox="0 0 176 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            data-fallback-wave
            d="M2 16 L 26 16 L 40 9 L 54 18 L 72 11 L 90 14 L 112 6 L 132 16 L 152 7 L 174 4"
            stroke="#B8FF65"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <button
        type="button"
        onClick={handleSkip}
        aria-label="Skip intro"
        className="absolute right-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-20 inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#232A33] bg-[#171D23] px-4 py-2.5 font-[family-name:var(--font-mono)] text-xs font-medium text-[#F5F7F8] transition-colors hover:border-[#B8FF65]/60 hover:text-[#B8FF65] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8FF65] sm:right-8 sm:bottom-8"
      >
        <span>Skip Intro</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
