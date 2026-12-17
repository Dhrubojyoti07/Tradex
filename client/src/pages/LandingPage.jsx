import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { HeroSection } from '@/components/landing/HeroSection';
import { MarketPreviewSection } from '@/components/landing/MarketPreviewSection';
import { FeaturesSection } from '@/components/landing/FeaturesSection';
import { HowItWorksSection } from '@/components/landing/HowItWorksSection';
import { WhyTradeXSection } from '@/components/landing/WhyTradeXSection';
import { FinalCtaSection } from '@/components/landing/FinalCtaSection';
import {
  MOTION_EASE,
  MOTION_TIMING,
  SCROLL_TRIGGER_DEFAULTS,
} from '@/lib/motion';
import { useUiStore } from '@/stores/useUiStore';

gsap.registerPlugin(ScrollTrigger);

export function LandingPage() {
  const pageRef = useRef(null);
  const location = useLocation();
  const introComplete = useUiStore((state) => state.introComplete);

  useEffect(() => {
    if (!location.hash) {
      return;
    }
    const targetId = location.hash.slice(1);
    const target = document.getElementById(targetId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash]);

  useEffect(() => {
    const root = pageRef.current;
    if (!root || !introComplete) {
      return undefined;
    }

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      const heroLines = root.querySelectorAll('[data-hero-line]');

      for (const line of heroLines) {
        if (typeof line.getTotalLength === 'function') {
          line.dataset.pathLength = String(line.getTotalLength());
        }
      }

      mm.add('(prefers-reduced-motion: reduce)', () => {
        gsap.set(
          '[data-hero-entrance], [data-hero-candle], [data-hero-node], [data-hero-label], [data-reveal]',
          {
            opacity: 1,
            y: 0,
            scale: 1,
            clearProps: 'transform',
          },
        );

        for (const line of heroLines) {
          gsap.set(line, { strokeDasharray: 'none', strokeDashoffset: 0 });
        }
      });

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('[data-hero-entrance]', {
          y: 18,
          opacity: 0,
          duration: MOTION_TIMING.base,
          stagger: MOTION_TIMING.stagger,
          ease: MOTION_EASE.entrance,
          clearProps: 'transform',
        });

        for (const line of heroLines) {
          const length = Number(line.dataset.pathLength) || 700;
          const isPrimary = line.getAttribute('data-hero-line') === 'primary';
          gsap.set(line, {
            strokeDasharray: length,
            strokeDashoffset: length,
          });
          gsap.to(line, {
            strokeDashoffset: 0,
            duration: isPrimary ? MOTION_TIMING.slow : 1.0,
            delay: isPrimary ? 0.16 : 0.05,
            ease: MOTION_EASE.draw,
          });
        }

        gsap.from('[data-hero-candle]', {
          opacity: 0,
          scaleY: 0.35,
          transformOrigin: 'center bottom',
          duration: MOTION_TIMING.fast,
          stagger: 0.025,
          delay: 0.15,
          ease: MOTION_EASE.draw,
          clearProps: 'transform',
        });

        gsap.from('[data-hero-node]', {
          scale: 0,
          opacity: 0,
          transformOrigin: 'center center',
          duration: MOTION_TIMING.fast,
          stagger: 0.09,
          delay: 0.65,
          ease: 'back.out(1.5)',
        });

        gsap.from('[data-hero-label]', {
          opacity: 0,
          y: 8,
          duration: 0.45,
          stagger: 0.1,
          delay: 0.85,
          ease: MOTION_EASE.draw,
        });

        const revealTargets = gsap.utils.toArray('[data-reveal]');
        for (const target of revealTargets) {
          gsap.from(target, {
            y: 20,
            opacity: 0,
            duration: MOTION_TIMING.base,
            ease: MOTION_EASE.draw,
            clearProps: 'transform',
            scrollTrigger: {
              trigger: target,
              start: SCROLL_TRIGGER_DEFAULTS.start,
              once: SCROLL_TRIGGER_DEFAULTS.once,
            },
          });
        }
      });

      mm.add(
        '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
        () => {
          gsap.to('[data-active-pulse]', {
            scale: 1.45,
            opacity: 0.06,
            transformOrigin: 'center center',
            duration: 1.8,
            repeat: -1,
            yoyo: true,
            ease: MOTION_EASE.ambient,
            delay: 1.2,
          });
        },
      );
    }, pageRef);

    return () => {
      ctx.revert();
      mm.revert();
    };
  }, [introComplete]);

  return (
    <div ref={pageRef}>
      <HeroSection />
      <MarketPreviewSection />
      <FeaturesSection />
      <HowItWorksSection />
      <WhyTradeXSection />
      <FinalCtaSection />
    </div>
  );
}
