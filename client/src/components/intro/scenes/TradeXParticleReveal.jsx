import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const CORE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalDir = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const CORE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uEdgeColor;
  uniform vec3 uSheenColor;
  uniform float uOpacity;
  uniform float uLightSweep;
  uniform float uAccentBoost;

  varying vec3 vWorldPos;
  varying vec3 vNormalDir;

  void main() {
    if (uOpacity <= 0.01) {
      discard;
    }

    // Subtle directional rim highlight for architectural 3D separation
    float rim = pow(1.0 - abs(vNormalDir.z), 2.0);
    float diag = (vWorldPos.x + (vWorldPos.y - 0.35)) * 0.14 + 0.5;
    float sweepCenter = mix(-0.35, 1.35, uLightSweep);
    float sweep = (1.0 - smoothstep(0.0, 0.2, abs(diag - sweepCenter)))
      * sin(clamp(uLightSweep, 0.0, 1.0) * 3.14159265);

    vec3 color = mix(uBaseColor, uEdgeColor, rim * 0.45 + uAccentBoost * 0.25);
    color += uSheenColor * sweep * 0.65;

    gl_FragColor = vec4(color, uOpacity);
  }
`;

function createArchitecturalBarGeometry(length, width, depth, bevelSize) {
  const halfL = length / 2;
  const halfW = width / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-halfL, -halfW);
  shape.lineTo(halfL, -halfW);
  shape.lineTo(halfL, halfW);
  shape.lineTo(-halfL, halfW);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.center();
  return geo;
}

const APEX_TIPS = [
  [-1.78, 1.78, 0.24],
  [1.78, -1.78, 0.24],
  [-1.78, -1.78, 0.34],
  [1.78, 1.78, 0.34],
];

export function TradeXParticleReveal({ progressRef }) {
  const groupRef = useRef(null);
  const darkCoreMatRef = useRef(null);
  const limeCoreMatRef = useRef(null);
  const spineMatRef = useRef(null);
  const apexMeshRef = useRef(null);

  const {
    barGeo,
    spineGeo,
    darkCoreMat,
    limeCoreMat,
    spineMat,
    apexGeo,
    apexMat,
    dummy,
  } = useMemo(() => {
    // Matches sampleTradeXPoint dimensions (5.1 x 0.76 x 0.52) slightly recessed inside the particle shell
    const bar = createArchitecturalBarGeometry(4.92, 0.68, 0.38, 0.045);
    const spine = createArchitecturalBarGeometry(4.98, 0.12, 0.44, 0.02);

    const dMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: true,
      uniforms: {
        uBaseColor: { value: new THREE.Color('#0E1318') },
        uEdgeColor: { value: new THREE.Color('#303B46') },
        uSheenColor: { value: new THREE.Color('#F5F7F8') },
        uOpacity: { value: 0 },
        uLightSweep: { value: 0 },
        uAccentBoost: { value: 0.2 },
      },
    });

    const lMat = new THREE.ShaderMaterial({
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: true,
      uniforms: {
        uBaseColor: { value: new THREE.Color('#131B12') },
        uEdgeColor: { value: new THREE.Color('#B8FF65') },
        uSheenColor: { value: new THREE.Color('#B8FF65') },
        uOpacity: { value: 0 },
        uLightSweep: { value: 0 },
        uAccentBoost: { value: 0.7 },
      },
    });

    const sMat = new THREE.MeshBasicMaterial({
      color: '#B8FF65',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const aGeo = new THREE.OctahedronGeometry(0.095, 0);
    const aMat = new THREE.MeshBasicMaterial({
      color: '#B8FF65',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return {
      barGeo: bar,
      spineGeo: spine,
      darkCoreMat: dMat,
      limeCoreMat: lMat,
      spineMat: sMat,
      apexGeo: aGeo,
      apexMat: aMat,
      dummy: new THREE.Object3D(),
    };
  }, []);

  useEffect(() => {
    darkCoreMatRef.current = darkCoreMat;
    limeCoreMatRef.current = limeCoreMat;
    spineMatRef.current = spineMat;

    return () => {
      darkCoreMatRef.current = null;
      limeCoreMatRef.current = null;
      spineMatRef.current = null;
      barGeo.dispose();
      spineGeo.dispose();
      darkCoreMat.dispose();
      limeCoreMat.dispose();
      spineMat.dispose();
      apexGeo.dispose();
      apexMat.dispose();
    };
  }, [
    apexGeo,
    apexMat,
    barGeo,
    darkCoreMat,
    limeCoreMat,
    spineGeo,
    spineMat,
  ]);

  useFrame(() => {
    const progress = progressRef?.current;
    const fill = progress ? progress.logoFill : 1;
    const outline = progress ? progress.logoOutline : 1;
    const sweep = progress ? progress.lightSweep : 0;
    const fadeOut = progress ? progress.transitionOut : 0;

    // Restrained inner core solidifies only after particle outline & fill gather
    const coreReveal = THREE.MathUtils.clamp((fill - 0.18) / 0.72, 0, 1);
    const exitAlpha = 1 - fadeOut;

    if (groupRef.current) {
      groupRef.current.visible = outline > 0.01 && exitAlpha > 0.005;
      groupRef.current.scale.setScalar(1 + fadeOut * 0.25);
    }

    if (darkCoreMatRef.current && limeCoreMatRef.current && spineMatRef.current) {
      darkCoreMatRef.current.uniforms.uOpacity.value =
        coreReveal * 0.72 * exitAlpha;
      darkCoreMatRef.current.uniforms.uLightSweep.value = sweep;

      limeCoreMatRef.current.uniforms.uOpacity.value =
        coreReveal * 0.76 * exitAlpha;
      limeCoreMatRef.current.uniforms.uLightSweep.value = sweep;

      spineMatRef.current.opacity =
        THREE.MathUtils.clamp(outline * 0.22 + sweep * 0.24, 0, 0.45) *
        exitAlpha;
    }

    const apexMesh = apexMeshRef.current;
    if (apexMesh) {
      const tipScale = THREE.MathUtils.clamp((outline - 0.3) / 0.55, 0, 1);
      for (let i = 0; i < APEX_TIPS.length; i += 1) {
        const [x, y, z] = APEX_TIPS[i];
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, Math.PI / 4);
        dummy.scale.setScalar(tipScale * exitAlpha);
        dummy.updateMatrix();
        apexMesh.setMatrixAt(i, dummy.matrix);
      }
      apexMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} position={[0, 0.35, 0]}>
      {/* Descending bar (\) recessed behind lime ascending bar */}
      <group rotation={[0, 0, -Math.PI / 4]} position={[0, 0, -0.05]}>
        <mesh geometry={barGeo} material={darkCoreMat} />
      </group>

      {/* Ascending bar (/) with lime highlight & glowing center spine */}
      <group rotation={[0, 0, Math.PI / 4]} position={[0, 0, 0.07]}>
        <mesh geometry={barGeo} material={limeCoreMat} />
        <mesh
          geometry={spineGeo}
          material={spineMat}
          position={[0, 0, 0.06]}
        />
      </group>

      <instancedMesh
        ref={apexMeshRef}
        args={[apexGeo, apexMat, APEX_TIPS.length]}
        frustumCulled={false}
      />
    </group>
  );
}
