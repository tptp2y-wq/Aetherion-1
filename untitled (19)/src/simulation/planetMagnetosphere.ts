import {
  AuroraGasEmissionSummary,
  EvolutionStage,
  PlanetAtmosphereTelemetry,
  PlanetMagnetosphereTelemetry,
  PlanetOrbit,
  PlanetType,
} from '../types/universe';
import {
  computeStellarLuminositySun,
  getDefaultAtmosphereForPlanet,
  getDefaultRotationPeriodHours,
  PLANET_GAS_BY_ID,
  solvePlanetAtmosphere,
} from './planetAtmosphere';
import { EARTH_RADIUS_SCENE_UNITS, SCENE_UNITS_PER_AU } from './universeConstants';

interface GasAuroraSpectrum {
  /** Lower-altitude bright forbidden/allowed emission RGB (0..1) */
  primary: [number, number, number];
  /** Upper-altitude diffuse curtain emission RGB (0..1) */
  secondary: [number, number, number];
  /** Relative auroral excitation efficiency */
  efficiency: number;
}

const GAS_AURORA_SPECTRA: Record<string, GasAuroraSpectrum> = {
  // Primary atmospheric gases
  O2: { primary: [0.16, 0.96, 0.36], secondary: [0.94, 0.2, 0.24], efficiency: 1.35 },
  N2: { primary: [0.34, 0.44, 1.0], secondary: [0.88, 0.26, 0.72], efficiency: 1.1 },
  CO2: { primary: [0.16, 0.84, 0.92], secondary: [0.46, 0.72, 1.0], efficiency: 0.92 },
  CH4: { primary: [0.12, 0.92, 0.68], secondary: [0.22, 0.52, 0.98], efficiency: 1.05 },
  H2O: { primary: [0.28, 0.78, 1.0], secondary: [0.68, 0.42, 0.96], efficiency: 0.85 },

  // Giant planet H2 / He
  H2: { primary: [0.94, 0.24, 0.68], secondary: [0.58, 0.26, 1.0], efficiency: 1.15 },
  He: { primary: [0.68, 0.34, 1.0], secondary: [0.98, 0.58, 0.86], efficiency: 0.72 },

  // Noble gases
  Ar: { primary: [0.46, 0.36, 1.0], secondary: [0.76, 0.32, 0.98], efficiency: 0.95 },
  Ne: { primary: [1.0, 0.32, 0.2], secondary: [1.0, 0.62, 0.18], efficiency: 1.3 },
  Kr: { primary: [0.56, 0.66, 1.0], secondary: [0.8, 0.46, 0.98], efficiency: 0.88 },
  Xe: { primary: [0.36, 0.5, 1.0], secondary: [0.64, 0.38, 1.0], efficiency: 0.9 },

  // Nitrogen / Carbon / Oxygen oxides & hydrocarbons
  NH3: { primary: [0.56, 0.88, 0.72], secondary: [0.84, 0.42, 0.86], efficiency: 0.9 },
  CO: { primary: [0.22, 0.74, 0.96], secondary: [0.56, 0.86, 1.0], efficiency: 0.9 },
  O3: { primary: [0.24, 0.94, 0.62], secondary: [0.86, 0.24, 0.38], efficiency: 1.1 },
  N2O: { primary: [0.42, 0.54, 1.0], secondary: [0.9, 0.34, 0.7], efficiency: 0.88 },
  NO: { primary: [0.36, 0.86, 0.98], secondary: [0.76, 0.46, 1.0], efficiency: 0.95 },
  NO2: { primary: [1.0, 0.52, 0.24], secondary: [0.88, 0.28, 0.58], efficiency: 0.82 },
  C2H6: { primary: [0.16, 0.9, 0.74], secondary: [0.32, 0.58, 0.98], efficiency: 0.92 },
  C2H4: { primary: [0.2, 0.94, 0.68], secondary: [0.4, 0.54, 0.98], efficiency: 0.95 },
  C2H2: { primary: [0.22, 0.86, 0.88], secondary: [0.56, 0.42, 0.96], efficiency: 0.92 },
  HCN: { primary: [0.24, 0.78, 0.94], secondary: [0.74, 0.34, 0.88], efficiency: 0.85 },
  PH3: { primary: [0.56, 0.94, 0.34], secondary: [0.96, 0.72, 0.22], efficiency: 0.9 },
  CH3OH: { primary: [0.2, 0.84, 0.78], secondary: [0.62, 0.42, 0.94], efficiency: 0.84 },

  // Sulfur & Halogens
  SO2: { primary: [1.0, 0.74, 0.22], secondary: [0.96, 0.44, 0.16], efficiency: 1.08 },
  H2S: { primary: [0.96, 0.82, 0.28], secondary: [0.86, 0.48, 0.24], efficiency: 0.96 },
  H2SO4: { primary: [1.0, 0.78, 0.34], secondary: [0.94, 0.46, 0.22], efficiency: 0.82 },
  CS2: { primary: [0.98, 0.68, 0.22], secondary: [0.82, 0.36, 0.64], efficiency: 0.88 },
  HCl: { primary: [0.48, 0.96, 0.54], secondary: [0.36, 0.72, 0.98], efficiency: 0.88 },
  HF: { primary: [0.72, 0.92, 0.42], secondary: [0.44, 0.64, 1.0], efficiency: 0.85 },
  Cl2: { primary: [0.44, 0.98, 0.42], secondary: [0.86, 0.92, 0.24], efficiency: 0.94 },
  F2: { primary: [0.86, 0.96, 0.46], secondary: [0.54, 0.84, 1.0], efficiency: 0.82 },
  SF6: { primary: [0.46, 0.62, 1.0], secondary: [0.82, 0.36, 0.98], efficiency: 0.8 },
  CF4: { primary: [0.38, 0.74, 1.0], secondary: [0.78, 0.38, 0.94], efficiency: 0.8 },

  // Hot/exotic silicate & alkali metals
  Na: { primary: [1.0, 0.82, 0.14], secondary: [1.0, 0.58, 0.12], efficiency: 1.48 },
  K: { primary: [0.88, 0.36, 0.96], secondary: [1.0, 0.52, 0.72], efficiency: 1.25 },
  SiO: { primary: [1.0, 0.58, 0.24], secondary: [0.88, 0.3, 0.22], efficiency: 0.9 },
  SiO2: { primary: [0.96, 0.64, 0.34], secondary: [0.82, 0.38, 0.28], efficiency: 0.85 },
  TiO: { primary: [0.94, 0.38, 0.42], secondary: [0.72, 0.28, 0.82], efficiency: 0.95 },
  VO: { primary: [0.98, 0.46, 0.28], secondary: [0.78, 0.32, 0.72], efficiency: 0.92 },
  Fe: { primary: [1.0, 0.68, 0.28], secondary: [0.56, 0.72, 1.0], efficiency: 1.0 },
  MgO: { primary: [0.94, 0.88, 0.62], secondary: [0.58, 0.82, 1.0], efficiency: 0.86 },
};

