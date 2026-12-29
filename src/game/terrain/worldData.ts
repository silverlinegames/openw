import { clamp, fbm2D, lerp, ridged2D, smoothstep } from "./noise";

export const WORLD_SIZE = 840;
export const HALF_WORLD = WORLD_SIZE / 2;
export const TERRAIN_SEGMENTS = 256; // 257x257 heightfield vertices (~3.28m spacing, 2.25x faster)
export const WATER_LEVEL = 2.0;
export const UPPER_WATER_LEVEL = 25.4;

// Waterfall coordinates: upper river meets cliff at z = -66 (wide abundant cascade)
export const WATERFALL_POS = { x: 0, z: -66, topY: 25.6, bottomY: 2.0, width: 17.5 };

// Main Lagoon center & Eastern Tranquil Lake center
export const LAGOON_CENTER = { x: 0, z: -26 };
export const EAST_LAKE_CENTER = { x: 148, z: 92 };

// Wooden bridge crossing the southern outflow river
export const BRIDGE_POS = { x: 24, z: 36, rotationY: -0.68 };

export interface BiomeWeights {
  grass: number;
  rock: number;
  soil: number;
}

/**
 * Outflow river centerline flowing from main lagoon (0, -5) through bridge (24, 36)
 * into the eastern cove (148, 92) and onward toward the far southeast valley.
 */
export function getOutflowRiverCenterX(z: number): number {
  const t = clamp((z + 5) / 280, 0, 1);
  return t * 185 + Math.sin(z * 0.032) * 18 * smoothstep(-5, 45, z);
}

/**
 * Upper highland river centerline feeding the waterfall (z < -64).
 */
export function getUpperRiverCenterX(z: number): number {
  return Math.sin((z + 64) * 0.032) * 16;
}

/**
 * Computes exact terrain height at world coordinates (x, z).
 * Shared identically between visual Three.js terrain mesh and Rapier3D Heightfield collider.
 */
