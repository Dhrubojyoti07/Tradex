import * as THREE from 'three';

export const GRAPH_IDS = {
  RISING: 0,
  FALLING: 1,
  VOLATILE: 2,
  SIDEWAYS: 3,
  WAVE: 4,
};

export const PARTICLE_TYPES = {
  RIBBON: 0,
  PILLAR: 1,
  AXIS: 2,
  NODE: 3,
  AMBIENT: 4,
};

export const GRAPH_DEFINITIONS = [
  {
    id: GRAPH_IDS.RISING,
    key: 'rising',
    label: 'Strong Rising Trend',
    center: [5.5, 0.35, 0.7],
    yaw: -0.24,
    cardSize: [5.8, 3.3],
    baselineY: -1.15,
    primaryColor: '#B8FF65',
    secondaryColor: '#F5F7F8',
    assembleOffset: 0.0,
    flowSpeed: 0.36,
    filamentRadius: 0.022,
    inflectionTs: [0.16, 0.38, 0.62, 0.84, 0.96],
    localPoints: [
      [-2.45, -1.05],
      [-1.65, -0.78],
      [-0.85, -0.92],
      [0.0, -0.22],
      [0.85, 0.25],
      [1.65, 0.82],
      [2.45, 1.25],
    ],
  },
  {
    id: GRAPH_IDS.FALLING,
    key: 'falling',
    label: 'Falling Trend',
    center: [-6.15, 2.0, -2.2],
    yaw: 0.22,
    cardSize: [5.6, 3.0],
    baselineY: -1.05,
    primaryColor: '#A6E65E',
    secondaryColor: '#DCE3EC',
    assembleOffset: 0.08,
    flowSpeed: 0.32,
    filamentRadius: 0.02,
    inflectionTs: [0.12, 0.34, 0.56, 0.78, 0.94],
    localPoints: [
      [-2.35, 1.15],
      [-1.55, 0.88],
      [-0.8, 0.35],
      [0.0, 0.42],
      [0.8, -0.28],
      [1.6, -0.62],
      [2.35, -0.95],
    ],
  },
  {
    id: GRAPH_IDS.VOLATILE,
    key: 'volatile',
    label: 'Volatile Market',
    center: [0.0, 2.3, -4.8],
    yaw: -0.05,
    cardSize: [6.0, 3.1],
    baselineY: -1.1,
    primaryColor: '#B8FF65',
    secondaryColor: '#F5F7F8',
    assembleOffset: 0.14,
    flowSpeed: 0.46,
    filamentRadius: 0.021,
    inflectionTs: [0.14, 0.29, 0.46, 0.64, 0.81, 0.95],
    localPoints: [
      [-2.55, -0.45],
      [-1.82, 0.95],
      [-1.1, -0.78],
      [-0.36, 1.18],
      [0.36, -0.68],
      [1.1, 1.05],
      [1.82, -0.35],
      [2.55, 0.88],
    ],
  },
  {
    id: GRAPH_IDS.SIDEWAYS,
    key: 'sideways',
    label: 'Sideways Market',
    center: [-5.55, -2.15, 1.4],
    yaw: 0.2,
    cardSize: [5.5, 2.3],
    baselineY: -0.72,
    primaryColor: '#9AA4B0',
    secondaryColor: '#B8FF65',
    assembleOffset: 0.2,
    flowSpeed: 0.25,
    filamentRadius: 0.018,
    inflectionTs: [0.18, 0.42, 0.68, 0.9],
    localPoints: [
      [-2.3, -0.08],
      [-1.55, 0.24],
      [-0.78, -0.22],
      [0.0, 0.18],
      [0.78, -0.18],
      [1.55, 0.16],
      [2.3, 0.02],
    ],
  },
  {
    id: GRAPH_IDS.WAVE,
    key: 'wave',
    label: 'Wave-Like Market',
    center: [0.25, -2.4, -2.5],
    yaw: 0.1,
    cardSize: [6.2, 2.6],
    baselineY: -0.88,
    primaryColor: '#B8FF65',
    secondaryColor: '#8A929D',
    assembleOffset: 0.11,
    flowSpeed: 0.34,
    filamentRadius: 0.02,
    inflectionTs: [0.14, 0.32, 0.52, 0.72, 0.9],
    localPoints: [
      [-2.65, -0.22],
      [-1.75, 0.72],
      [-0.88, -0.58],
      [0.0, 0.78],
      [0.88, -0.54],
      [1.75, 0.74],
      [2.65, -0.12],
    ],
  },
];

