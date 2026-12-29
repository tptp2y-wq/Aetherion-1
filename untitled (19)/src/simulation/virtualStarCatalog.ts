import {
  GalaxyEntity,
  GalaxyMorphology,
  PlanetOrbit,
  PlanetType,
  SpectralClass,
  StarEntity,
  StellarComponent,
} from '../types/universe';
import {
  DEFAULT_APPROACH_DISTANCE_SCALE,
  getDefaultGalaxyFormationAgeGyr,
  getPlanetOccurrenceProbability,
  hexToRgbUnit,
  pickKeplerPlanetType,
  PLANET_TYPE_PRESETS,
  sampleTemperatureInClass,
  SCENE_UNITS_PER_AU,
  SPECTRAL_PRESETS,
  temperatureToColorHex,
  temperatureToRgbBytes as blackbodyTempToRgbBytes,
  temperatureToSpectralClass,
} from './universeConstants';
import {
  computeKeplerAngularSpeed,
  getDefaultAtmosphereForPlanet,
  getDefaultRotationPeriodHours,
} from './planetAtmosphere';

export const VIRTUAL_RINGS = 16;
export const VIRTUAL_SECTORS = 32;
export const VIRTUAL_BUCKETS = VIRTUAL_RINGS * VIRTUAL_SECTORS; // 512 deterministic polar cells

// Exact 16-quantile cumulative edges of a continuous exponential galactic disk (Sigma(r) ~ exp(-r / Rd))
// Ensures zero outer "frisbee edge", zero edge-on "cigar brick", and zero concentric density steps.
export const DISK_RING_EDGES = [
  0.02, 0.123, 0.184, 0.239, 0.291, 0.342, 0.395, 0.45, 0.508, 0.571, 0.641, 0.721, 0.813, 0.925,
  1.067, 1.252, 1.42,
];

// Exact 16-quantile cumulative edges of a r=0 Hernquist 3D spheroid (M(<r) ~ (r/(r+a))^2)
// Eliminates the central black hole artifact and creates smooth 3D nuclear bulges & ellipticals.
export const BULGE_RING_EDGES = [
  0.0, 0.031, 0.048, 0.065, 0.083, 0.103, 0.125, 0.15, 0.18, 0.214, 0.255, 0.305, 0.369, 0.452,
  0.566, 0.735, 1.0,
];

// Backward-compatible radial envelope edges
export const RING_EDGES = DISK_RING_EDGES;

// Rigid Lin-Shu pattern angular speed multiplier (corotation near r ≈ 0.68 * R_gal)
export const LIN_SHU_OMEGA_PATTERN = 0.82;

export function makeVirtualKey(galaxyId: string, slotIdx: number): string {
  return `${galaxyId}:${slotIdx}`;
}

export function hashString32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