export function getTerrainHeight(x: number, z: number): number {
  // 1. Base rolling plains, valleys & hills across 840x840m
  const broad = fbm2D(x * 0.0042 + 3.1, z * 0.0042 - 1.7, 4) * 11.5;
  const medium = fbm2D(x * 0.015 - 5.2, z * 0.015 + 2.4, 3) * 2.6;
  const fine = fbm2D(x * 0.055, z * 0.055, 2) * 0.32;

  let h = 4.6 + broad + medium + fine;

  // Wide buildable sunlit plains around spawn & southern meadow (0, 68) and southwest plain (-95, 130)
  const spawnDist = Math.hypot(x - 0, z - 68);
  const meadowFlatten = 1 - smoothstep(26, 98, spawnDist);
  h = lerp(h, 4.5 + fine * 0.65 + medium * 0.22, meadowFlatten * 0.78);

  const swPlainDist = Math.hypot(x + 95, z - 145);
  const swFlatten = 1 - smoothstep(32, 95, swPlainDist);
  h = lerp(h, 5.2 + fine * 0.6 + medium * 0.25, swFlatten * 0.75);

  // 2. Northern Mountain Plateau & Waterfall Cliff (z < -62)
  const cliffCurveZ = -66 + Math.sin(x * 0.035) * 7 + fbm2D(x * 0.025, 1.5, 2) * 6;
  const cliffStep = smoothstep(cliffCurveZ + 11, cliffCurveZ - 7, z);
  const mountainRidges = ridged2D(x * 0.009 + 8.3, z * 0.009 - 4.1, 4) * 34;

  const flankRise = smoothstep(36, 180, Math.abs(x)) * 20;
  const plateauHeight = 25.8 + flankRise + mountainRidges * smoothstep(-60, -240, z) * 0.72;

  h = lerp(h, Math.max(h, plateauHeight), cliffStep);

  // 3. Rim mountains around world boundary so player stays naturally enclosed in a vast valley
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  const rim = smoothstep(HALF_WORLD - 72, HALF_WORLD - 4, edgeDist);
  const rimNoise = ridged2D(x * 0.014, z * 0.014, 3) * 26;
  h += rim * (32 + rimNoise);

  // 4. Scenic walkable mountain trail on the West flank up to the upper waterfall lookout
  const trailPts = [
    [-38, 22, 5.2],
    [-62, -10, 11.0],
    [-72, -48, 18.5],
    [-55, -82, 25.2],
    [-26, -94, 26.2],
  ];
  for (let i = 0; i < trailPts.length - 1; i++) {
    const [ax, az, ay] = trailPts[i];
    const [bx, bz, by] = trailPts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1);
    const px = ax + dx * t;
    const pz = az + dz * t;
    const py = lerp(ay, by, t);
    const d = Math.hypot(x - px, z - pz);
    const w = 1 - smoothstep(4.5, 14.0, d);
    h = lerp(h, py, w * 0.92);
  }

  // 5. Carve the crystal Lagoon at the base of the waterfall
  const lx = (x - LAGOON_CENTER.x) / 1.18;
  const lz = (z - LAGOON_CENTER.z) / 1.0;
  const lagoonDist = Math.hypot(lx, lz) + fbm2D(x * 0.04, z * 0.04, 2) * 5.0;
  const lagoonCarve = 1 - smoothstep(20, 46, lagoonDist);
  if (lagoonCarve > 0) {
    const bedHeight = -3.4 + fbm2D(x * 0.08, z * 0.08, 2) * 0.6;
    h = lerp(h, Math.min(h, bedHeight), lagoonCarve);
  }

  // 6. Carve the Eastern Tranquil Lake
  const ex = (x - EAST_LAKE_CENTER.x) / 1.25;
  const ez = (z - EAST_LAKE_CENTER.z) / 1.1;
  const eastDist = Math.hypot(ex, ez) + fbm2D(x * 0.035 + 4.2, z * 0.035, 2) * 6.5;
  const eastCarve = 1 - smoothstep(26, 56, eastDist);
  if (eastCarve > 0) {
    const bedHeight = -3.0 + fbm2D(x * 0.07, z * 0.07, 2) * 0.5;
    h = lerp(h, Math.min(h, bedHeight), eastCarve);
  }

  // 7. Carve the Southern Outflow River
  if (z > -8 && z < 320) {
    const riverX = getOutflowRiverCenterX(z);
    const riverDist = Math.abs(x - riverX) + fbm2D(x * 0.06, z * 0.06, 2) * 1.8;
    const riverWidth = 8.5 + smoothstep(10, 220, z) * 5.5;
    const riverCarve =
      (1 - smoothstep(riverWidth * 0.45, riverWidth * 1.45, riverDist)) *
      smoothstep(-8, 6, z) *
      (1 - smoothstep(275, 320, z));
    if (riverCarve > 0) {
      const riverBed = -1.7 + fbm2D(x * 0.1, z * 0.1, 2) * 0.35;
      h = lerp(h, Math.min(h, riverBed), riverCarve);
    }
  }

  // 8. Carve the Upper Highland River feeding the waterfall lip
  if (z < -60) {
    const urX = getUpperRiverCenterX(z);
    const urDist = Math.abs(x - urX) + fbm2D(x * 0.05, z * 0.05, 2) * 1.4;
    const urCarve = 1 - smoothstep(4.4, 12.5, urDist);
    const lipMask = smoothstep(-61, -67, z) * (1 - smoothstep(-270, -330, z));
    h = lerp(h, Math.min(h, 24.3), urCarve * lipMask);
  }

  return h;
}

/**
 * Analytical finite-difference normal at (x, z).
 */
export function getTerrainNormal(x: number, z: number): [number, number, number] {
  const eps = 0.45;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * Winding packed-earth dirt trails [0..1] connecting spawn clearing, lakeside cabin,
 * wooden bridge, eastern jungle lake, and the western cliff overlook trail.
 */
const DIRT_TRAILS: [number, number][][] = [
  // Main meadow road: Southwest plain -> Spawn -> Cabin -> Wooden Bridge -> East Lake Shore
  [
    [-88, 138],
    [-46, 108],
    [-6, 78],
    [10, 62],
    [22, 42],
    [40, 44],
    [76, 62],
    [116, 78],
    [146, 118],
    [176, 165],
  ],
  // Scenic western branch trail climbing past the lagoon to the waterfall overlook
  [
    [-6, 78],
    [-22, 52],
    [-38, 22],
    [-62, -10],
    [-72, -48],
    [-55, -82],
    [-26, -94],
  ],
];

export function getTrailFactor(x: number, z: number): number {
  let best = 0;
  for (const path of DIRT_TRAILS) {
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i];
      const [bx, bz] = path[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz || 1;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1);
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      // Slight organic width wobble so roads feel natural & lived-in
      const wobble = Math.sin(x * 0.14 + z * 0.11) * 0.55;
      const w = 1 - smoothstep(2.4 + wobble, 5.2 + wobble, d);
      if (w > best) best = w;
    }
  }
  return clamp(best, 0, 1);
}