const DEFAULT_SPECTRUM: GasAuroraSpectrum = {
  primary: [0.24, 0.88, 0.64],
  secondary: [0.46, 0.54, 1.0],
  efficiency: 0.85,
};

function hashPlanetSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function rgbToHex(rgb: [number, number, number]): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

export function estimateAutoMagneticField(planet: PlanetOrbit): {
  strengthGauss: number;
  tiltDeg: number;
} {
  const pType: PlanetType = planet.planetType ?? 'rocky';
  const radiusEarth = Math.max(0.15, planet.radius / Math.max(1e-7, EARTH_RADIUS_SCENE_UNITS));
  const seed = hashPlanetSeed(planet.id);
  const seedJitter = 0.78 + seed * 0.44;

  // Rotation rate factor (Earth = 24h -> 1.0)
  let spinFactor = 1.0;
  if (planet.tidallyLocked) {
    spinFactor = 0.24;
  } else {
    const periodH = Math.abs(
      planet.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(pType)
    );
    spinFactor = Math.max(0.14, Math.min(2.2, Math.pow(24 / Math.max(4, periodH), 0.55)));
  }

  let baseG = 0.45;
  let tiltDeg = 11;

  switch (pType) {
    case 'gas_giant':
      baseG = 4.6 * Math.pow(Math.min(18, radiusEarth) / 10, 0.85) * spinFactor * seedJitter;
      tiltDeg = 4 + seed * 12;
      break;
    case 'ice_giant':
      baseG = 0.65 * Math.pow(Math.min(8, radiusEarth) / 4, 0.8) * spinFactor * seedJitter;
      // Ice giants (Uranus/Neptune) exhibit strongly tilted off-axis dipoles
      tiltDeg = 38 + seed * 24;
      break;
    case 'ocean':
      baseG = 0.52 * Math.pow(radiusEarth, 0.75) * spinFactor * seedJitter;
      tiltDeg = 6 + seed * 16;
      break;
    case 'desert':
      baseG = 0.14 * Math.pow(radiusEarth, 0.9) * spinFactor * seedJitter;
      tiltDeg = 10 + seed * 22;
      break;
    case 'rocky':
    default:
      baseG =
        (radiusEarth < 0.65 ? 0.04 : 0.45) *
        Math.pow(radiusEarth, 0.85) *
        spinFactor *
        seedJitter;
      tiltDeg = 7 + seed * 18;
      break;
  }

  return {
    strengthGauss: Number(Math.max(0, Math.min(25, baseG)).toFixed(3)),
    tiltDeg: Number(Math.max(0, Math.min(88, tiltDeg)).toFixed(1)),
  };
}