export function hashSlot32(galaxySeed: number, slotIdx: number, salt: number): number {
  let x = (galaxySeed ^ Math.imul(slotIdx + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

function rand01(galaxySeed: number, slotIdx: number, salt: number): number {
  return hashSlot32(galaxySeed, slotIdx, salt) / 4294967296;
}

export function resolveGalaxyMorphology(g: GalaxyEntity): GalaxyMorphology {
  if (g.morphology) return g.morphology;
  if (g.galaxyType === 'elliptical') return 'E_giant';
  if (g.galaxyType === 'dwarf') {
    return g.radius < 4.5 ? 'dSph_ultracompact' : 'dIrr_dwarf';
  }
  const arms = g.spiralArms ?? 3;
  if ((g.barStrength ?? 0) > 0.25) return 'SB_barred';
  if (arms >= 4) return 'SA_flocculent';
  return 'SA_grand';
}

export function encodeGalaxyMorphCode(morph: GalaxyMorphology): number {
  switch (morph) {
    case 'SA_grand':
      return 0.0;
    case 'SA_flocculent':
      return 0.25;
    case 'SB_barred':
      return 0.5;
    case 'S0_lenticular':
      return 0.75;
    case 'E_giant':
      return 1.0;
    case 'Irr_starburst':
      return 1.5;
    case 'dIrr_dwarf':
      return 2.0;
    case 'dSph_ultracompact':
      return 2.5;
    default:
      return 0.0;
  }
}

export function isSpiralDiskMorphology(morph: GalaxyMorphology): boolean {
  return morph === 'SA_grand' || morph === 'SA_flocculent' || morph === 'SB_barred';
}

export function getMorphologyDefaults(
  morph: GalaxyMorphology,
  seed: number
): {
  galaxyType: 'spiral' | 'elliptical' | 'dwarf';
  spiralArms: number;
  pitchAngle: number; // Trailing winding factor k_wind: Sc (~2.2..3.3, <1 turn), Sb (~3.6..5.1, 1..1.5 turns), Sa (~5.4..7.4, 1.5..2.1 turns)
  barStrength: number;
  bulgeFraction: number;
  spurStrength: number;
  colorTint: string;
} {
  const r1 = (seed % 997) / 997;
  const r2 = ((Math.floor(seed / 997) * 2654435761) >>> 0) % 997 / 997;
  switch (morph) {
    case 'SA_grand': {
      // Soft natural Sa/Sb trailing curves without rigid 4-arm right-angle cross bends
      const isSa = r2 < 0.58;
      return {
        galaxyType: 'spiral',
        spiralArms: r1 < 0.58 ? 2 : r1 < 0.9 ? 3 : 4,
        pitchAngle: isSa ? 3.55 + r1 * 1.1 : 2.85 + r1 * 0.95,
        barStrength: 0.04,
        bulgeFraction: isSa ? 0.34 : 0.24,
        spurStrength: isSa ? 0.45 : 0.65,
        colorTint: isSa ? '#BAE6FD' : '#7DD3FC',
      };
    }
    case 'SA_flocculent':
      // True Hubble Sc: wide multi-arm feathered spirals
      return {
        galaxyType: 'spiral',
        spiralArms: r1 < 0.42 ? 3 : r1 < 0.78 ? 5 : 6,
        pitchAngle: 2.1 + r1 * 0.85,
        barStrength: 0.0,
        bulgeFraction: 0.14,
        spurStrength: 0.92,
        colorTint: '#93C5FD',
      };
    case 'SB_barred': {
      // Hubble SBb / SBa: smooth continuous bar tapering softly into 2-arm dominant spirals (never hooked 4-arm cross)
      const isSBa = r2 < 0.35;
      return {
        galaxyType: 'spiral',
        spiralArms: r1 < 0.84 ? 2 : 3,
        pitchAngle: isSBa ? 3.35 + r1 * 0.95 : 2.75 + r1 * 0.9,
        barStrength: 0.56,
        bulgeFraction: isSBa ? 0.31 : 0.24,
        spurStrength: 0.62,
        colorTint: '#BAE6FD',
      };
    }
    case 'S0_lenticular':
      return {
        galaxyType: 'spiral',
        spiralArms: 2,
        pitchAngle: 4.5,
        barStrength: 0.12,
        bulgeFraction: 0.54,
        spurStrength: 0.0,
        colorTint: '#FDE68A',
      };
    case 'E_giant':
      return {
        galaxyType: 'elliptical',
        spiralArms: 0,
        pitchAngle: 2.0,
        barStrength: 0.0,
        bulgeFraction: 0.92,
        spurStrength: 0.0,
        colorTint: '#FDE68A',
      };
    case 'Irr_starburst':
      return {
        galaxyType: 'dwarf',
        spiralArms: 3,
        pitchAngle: 2.4,
        barStrength: 0.18,
        bulgeFraction: 0.08,
        spurStrength: 0.85,
        colorTint: '#A5F3FC',
      };
    case 'dIrr_dwarf':
      return {
        galaxyType: 'dwarf',
        spiralArms: 2,
        pitchAngle: 2.1,
        barStrength: 0.08,
        bulgeFraction: 0.1,
        spurStrength: 0.45,
        colorTint: '#C4B5FD',
      };
    case 'dSph_ultracompact':
      return {
        galaxyType: 'dwarf',
        spiralArms: 0,
        pitchAngle: 1.8,
        barStrength: 0.0,
        bulgeFraction: 0.9,
        spurStrength: 0.0,
        colorTint: '#FDBA74',
      };
  }
}

/**
 * Major galaxies (giant spirals, barred spirals, flocculents, lenticulars, giant ellipticals)
 * host full 4-component structure: Hernquist bulge (+ bar), high-contrast multi-arm + spurs,
 * extended Pop-II halo, and 12-18 dense halo globular clusters.
 */
export function isMajorGalaxy(g: GalaxyEntity): boolean {
  const morph = resolveGalaxyMorphology(g);
  if (morph === 'dSph_ultracompact' || morph === 'dIrr_dwarf' || g.galaxyType === 'dwarf') {
    return false;
  }
  return g.radius >= 12 || (g.visualStarCount ?? 0) >= 48000;
}

export interface MajorGalaxyClusterDef {
  clusterIdx: number;
  rCluster: number;
  angleCluster: number;
  yCluster: number;
  clusterRadius: number;
  omegaScale: number;
}

const clusterCache = new WeakMap<
  GalaxyEntity,
  { seed: number; radius: number; list: MajorGalaxyClusterDef[] }
>();

export function getMajorGalaxyClusters(g: GalaxyEntity): MajorGalaxyClusterDef[] {
  if (!isMajorGalaxy(g)) return [];
  const galSeed = g.seed ?? hashString32(g.id);
  const cached = clusterCache.get(g);
  if (cached && cached.seed === galSeed && Math.abs(cached.radius - g.radius) < 0.01) {
    return cached.list;
  }

  const gRadius = Math.max(8, g.radius);
  const count = 12 + (galSeed % 7); // 12..18 halo globular clusters
  const list: MajorGalaxyClusterDef[] = [];

  for (let c = 0; c < count; c += 1) {
    const uR = rand01(galSeed, c + 1001, 71);
    const uA = rand01(galSeed, c + 1001, 72);
    const uPhi = rand01(galSeed, c + 1001, 73);
    const uSize = rand01(galSeed, c + 1001, 74);

    // Distributed from inner halo (0.42R) out to outer stellar halo (1.58R)
    const r3d = gRadius * (0.42 + uR * 1.16);
    const phi = Math.acos(2 * uPhi - 1);
    const cylFactor = Math.max(0.32, Math.sin(phi));
    const rCluster = r3d * cylFactor;
    const yCluster = r3d * Math.cos(phi) * 0.82;
    const angleCluster = uA * Math.PI * 2;
    const clusterRadius = Math.max(1.0, gRadius * (0.062 + uSize * 0.042));
    const rFrac = r3d / gRadius;
    const omegaScale = 0.52 * Math.pow(Math.max(0.32, rFrac), -0.52);

    list.push({
      clusterIdx: c,
      rCluster,
      angleCluster,
      yCluster,
      clusterRadius,
      omegaScale,
    });
  }

  clusterCache.set(g, { seed: galSeed, radius: g.radius, list });
  return list;
}

export function buildDiskBasisVecs(spinAxis: [number, number, number]): {
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
} {
  const refX = Math.abs(spinAxis[0]) < 0.8 ? 1 : 0;
  const refY = Math.abs(spinAxis[0]) < 0.8 ? 0 : 1;
  let ux = refY * spinAxis[2];
  let uy = -refX * spinAxis[2];
  let uz = refX * spinAxis[1] - refY * spinAxis[0];
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;
  const vx = spinAxis[1] * uz - spinAxis[2] * uy;
  const vy = spinAxis[2] * ux - spinAxis[0] * uz;
  const vz = spinAxis[0] * uy - spinAxis[1] * ux;
  return { ux, uy, uz, vx, vy, vz };
}

export function temperatureToRgbBytes(kelvin: number): [number, number, number] {
  return blackbodyTempToRgbBytes(kelvin);
}

function writeTempRgbBytes(kelvin: number, out: GpuStarSampleScratch): void {
  if (kelvin < 2300) {
    const u = Math.max(0, Math.min(1, (kelvin - 700) / 1600));
    out.r8 = Math.round(92 + u * 135);
    out.g8 = Math.round(28 + u * 54);
    out.b8 = Math.round(36 + u * 26);
    return;
  }
  const t = Math.max(2300, Math.min(45000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  out.r8 = Math.max(0, Math.min(255, Math.round(r)));
  out.g8 = Math.max(0, Math.min(255, Math.round(g)));
  out.b8 = Math.max(0, Math.min(255, Math.round(b)));
}

export interface GpuStarSampleScratch {
  rLocal: number;
  baseAngle: number;
  yLocal: number;
  omegaScale: number;
  isDisk: number;
  isGlobular: number;
  stellarComponent: StellarComponent;
  clusterIdx: number;
  spectralClass: SpectralClass;
  temperature: number;
  r8: number;
  g8: number;
  b8: number;
  size: number;
  gasWeight: number;
  kindFlag: number;
  uPop: number;
  uY1: number;
}

export function createGpuStarSampleScratch(): GpuStarSampleScratch {
  return {
    rLocal: 1,
    baseAngle: 0,
    yLocal: 0,
    omegaScale: 1,
    isDisk: 1,
    isGlobular: 0,
    stellarComponent: 'disk',
    clusterIdx: -1,
    spectralClass: 'M',
    temperature: 3050,
    r8: 255,
    g8: 180,
    b8: 120,
    size: 0.88,
    gasWeight: 0.5,
    kindFlag: 0,
    uPop: 0.5,
    uY1: 0.5,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Shared core-softened logarithmic radius coordinate for continuous trailing spirals.
 * Starts smoothly from r=0 without straight radial spokes or bar-end discontinuities.
 * Must stay 1:1 with GLSL vertex shader and dust generator!
 */
export function computeSpiralLogCoord(rNorm: number, isBarred: boolean): number {
  const rCore = 0.14;
  if (isBarred) {
    const rBarRef = 0.34;
    const uRaw =
      0.5 * Math.log((rNorm * rNorm + rCore * rCore) / (rBarRef * rBarRef + rCore * rCore));
    // Smooth C1 ramp from 0 inside the bar to linear uRaw outside the bar ends
    const s = 5.0 * uRaw;
    return s > 20.0 ? uRaw : Math.log(1.0 + Math.exp(s)) / 5.0;
  }
  const rRef = 0.3;
  return 0.5 * Math.log((rNorm * rNorm + rCore * rCore) / (rRef * rRef + rCore * rCore));
}

/**
 * Shared Lin-Shu Trailing Multi-Arm + Outer Feathered Spur Spiral Density Wave displacement.
 * Rotation proceeds in +theta, and trailing arms curve backward (-k_wind * uLog) outward.
 * Must stay 1:1 with GLSL vertex shader in universeShaders.ts!
 */
export function computeSpiralWaveDisplacement(
  morph: GalaxyMorphology,
  gRadius: number,
  rLocal: number,
  thetaOrb: number,
  spinPhase: number,
  numArms: number,
  pitch: number,
  heat: number,
  mergerProg: number,
  barStrength: number
): { thetaEff: number; rEff: number; crestBoost: number; interArmDim: number } {
  if (!isSpiralDiskMorphology(morph)) {
    return { thetaEff: thetaOrb, rEff: rLocal, crestBoost: 0, interArmDim: 1.0 };
  }

  const baseCoh = morph === 'SA_flocculent' ? 0.86 : morph === 'SB_barred' ? 0.94 : 1.0;
  const coherence =
    baseCoh * Math.max(0.08, 1.0 - heat * 0.65) * Math.max(0.05, 1.0 - mergerProg * 0.82);

  const rNorm = rLocal / Math.max(1.0, gRadius);
  const phiPattern = LIN_SHU_OMEGA_PATTERN * spinPhase;
  const thetaRot = thetaOrb - phiPattern;
  const isBarred = morph === 'SB_barred' && barStrength > 0.15;
  const isFlocculent = morph === 'SA_flocculent';

  const arms = Math.max(2, numArms);
  const uLog = computeSpiralLogCoord(rNorm, isBarred);

  // Trailing phase: arm center at thetaRot = -pitch * uLog
  const armPhase = arms * (thetaRot + pitch * uLog);

  // C1 continuous bar potential inside rNorm < 0.44R that locks smoothly into (0, pi) arm roots
  let barPull = 0;
  let barStretch = 1.0;
  let barCrest = 0;
  let armBlend = 1.0;
  if (isBarred) {
    const barEndFade = 1.0 - smoothstep(0.16, 0.46, rNorm);
    const bulgeCoreRound = smoothstep(0.03, 0.18, rNorm);
    const barEnv = barEndFade * bulgeCoreRound;
    const barPhase = 2.0 * thetaRot;
    barPull = -0.26 * barStrength * Math.sin(barPhase) * barEnv * coherence;
    barStretch = 1.0 + 0.24 * barStrength * Math.cos(barPhase) * barEnv;
    barCrest = Math.pow(Math.max(0, Math.cos(barPhase)), 2.0) * barEndFade;
    armBlend = smoothstep(0.14, 0.46, rNorm);
  }

  // Softer wide Jacobian compression eliminates sharp skeletal swastika hooks
  const armAmp = isFlocculent ? 0.44 : 0.52;
  const dThetaMain = -(armAmp / arms) * Math.sin(armPhase) * coherence * armBlend;
  const mainCrest = Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos(armPhase)), 2.2) * armBlend;

  // Feathered outer spurs peel gently off outer arm flanks
  const spurFreq = arms * 2 + 1;
  const spurPhase = spurFreq * (thetaRot + pitch * 1.18 * uLog) + Math.sin(rNorm * 5.2) * 0.28;
  const spurGain = isFlocculent ? 0.32 : 0.20;
  const spurEnv =
    smoothstep(0.26, 0.68, rNorm) * (1.0 - mainCrest * 0.58) * armBlend;
  const dThetaSpur = -(spurGain / spurFreq) * Math.sin(spurPhase) * coherence * spurEnv;
  const spurCrest =
    Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos(spurPhase)), 2.4) * (spurGain * 1.25) * spurEnv;

  const radialBunch =
    1.0 - (0.045 * Math.cos(armPhase) * armBlend + 0.02 * Math.cos(spurPhase) * spurEnv) * coherence;

  const crestBoost = Math.min(1.0, (mainCrest + spurCrest + barCrest * 0.72) * coherence);
  // Lingering smooth gradient between arms (keeps subtle glow without dark voids or flat frisbee look)
  const interArmDim = 0.28 + 0.72 * Math.pow(Math.max(0, crestBoost), 1.15);

  return {
    thetaEff: thetaOrb + barPull + dThetaMain + dThetaSpur,
    rEff: rLocal * barStretch * radialBunch,
    crestBoost,
    interArmDim,
  };
}

/**
 * Zero-allocation deterministic star attribute generator used by the 2M GPU pool streamer.
 * Generates 8 Hubble-de Vaucouleurs galaxy morphologies + ultra-compact dwarfs + dense globular clusters.
 */
export function fillVirtualStarGpuScratch(
  g: GalaxyEntity,
  galSeed: number,
  isMajor: boolean,
  clusters: MajorGalaxyClusterDef[],
  slotIdx: number,
  out: GpuStarSampleScratch
): void {
  const bucket = slotIdx & (VIRTUAL_BUCKETS - 1);
  const ring = bucket >> 5; // 0..15
  const sector = bucket & 31; // 0..31

  const uR = rand01(galSeed, slotIdx, 1);
  const uTheta = rand01(galSeed, slotIdx, 2);
  const uY1 = rand01(galSeed, slotIdx, 3);
  const uY2 = rand01(galSeed, slotIdx, 4);
  const uPop = rand01(galSeed, slotIdx, 5);
  const uSpec = rand01(galSeed, slotIdx, 6);

  const gRadius = Math.max(0.9, g.radius);
  const morph = resolveGalaxyMorphology(g);
  const isElliptical = morph === 'E_giant';
  const isUltraCompact = morph === 'dSph_ultracompact';
  const isIrregular = morph === 'Irr_starburst' || morph === 'dIrr_dwarf';
  const isLenticular = morph === 'S0_lenticular';

  let rLocal = 1.0;
  let baseAngle = ((sector + uTheta) / VIRTUAL_SECTORS) * Math.PI * 2;
  let yLocal = 0;
  let omegaScale = 1.0;
  let isDisk = 0;
  let isGlobular = 0;
  let clusterIdx = -1;
  let stellarComponent: StellarComponent = 'disk';

  if (isMajor && clusters.length > 0 && slotIdx % 9 === 0) {
    // Component 4 (Major Galaxies Only): Rich soft spherical King-profile Halo Globular Clusters
    isGlobular = 1;
    stellarComponent = 'globular';
    clusterIdx = Math.floor(slotIdx / 9) % clusters.length;
    const c = clusters[clusterIdx];
    const rKing = Math.pow(uR, 0.72) / (0.58 + 0.42 * uR);
    const rStar = c.clusterRadius * 0.96 * Math.min(1.0, rKing);
    const phiStar = Math.acos(2 * uY1 - 1);
    const thetaStar = uTheta * Math.PI * 2;
    const sinPhi = Math.sin(phiStar);

    const dxStar = rStar * sinPhi * Math.cos(thetaStar);
    const dyStar = rStar * Math.cos(phiStar) * 0.96;
    const dzStar = rStar * sinPhi * Math.sin(thetaStar);

    const sx0 = c.rCluster * Math.cos(c.angleCluster) + dxStar;
    const sz0 = c.rCluster * Math.sin(c.angleCluster) + dzStar;
    rLocal = Math.max(0.25, Math.hypot(sx0, sz0));
    baseAngle = Math.atan2(sz0, sx0);
    yLocal = c.yCluster + dyStar;
    omegaScale = c.omegaScale;
    isDisk = 0;
  } else if (isMajor && slotIdx % 6 === 0) {
    // Component 3 (Major Galaxies Only): Wide, rich 3D Pop-II Stellar Halo envelope
    stellarComponent = 'halo';
    const uSmooth = Math.min(0.992, uR);
    const rFracHalo = 0.08 + 1.85 * Math.pow(uSmooth, 1.28);
    rLocal = Math.max(0.18, gRadius * rFracHalo);
    const phi = Math.acos(2 * uY1 - 1);
    yLocal = rLocal * Math.cos(phi) * 0.88;
    omegaScale = 0.38 * Math.pow(Math.max(0.35, rFracHalo), -0.45);
    isDisk = 0;
  } else {
    const morphDef = getMorphologyDefaults(morph, galSeed);
    const bulgeFrac = g.bulgeFraction ?? morphDef.bulgeFraction;
    const bulgeR = BULGE_RING_EDGES[ring] + (BULGE_RING_EDGES[ring + 1] - BULGE_RING_EDGES[ring]) * uR;
    const diskR = DISK_RING_EDGES[ring] + (DISK_RING_EDGES[ring + 1] - DISK_RING_EDGES[ring]) * uR;

    if (isElliptical || isUltraCompact) {
      // Static triaxial principal-axis E0..E5 shape (no differential angle-shear ripples!)
      stellarComponent = isElliptical ? 'elliptical' : 'bulge';
      const maxScale = isUltraCompact ? 0.92 : 1.24;
      const r3d = Math.max(0.002 * gRadius, gRadius * bulgeR * maxScale);
      const phi = Math.acos(2 * uY1 - 1);
      const sinP = Math.sin(phi);
      let xE = r3d * sinP * Math.cos(baseAngle);
      const yE = r3d * Math.cos(phi) * (isUltraCompact ? 0.86 : 0.74);
      let zE = r3d * sinP * Math.sin(baseAngle);
      if (isElliptical) {
        xE *= 1.15;
        zE *= 0.86;
      }
      rLocal = Math.max(0.002 * gRadius, Math.hypot(xE, zE));
      baseAngle = Math.atan2(zE, xE);
      yLocal = yE;
      // Pressure-supported slow coherent tumble prevents triaxial profile from winding into rings
      omegaScale = isUltraCompact ? 0.12 : 0.08;
      isDisk = 0;
    } else if (isIrregular) {
      // Irr_starburst / dIrr_dwarf: filamentary ridges + turbulent OB star-forming pockets (zero 5-pompom rings)
      stellarComponent = 'disk';
      isDisk = 1;
      const pocketCount = morph === 'Irr_starburst' ? 11 : 7;
      const pocketIdx = slotIdx % pocketCount;
      const pAngle = rand01(galSeed, pocketIdx + 50, 81) * Math.PI * 2;
      const pRad = gRadius * (0.08 + Math.pow(rand01(galSeed, pocketIdx + 50, 82), 0.75) * 0.68);
      const subR = gRadius * (0.06 + 0.36 * Math.pow(uR, 0.95));
      const subA = uTheta * Math.PI * 2;
      // Asymmetric tidal/filamentary warp
      const warpX = Math.cos(pAngle * 2.0 + (pRad / gRadius) * 2.5) * gRadius * 0.14;
      const ox = pRad * Math.cos(pAngle) + subR * Math.cos(subA) + warpX;
      const oz = pRad * Math.sin(pAngle) + subR * Math.sin(subA);
      rLocal = Math.max(0.01 * gRadius, Math.hypot(ox, oz));
      baseAngle = Math.atan2(oz, ox);
      const uClamped = Math.max(0.02, Math.min(0.98, uY1));
      const hIrr = gRadius * (morph === 'Irr_starburst' ? 0.095 : 0.13);
      yLocal = hIrr * 0.5 * Math.log(uClamped / (1.0 - uClamped));
      // Low differential shear keeps irregular pockets cohesive instead of smearing into rings
      omegaScale = 0.42 + 0.18 * (uPop - 0.5);
    } else if (uPop < bulgeFrac) {
      // Component 1 (All Spirals & S0): Continuous r=0 Hernquist 3D Bulge (independent of ring -> zero moat gap!)
      stellarComponent = 'bulge';
      const bulgeSpan = isLenticular ? 0.58 : bulgeFrac >= 0.3 ? 0.38 : bulgeFrac >= 0.2 ? 0.32 : 0.25;
      const r3d = Math.max(0.0015 * gRadius, gRadius * bulgeR * bulgeSpan);
      const phi = Math.acos(2 * uY1 - 1);
      const sinP = Math.sin(phi);
      const barMul =
        morph === 'SB_barred' && r3d < gRadius * 0.28
          ? 1.0 + 0.24 * Math.cos(2.0 * baseAngle) * smoothstep(0.04, 0.22, bulgeR)
          : 1.0;
      const xB = r3d * barMul * sinP * Math.cos(baseAngle);
      const zB = r3d * barMul * sinP * Math.sin(baseAngle);
      rLocal = Math.max(0.0015 * gRadius, Math.hypot(xB, zB));
      yLocal = r3d * Math.cos(phi) * (isLenticular ? 0.76 : 0.72);
      // Coherent inner bulge/bar rotation reduces radial smearing of triaxial core
      omegaScale = morph === 'SB_barred' ? LIN_SHU_OMEGA_PATTERN * 0.92 : 0.54;
      isDisk = 0;
    } else {
      // Component 2: Continuous Exponential Axisymmetric Disk with gentle outer vertical flare
      // Never pre-clumped into spirals at t=0, so differential rotation NEVER creates concentric rings!
      stellarComponent = 'disk';
      isDisk = 1;
      const rNorm = Math.max(0.02, diskR);
      rLocal = gRadius * rNorm;
      const baseHz = gRadius * (isLenticular ? 0.040 : 0.028);
      const edgeFlare = 1.0 + 0.28 * smoothstep(0.55, 1.35, rNorm);
      const uClamped = Math.max(0.015, Math.min(0.985, uY1));
      yLocal = baseHz * edgeFlare * 0.5 * Math.log(uClamped / (1.0 - uClamped));
      omegaScale = Math.pow(Math.max(0.26, rNorm / 0.52), -0.68);
    }
  }

  const ageGyr = g.formationAgeGyr ?? getDefaultGalaxyFormationAgeGyr(morph, galSeed);
  const ageNorm = Math.max(0, Math.min(1, ageGyr / 13.5)); // 0 = newborn starburst, 1 = ancient quenched
  const uTemp = rand01(galSeed, slotIdx, 19);

  let spectralClass: SpectralClass = 'M';
  let size = 0.86;
  let kindFlag = 0;

  if (isGlobular) {
    // Ancient globular cluster: uniform muted sizes, strictly A < F < G < K < M (+ BD), zero O/B
    if (uSpec < 0.006) {
      spectralClass = 'A';
      size = 0.88;
    } else if (uSpec < 0.032) {
      spectralClass = 'F';
      size = 0.82;
    } else if (uSpec < 0.11) {
      spectralClass = 'G';
      size = 0.76;
    } else if (uSpec < 0.28) {
      spectralClass = 'K';
      size = 0.7;
    } else if (uSpec < 0.87) {
      spectralClass = 'M';
      size = 0.62;
    } else {
      spectralClass = 'BD';
      size = 0.48;
    }
  } else if (!isDisk || isLenticular) {
    // Bulge / Halo / Elliptical / S0: strict Kroupa/Chabrier IMF (O <<< B < A < F < G < K < M, B/O >= 25)
    const isHaloPop = stellarComponent === 'halo';
    const popScale = isHaloPop ? 0.72 : 1.0;
    const youth = isHaloPop ? 0 : Math.max(0, 1 - ageNorm / 0.38);
    const cO = youth * 0.00018;
    const cB = cO + youth * 0.0048; // ~26x O
    const cA = cB + 0.004 + (1 - ageNorm) * 0.018;
    const cF = cA + 0.018 + (1 - ageNorm) * 0.028;
    const cG = cF + 0.068 + (1 - ageNorm) * 0.026;
    const cK = cG + 0.16 + (1 - ageNorm) * 0.015;
    const cM = cK + 0.63 - (1 - ageNorm) * 0.075;
    if (uSpec < cO) {
      spectralClass = 'O';
      size = 1.62 * popScale;
      kindFlag = 1;
    } else if (uSpec < cB) {
      spectralClass = 'B';
      size = 1.42 * popScale;
      kindFlag = 1;
    } else if (uSpec < cA) {
      spectralClass = 'A';
      size = 1.24 * popScale;
    } else if (uSpec < cF) {
      spectralClass = 'F';
      size = 1.06 * popScale;
    } else if (uSpec < cG) {
      spectralClass = 'G';
      size = 0.96 * popScale;
    } else if (uSpec < cK) {
      spectralClass = 'K';
      size = 0.84 * popScale;
    } else if (uSpec < cM) {
      spectralClass = 'M';
      size = 0.68 * popScale;
    } else {
      spectralClass = 'BD';
      size = 0.5 * popScale;
    }
  } else {
    // Active disk / irregular starbursts: strict Kroupa/Chabrier IMF (O <<< B < A < F < G < K < M, B/O >= 22)
    const youngScale = (morph === 'Irr_starburst' ? 1.25 : 1.0) * Math.max(0.0, 1.32 - ageNorm * 1.35);
    const pO = ageNorm > 0.72 ? 0 : Math.min(0.00028, 0.00018 * youngScale);
    const pB = ageNorm > 0.78 ? 0 : Math.min(0.0075, Math.max(pO * 24, 0.0048 * youngScale));
    const pA = 0.016 + (1 - ageNorm) * 0.022;
    const pF = 0.04 + (1 - ageNorm) * 0.026;
    const pG = 0.082 + (1 - ageNorm) * 0.024;
    const pK = 0.16 + (1 - ageNorm) * 0.015;
    const pM = 0.58 - (1 - ageNorm) * 0.06;
    const cO = pO;
    const cB = cO + pB;
    const cA = cB + pA;
    const cF = cA + pF;
    const cG = cF + pG;
    const cK = cG + pK;
    const cM = cK + pM;
    if (uSpec < cO) {
      spectralClass = 'O';
      size = 1.74;
      kindFlag = 1;
    } else if (uSpec < cB) {
      spectralClass = 'B';
      size = 1.48;
      kindFlag = 1;
    } else if (uSpec < cA) {
      spectralClass = 'A';
      size = 1.26;
    } else if (uSpec < cF) {
      spectralClass = 'F';
      size = 1.08;
    } else if (uSpec < cG) {
      spectralClass = 'G';
      size = 0.96;
    } else if (uSpec < cK) {
      spectralClass = 'K';
      size = 0.78;
    } else if (uSpec < cM) {
      spectralClass = 'M';
      size = 0.62;
    } else {
      spectralClass = 'BD';
      size = 0.48;
    }
  }

  const temperature = sampleTemperatureInClass(spectralClass, uTemp);

  out.rLocal = rLocal;
  out.baseAngle = baseAngle;
  out.yLocal = yLocal;
  out.omegaScale = omegaScale;
  out.isDisk = isDisk;
  out.isGlobular = isGlobular;
  out.stellarComponent = stellarComponent;
  out.clusterIdx = clusterIdx;
  out.spectralClass = spectralClass;
  out.temperature = temperature;
  out.size = size;
  out.gasWeight = isDisk ? (isLenticular ? 0.24 : 0.76) : isGlobular ? 0.14 : 0.2;
  out.kindFlag = kindFlag;
  out.uPop = uPop;
  out.uY1 = uY1;
  writeTempRgbBytes(temperature, out);
}

export interface VirtualStarSample {
  slotIdx: number;
  virtualKey: string;
  rLocal: number;
  baseAngle: number;
  yLocal: number;
  omegaScale: number;
  isDisk: number;
  stellarComponent: StellarComponent;
  clusterIdx: number;
  spectralClass: SpectralClass;
  temperature: number;
  mass: number;
  radius: number;
  baseRadius: number;
  lifespan: number;
  colorHex: string;
  r8: number;
  g8: number;
  b8: number;
  size: number;
  gasWeight: number;
  kindFlag: number;
}

const sharedScratch = createGpuStarSampleScratch();

/**
 * Deterministically derives a star's guiding-center orbital slot and intrinsic stellar properties.
 */
export function sampleVirtualStarSlot(g: GalaxyEntity, slotIdx: number): VirtualStarSample {
  const galSeed = g.seed ?? hashString32(g.id);
  const isMajor = isMajorGalaxy(g);
  const clusters = isMajor ? getMajorGalaxyClusters(g) : [];
  fillVirtualStarGpuScratch(g, galSeed, isMajor, clusters, slotIdx, sharedScratch);

  const preset = SPECTRAL_PRESETS[sharedScratch.spectralClass];
  const colorHex = `#${sharedScratch.r8.toString(16).padStart(2, '0')}${sharedScratch.g8
    .toString(16)
    .padStart(2, '0')}${sharedScratch.b8.toString(16).padStart(2, '0')}`;

  return {
    slotIdx,
    virtualKey: makeVirtualKey(g.id, slotIdx),
    rLocal: sharedScratch.rLocal,
    baseAngle: sharedScratch.baseAngle,
    yLocal: sharedScratch.yLocal,
    omegaScale: sharedScratch.omegaScale,
    isDisk: sharedScratch.isDisk,
    stellarComponent: sharedScratch.stellarComponent,
    clusterIdx: sharedScratch.clusterIdx,
    spectralClass: sharedScratch.spectralClass,
    temperature: sharedScratch.temperature,
    mass: preset.mass * (0.85 + sharedScratch.uPop * 0.35),
    radius: preset.radius * (0.9 + sharedScratch.uY1 * 0.22),
    baseRadius: preset.radius * (0.9 + sharedScratch.uY1 * 0.22),
    lifespan: preset.lifespan,
    colorHex,
    r8: sharedScratch.r8,
    g8: sharedScratch.g8,
    b8: sharedScratch.b8,
    size: sharedScratch.size,
    gasWeight: sharedScratch.gasWeight,
    kindFlag: sharedScratch.kindFlag,
  };
}

/**
 * Zero-allocation world position evaluator used by both vicinity materialization and O(1) picking.
 */
export function evaluateVirtualSlotWorldPosRaw(
  g: GalaxyEntity,
  rLocal: number,
  baseAngle: number,
  yLocal: number,
  omegaScale: number,
  isDisk: number,
  spinPhase: number,
  basis: ReturnType<typeof buildDiskBasisVecs>,
  tidalDirX: number,
  tidalDirY: number,
  tidalDirZ: number,
  tidalStrength: number,
  outPos: { wx: number; wy: number; wz: number; crestBoost: number }
): void {
  const gRadius = Math.max(0.9, g.radius);
  const morph = resolveGalaxyMorphology(g);
  const morphDef = getMorphologyDefaults(morph, g.seed ?? hashString32(g.id));
  const numArms = Math.max(2, g.spiralArms ?? morphDef.spiralArms);
  const pitch = g.pitchAngle ?? morphDef.pitchAngle;
  const mergerProg = g.mergerProgress ?? 0;
  const heat = g.tidalHeat ?? 0;
  const barStrength = g.barStrength ?? morphDef.barStrength;

  const thetaOrb = baseAngle + spinPhase * omegaScale;
  let thetaEff = thetaOrb;
  let rEff = rLocal;
  let yEff = yLocal;
  let crestBoost = 0;

  if (isDisk > 0.5 && isSpiralDiskMorphology(morph)) {
    const wave = computeSpiralWaveDisplacement(
      morph,
      gRadius,
      rLocal,
      thetaOrb,
      spinPhase,
      numArms,
      pitch,
      heat,
      mergerProg,
      barStrength
    );
    thetaEff = wave.thetaEff;
    rEff = wave.rEff;
    crestBoost = wave.crestBoost;

    if (heat > 0.01 || mergerProg > 0.01) {
      yEff *= 1.0 + heat * 2.2 + mergerProg * 3.4;
    }
  }

  const lx = Math.cos(thetaEff) * rEff;
  const lz = Math.sin(thetaEff) * rEff;

  let wx = g.x + lx * basis.ux + yEff * g.spinAxis[0] + lz * basis.vx;
  let wy = g.y + lx * basis.uy + yEff * g.spinAxis[1] + lz * basis.vy;
  let wz = g.z + lx * basis.uz + yEff * g.spinAxis[2] + lz * basis.vz;

  if (tidalStrength > 0.01) {
    const rx = wx - g.x;
    const ry = wy - g.y;
    const rz = wz - g.z;
    const rNorm = Math.min(1.4, rLocal / gRadius);
    const proj = rx * tidalDirX + ry * tidalDirY + rz * tidalDirZ;
    const stretch = tidalStrength * 0.42 * rNorm * rNorm;
    wx += tidalDirX * proj * stretch;
    wy += tidalDirY * proj * stretch;
    wz += tidalDirZ * proj * stretch;
  }

  outPos.wx = wx;
  outPos.wy = wy;
  outPos.wz = wz;
  outPos.crestBoost = crestBoost;
}

const rawPosScratch = { wx: 0, wy: 0, wz: 0, crestBoost: 0 };

export function evaluateVirtualStarWorldPos(
  g: GalaxyEntity,
  sample: VirtualStarSample,
  spinPhase: number,
  basis: ReturnType<typeof buildDiskBasisVecs>,
  tidalDirX = 0,
  tidalDirY = 0,
  tidalDirZ = 0,
  tidalStrength = 0
): { wx: number; wy: number; wz: number; crestBoost: number } {
  const out = { wx: 0, wy: 0, wz: 0, crestBoost: 0 };
  evaluateVirtualSlotWorldPosRaw(
    g,
    sample.rLocal,
    sample.baseAngle,
    sample.yLocal,
    sample.omegaScale,
    sample.isDisk,
    spinPhase,
    basis,
    tidalDirX,
    tidalDirY,
    tidalDirZ,
    tidalStrength,
    out
  );
  return out;
}

export interface VicinityCandidate {
  galaxy: GalaxyEntity;
  sample: VirtualStarSample;
  wx: number;
  wy: number;
  wz: number;
  distSq: number;
  crestBoost: number;
}

/**
 * O(1)-bucketed spatial query that returns the closest virtual stars inside a 3D sphere
 * around `targetPos` without linearly scanning 100,000+ stars per galaxy.
 */
export function queryGalaxyVicinitySlots(
  g: GalaxyEntity,
  spinPhase: number,
  targetPos: [number, number, number],
  bubbleRadius: number,
  maxPerGalaxy: number,
  deletedKeys: Set<string>,
  persistentKeys: Set<string>,
  tidalVec?: { dx: number; dy: number; dz: number; strength: number }
): VicinityCandidate[] {
  const totalSlots = Math.max(0, Math.min(240000, g.visualStarCount ?? 0));
  if (totalSlots <= 0) return [];

  const basis = buildDiskBasisVecs(g.spinAxis);
  const dx = targetPos[0] - g.x;
  const dy = targetPos[1] - g.y;
  const dz = targetPos[2] - g.z;

  const lx = dx * basis.ux + dy * basis.uy + dz * basis.uz;
  const lz = dx * basis.vx + dy * basis.vy + dz * basis.vz;
  const rTarget = Math.hypot(lx, lz);
  const thetaTarget = Math.atan2(lz, lx);

  const gRadius = Math.max(0.9, g.radius);
  const isMajor = isMajorGalaxy(g);
  const rMinSearch = Math.max(0, (rTarget - bubbleRadius * 1.4) / gRadius);
  const rMaxSearch = (rTarget + bubbleRadius * 1.4) / gRadius;
  const bubbleSq = bubbleRadius * bubbleRadius;

  const results: VicinityCandidate[] = [];
  const tDx = tidalVec?.dx ?? 0;
  const tDy = tidalVec?.dy ?? 0;
  const tDz = tidalVec?.dz ?? 0;
  const tStr = tidalVec?.strength ?? 0;
  const galSeed = g.seed ?? hashString32(g.id);
  const clusters = isMajor ? getMajorGalaxyClusters(g) : [];

  const tryPushSlot = (slotIdx: number) => {
    const key = makeVirtualKey(g.id, slotIdx);
    if (deletedKeys.has(key) || persistentKeys.has(key)) return;

    fillVirtualStarGpuScratch(g, galSeed, isMajor, clusters, slotIdx, sharedScratch);
    evaluateVirtualSlotWorldPosRaw(
      g,
      sharedScratch.rLocal,
      sharedScratch.baseAngle,
      sharedScratch.yLocal,
      sharedScratch.omegaScale,
      sharedScratch.isDisk,
      spinPhase,
      basis,
      tDx,
      tDy,
      tDz,
      tStr,
      rawPosScratch
    );

    const ex = rawPosScratch.wx - targetPos[0];
    const ey = rawPosScratch.wy - targetPos[1];
    const ez = rawPosScratch.wz - targetPos[2];
    const distSq = ex * ex + ey * ey + ez * ez;
    if (distSq <= bubbleSq) {
      results.push({
        galaxy: g,
        sample: sampleVirtualStarSlot(g, slotIdx),
        wx: rawPosScratch.wx,
        wy: rawPosScratch.wy,
        wz: rawPosScratch.wz,
        distSq,
        crestBoost: rawPosScratch.crestBoost,
      });
    }
  };

  const galMorph = resolveGalaxyMorphology(g);
  const maxBulgeBound =
    galMorph === 'E_giant'
      ? 1.45
      : galMorph === 'dSph_ultracompact'
      ? 0.95
      : galMorph === 'S0_lenticular'
      ? 0.6
      : 0.42;

  // 1. Standard polar ring & sector scan (with dual bulge + disk radial bounds)
  for (let ring = 0; ring < VIRTUAL_RINGS; ring += 1) {
    const ringMin = Math.min(BULGE_RING_EDGES[ring] * maxBulgeBound, DISK_RING_EDGES[ring]);
    const ringMax = Math.max(BULGE_RING_EDGES[ring + 1] * maxBulgeBound, DISK_RING_EDGES[ring + 1]);
    if (ringMax < rMinSearch || ringMin > rMaxSearch) {
      continue;
    }

    const rMidNorm = 0.5 * (DISK_RING_EDGES[ring] + DISK_RING_EDGES[ring + 1]);
    const rMid = gRadius * Math.max(0.05, rMidNorm);
    const omegaEst =
      galMorph === 'E_giant' || galMorph === 'dSph_ultracompact'
        ? 0.1
        : Math.pow(Math.max(0.26, rMidNorm / 0.52), -0.68);

    const angHalfWidth =
      rTarget <= bubbleRadius * 2.2
        ? Math.PI + 0.1
        : Math.min(Math.PI, Math.asin(Math.min(1, (bubbleRadius * 2.0) / Math.max(0.5, rMid))) + 0.95);

    const invCenterTheta0 = thetaTarget - spinPhase * omegaEst;

    for (let sector = 0; sector < VIRTUAL_SECTORS; sector += 1) {
      const sectorCenter = ((sector + 0.5) / VIRTUAL_SECTORS) * Math.PI * 2;
      const dAng = Math.abs(
        Math.atan2(Math.sin(sectorCenter - invCenterTheta0), Math.cos(sectorCenter - invCenterTheta0))
      );
      if (dAng > angHalfWidth + (Math.PI * 2) / VIRTUAL_SECTORS) {
        continue;
      }

      const bucket = (ring << 5) | sector;
      for (let slotIdx = bucket; slotIdx < totalSlots; slotIdx += VIRTUAL_BUCKETS) {
        if (isMajor && (slotIdx % 11 === 0 || slotIdx % 9 === 0)) continue;
        tryPushSlot(slotIdx);
      }
    }
  }

  // 2. Major-galaxy extended Pop-II Halo slots (slotIdx % 9 === 0)
  if (isMajor && rMaxSearch >= 0.42 && rMinSearch <= 1.92) {
    const omegaHaloEst = 0.48;
    const angHalfWidth =
      rTarget <= bubbleRadius * 1.8
        ? Math.PI + 0.1
        : Math.min(Math.PI, Math.asin(Math.min(1, (bubbleRadius * 1.8) / Math.max(1.0, rTarget))) + 0.65);
    const invHaloTheta0 = thetaTarget - spinPhase * omegaHaloEst;

    for (let sector = 0; sector < VIRTUAL_SECTORS; sector += 1) {
      const sectorCenter = ((sector + 0.5) / VIRTUAL_SECTORS) * Math.PI * 2;
      const dAng = Math.abs(
        Math.atan2(Math.sin(sectorCenter - invHaloTheta0), Math.cos(sectorCenter - invHaloTheta0))
      );
      if (dAng > angHalfWidth + (Math.PI * 2) / VIRTUAL_SECTORS) continue;

      for (let slotIdx = sector; slotIdx < totalSlots; slotIdx += VIRTUAL_SECTORS) {
        if (slotIdx % 9 === 0 && slotIdx % 11 !== 0) {
          tryPushSlot(slotIdx);
        }
      }
    }
  }

  // 3. Major-galaxy Halo Globular Clusters (slotIdx % 11 === 0)
  if (isMajor && clusters.length > 0) {
    const numClusters = clusters.length;
    for (let ci = 0; ci < numClusters; ci += 1) {
      const c = clusters[ci];
      const thetaNow = c.angleCluster + spinPhase * c.omegaScale;
      const clx = Math.cos(thetaNow) * c.rCluster;
      const clz = Math.sin(thetaNow) * c.rCluster;
      const cly = c.yCluster;

      const cwx = g.x + clx * basis.ux + cly * g.spinAxis[0] + clz * basis.vx;
      const cwy = g.y + clx * basis.uy + cly * g.spinAxis[1] + clz * basis.vy;
      const cwz = g.z + clx * basis.uz + cly * g.spinAxis[2] + clz * basis.vz;

      const reach = c.clusterRadius + bubbleRadius * 1.3;
      const dSqCluster =
        (cwx - targetPos[0]) ** 2 + (cwy - targetPos[1]) ** 2 + (cwz - targetPos[2]) ** 2;
      if (dSqCluster > reach * reach) continue;

      const step = numClusters * 11;
      for (let slotIdx = ci * 11; slotIdx < totalSlots; slotIdx += step) {
        tryPushSlot(slotIdx);
      }
    }
  }

  results.sort((a, b) => a.distSq - b.distSq);
  if (results.length > maxPerGalaxy) {
    results.length = maxPerGalaxy;
  }
  return results;
}

/**
 * Ultra-fast zero-allocation screen-ray / disk-intersection virtual star picker.
 * Replaces scanning 2,000,000 GPU vertices linearly on click.
 */
export function pickGalaxyVirtualStarByScreen(
  g: GalaxyEntity,
  spinPhase: number,
  rayOrigin: { x: number; y: number; z: number },
  rayDir: { x: number; y: number; z: number },
  projectToNdc: (wx: number, wy: number, wz: number) => { nx: number; ny: number; nz: number },
  mouseNdcX: number,
  mouseNdcY: number,
  maxNdcScore: number,
  deletedKeys: Set<string>,
  persistentKeys: Set<string>,
  tidalDx = 0,
  tidalDy = 0,
  tidalDz = 0,
  tidalStr = 0,
  poolStride = 1,
  poolMaxK = Infinity
): { slotIdx: number; score: number } | null {
  const totalSlots = Math.max(0, Math.min(240000, g.visualStarCount ?? 0));
  if (totalSlots <= 0) return null;

  const basis = buildDiskBasisVecs(g.spinAxis);
  const gRadius = Math.max(0.9, g.radius);
  const isMajor = isMajorGalaxy(g);
  const galSeed = g.seed ?? hashString32(g.id);
  const clusters = isMajor ? getMajorGalaxyClusters(g) : [];

  // Intersect cursor ray with galaxy midplane (with sphere fallback if edge-on)
  const denom =
    rayDir.x * g.spinAxis[0] + rayDir.y * g.spinAxis[1] + rayDir.z * g.spinAxis[2];
  let pickCenterX = g.x;
  let pickCenterY = g.y;
  let pickCenterZ = g.z;
  let localProbeRadius = gRadius * 1.45;

  const toGalX = g.x - rayOrigin.x;
  const toGalY = g.y - rayOrigin.y;
  const toGalZ = g.z - rayOrigin.z;
  const projT = toGalX * rayDir.x + toGalY * rayDir.y + toGalZ * rayDir.z;
  const camToGal = Math.hypot(toGalX, toGalY, toGalZ);

  if (Math.abs(denom) > 0.16) {
    const tPlane =
      (toGalX * g.spinAxis[0] + toGalY * g.spinAxis[1] + toGalZ * g.spinAxis[2]) / denom;
    if (tPlane > 0.05) {
      pickCenterX = rayOrigin.x + rayDir.x * tPlane;
      pickCenterY = rayOrigin.y + rayDir.y * tPlane;
      pickCenterZ = rayOrigin.z + rayDir.z * tPlane;
      localProbeRadius = Math.max(2.0, tPlane * maxNdcScore * 1.8 + gRadius * 0.28);
    }
  } else if (projT > 0.05) {
    pickCenterX = rayOrigin.x + rayDir.x * projT;
    pickCenterY = rayOrigin.y + rayDir.y * projT;
    pickCenterZ = rayOrigin.z + rayDir.z * projT;
    localProbeRadius = Math.max(3.0, projT * maxNdcScore * 2.2 + gRadius * 0.45);
  }

  const dx = pickCenterX - g.x;
  const dy = pickCenterY - g.y;
  const dz = pickCenterZ - g.z;
  const lx = dx * basis.ux + dy * basis.uy + dz * basis.uz;
  const lz = dx * basis.vx + dy * basis.vy + dz * basis.vz;
  const rTarget = Math.hypot(lx, lz);
  const thetaTarget = Math.atan2(lz, lx);

  const rMinSearch = Math.max(0, (rTarget - localProbeRadius) / gRadius);
  const rMaxSearch = Math.min(2.1, (rTarget + localProbeRadius) / gRadius);

  let bestSlot = -1;
  let bestScore = maxNdcScore;

  // Step through dense visible pool subset without exceeding ~4,500 evaluations per clicked galaxy
  const testSlot = (slotIdx: number) => {
    const key = makeVirtualKey(g.id, slotIdx);
    if (deletedKeys.has(key) || persistentKeys.has(key)) return;

    fillVirtualStarGpuScratch(g, galSeed, isMajor, clusters, slotIdx, sharedScratch);
    evaluateVirtualSlotWorldPosRaw(
      g,
      sharedScratch.rLocal,
      sharedScratch.baseAngle,
      sharedScratch.yLocal,
      sharedScratch.omegaScale,
      sharedScratch.isDisk,
      spinPhase,
      basis,
      tidalDx,
      tidalDy,
      tidalDz,
      tidalStr,
      rawPosScratch
    );

    const p = projectToNdc(rawPosScratch.wx, rawPosScratch.wy, rawPosScratch.wz);
    if (p.nz < -1 || p.nz > 1) return;
    const d = Math.hypot(p.nx - mouseNdcX, p.ny - mouseNdcY);
    if (d < bestScore) {
      bestScore = d;
      bestSlot = slotIdx;
    }
  };

  // Sample bucketed rings & sectors intersecting cursor probe
  const isEdgeOn = Math.abs(denom) <= 0.16;
  const sampleDiv = Math.max(1, Math.ceil((totalSlots / VIRTUAL_BUCKETS) / 14));

  const galMorph = resolveGalaxyMorphology(g);
  const maxBulgeBound =
    galMorph === 'E_giant'
      ? 1.45
      : galMorph === 'dSph_ultracompact'
      ? 0.95
      : galMorph === 'S0_lenticular'
      ? 0.6
      : 0.42;

  for (let ring = 0; ring < VIRTUAL_RINGS; ring += 1) {
    if (!isEdgeOn) {
      const ringMin = Math.min(BULGE_RING_EDGES[ring] * maxBulgeBound, DISK_RING_EDGES[ring]);
      const ringMax = Math.max(BULGE_RING_EDGES[ring + 1] * maxBulgeBound, DISK_RING_EDGES[ring + 1]);
      if (ringMax < rMinSearch || ringMin > rMaxSearch) continue;
    }

    const rMidNorm = 0.5 * (DISK_RING_EDGES[ring] + DISK_RING_EDGES[ring + 1]);
    const rMid = gRadius * Math.max(0.05, rMidNorm);
    const omegaEst =
      galMorph === 'E_giant' || galMorph === 'dSph_ultracompact'
        ? 0.1
        : Math.pow(Math.max(0.26, rMidNorm / 0.52), -0.68);
    const angHalfWidth =
      isEdgeOn || rTarget <= localProbeRadius * 1.2
        ? Math.PI + 0.1
        : Math.min(Math.PI, Math.asin(Math.min(1, localProbeRadius / Math.max(0.5, rMid))) + 0.72);
    const invCenterTheta0 = thetaTarget - spinPhase * omegaEst;

    for (let sector = 0; sector < VIRTUAL_SECTORS; sector += 1) {
      if (!isEdgeOn) {
        const sectorCenter = ((sector + 0.5) / VIRTUAL_SECTORS) * Math.PI * 2;
        const dAng = Math.abs(
          Math.atan2(
            Math.sin(sectorCenter - invCenterTheta0),
            Math.cos(sectorCenter - invCenterTheta0)
          )
        );
        if (dAng > angHalfWidth + (Math.PI * 2) / VIRTUAL_SECTORS) continue;
      }

      const bucket = (ring << 5) | sector;
      for (
        let slotIdx = bucket;
        slotIdx < totalSlots;
        slotIdx += VIRTUAL_BUCKETS * sampleDiv
      ) {
        if (poolStride === 1 || slotIdx < poolMaxK * poolStride) {
          testSlot(slotIdx);
        }
      }
    }
  }

  // Also test globular cluster slots along cursor cone
  if (isMajor && clusters.length > 0 && camToGal < Math.max(260, gRadius * 9)) {
    const numClusters = clusters.length;
    for (let ci = 0; ci < numClusters; ci += 1) {
      const c = clusters[ci];
      const thetaNow = c.angleCluster + spinPhase * c.omegaScale;
      const clx = Math.cos(thetaNow) * c.rCluster;
      const clz = Math.sin(thetaNow) * c.rCluster;
      const cwx = g.x + clx * basis.ux + c.yCluster * g.spinAxis[0] + clz * basis.vx;
      const cwy = g.y + clx * basis.uy + c.yCluster * g.spinAxis[1] + clz * basis.vy;
      const cwz = g.z + clx * basis.uz + c.yCluster * g.spinAxis[2] + clz * basis.vz;
      const cp = projectToNdc(cwx, cwy, cwz);
      if (cp.nz < -1 || cp.nz > 1) continue;
      const ndcRad = (c.clusterRadius * 2.2) / Math.max(2, camToGal * 0.65);
      if (Math.hypot(cp.nx - mouseNdcX, cp.ny - mouseNdcY) > ndcRad + maxNdcScore * 1.4) continue;

      const step = numClusters * 11 * Math.max(1, Math.floor(totalSlots / (numClusters * 11 * 18)));
      for (let slotIdx = ci * 11; slotIdx < totalSlots; slotIdx += step) {
        testSlot(slotIdx);
      }
    }
  }

  return bestSlot >= 0 ? { slotIdx: bestSlot, score: bestScore } : null;
}

export function buildCompactDeterministicPlanets(
  galSeed: number,
  slotIdx: number,
  starName: string,
  starRadius: number,
  spectralClass: SpectralClass
): PlanetOrbit[] {
  const occurrenceProb = getPlanetOccurrenceProbability(spectralClass);
  if (occurrenceProb <= 0) return [];
  const pRoll = rand01(galSeed, slotIdx, 19);
  if (pRoll >= occurrenceProb) return [];

  const starMass = SPECTRAL_PRESETS[spectralClass]?.mass ?? 1.0;
  // Low-mass M/K/G dwarfs frequently host compact multi-planet systems (1..4); massive stars mostly 1..2
  const maxCount =
    spectralClass === 'M' || spectralClass === 'K' || spectralClass === 'G'
      ? 4
      : spectralClass === 'F' || spectralClass === 'BD'
      ? 3
      : 2;
  const count = 1 + (hashSlot32(galSeed, slotIdx, 23) % maxCount);
  const letters = 'bcdefgh';
  const planets: PlanetOrbit[] = [];
  // Kepler inner-edge scaling: proportional to M_*^(1/3)
  const innerAu = Math.max(0.18, 0.36 * Math.pow(Math.max(0.08, starMass), 1 / 3));
  let cursorAxis = Math.max(starRadius * 3.0, innerAu * SCENE_UNITS_PER_AU);

  for (let i = 0; i < count; i += 1) {
    const pType: PlanetType = pickKeplerPlanetType(
      spectralClass,
      rand01(galSeed, slotIdx, 30 + i),
      i
    );
    const spec = PLANET_TYPE_PRESETS[pType];
    const semiMajorAxis = Number(Math.min(0.38, cursorAxis).toFixed(5));
    const stepAu =
      pType === 'gas_giant' || pType === 'ice_giant'
        ? 0.55 + rand01(galSeed, slotIdx, 40 + i) * 0.72
        : 0.24 + rand01(galSeed, slotIdx, 40 + i) * 0.34;
    cursorAxis += stepAu * SCENE_UNITS_PER_AU;
    const angle = rand01(galSeed, slotIdx, 50 + i) * Math.PI * 2;

    planets.push({
      id: `vpl_${galSeed.toString(36)}_${slotIdx}_${i}`,
      name: `${starName} ${letters[i]}`,
      planetType: pType,
      semiMajorAxis,
      angle,
      angularSpeed: computeKeplerAngularSpeed(starMass, semiMajorAxis),
      radius: spec.defaultRadius,
      color: spec.defaultColor,
      hasRing: spec.defaultRing,
      inclination: (rand01(galSeed, slotIdx, 60 + i) - 0.5) * 0.12,
      atmosphereGases: getDefaultAtmosphereForPlanet(pType),
      approachDistanceScale: DEFAULT_APPROACH_DISTANCE_SCALE,
      axialSpinAngle: rand01(galSeed, slotIdx, 70 + i) * Math.PI * 2,
      axialRotationPeriodHours: getDefaultRotationPeriodHours(pType),
    });
  }
  return planets;
}

export function createMaterializedStarEntity(
  g: GalaxyEntity,
  sample: VirtualStarSample,
  wx: number,
  wy: number,
  wz: number,
  vx: number,
  vy: number,
  vz: number,
  crestBoost: number,
  simTimeMyr: number,
  isPersistentEdit: boolean
): StarEntity {
  const galSeed = g.seed ?? hashString32(g.id);
  const starName = `${g.name} #${String(sample.slotIdx + 1).padStart(5, '0')}`;

  // Apply spiral density wave shock excitation modulated by host galaxy epoch (syncs with GPU shader 45000K cap)
  const ageGyr =
    g.formationAgeGyr ??
    getDefaultGalaxyFormationAgeGyr(resolveGalaxyMorphology(g), galSeed);
  const ageNorm = Math.max(0, Math.min(1, ageGyr / 13.5));
  const youngGain = Math.max(0, 1.15 - ageNorm * 1.45);
  let temp = sample.temperature;
  let cls = sample.spectralClass;
  let colHex = sample.colorHex;
  if (crestBoost > 0.65 && sample.isDisk > 0.5 && sample.kindFlag > 0.5 && youngGain > 0.1) {
    temp = Math.min(45000, temp * (1.0 + 0.18 * youngGain));
    cls = temperatureToSpectralClass(temp);
    colHex = temperatureToColorHex(temp);
  }

  // Real-time supernova rule: never initialize stars already past their spectral lifespan!
  // Sample a realistic fraction of this star's own main-sequence lifespan (<= 55%), so supernovae
  // are computed organically in real time as simulation time advances rather than bursting on load.
  const safeAgeFraction = rand01(galSeed, sample.slotIdx, 17) * 0.55;
  const initialAge = Math.min(3600, sample.lifespan * safeAgeFraction);

  return {
    id: `vs_${g.id}_${sample.slotIdx}`,
    name: starName,
    galaxyId: g.id,
    groupName: g.name,
    isGalaxyCore: false,
    isNewlyFormed: sample.kindFlag > 0.5 && crestBoost > 0.55,
    birthTime: simTimeMyr,
    virtualKey: sample.virtualKey,
    isPersistentEdit,
    stellarComponent: sample.stellarComponent,
    clusterIdx: sample.clusterIdx >= 0 ? sample.clusterIdx : undefined,
    rgbCache: hexToRgbUnit(colHex),
    x: wx,
    y: wy,
    z: wz,
    vx,
    vy,
    vz,
    mass: sample.mass,
    baseRadius: sample.baseRadius,
    radius: sample.radius,
    temperature: temp,
    spectralClass: cls,
    age: initialAge,
    lifespan: sample.lifespan,
    stage: 'main_sequence',
    supernovaTimer: 0,
    colorHex: colHex,
    planets: buildCompactDeterministicPlanets(galSeed, sample.slotIdx, starName, sample.radius, cls),
    trail: [wx, wy, wz],
  };
}