/**
 * Tropical Jungle biome factor [0..1] spanning the lush warm eastern & southeastern valleys
 * around the Eastern Lake and downstream river.
 */
export function getJungleFactor(x: number, z: number): number {
  const dEast = Math.hypot(x - (EAST_LAKE_CENTER.x + 12), z - (EAST_LAKE_CENTER.z + 28));
  const dSE = Math.hypot(x - 125, z - 210);
  const eastMask = 1 - smoothstep(55, 130, dEast);
  const seMask = 1 - smoothstep(55, 135, dSE);
  return clamp(Math.max(eastMask, seMask), 0, 1);
}

/**
 * Computes PBR splat weights (grass, rock, soil/sand) from height, slope, water proximity & dirt trails.
 */
export function getBiomeWeights(
  x: number,
  z: number,
  height?: number,
  slopeY?: number
): BiomeWeights {
  const h = height ?? getTerrainHeight(x, z);
  const ny = slopeY ?? getTerrainNormal(x, z)[1];

  const rockSlope = smoothstep(0.84, 0.62, ny);
  const rockAlt = smoothstep(24, 38, h) * 0.65;
  let rock = clamp(Math.max(rockSlope, rockAlt), 0, 1);

  const shoreSoil = 1 - smoothstep(WATER_LEVEL - 0.5, WATER_LEVEL + 2.2, h);
  const forestNoise = fbm2D(x * 0.012 + 12.4, z * 0.012 - 7.8, 3);
  const isForestZone =
    smoothstep(0.05, 0.35, forestNoise) *
    smoothstep(WATER_LEVEL + 1.8, WATER_LEVEL + 4.5, h) *
    (1 - smoothstep(0.85, 0.72, ny));
  const trail = getTrailFactor(x, z);

  let soil = clamp(Math.max(shoreSoil, isForestZone * 0.68, trail * 0.96), 0, 1);
  let grass = clamp((1 - rock - soil * 0.75) * (1 - trail * 0.85), 0, 1);
  if (trail > 0.4) rock *= 1 - trail * 0.55;

  const sum = grass + rock + soil || 1;
  grass /= sum;
  rock /= sum;
  soil /= sum;

  return { grass, rock, soil };
}

/**
 * Forest density factor [0..1] for procedural tree & shrub scattering.
 */
export function getForestDensity(x: number, z: number): number {
  const h = getTerrainHeight(x, z);
  const [, ny] = getTerrainNormal(x, z);

  if (h < WATER_LEVEL + 1.5 || ny < 0.83) return 0;
  if (getTrailFactor(x, z) > 0.35) return 0; // Keep dirt roads cleanly open for walking & driving 4x4!
  if (Math.hypot(x, z - 62) < 28) return 0; // Spawn build meadow clearing
  if (Math.hypot(x + 95, z - 145) < 34) return 0; // Southwest open build plain
  if (Math.hypot(x - BRIDGE_POS.x, z - BRIDGE_POS.z) < 16) return 0;
  if (Math.hypot(x - WATERFALL_POS.x, z - WATERFALL_POS.z) < 24) return 0;
  if (Math.abs(x) > HALF_WORLD - 28 || Math.abs(z) > HALF_WORLD - 28) return 0;

  const jungle = getJungleFactor(x, z);
  const plainClearing = 1 - smoothstep(28, 92, Math.hypot(x + 12, z - 74));
  const groveNoise = fbm2D(x * 0.013 + 19.3, z * 0.013 - 11.2, 3);
  const baseDensity = smoothstep(-0.04, 0.36, groveNoise) * (1 - plainClearing * 0.85);
  return clamp(Math.max(baseDensity, jungle * 0.86), 0, 1);
}