export function createSeededRandom(seed = 1337) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createLocalGraphSpline(definition) {
  return new THREE.CatmullRomCurve3(
    definition.localPoints.map(([x, y]) => new THREE.Vector3(x, y, 0.03)),
    false,
    'catmullrom',
    0.45,
  );
}

export function getGraphWorldMatrix(definition) {
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3(...definition.center);
  const quat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(0, definition.yaw, 0),
  );
  mat.compose(pos, quat, new THREE.Vector3(1, 1, 1));
  return mat;
}

/**
 * Pure vertical Y displacement per graph so particles, glass card spline tubes,
 * shaded area fills, and instanced inflection orbs remain co-planar and synced.
 */
export const GRAPH_LIVE_MOTION_GLSL = /* glsl */ `
  vec3 evalGraphLiveOffset(float graphId, float curveT, float partType, float tTime, float aliveWeight) {
    if (aliveWeight <= 0.0001 || graphId < -0.5) {
      return vec3(0.0);
    }

    float dy = 0.0;
    float pillarDamp = partType > 1.5 ? 0.15 : 1.0;

    if (graphId < 0.5) {
      // Graph A: Strong Rising Trend
      float thrust = sin(tTime * 2.1 - curveT * 5.0) * 0.08;
      dy = (curveT * 0.2 + thrust) * pillarDamp;
    } else if (graphId < 1.5) {
      // Graph B: Falling Trend
      float stepRipple = sin(tTime * 2.3 + curveT * 6.5) * 0.07;
      dy = (-curveT * 0.18 + stepRipple) * pillarDamp;
    } else if (graphId < 2.5) {
      // Graph C: Volatile Market
      float spikeWave = sin(curveT * 18.85 + tTime * 3.8) * 0.14;
      float flutter = cos(tTime * 4.9 + curveT * 11.0) * 0.06;
      dy = (spikeWave + flutter) * pillarDamp;
    } else if (graphId < 3.5) {
      // Graph D: Sideways Market
      dy = sin(tTime * 2.0 + curveT * 9.0) * 0.055 * pillarDamp;
    } else {
      // Graph E: Wave-Like Market
      dy = sin(tTime * 2.4 - curveT * 12.56) * 0.16 * pillarDamp;
    }

    return vec3(0.0, dy * aliveWeight, 0.0);
  }
`;

export function evaluateGraphLiveOffset(
  graphId,
  curveT,
  partType,
  tTime,
  aliveWeight,
) {
  if (aliveWeight <= 0.0001 || graphId < 0) {
    return [0, 0, 0];
  }

  let dy = 0;
  const pillarDamp = partType > 1.5 ? 0.15 : 1.0;

  if (graphId === 0) {
    const thrust = Math.sin(tTime * 2.1 - curveT * 5.0) * 0.08;
    dy = (curveT * 0.2 + thrust) * pillarDamp;
  } else if (graphId === 1) {
    const stepRipple = Math.sin(tTime * 2.3 + curveT * 6.5) * 0.07;
    dy = (-curveT * 0.18 + stepRipple) * pillarDamp;
  } else if (graphId === 2) {
    const spikeWave = Math.sin(curveT * 18.85 + tTime * 3.8) * 0.14;
    const flutter = Math.cos(tTime * 4.9 + curveT * 11.0) * 0.06;
    dy = (spikeWave + flutter) * pillarDamp;
  } else if (graphId === 3) {
    dy = Math.sin(tTime * 2.0 + curveT * 9.0) * 0.055 * pillarDamp;
  } else {
    dy = Math.sin(tTime * 2.4 - curveT * 12.56) * 0.16 * pillarDamp;
  }

  return [0, dy * aliveWeight, 0];
}

function sampleTradeXPoint(rand, armIndex, isOutline) {
  const halfLen = 2.55;
  const halfWidth = 0.38;
  const halfDepth = 0.26;

  const u = (rand() * 2 - 1) * halfLen;
  let v = 0;
  let w = 0;

  if (isOutline) {
    const edgeChoice = rand();
    if (edgeChoice < 0.72) {
      const signV = rand() < 0.5 ? -1 : 1;
      const signW = rand() < 0.7 ? 1 : -1;
      v = signV * (halfWidth - 0.02) + (rand() - 0.5) * 0.03;
      w = signW * halfDepth + (rand() - 0.5) * 0.03;
    } else if (edgeChoice < 0.88) {
      const capSign = rand() < 0.5 ? -1 : 1;
      const endU = capSign * halfLen;
      v = (rand() * 2 - 1) * halfWidth;
      w = (rand() < 0.5 ? 1 : -1) * halfDepth;
      return transformArmPoint(armIndex, endU, v, w);
    } else {
      v = (rand() - 0.5) * 0.04;
      w = halfDepth + 0.04;
    }
  } else {
    const faceChoice = rand();
    if (faceChoice < 0.68) {
      v = (rand() * 2 - 1) * (halfWidth - 0.03);
      w = halfDepth * (0.65 + rand() * 0.35);
    } else if (faceChoice < 0.86) {
      v = (rand() < 0.5 ? -1 : 1) * (halfWidth - 0.01);
      w = (rand() * 2 - 1) * halfDepth;
    } else {
      v = (rand() * 2 - 1) * (halfWidth - 0.03);
      w = -halfDepth * (0.7 + rand() * 0.3);
    }
  }

  return transformArmPoint(armIndex, u, v, w);
}

