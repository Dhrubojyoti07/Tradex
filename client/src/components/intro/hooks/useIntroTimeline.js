import { useCallback, useEffect, useRef } from 'react';
import gsap from 'gsap';
import {
  INTRO_CAMERA_WAYPOINTS,
  INTRO_PHASES,
  INTRO_TIMING,
} from '@/lib/motion';

function createInitialProgress() {
  return {
    // Scene 1: Particle Universe
    particleReveal: 0,

    // Scene 2: 5 Particle Graphs Assemble
    graphAssemble: 0,
    graphLineReveal: 0,

    // Scene 3: Independent Graph Live Motion
    graphAlive: 0,

    // Scene 4: Disintegration & Inward Convergence
    graphDissolve: 0,
    convergeStream: 0,

    // Scene 5: Monumental TradeX Particle X + Identity
    logoOutline: 0,
    logoFill: 0,
    lightSweep: 0,
    wordmarkOpacity: 0,
    transitionOut: 0,

    // Camera choreography owned exclusively by GSAP timeline
    cameraX: 0,
    cameraY: 0.4,
    cameraZ: INTRO_CAMERA_WAYPOINTS.startZ,
    cameraLookX: 0,
    cameraLookY: 0.1,
    cameraLookZ: -1.8,
  };
}

export function useIntroTimeline({
  ready = false,
  prefersReducedMotion = false,
  scopeRef,
  endAfterPhase = 'full',
  onRevealLanding,
  onComplete,
} = {}) {
  const progressRef = useRef(createInitialProgress());
  const timelineRef = useRef(null);
  const revealedRef = useRef(false);
  const completedRef = useRef(false);
  const onRevealLandingRef = useRef(onRevealLanding);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onRevealLandingRef.current = onRevealLanding;
  }, [onRevealLanding]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const notifyRevealOnce = useCallback(() => {
    if (!revealedRef.current) {
      revealedRef.current = true;
      onRevealLandingRef.current?.();
    }
  }, []);

  const notifyCompleteOnce = useCallback(() => {
    notifyRevealOnce();
    if (!completedRef.current) {
      completedRef.current = true;
      onCompleteRef.current?.();
    }
  }, [notifyRevealOnce]);

  const applyRestingState = useCallback(() => {
    const state = progressRef.current;
    state.particleReveal = 1;

    if (endAfterPhase === 'universe') {
      state.cameraX = 0;
      state.cameraY = 0.25;
      state.cameraZ = INTRO_CAMERA_WAYPOINTS.universeZ;
      state.cameraLookX = 0;
      state.cameraLookY = 0.1;
      state.cameraLookZ = -1.5;
      return;
    }

    state.graphAssemble = 1;
    state.graphLineReveal = 1;
    state.graphAlive = 1;

    if (endAfterPhase === 'graphs') {
      state.cameraX = 0.4;
      state.cameraY = 0.85;
      state.cameraZ = INTRO_CAMERA_WAYPOINTS.aliveZ;
      state.cameraLookX = 0;
      state.cameraLookY = 0;
      state.cameraLookZ = -2.2;
      return;
    }

    state.graphDissolve = 1;
    state.convergeStream = 1;
    state.logoOutline = 1;
    state.logoFill = 1;
    state.lightSweep = 1;
    state.wordmarkOpacity = 1;
    state.transitionOut = 1;
    state.cameraX = 0;
    state.cameraY = 0.35;
    state.cameraZ = INTRO_CAMERA_WAYPOINTS.exitZ;
    state.cameraLookX = 0;
    state.cameraLookY = 0.28;
    state.cameraLookZ = 0;
  }, [endAfterPhase]);

  const skip = useCallback(() => {
    timelineRef.current?.kill();
    gsap.killTweensOf(progressRef.current);
    applyRestingState();
    notifyCompleteOnce();
  }, [applyRestingState, notifyCompleteOnce]);

  useEffect(() => {
    if (!ready) {
      return undefined;
    }

    const state = progressRef.current;
    Object.assign(state, createInitialProgress());

    if (prefersReducedMotion) {
      applyRestingState();
      notifyCompleteOnce();
      return undefined;
    }

    const scopeTarget = scopeRef?.current ?? undefined;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          notifyCompleteOnce();
        },
      });
      timelineRef.current = tl;

      tl.addLabel('universe', INTRO_PHASES.universe.start)
        .addLabel('graphsAssemble', INTRO_PHASES.graphsAssemble.start)
        .addLabel('graphsAlive', INTRO_PHASES.graphsAlive.start)
        .addLabel('dissolveConverge', INTRO_PHASES.dissolveConverge.start)
        .addLabel('identityForm', INTRO_PHASES.identityForm.start)
        .addLabel('transitionOut', INTRO_PHASES.transitionOut.start);

      // Scene 1: Enter the Particle Universe (0.0s -> 2.1s)
      tl.to(
        state,
        {
          particleReveal: 1,
          duration: 1.5,
          ease: 'power2.out',
        },
        'universe',
      ).to(
        state,
        {
          cameraZ: INTRO_CAMERA_WAYPOINTS.universeZ,
          cameraY: 0.2,
          cameraLookZ: -2.0,
          duration: 2.0,
          ease: 'power2.out',
        },
        'universe',
      );

      if (endAfterPhase === 'universe') {
        return;
      }

      // Scene 2: Particles Form 5 Distinct Financial Graphs (1.8s -> 4.9s)
      tl.to(
        state,
        {
          graphAssemble: 1,
          duration: 2.8,
          ease: 'power2.inOut',
        },
        'graphsAssemble',
      )
        .to(
          state,
          {
            graphLineReveal: 1,
            duration: 1.65,
            ease: 'power2.out',
          },
          'graphsAssemble+=1.2',
        )
        .to(
          state,
          {
            cameraX: -1.45,
            cameraY: 1.15,
            cameraZ: INTRO_CAMERA_WAYPOINTS.graphsZ,
            cameraLookX: 0.2,
            cameraLookY: 0.05,
            cameraLookZ: -2.4,
            duration: 2.9,
            ease: 'sine.inOut',
          },
          'graphsAssemble',
        );

      // Scene 3: Graphs Come Alive Independently (4.6s -> 7.2s)
      tl.to(
        state,
        {
          graphAlive: 1,
          duration: 1.1,
          ease: 'power2.out',
        },
        'graphsAlive',
      ).to(
        state,
        {
          cameraX: 1.35,
          cameraY: 0.72,
          cameraZ: INTRO_CAMERA_WAYPOINTS.aliveZ,
          cameraLookX: -0.15,
          cameraLookY: 0.0,
          cameraLookZ: -2.0,
          duration: 2.4,
          ease: 'sine.inOut',
        },
        'graphsAlive',
      );

      if (endAfterPhase === 'graphs') {
        return;
      }

      // Scene 4: All Graphs Disintegrate & Converge Into Center Stream (6.9s -> 9.2s)
      tl.to(
        state,
        {
          graphDissolve: 1,
          duration: 1.4,
          ease: 'power2.inOut',
        },
        'dissolveConverge',
      )
        .to(
          state,
          {
            convergeStream: 1,
            duration: 2.2,
            ease: 'power3.inOut',
          },
          'dissolveConverge+=0.15',
        )
        .to(
          state,
          {
            cameraX: 0,
            cameraY: 0.4,
            cameraZ: INTRO_CAMERA_WAYPOINTS.convergeZ,
            cameraLookX: 0,
            cameraLookY: 0.28,
            cameraLookZ: 0,
            duration: 2.1,
            ease: 'power2.inOut',
          },
          'dissolveConverge',
        );

      // Scene 5: Monumental 3D X Formation + Identity Reveal (8.8s -> 11.1s)
      tl.to(
        state,
        {
          logoOutline: 1,
          duration: 1.15,
          ease: 'power3.out',
        },
        'identityForm',
      )
        .to(
          state,
          {
            logoFill: 1,
            duration: 1.1,
            ease: 'power2.out',
          },
          'identityForm+=0.45',
        )
        .to(
          state,
          {
            lightSweep: 1,
            duration: 1.25,
            ease: 'power2.inOut',
          },
          'identityForm+=0.8',
        )
        .to(
          state,
          {
            cameraZ: INTRO_CAMERA_WAYPOINTS.revealZ,
            cameraY: 0.35,
            cameraLookY: 0.22,
            duration: 1.9,
            ease: 'power2.out',
          },
          'identityForm+=0.2',
        )
        .to(
          state,
          {
            wordmarkOpacity: 1,
            duration: 0.75,
            ease: 'power2.out',
          },
          'identityForm+=1.05',
        );

      if (scopeTarget) {
        const wordmarkEl = scopeTarget.querySelector(
          '[data-intro-wordmark-group]',
        );
        if (wordmarkEl) {
          gsap.set(wordmarkEl, { opacity: 0, y: 14 });
          tl.to(
            wordmarkEl,
            {
              opacity: 1,
              y: 0,
              duration: 0.75,
              ease: 'power2.out',
            },
            'identityForm+=1.05',
          );
        }
      }

      // Scene 5 Transition Into Homepage (10.9s -> 11.6s)
      tl.to(
        state,
        {
          transitionOut: 1,
          cameraZ: INTRO_CAMERA_WAYPOINTS.exitZ,
          duration: 0.7,
          ease: 'power2.inOut',
        },
        'transitionOut',
      );

      if (scopeTarget) {
        tl.to(
          scopeTarget,
          {
            opacity: 0,
            duration: 0.55,
            ease: 'power2.inOut',
            onStart: () => {
              scopeTarget.style.pointerEvents = 'none';
              notifyRevealOnce();
            },
          },
          INTRO_TIMING.totalDuration - 0.55,
        );
      } else {
        tl.call(
          () => notifyRevealOnce(),
          undefined,
          INTRO_TIMING.totalDuration - 0.55,
        );
      }
    }, scopeTarget);

    return () => {
      timelineRef.current?.kill();
      timelineRef.current = null;
      gsap.killTweensOf(state);
      ctx.revert();
    };
  }, [
    applyRestingState,
    endAfterPhase,
    notifyCompleteOnce,
    notifyRevealOnce,
    prefersReducedMotion,
    ready,
    scopeRef,
  ]);

  return {
    progressRef,
    timelineRef,
    skip,
  };
}
