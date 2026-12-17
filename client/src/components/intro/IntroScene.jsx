import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { INTRO_CAMERA_WAYPOINTS } from '@/lib/motion';
import { useIntroTimeline } from '@/components/intro/hooks/useIntroTimeline';
import { ParticleUniverse } from '@/components/intro/scenes/ParticleUniverse';
import { RisingGraph } from '@/components/intro/scenes/graphs/RisingGraph';
import { FallingGraph } from '@/components/intro/scenes/graphs/FallingGraph';
import { VolatileGraph } from '@/components/intro/scenes/graphs/VolatileGraph';
import { SidewaysGraph } from '@/components/intro/scenes/graphs/SidewaysGraph';
import { WaveGraph } from '@/components/intro/scenes/graphs/WaveGraph';
import { GraphConvergence } from '@/components/intro/scenes/GraphConvergence';
import { TradeXParticleReveal } from '@/components/intro/scenes/TradeXParticleReveal';

function IntroCameraRig({ progressRef, enableParallax }) {
  const { camera, pointer, size } = useThree();
  const parallaxOffset = useRef({ x: 0, y: 0 });

  useFrame((_, delta) => {
    const progress = progressRef.current;
    const damping = 1 - Math.exp(-4.5 * Math.min(delta, 0.05));

    const targetOffsetX = enableParallax ? pointer.x * 0.6 : 0;
    const targetOffsetY = enableParallax ? pointer.y * 0.34 : 0;

    parallaxOffset.current.x +=
      (targetOffsetX - parallaxOffset.current.x) * damping;
    parallaxOffset.current.y +=
      (targetOffsetY - parallaxOffset.current.y) * damping;

    const aspect = size.width / Math.max(size.height, 1);
    const portraitZScale = aspect < 1 ? Math.min(1.5, 1 / Math.max(aspect, 0.52) * 0.68) : 1;

    camera.position.set(
      progress.cameraX + parallaxOffset.current.x,
      progress.cameraY + parallaxOffset.current.y,
      progress.cameraZ * portraitZScale,
    );
    camera.lookAt(
      progress.cameraLookX,
      progress.cameraLookY,
      progress.cameraLookZ,
    );
  });

  return null;
}

export function IntroScene({
  mode = '3d-full',
  prefersReducedMotion = false,
  endAfterPhase = 'full',
  scopeRef,
  onSceneReady,
  onContextLost,
  onRevealLanding,
  onComplete,
  fallback = null,
  children,
}) {
  const containerRef = useRef(null);
  const glCanvasRef = useRef(null);
  const contextHandlersRef = useRef(null);
  const isUnmountingRef = useRef(false);

  const [sceneReady, setSceneReady] = useState(false);

  const { progressRef, timelineRef, skip } = useIntroTimeline({
    ready: sceneReady,
    prefersReducedMotion,
    scopeRef: scopeRef ?? containerRef,
    endAfterPhase,
    onRevealLanding,
    onComplete,
  });

  const detachContextListeners = useCallback(() => {
    const canvas = glCanvasRef.current;
    const handlers = contextHandlersRef.current;
    if (canvas && handlers) {
      canvas.removeEventListener('webglcontextlost', handlers.onLost);
      canvas.removeEventListener('webglcontextrestored', handlers.onRestored);
    }
    glCanvasRef.current = null;
    contextHandlersRef.current = null;
  }, []);

  useEffect(() => {
    isUnmountingRef.current = false;
    return () => {
      isUnmountingRef.current = true;
      detachContextListeners();
    };
  }, [detachContextListeners]);

  const handleCreated = useCallback(
    ({ gl }) => {
      detachContextListeners();

      const canvas = gl.domElement;
      const onLost = (event) => {
        event.preventDefault();
        if (!isUnmountingRef.current) {
          onContextLost?.();
        }
      };
      const onRestored = () => {
        // Scene recovers cleanly or defers to fallback if already switched
      };

      canvas.addEventListener('webglcontextlost', onLost, false);
      canvas.addEventListener('webglcontextrestored', onRestored, false);

      glCanvasRef.current = canvas;
      contextHandlersRef.current = { onLost, onRestored };

      setSceneReady(true);
      onSceneReady?.({ skip, progressRef, timelineRef });
    },
    [
      detachContextListeners,
      onContextLost,
      onSceneReady,
      progressRef,
      skip,
      timelineRef,
    ],
  );

  const isLite = mode === '3d-lite';

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#0B0E11]"
      data-intro-scene-mode={mode}
    >
      <Canvas
        dpr={isLite ? [1, 1.35] : [1, 1.75]}
        gl={{
          antialias: !isLite,
          powerPreference: 'high-performance',
          alpha: false,
          stencil: false,
        }}
        camera={{
          position: [0, 0.4, INTRO_CAMERA_WAYPOINTS.startZ],
          fov: 48,
          near: 0.1,
          far: 90,
        }}
        fallback={fallback}
        onCreated={handleCreated}
      >
        <color attach="background" args={['#0B0E11']} />
        <fog attach="fog" args={['#0B0E11', 14, 46]} />

        <ambientLight intensity={0.28} color="#8A929D" />
        <directionalLight
          position={[6, 8, 10]}
          intensity={0.95}
          color="#F5F7F8"
        />
        <pointLight
          position={[5, 3, 6]}
          intensity={1.35}
          distance={30}
          color="#B8FF65"
        />

        <IntroCameraRig
          progressRef={progressRef}
          enableParallax={!isLite && !prefersReducedMotion}
        />

        <ParticleUniverse progressRef={progressRef} mode={mode} />

        <RisingGraph progressRef={progressRef} mode={mode} />
        <FallingGraph progressRef={progressRef} mode={mode} />
        <VolatileGraph progressRef={progressRef} mode={mode} />
        <SidewaysGraph progressRef={progressRef} mode={mode} />
        <WaveGraph progressRef={progressRef} mode={mode} />

        <GraphConvergence progressRef={progressRef} mode={mode} />
        <TradeXParticleReveal progressRef={progressRef} mode={mode} />

        {typeof children === 'function' ? children(progressRef) : children}
      </Canvas>
    </div>
  );
}
