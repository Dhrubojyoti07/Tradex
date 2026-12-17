import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createLocalGraphSpline,
  evaluateGraphLiveOffset,
  GRAPH_DEFINITIONS,
  GRAPH_LIVE_MOTION_GLSL,
  PARTICLE_TYPES,
} from '@/components/intro/scenes/graphs/graphFormations';

const GLASS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GLASS_FRAGMENT_SHADER = /* glsl */ `
  uniform vec2 uSize;
  uniform vec3 uAccent;
  uniform float uReveal;
  uniform float uDissolve;

  varying vec2 vUv;

  void main() {
    // Diagonal shatter/wipe dissolve synced to particle detachment
    float wipeCoord = vUv.x * 0.7 + vUv.y * 0.3;
    float dissolveCut = smoothstep(wipeCoord - 0.14, wipeCoord + 0.02, 1.0 - uDissolve * 1.15);
    float vis = clamp(uReveal, 0.0, 1.0) * dissolveCut;
    if (vis <= 0.004) {
      discard;
    }

    vec2 px = vUv * uSize;
    float borderThickness = 0.032;
    bool isBorder =
      px.x < borderThickness ||
      px.x > (uSize.x - borderThickness) ||
      px.y < borderThickness ||
      px.y > (uSize.y - borderThickness);

    // Subtle internal 4x3 hairline chart grid etched on the smoked glass
    float gx = abs(fract(vUv.x * 4.0) - 0.5);
    float gy = abs(fract(vUv.y * 3.0) - 0.5);
    float gridLine = max(smoothstep(0.484, 0.496, gx), smoothstep(0.482, 0.496, gy));

    // Frosted diagonal specular reflection across dark glass
    float sheen = (1.0 - smoothstep(0.0, 0.28, abs((vUv.x * 0.75 + vUv.y * 0.45) - 0.58))) * 0.1;
    float topHighlight = smoothstep(0.88, 1.0, vUv.y) * 0.08;

    // Accent corner ticks (top-left & bottom-right)
    bool isAccentCorner =
      ((px.x < 0.38 && px.y > uSize.y - borderThickness * 1.4) ||
       (px.x < borderThickness * 1.4 && px.y > uSize.y - 0.38) ||
       (px.x > uSize.x - 0.38 && px.y < borderThickness * 1.4) ||
       (px.x > uSize.x - borderThickness * 1.4 && px.y < 0.38));

    vec3 glassDark = vec3(0.055, 0.078, 0.102); // Smoked #0E141A
    vec3 glassGrid = vec3(0.145, 0.188, 0.235);
    vec3 borderSlate = vec3(0.21, 0.26, 0.32);

    vec3 color = glassDark + vec3(0.85, 0.92, 0.95) * (sheen + topHighlight);
    color = mix(color, glassGrid, gridLine * 0.48);

    float alpha = 0.74;
    if (isBorder) {
      color = borderSlate;
      alpha = 0.85;
    }
    if (isAccentCorner) {
      color = uAccent;
      alpha = 0.92;
    }

    gl_FragColor = vec4(color, alpha * vis);
  }
`;

const AREA_VERTEX_SHADER = /* glsl */ `
  uniform float uGraphId;
  uniform float uTime;
  uniform float uGraphAlive;

  attribute float aIsTop;
  varying vec2 vUv;

  ${GRAPH_LIVE_MOTION_GLSL}

  void main() {
    vUv = uv;
    vec3 liveOffset = evalGraphLiveOffset(uGraphId, uv.x, 0.0, uTime, uGraphAlive);
    vec3 pos = position;
    pos.y += liveOffset.y * aIsTop;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const AREA_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uReveal;
  uniform float uDissolve;

  varying vec2 vUv;

  void main() {
    if (vUv.x > uReveal) {
      discard;
    }
    float dissolveMask = max(0.0, 1.0 - uDissolve * 1.25);
    float vertFade = pow(vUv.y, 1.55) * 0.19;
    gl_FragColor = vec4(uColor, vertFade * dissolveMask);
  }
`;

