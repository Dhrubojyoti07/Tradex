import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GRAPH_DEFINITIONS } from '@/components/intro/scenes/graphs/graphFormations';

const STREAM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STREAM_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    float head = uProgress * 1.35;
    float tail = max(0.0, head - 0.45);
    if (vUv.x > head || vUv.x < tail) {
      discard;
    }

    float intensity = smoothstep(tail, head, vUv.x);
    float fadeEnds = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
    gl_FragColor = vec4(uColor, uOpacity * intensity * fadeEnds);
  }
`;

function createHorizonFloorGeometry(isLite) {
  const halfWidth = 20;
  const minZ = -16;
  const maxZ = 10;
  const floorY = -4.25;
  const step = isLite ? 2.5 : 1.8;

  const vertices = [];
  for (let x = -halfWidth; x <= halfWidth; x += step) {
    vertices.push(x, floorY, minZ, x, floorY, maxZ);
  }
  for (let z = minZ; z <= maxZ; z += step) {
    vertices.push(-halfWidth, floorY, z, halfWidth, floorY, z);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geo;
}

export function GraphConvergence({ progressRef, mode = '3d-full' }) {
  const isLite = mode === '3d-lite';

  const floorMatRef = useRef(null);
  const streamMatRefs = useRef([]);

  const { floorGeo, floorMat, streams } = useMemo(() => {
    const fGeo = createHorizonFloorGeometry(isLite);
    const fMat = new THREE.LineBasicMaterial({
      color: '#192129',
      transparent: true,
      opacity: 0,
    });

    const targetCenter = new THREE.Vector3(0, 0.35, 0);
    const tubularSegments = isLite ? 36 : 64;
    const radialSegments = isLite ? 4 : 6;

    const streamList = GRAPH_DEFINITIONS.map((def, index) => {
      const start = new THREE.Vector3(...def.center);
      const mid = start.clone().lerp(targetCenter, 0.52);
      mid.y += index % 2 === 0 ? 1.4 : -1.1;
      mid.z += (index - 2) * 0.65;

      const curve = new THREE.CatmullRomCurve3([start, mid, targetCenter]);
      const geometry = new THREE.TubeGeometry(
        curve,
        tubularSegments,
        0.02,
        radialSegments,
        false,
      );
      const material = new THREE.ShaderMaterial({
        vertexShader: STREAM_VERTEX_SHADER,
        fragmentShader: STREAM_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: {
            value: new THREE.Color(
              index === 3 ? '#8A929D' : def.primaryColor,
            ),
          },
          uProgress: { value: 0 },
          uOpacity: { value: 0.42 },
        },
      });

      return { id: def.key, geometry, material };
    });

    return {
      floorGeo: fGeo,
      floorMat: fMat,
      streams: streamList,
    };
  }, [isLite]);

  useEffect(() => {
    floorMatRef.current = floorMat;
    streamMatRefs.current = streams.map((s) => s.material);

    return () => {
      floorMatRef.current = null;
      streamMatRefs.current = [];
      floorGeo.dispose();
      floorMat.dispose();
      for (const s of streams) {
        s.geometry.dispose();
        s.material.dispose();
      }
    };
  }, [floorGeo, floorMat, streams]);

  useFrame(() => {
    const progress = progressRef?.current;
    const assemble = progress ? progress.graphAssemble : 1;
    const dissolve = progress ? progress.graphDissolve : 0;
    const converge = progress ? progress.convergeStream : 0;
    const logoFill = progress ? progress.logoFill : 0;

    if (floorMatRef.current) {
      const floorFadeIn = THREE.MathUtils.clamp(assemble * 1.15, 0, 1);
      const floorFadeOut = 1 - THREE.MathUtils.clamp(dissolve * 1.15, 0, 1);
      floorMatRef.current.opacity = floorFadeIn * floorFadeOut * 0.75;
    }

    const streamFade = 1 - THREE.MathUtils.clamp(logoFill * 1.1, 0, 1);
    for (let i = 0; i < streamMatRefs.current.length; i += 1) {
      const mat = streamMatRefs.current[i];
      if (!mat) {
        continue;
      }
      mat.uniforms.uProgress.value = THREE.MathUtils.clamp(
        (converge - i * 0.04) / 0.85,
        0,
        1,
      );
      mat.uniforms.uOpacity.value = 0.42 * streamFade;
    }
  });

  return (
    <group>
      <lineSegments
        geometry={floorGeo}
        material={floorMat}
        frustumCulled={false}
      />
      {streams.map((stream) => (
        <mesh
          key={`stream-${stream.id}`}
          geometry={stream.geometry}
          material={stream.material}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}
