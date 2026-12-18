import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  buildUnifiedParticleData,
  GRAPH_LIVE_MOTION_GLSL,
} from '@/components/intro/scenes/graphs/graphFormations';

const DESKTOP_PARTICLE_COUNT = 4600;
const MOBILE_PARTICLE_COUNT = 2200;

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aGraphPos;
  attribute vec3 aGraphCenter;
  attribute vec3 aLogoPos;
  attribute float aGraphId;
  attribute float aCurveT;
  attribute float aPartType;
  attribute float aLogoRole;
  attribute float aLogoArm;
  attribute float aColorMix;
  attribute float aScale;
  attribute float aPhase;
  attribute float aSwirlSign;

  uniform float uTime;
  uniform float uReveal;
  uniform float uGraphAssemble;
  uniform float uGraphAlive;
  uniform float uGraphDissolve;
  uniform float uConvergeStream;
  uniform float uLogoOutline;
  uniform float uLogoFill;
  uniform float uLightSweep;
  uniform float uTransitionOut;
  uniform float uPixelRatio;
  uniform float uPointScale;

  varying float vColorMix;
  varying float vAlpha;
  varying float vBoost;

  ${GRAPH_LIVE_MOTION_GLSL}

  void main() {
    bool isAmbient = aGraphId < -0.5;

    // 1. Scene 1 universe drift in deep layered streams
    float driftScale = mix(0.3, 0.04, uGraphAssemble);
    vec3 universePos = position;
    universePos.x += sin(uTime * 0.42 + aPhase) * driftScale;
    universePos.y += cos(uTime * 0.52 + aPhase * 1.27) * driftScale * 0.75;
    universePos.z += sin(uTime * 0.36 + aPhase * 0.73) * driftScale * 1.25;

    // 2. Scene 2 staggered curved assembly onto the 5 tilted glass graph planes
    float graphStagger = isAmbient ? 0.15 : (clamp(aGraphId, 0.0, 4.0) * 0.075 + aCurveT * 0.24);
    float localAssemble = smoothstep(graphStagger, min(graphStagger + 0.52, 1.0), uGraphAssemble);

    vec3 asmDelta = aGraphPos - universePos;
    vec3 asmOrtho = normalize(vec3(-asmDelta.z, asmDelta.x * 0.45 + 0.25, asmDelta.x) + vec3(0.001));
    float asmArc = sin(localAssemble * 3.14159265) * aSwirlSign * 1.35;
    vec3 assembledGraphPos = mix(universePos, aGraphPos, localAssemble) + asmOrtho * asmArc;

    // 3. Scene 3 independent graph animation + directional flowing particle tracers
    vec3 liveOffset = evalGraphLiveOffset(aGraphId, aCurveT, aPartType, uTime, uGraphAlive);
    vec3 activeGraphPos = assembledGraphPos + liveOffset;

    float tracerBoost = 0.0;
    if (!isAmbient && uGraphAlive > 0.01 && aPartType < 1.5) {
      float flowDir = (aGraphId > 0.5 && aGraphId < 1.5) ? -1.0 : 1.0;
      float speed = 0.28 + clamp(aGraphId, 0.0, 4.0) * 0.035;
      float head = fract(uTime * speed * flowDir + aGraphId * 0.23);
      float trailDist = flowDir > 0.0
        ? fract(head - aCurveT)
        : fract(aCurveT - head);
      tracerBoost = (1.0 - smoothstep(0.0, 0.14, trailDist)) * uGraphAlive * (1.0 - uGraphDissolve);
    }

    // 4. Scene 4 graph disintegration into outward curl bursts + curved inward stream
    vec3 fromCenter = aGraphPos - aGraphCenter;
    vec3 radialOut = normalize(fromCenter + vec3(0.002 * aSwirlSign, 0.08, 0.002));
    vec3 swirlTangent = normalize(cross(radialOut, vec3(0.0, aSwirlSign, 0.35)) + vec3(0.001));
    float particleLag = fract(aPhase * 0.618 + aCurveT) * 0.35;
    float localDissolve = smoothstep(particleLag * 0.55, min(particleLag * 0.55 + 0.58, 1.0), uGraphDissolve);

    vec3 detachedPos = activeGraphPos
      + radialOut * (localDissolve * (0.95 + 0.85 * sin(aPhase)))
      + swirlTangent * (sin(localDissolve * 3.14159265) * 1.15);

    // 5. Scene 5 convergence into monumental 3D TradeX X (outline first, fill second)
    float roleTarget = aLogoRole < 0.5 ? uLogoOutline : uLogoFill;
    float localLogo = smoothstep(particleLag * 0.25, min(particleLag * 0.25 + 0.75, 1.0), max(roleTarget, uConvergeStream * 0.58));
    float morphFactor = clamp(localLogo, 0.0, 1.0);

    vec3 toCenterDelta = aLogoPos - detachedPos;
    vec3 streamCross = normalize(cross(toCenterDelta, vec3(0.0, 1.0, 0.2 * aSwirlSign)) + vec3(0.001));
    float vortexRadius = sin(morphFactor * 3.14159265) * (isAmbient ? 2.4 : 3.1) * aSwirlSign;
    vec3 finalPos = mix(detachedPos, aLogoPos, morphFactor) + streamCross * vortexRadius;

    float xLock = clamp(min(uLogoOutline, uLogoFill), 0.0, 1.0);
    finalPos.z += sin(uTime * 1.4 + aPhase) * 0.012 * xLock;
    finalPos += radialOut * (uTransitionOut * 1.4);

    // Travelling diagonal surface sweep across the assembled X
    float diagCoord = (aLogoPos.x + aLogoPos.y - 0.35) * 0.14 + 0.5;
    float sweepCenter = mix(-0.35, 1.35, uLightSweep);
    float sweepHighlight = (1.0 - smoothstep(0.0, 0.24, abs(diagCoord - sweepCenter)))
      * sin(clamp(uLightSweep, 0.0, 1.0) * 3.14159265)
      * xLock;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float depthDist = max(-mvPosition.z, 1.0);
    float sizeMul = 1.0 + tracerBoost * 0.45 + sweepHighlight * 0.45 - (isAmbient ? 0.18 * morphFactor : 0.0);
    float pointSize = aScale * sizeMul * uPixelRatio * uPointScale * (86.0 / depthDist);
    gl_PointSize = clamp(pointSize, 1.6, 8.8);

    float depthFade = 1.0 - smoothstep(3.0, 38.0, depthDist);
    float twinkle = 0.88 + 0.12 * sin(uTime * 1.7 + aPhase * 2.1);

    float logoColorTarget = aLogoArm > 0.5 ? 1.0 : (aLogoRole < 0.5 ? 0.38 : 0.22);
    vColorMix = mix(aColorMix, logoColorTarget, smoothstep(0.25, 0.95, morphFactor));

    float ambientFade = isAmbient ? (1.0 - smoothstep(0.35, 0.95, morphFactor) * 0.72) : 1.0;
    vAlpha = clamp(uReveal, 0.0, 1.0)
      * (1.0 - clamp(uTransitionOut, 0.0, 1.0))
      * depthFade
      * twinkle
      * ambientFade;
    vBoost = clamp(tracerBoost * 0.75 + sweepHighlight + (aLogoRole < 0.5 ? 0.2 * uLogoOutline : 0.0), 0.0, 1.25);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying float vColorMix;
  varying float vAlpha;
  varying float vBoost;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float dist = length(centered);
    if (dist > 0.5) {
      discard;
    }

    // Razor-crisp luminous pinpoint disc with minimal restrained rim (no hazy bloom wash)
    float core = 1.0 - smoothstep(0.14, 0.34, dist);
    float subtleRim = (1.0 - smoothstep(0.24, 0.5, dist)) * 0.16;
    float intensity = clamp(core + subtleRim, 0.0, 1.0);

    vec3 slateMuted = vec3(0.541, 0.573, 0.616); // #8A929D
    vec3 pureWhite  = vec3(0.961, 0.969, 0.973); // #F5F7F8
    vec3 limeAccent = vec3(0.722, 1.0, 0.396);   // #B8FF65

    vec3 baseColor = vColorMix < 0.45
      ? mix(slateMuted, pureWhite, vColorMix / 0.45)
      : mix(pureWhite, limeAccent, (vColorMix - 0.45) / 0.55);

    vec3 finalColor = mix(baseColor, pureWhite, clamp(vBoost * 0.3, 0.0, 0.5));
    float finalAlpha = clamp(intensity * vAlpha * (0.76 + vColorMix * 0.22 + vBoost * 0.12), 0.0, 0.96);

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

export function ParticleUniverse({ progressRef, mode = '3d-full' }) {
  const materialRef = useRef(null);
  const elapsedRef = useRef(0);

  const count =
    mode === '3d-lite' ? MOBILE_PARTICLE_COUNT : DESKTOP_PARTICLE_COUNT;

  const geometry = useMemo(() => {
    const data = buildUnifiedParticleData(count);
    const geo = new THREE.BufferGeometry();

    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute(
      'aGraphPos',
      new THREE.BufferAttribute(data.graphPositions, 3),
    );
    geo.setAttribute(
      'aGraphCenter',
      new THREE.BufferAttribute(data.graphCenters, 3),
    );
    geo.setAttribute(
      'aLogoPos',
      new THREE.BufferAttribute(data.logoPositions, 3),
    );
    geo.setAttribute('aGraphId', new THREE.BufferAttribute(data.graphIds, 1));
    geo.setAttribute('aCurveT', new THREE.BufferAttribute(data.curveTs, 1));
    geo.setAttribute('aPartType', new THREE.BufferAttribute(data.partTypes, 1));
    geo.setAttribute('aLogoRole', new THREE.BufferAttribute(data.logoRoles, 1));
    geo.setAttribute('aLogoArm', new THREE.BufferAttribute(data.logoArms, 1));
    geo.setAttribute('aColorMix', new THREE.BufferAttribute(data.colorMix, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(data.scales, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(data.phases, 1));
    geo.setAttribute(
      'aSwirlSign',
      new THREE.BufferAttribute(data.swirlSigns, 1),
    );

    return geo;
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 0 },
          uGraphAssemble: { value: 0 },
          uGraphAlive: { value: 0 },
          uGraphDissolve: { value: 0 },
          uConvergeStream: { value: 0 },
          uLogoOutline: { value: 0 },
          uLogoFill: { value: 0 },
          uLightSweep: { value: 0 },
          uTransitionOut: { value: 0 },
          uPixelRatio: { value: 1 },
          uPointScale: { value: mode === '3d-lite' ? 1.22 : 1.0 },
        },
      }),
    [mode],
  );

  useEffect(() => {
    materialRef.current = material;
    return () => {
      materialRef.current = null;
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    const mat = materialRef.current;
    if (!mat) {
      return;
    }

    elapsedRef.current += Math.min(delta, 0.05);
    const progress = progressRef?.current;

    mat.uniforms.uTime.value = elapsedRef.current;
    mat.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
    mat.uniforms.uPointScale.value = mode === '3d-lite' ? 1.22 : 1.0;

    if (progress) {
      mat.uniforms.uReveal.value = progress.particleReveal;
      mat.uniforms.uGraphAssemble.value = progress.graphAssemble;
      mat.uniforms.uGraphAlive.value = progress.graphAlive;
      mat.uniforms.uGraphDissolve.value = progress.graphDissolve;
      mat.uniforms.uConvergeStream.value = progress.convergeStream;
      mat.uniforms.uLogoOutline.value = progress.logoOutline;
      mat.uniforms.uLogoFill.value = progress.logoFill;
      mat.uniforms.uLightSweep.value = progress.lightSweep;
      mat.uniforms.uTransitionOut.value = progress.transitionOut;
    }
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