const FILAMENT_VERTEX_SHADER = /* glsl */ `
  uniform float uGraphId;
  uniform float uTime;
  uniform float uGraphAlive;

  varying vec2 vUv;

  ${GRAPH_LIVE_MOTION_GLSL}

  void main() {
    vUv = uv;
    vec3 liveOffset = evalGraphLiveOffset(uGraphId, uv.x, 0.0, uTime, uGraphAlive);
    vec3 displaced = position + liveOffset;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uHeadColor;
  uniform float uReveal;
  uniform float uDissolve;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uIsFalling;

  varying vec2 vUv;

  void main() {
    if (vUv.x > uReveal) {
      discard;
    }

    float breakNoise = fract(sin(vUv.x * 91.73) * 43758.5453);
    if (breakNoise < uDissolve * 1.08) {
      discard;
    }

    float flowDir = uIsFalling > 0.5 ? -1.0 : 1.0;
    float head = fract(uTime * uFlowSpeed * flowDir);
    float trailDist = flowDir > 0.0 ? fract(head - vUv.x) : fract(vUv.x - head);
    float pulse = 1.0 - smoothstep(0.0, 0.15, trailDist);

    float edgeFade = smoothstep(0.0, 0.03, vUv.x) * (1.0 - smoothstep(0.97, 1.0, vUv.x));
    vec3 color = mix(uColor, uHeadColor, pulse * 0.65);
    float alpha = uOpacity * edgeFade * (1.0 - uDissolve) * (0.85 + 0.15 * pulse);

    gl_FragColor = vec4(color, alpha);
  }
`;