function transformArmPoint(armIndex, u, v, w) {
  const angle = armIndex === 0 ? -Math.PI / 4 : Math.PI / 4;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const zOffset = armIndex === 0 ? -0.05 : 0.07;

  const x = u * cosA - v * sinA;
  const y = u * sinA + v * cosA + 0.35;
  const z = w + zOffset;

  return [x, y, z];
}

export function buildUnifiedParticleData(totalCount) {
  const rand = createSeededRandom(202607);
  const splines = GRAPH_DEFINITIONS.map(createLocalGraphSpline);
  const worldMatrices = GRAPH_DEFINITIONS.map(getGraphWorldMatrix);
  const tempVec = new THREE.Vector3();

  const positions = new Float32Array(totalCount * 3);
  const graphPositions = new Float32Array(totalCount * 3);
  const graphCenters = new Float32Array(totalCount * 3);
  const logoPositions = new Float32Array(totalCount * 3);

  const graphIds = new Float32Array(totalCount);
  const curveTs = new Float32Array(totalCount);
  const partTypes = new Float32Array(totalCount);
  const logoRoles = new Float32Array(totalCount);
  const logoArms = new Float32Array(totalCount);
  const colorMix = new Float32Array(totalCount);
  const scales = new Float32Array(totalCount);
  const phases = new Float32Array(totalCount);
  const swirlSigns = new Float32Array(totalCount);

  const ambientCount = Math.floor(totalCount * 0.1);
  const graphParticleCount = totalCount - ambientCount;
  const perGraph = Math.floor(graphParticleCount / GRAPH_DEFINITIONS.length);

  for (let i = 0; i < totalCount; i += 1) {
    const i3 = i * 3;
    phases[i] = rand() * Math.PI * 2;
    swirlSigns[i] = rand() < 0.5 ? -1 : 1;

    // 1. Scene 1 Universe coordinates across 3 depth layers
    const layerRoll = rand();
    let ux = 0;
    let uy = 0;
    let uz = 0;
    if (layerRoll < 0.22) {
      const angle = rand() * Math.PI * 2;
      const radius = 3.5 + rand() * 9.5;
      ux = Math.cos(angle) * radius * 1.25;
      uy = Math.sin(angle) * radius * 0.62;
      uz = 2.5 + rand() * 7.5;
    } else if (layerRoll < 0.68) {
      const lane = (i % 7) - 3;
      ux = (rand() - 0.5) * 26.0;
      uy =
        Math.sin(ux * 0.28 + lane * 0.5) * 2.0 +
        lane * 1.1 +
        (rand() - 0.5) * 1.2;
      uz = -7.0 + rand() * 9.0;
    } else {
      ux = (rand() - 0.5) * 36.0;
      uy = (rand() - 0.5) * 19.0;
      uz = -23.0 + rand() * 15.0;
    }

    positions[i3] = ux;
    positions[i3 + 1] = uy;
    positions[i3 + 2] = uz;

    // 2. Assign to one of the 5 crisp glass-mounted graphs or subtle ambient depth
    const isAmbient = i >= perGraph * GRAPH_DEFINITIONS.length;
    if (isAmbient) {
      graphIds[i] = -1;
      partTypes[i] = PARTICLE_TYPES.AMBIENT;
      curveTs[i] = rand();

      graphPositions[i3] = ux * 0.92;
      graphPositions[i3 + 1] = uy * 0.92;
      graphPositions[i3 + 2] = Math.min(uz, -5.5);

      graphCenters[i3] = 0;
      graphCenters[i3 + 1] = 0.35;
      graphCenters[i3 + 2] = -6.0;

      colorMix[i] = rand() > 0.72 ? 0.85 : 0.12;
      scales[i] = 0.5 + rand() * 0.45;
    } else {
      const gIdx = Math.min(
        Math.floor(i / perGraph),
        GRAPH_DEFINITIONS.length - 1,
      );
      const localIdx = i - gIdx * perGraph;
      const def = GRAPH_DEFINITIONS[gIdx];
      const spline = splines[gIdx];
      const worldMat = worldMatrices[gIdx];

      graphIds[i] = gIdx;
      graphCenters[i3] = def.center[0];
      graphCenters[i3 + 1] = def.center[1];
      graphCenters[i3 + 2] = def.center[2];

      const roleFrac = localIdx / perGraph;
      let lx = 0;
      let ly = 0;
      let lz = 0.04;
      let curveT = 0;

      if (roleFrac < 0.54) {
        // Crisp tightly focused particle ribbon riding along the glass spline
        partTypes[i] = PARTICLE_TYPES.RIBBON;
        curveT = Math.min(
          0.995,
          (localIdx / (perGraph * 0.54)) * 0.99 + rand() * 0.01,
        );
        const pt = spline.getPointAt(curveT);
        const tightRadial = (rand() - 0.5) * 0.042;
        lx = pt.x + (rand() - 0.5) * 0.025;
        ly = pt.y + tightRadial;
        lz = 0.045 + (rand() - 0.5) * 0.02;

        colorMix[i] =
          gIdx === GRAPH_IDS.SIDEWAYS
            ? rand() > 0.58
              ? 0.88
              : 0.28
            : gIdx === GRAPH_IDS.FALLING
              ? rand() > 0.45
                ? 0.78
                : 0.42
              : rand() > 0.16
                ? 1.0
                : 0.5;
        scales[i] = 0.78 + rand() * 0.48;
      } else if (roleFrac < 0.8) {
        // Crisp vertical histogram columns aligned directly below curve points
        partTypes[i] = PARTICLE_TYPES.PILLAR;
        const pillarCount = 15;
        const pillarSlot = localIdx % pillarCount;
        curveT = 0.05 + (pillarSlot / (pillarCount - 1)) * 0.9;
        const topPt = spline.getPointAt(curveT);
        const minY = Math.min(topPt.y, def.baselineY);
        const maxY = Math.max(topPt.y, def.baselineY);
        const pillarFrac = rand();
        lx = topPt.x + (rand() - 0.5) * 0.016;
        ly = minY + (maxY - minY) * pillarFrac;
        lz = 0.032;

        colorMix[i] = pillarFrac > 0.8 ? 0.94 : 0.28 + pillarFrac * 0.36;
        scales[i] = 0.56 + pillarFrac * 0.42;
      } else if (roleFrac < 0.92) {
        // Crisp baseline floor ticks inside the glass frame
        partTypes[i] = PARTICLE_TYPES.AXIS;
        curveT = rand();
        const startX = def.localPoints[0][0];
        const endX = def.localPoints[def.localPoints.length - 1][0];
        lx = startX + (endX - startX) * curveT;
        ly = def.baselineY;
        lz = 0.03;

        colorMix[i] = 0.18;
        scales[i] = 0.48 + rand() * 0.26;
      } else {
        // Crisp peak/valley inflection clusters
        partTypes[i] = PARTICLE_TYPES.NODE;
        const infTs = def.inflectionTs;
        curveT = infTs[localIdx % infTs.length];
        const nodePt = spline.getPointAt(curveT);
        const theta = rand() * Math.PI * 2;
        const rad = rand() * 0.065;
        lx = nodePt.x + Math.cos(theta) * rad;
        ly = nodePt.y + Math.sin(theta) * rad;
        lz = 0.05;

        colorMix[i] = 1.0;
        scales[i] = 1.05 + rand() * 0.55;
      }

      tempVec.set(lx, ly, lz).applyMatrix4(worldMat);

      curveTs[i] = curveT;
      graphPositions[i3] = tempVec.x;
      graphPositions[i3 + 1] = tempVec.y;
      graphPositions[i3 + 2] = tempVec.z;
    }

    // 3. Scene 5 Monumental 3D X targets
    const isOutline = rand() < 0.44;
    const armIndex = rand() < 0.54 ? 1 : 0;
    const [tx, ty, tz] = sampleTradeXPoint(rand, armIndex, isOutline);

    logoRoles[i] = isOutline ? 0.0 : 1.0;
    logoArms[i] = armIndex;
    logoPositions[i3] = tx;
    logoPositions[i3 + 1] = ty;
    logoPositions[i3 + 2] = tz;
  }

  return {
    positions,
    graphPositions,
    graphCenters,
    logoPositions,
    graphIds,
    curveTs,
    partTypes,
    logoRoles,
    logoArms,
    colorMix,
    scales,
    phases,
    swirlSigns,
  };
}