export function solvePlanetMagnetosphere(
  planet: PlanetOrbit,
  hostStar?: {
    temperature?: number;
    mass?: number;
    stage?: EvolutionStage;
  },
  precomputedAtmo?: PlanetAtmosphereTelemetry
): PlanetMagnetosphereTelemetry {
  const auto = estimateAutoMagneticField(planet);
  const isAuto = planet.magneticFieldAuto !== false;
  const rawStrength = isAuto
    ? auto.strengthGauss
    : Math.max(0, Math.min(25, planet.magneticFieldStrengthGauss ?? auto.strengthGauss));
  const rawTilt = isAuto
    ? auto.tiltDeg
    : Math.max(0, Math.min(90, planet.magneticTiltDeg ?? auto.tiltDeg));

  const atmo = precomputedAtmo ?? solvePlanetAtmosphere(planet, hostStar);
  const orbitalAu = Math.max(0.03, planet.semiMajorAxis / SCENE_UNITS_PER_AU);
  const lumSun = computeStellarLuminositySun(hostStar);
  const temp = hostStar?.temperature ?? 5780;
  const stage = hostStar?.stage ?? 'main_sequence';

  // Stellar wind dynamic pressure normalized to Earth @ 1 AU around Sun (= 1.0)
  let windActivity = 1.0;
  if (stage === 'supernova') windActivity = 9.5;
  else if (stage === 'red_giant' || stage === 'supergiant') windActivity = 3.2;
  else if (stage === 'neutron_star') windActivity = 6.8;
  else if (stage === 'white_dwarf') windActivity = 0.55;
  else if (temp < 3600) windActivity = 2.4; // Flare-active cool M/BD stars
  else if (temp > 9000) windActivity = 1.85; // Strong radiation-driven winds on O/B/A

  const rawWind = (Math.pow(Math.max(0.01, lumSun), 0.36) * windActivity) / (orbitalAu * orbitalAu);
  const windPressureIndex = Math.max(0.04, Math.min(180, rawWind));

  const hasField = rawStrength >= 0.01;
  const hasAtmosphere = atmo.totalPressureBar >= 0.001;

  // Magnetopause standoff distance (R_p): Earth (~0.45 G, wind=1) -> ~9.6 R_p
  const standoffRp = hasField
    ? Math.max(
        1.22,
        Math.min(48, 9.6 * Math.pow(rawStrength / 0.45, 1 / 3) * Math.pow(windPressureIndex, -1 / 6))
      )
    : 0;

  // Visually compressed standoff & tail inside origin-centered heroCamera (far = 200)
  const visualStandoffRp = hasField
    ? Math.max(1.48, Math.min(4.75, 1.32 + Math.log1p(standoffRp * 0.58) * 1.05))
    : 0;
  const visualTailLengthRp = hasField
    ? Math.max(4.4, Math.min(12.2, visualStandoffRp * 2.45 + Math.log1p(windPressureIndex * 0.3) * 0.7))
    : 0;

  // Aurora oval magnetic latitude (shifts equatorward with stronger wind or weaker dipole)
  const ovalLatDeg = hasField
    ? Math.max(
        48,
        Math.min(
          78,
          70.5 + 3.2 * Math.log10(Math.max(0.05, rawStrength / 0.45)) - 6.8 * Math.log10(Math.max(0.05, windPressureIndex))
        )
      )
    : 72;

  // Blend dual-tone atmospheric aurora emission spectra weighted by partialPressure^0.75
  const gases =
    planet.atmosphereGases ?? getDefaultAtmosphereForPlanet(planet.planetType ?? 'rocky');
  let weightSum = 0;
  let pr = 0;
  let pg = 0;
  let pb = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  const entries: Array<{
    id: string;
    weight: number;
    spec: GasAuroraSpectrum;
  }> = [];

  for (const [id, pressure] of Object.entries(gases)) {
    if (!Number.isFinite(pressure) || pressure <= 0.00005) continue;
    const spec = GAS_AURORA_SPECTRA[id] ?? DEFAULT_SPECTRUM;
    const w = Math.pow(pressure, 0.75) * spec.efficiency;
    weightSum += w;
    pr += spec.primary[0] * w;
    pg += spec.primary[1] * w;
    pb += spec.primary[2] * w;
    sr += spec.secondary[0] * w;
    sg += spec.secondary[1] * w;
    sb += spec.secondary[2] * w;
    entries.push({ id, weight: w, spec });
  }

  let primaryRgb: [number, number, number] = [0.22, 0.9, 0.56];
  let secondaryRgb: [number, number, number] = [0.68, 0.28, 0.88];
  if (weightSum > 0.00001) {
    primaryRgb = [pr / weightSum, pg / weightSum, pb / weightSum];
    secondaryRgb = [sr / weightSum, sg / weightSum, sb / weightSum];
    // Preserve vivid spectral emission saturation
    const pMax = Math.max(0.001, primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    const sMax = Math.max(0.001, secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]);
    primaryRgb = [
      Math.pow(primaryRgb[0] / pMax, 0.9),
      Math.pow(primaryRgb[1] / pMax, 0.9),
      Math.pow(primaryRgb[2] / pMax, 0.9),
    ];
    secondaryRgb = [
      Math.pow(secondaryRgb[0] / sMax, 0.9),
      Math.pow(secondaryRgb[1] / sMax, 0.9),
      Math.pow(secondaryRgb[2] / sMax, 0.9),
    ];
  }

  entries.sort((a, b) => b.weight - a.weight);
  const dominantGases: AuroraGasEmissionSummary[] = entries.slice(0, 3).map((e) => {
    const meta = PLANET_GAS_BY_ID[e.id];
    return {
      id: e.id,
      formula: meta?.formula ?? e.id,
      nameKo: meta?.nameKo ?? e.id,
      share: weightSum > 0 ? e.weight / weightSum : 0,
      primaryHex: rgbToHex(e.spec.primary),
      secondaryHex: rgbToHex(e.spec.secondary),
    };
  });

  // Aurora brightness coupling: magnetic funneling * solar wind flux * atmospheric gas availability
  const fieldGate = hasField ? Math.min(1, 0.35 + Math.pow(rawStrength / 0.35, 0.38) * 0.65) : 0;
  const windFactor = Math.min(1.35, 0.42 + Math.log1p(windPressureIndex * 0.9) * 0.48);
  const pressFactor = hasAtmosphere
    ? Math.min(1.0, 0.3 + 0.7 * Math.min(1, Math.log1p(atmo.totalPressureBar * 3.5) / 1.5))
    : 0;
  const auroraIntensity =
    hasField && hasAtmosphere
      ? Math.max(0.08, Math.min(1.0, fieldGate * windFactor * pressFactor * 0.92))
      : 0;

  let statusLabel = '안정 자기권';
  if (!hasField) {
    statusLabel = '무자기장 — 태양풍 직접 충돌';
  } else if (!hasAtmosphere) {
    statusLabel = '진공 대기 — 발광 기체 없음';
  } else if (windPressureIndex > 5.0 || standoffRp < 4.5) {
    statusLabel = '강한 태양풍 · 자기폭풍 확장';
  } else if (standoffRp >= 16) {
    statusLabel = '초강력 자기권 · 극지방 집중';
  } else {
    statusLabel = '활성 쌍극자 자기권 · 오로라 발광';
  }

  return {
    isAuto,
    strengthGauss: rawStrength,
    autoStrengthGauss: auto.strengthGauss,
    tiltDeg: rawTilt,
    autoTiltDeg: auto.tiltDeg,
    hasField,
    hasAtmosphere,
    windPressureIndex,
    standoffRp,
    visualStandoffRp,
    visualTailLengthRp,
    ovalLatDeg,
    auroraIntensity,
    primaryRgb,
    secondaryRgb,
    dominantGases,
    statusLabel,
  };
}