function buildUnderCurveAreaGeometry(spline, baselineY, segments) {
  const positions = [];
  const uvs = [];
  const isTopAttr = [];
  const indices = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const pt = spline.getPointAt(t);

    // Bottom baseline vertex
    positions.push(pt.x, baselineY, 0.015);
    uvs.push(t, 0);
    isTopAttr.push(0);

    // Top curve vertex
    positions.push(pt.x, pt.y, 0.015);
    uvs.push(t, 1);
    isTopAttr.push(1);

    if (i < segments) {
      const b0 = i * 2;
      const t0 = i * 2 + 1;
      const b1 = (i + 1) * 2;
      const t1 = (i + 1) * 2 + 1;
      indices.push(b0, b1, t0, t0, b1, t1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aIsTop', new THREE.Float32BufferAttribute(isTopAttr, 1));
  geo.setIndex(indices);
  return geo;
}

export function MarketGraphBase({ graphId, progressRef, mode = '3d-full' }) {
  const isLite = mode === '3d-lite';
  const def = GRAPH_DEFINITIONS[graphId];

  const glassMatRef = useRef(null);
  const areaMatRef = useRef(null);
  const filamentMatRef = useRef(null);
  const baselineMatRef = useRef(null);
  const nodeMeshRef = useRef(null);
  const elapsedRef = useRef(0);

  const {
    spline,
    glassGeo,
    glassMat,
    areaGeo,
    areaMat,
    tubeGeo,
    filamentMat,
    baselineGeo,
    baselineMat,
    nodeGeo,
    nodeMat,
    nodeCount,
    dummy,
    scratchPt,
  } = useMemo(() => {
    const curve = createLocalGraphSpline(def);
    const tubularSegments = isLite ? 56 : 110;
    const radialSegments = isLite ? 5 : 7;

    const gGeo = new THREE.PlaneGeometry(def.cardSize[0], def.cardSize[1]);
    const gMat = new THREE.ShaderMaterial({
      vertexShader: GLASS_VERTEX_SHADER,
      fragmentShader: GLASS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uSize: { value: new THREE.Vector2(def.cardSize[0], def.cardSize[1]) },
        uAccent: { value: new THREE.Color(def.primaryColor) },
        uReveal: { value: 0 },
        uDissolve: { value: 0 },
      },
    });

    const aGeo = buildUnderCurveAreaGeometry(
      curve,
      def.baselineY,
      tubularSegments,
    );
    const aMat = new THREE.ShaderMaterial({
      vertexShader: AREA_VERTEX_SHADER,
      fragmentShader: AREA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uGraphId: { value: def.id },
        uTime: { value: 0 },
        uGraphAlive: { value: 0 },
        uColor: { value: new THREE.Color(def.primaryColor) },
        uReveal: { value: 0 },
        uDissolve: { value: 0 },
      },
    });

    const tGeo = new THREE.TubeGeometry(
      curve,
      tubularSegments,
      def.filamentRadius,
      radialSegments,
      false,
    );

    const fMat = new THREE.ShaderMaterial({
      vertexShader: FILAMENT_VERTEX_SHADER,
      fragmentShader: FILAMENT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uGraphId: { value: def.id },
        uTime: { value: 0 },
        uGraphAlive: { value: 0 },
        uColor: { value: new THREE.Color(def.primaryColor) },
        uHeadColor: { value: new THREE.Color(def.secondaryColor) },
        uReveal: { value: 0 },
        uDissolve: { value: 0 },
        uOpacity: { value: 0.72 },
        uFlowSpeed: { value: def.flowSpeed },
        uIsFalling: { value: def.id === 1 ? 1.0 : 0.0 },
      },
    });

    const startX = def.localPoints[0][0];
    const endX = def.localPoints[def.localPoints.length - 1][0];
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [startX, def.baselineY, 0.025, endX, def.baselineY, 0.025],
        3,
      ),
    );
    const bMat = new THREE.LineBasicMaterial({
      color: '#34414F',
      transparent: true,
      opacity: 0,
    });

    const nGeo = new THREE.SphereGeometry(0.068, 12, 12);
    const nMat = new THREE.MeshBasicMaterial({
      color: def.primaryColor,
      transparent: true,
      opacity: 0.95,
    });

    return {
      spline: curve,
      glassGeo: gGeo,
      glassMat: gMat,
      areaGeo: aGeo,
      areaMat: aMat,
      tubeGeo: tGeo,
      filamentMat: fMat,
      baselineGeo: bGeo,
      baselineMat: bMat,
      nodeGeo: nGeo,
      nodeMat: nMat,
      nodeCount: def.inflectionTs.length + 1,
      dummy: new THREE.Object3D(),
      scratchPt: new THREE.Vector3(),
    };
  }, [def, isLite]);

  useEffect(() => {
    glassMatRef.current = glassMat;
    areaMatRef.current = areaMat;
    filamentMatRef.current = filamentMat;
    baselineMatRef.current = baselineMat;

    return () => {
      glassMatRef.current = null;
      areaMatRef.current = null;
      filamentMatRef.current = null;
      baselineMatRef.current = null;
      glassGeo.dispose();
      glassMat.dispose();
      areaGeo.dispose();
      areaMat.dispose();
      tubeGeo.dispose();
      filamentMat.dispose();
      baselineGeo.dispose();
      baselineMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
    };
  }, [
    areaGeo,
    areaMat,
    baselineGeo,
    baselineMat,
    filamentMat,
    glassGeo,
    glassMat,
    nodeGeo,
    nodeMat,
    tubeGeo,
  ]);

  useFrame((_, delta) => {
    elapsedRef.current += Math.min(delta, 0.05);
    const progress = progressRef?.current;

    const assemble = progress ? progress.graphAssemble : 1;
    const lineReveal = progress ? progress.graphLineReveal : 1;
    const alive = progress ? progress.graphAlive : 1;
    const dissolve = progress ? progress.graphDissolve : 0;

    const glassReveal = THREE.MathUtils.clamp(
      (assemble - def.assembleOffset * 0.6 - 0.15) / 0.55,
      0,
      1,
    );

    if (glassMatRef.current) {
      glassMatRef.current.uniforms.uReveal.value = glassReveal;
      glassMatRef.current.uniforms.uDissolve.value = dissolve;
    }

    const curveReveal = THREE.MathUtils.clamp(
      (lineReveal - def.assembleOffset * 0.45) / (1 - def.assembleOffset * 0.45),
      0,
      1,
    );

    if (areaMatRef.current) {
      areaMatRef.current.uniforms.uTime.value = elapsedRef.current;
      areaMatRef.current.uniforms.uGraphAlive.value = alive;
      areaMatRef.current.uniforms.uReveal.value = curveReveal;
      areaMatRef.current.uniforms.uDissolve.value = dissolve;
    }

    if (filamentMatRef.current) {
      filamentMatRef.current.uniforms.uTime.value = elapsedRef.current;
      filamentMatRef.current.uniforms.uGraphAlive.value = alive;
      filamentMatRef.current.uniforms.uReveal.value = curveReveal;
      filamentMatRef.current.uniforms.uDissolve.value = dissolve;
    }

    if (baselineMatRef.current) {
      baselineMatRef.current.opacity =
        lineReveal * 0.72 * Math.max(0, 1 - dissolve * 1.4);
    }

    const nodeMesh = nodeMeshRef.current;
    if (nodeMesh) {
      const dissolveFade = Math.max(0, 1 - dissolve * 1.35);

      for (let i = 0; i < def.inflectionTs.length; i += 1) {
        const t = def.inflectionTs[i];
        spline.getPointAt(t, scratchPt);
        const [, oy] = evaluateGraphLiveOffset(
          def.id,
          t,
          PARTICLE_TYPES.RIBBON,
          elapsedRef.current,
          alive,
        );

        const localReveal = THREE.MathUtils.clamp(
          (lineReveal - t * 0.4) / 0.45,
          0,
          1,
        );
        const pulse =
          1 + Math.sin(elapsedRef.current * 2.6 + i * 1.3) * 0.12 * alive;

        dummy.position.set(scratchPt.x, scratchPt.y + oy, 0.045);
        dummy.scale.setScalar(localReveal * dissolveFade * pulse);
        dummy.updateMatrix();
        nodeMesh.setMatrixAt(i, dummy.matrix);
      }

      // Active tracer bead travelling cleanly along the curve
      const tracerIndex = def.inflectionTs.length;
      const rawFrac = (elapsedRef.current * def.flowSpeed) % 1;
      const tracerT = def.id === 1 ? 1 - rawFrac : rawFrac;
      spline.getPointAt(tracerT, scratchPt);
      const [, toy] = evaluateGraphLiveOffset(
        def.id,
        tracerT,
        PARTICLE_TYPES.RIBBON,
        elapsedRef.current,
        alive,
      );
      const tracerScale =
        THREE.MathUtils.clamp(lineReveal, 0, 1) *
        (0.55 + alive * 0.75) *
        dissolveFade;

      dummy.position.set(scratchPt.x, scratchPt.y + toy, 0.05);
      dummy.scale.setScalar(tracerScale);
      dummy.updateMatrix();
      nodeMesh.setMatrixAt(tracerIndex, dummy.matrix);

      nodeMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group position={def.center} rotation={[0, def.yaw, 0]}>
      <mesh geometry={glassGeo} material={glassMat} frustumCulled={false} />
      <mesh geometry={areaGeo} material={areaMat} frustumCulled={false} />
      <mesh geometry={tubeGeo} material={filamentMat} frustumCulled={false} />
      <lineSegments
        geometry={baselineGeo}
        material={baselineMat}
        frustumCulled={false}
      />
      <instancedMesh
        ref={nodeMeshRef}
        args={[nodeGeo, nodeMat, nodeCount]}
        frustumCulled={false}
      />
    </group>
  );
}
