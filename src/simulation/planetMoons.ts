import { MoonOrbit, PlanetOrbit, PlanetType } from '../types/universe';
import { getDefaultAtmosphereForPlanet } from './planetAtmosphere';
import { getDefaultMineralsForPlanet, resolvePlanetBaseColorHex } from './planetMinerals';
import { PLANET_TYPE_PRESETS } from './universeConstants';

export const MIN_MOON_SEMI_MAJOR_RP = 1.15;
export const MAX_MOON_SEMI_MAJOR_RP = 28.0;
export const MIN_MOON_RADIUS_RP = 0.04;
export const MAX_MOON_RADIUS_RP = 0.52;
export const MIN_MOON_ANGULAR_SPEED = -120.0;
export const MAX_MOON_ANGULAR_SPEED = 120.0;

export interface MoonAtmospherePresetDef {
  id: string;
  label: string;
  gases: Record<string, number>;
}

export const MOON_ATMOSPHERE_PRESETS: MoonAtmospherePresetDef[] = [
  { id: 'vacuum', label: '무대기', gases: {} },
  { id: 'thin', label: '희박 대기', gases: { N2: 0.04, CH4: 0.01 } },
  { id: 'earth', label: '지구형', gases: { N2: 0.78, O2: 0.21, H2O: 0.02, CO2: 0.001 } },
  { id: 'titan', label: '타이탄형', gases: { N2: 1.42, CH4: 0.075, H2: 0.003 } },
  { id: 'volcanic', label: '화산형', gases: { SO2: 0.24, CO2: 0.14, N2: 0.05 } },
];

export const MOON_TYPE_META: Record<
  PlanetType,
  {
    label: string;
    defaultRadiusRp: number;
    defaultColor: string;
    densityGcm3: number;
    defaultGases: Record<string, number>;
    defaultTidallyLocked: boolean;
  }
> = {
  rocky: {
    label: '암석',
    defaultRadiusRp: 0.22,
    defaultColor: '#9CA3AF',
    densityGcm3: 3.34,
    defaultGases: {},
    defaultTidallyLocked: true,
  },
  desert: {
    label: '사막',
    defaultRadiusRp: 0.24,
    defaultColor: '#D6A46F',
    densityGcm3: 3.55,
    defaultGases: { N2: 0.12, CO2: 0.06 },
    defaultTidallyLocked: true,
  },
  ocean: {
    label: '해양',
    defaultRadiusRp: 0.27,
    defaultColor: '#5BA9E6',
    densityGcm3: 2.35,
    defaultGases: { N2: 0.72, O2: 0.18, H2O: 0.04 },
    defaultTidallyLocked: true,
  },
  ice_giant: {
    label: '얼음',
    defaultRadiusRp: 0.25,
    defaultColor: '#CBE7F8',
    densityGcm3: 1.85,
    defaultGases: { N2: 0.04, CH4: 0.01 },
    defaultTidallyLocked: true,
  },
  gas_giant: {
    label: '대기형',
    defaultRadiusRp: 0.32,
    defaultColor: '#D8A35D',
    densityGcm3: 1.92,
    defaultGases: { N2: 1.42, CH4: 0.075, H2: 0.003 },
    defaultTidallyLocked: true,
  },
};

export function estimatePlanetDensityGcm3(planetType: PlanetType = 'rocky'): number {
  switch (planetType) {
    case 'gas_giant':
      return 1.32;
    case 'ice_giant':
      return 1.64;
    case 'ocean':
      return 3.4;
    case 'desert':
      return 4.1;
    case 'rocky':
    default:
      return 5.51;
  }
}

export function estimateMoonDensityGcm3(moonType: PlanetType = 'rocky'): number {
  return (MOON_TYPE_META[moonType] ?? MOON_TYPE_META.rocky).densityGcm3;
}

export function estimatePlanetMassEarths(planet: PlanetOrbit): number {
  const pType = planet.planetType ?? 'rocky';
  // Scene radius 0.00024 corresponds roughly to 1 Earth radius baseline
  const rEarth = Math.max(0.25, planet.radius / 0.00024);
  const relDensity = estimatePlanetDensityGcm3(pType) / 5.51;
  const raw = Math.pow(rEarth, 3) * relDensity;
  if (pType === 'gas_giant') return Math.max(25, Math.min(2500, raw * 4.5));
  if (pType === 'ice_giant') return Math.max(8, Math.min(180, raw * 2.4));
  return Math.max(0.05, Math.min(40, raw));
}

export interface RocheLimitInfo {
  rigidRp: number;
  fluidRp: number;
  safeMinRp: number;
  status: 'safe' | 'caution' | 'danger';
  label: string;
}

/**
 * Computes rigid & fluid Roche limits in multiples of host planet radius (Rp):
 *  - Rigid: d = 1.26 * Rp * (rho_M / rho_m)^(1/3)
 *  - Fluid: d = 2.44 * Rp * (rho_M / rho_m)^(1/3)
 */
export function getRocheBreakupStageLabel(rd: number): string {
  if (rd < 0.01) return '안정';
  if (rd < 0.45) return '균열·신장 중';
  if (rd < 0.85) return '덩어리 분열 중';
  return '완전 분해 직전';
}

export function computeRocheLimitRp(
  planet: PlanetOrbit,
  moon: Pick<MoonOrbit, 'moonType' | 'semiMajorAxis'>
): RocheLimitInfo {
  const rhoP = estimatePlanetDensityGcm3(planet.planetType ?? 'rocky');
  const rhoM = Math.max(0.4, estimateMoonDensityGcm3(moon.moonType ?? 'rocky'));
  const ratioCbrt = Math.cbrt(rhoP / rhoM);
  // True textbook Roche limits (no artificial inflation on low-density gas giants)
  const rigidRp = Number(Math.max(0.55, 1.26 * ratioCbrt).toFixed(2));
  const fluidRp = Number(Math.max(rigidRp + 0.25, 2.44 * ratioCbrt).toFixed(2));
  const safeMinRp = Number(Math.max(1.35, fluidRp + 0.2).toFixed(2));

  let status: RocheLimitInfo['status'] = 'safe';
  let label = '안정 궤도';
  if (moon.semiMajorAxis < Math.max(1.02, rigidRp)) {
    status = 'danger';
    label = '강체 로슈 한계 미만 (신장·파쇄)';
  } else if (moon.semiMajorAxis < fluidRp) {
    status = 'caution';
    label = '유체 로슈 한계 내부 (조석 변형)';
  }

  return { rigidRp, fluidRp, safeMinRp, status, label };
}

export interface StarRocheLimitInfo {
  rigidAuScene: number;
  fluidAuScene: number;
  status: 'safe' | 'caution' | 'danger';
  label: string;
}

const SCENE_AU = 0.008; // mirrors SCENE_UNITS_PER_AU
const SOLAR_RADIUS_AU = 0.00465047;

/**
 * Computes rigid & fluid Roche limits (in scene units) for a planet orbiting a host star
 * using physical density ratios:
 *  - Sun-like main sequence: rocky ~0.011 AU fluid, ice ~0.015 AU, gas giant ~0.018–0.025 AU
 *  - Red giants / supergiants: scales physically with expanded stellar radius
 *  - Compact remnants (WD/NS/BH): scaled by mass^(1/3) * rho_planet^(-1/3)
 */
export function computeStarRocheLimitScene(
  star: { radius?: number; mass?: number; temperature?: number; stage?: string },
  planet: Pick<PlanetOrbit, 'planetType' | 'semiMajorAxis'>
): StarRocheLimitInfo {
  const massSun = Math.max(0.08, Math.min(80, star.mass ?? 1.0));
  const tempK = Math.max(1200, Math.min(45000, star.temperature ?? 5778));
  const rhoPlanet = Math.max(0.4, estimatePlanetDensityGcm3(planet.planetType ?? 'rocky'));
  const stage = star.stage ?? 'main_sequence';

  let rigidAu: number;
  let fluidAu: number;

  if (stage === 'black_hole' || stage === 'neutron_star' || stage === 'white_dwarf') {
    // High-density tidal disruption radius: ~0.007–0.032 AU for 1–10 M_sun
    const densityRatioCbrt = Math.cbrt(5.51 / rhoPlanet);
    const compactFactor = stage === 'black_hole' ? 1.55 : stage === 'neutron_star' ? 1.25 : 1.0;
    const baseFluidAu = 0.0115 * Math.cbrt(massSun) * densityRatioCbrt * compactFactor;
    fluidAu = Math.min(0.095, Math.max(0.007, baseFluidAu));
    rigidAu = fluidAu * (1.26 / 2.44);
  } else {
    // Physical main-sequence / giant scaling: M/R^3 -> R * (rho_*/rho_p)^(1/3) = R_sun * (M_sun * 1.408 / rho_p)^(1/3)
    const lumApprox =
      stage === 'red_giant'
        ? Math.max(40, Math.pow(massSun, 2.2) * 55)
        : stage === 'supergiant'
        ? Math.max(450, Math.pow(massSun, 2.5) * 420)
        : Math.pow(massSun, 3.5);
    const rSolarRaw = Math.sqrt(Math.max(0.001, lumApprox)) * Math.pow(5778 / tempK, 2);
    const rSolar =
      stage === 'supergiant'
        ? Math.min(60, Math.max(8, rSolarRaw))
        : stage === 'red_giant'
        ? Math.min(28, Math.max(4, rSolarRaw))
        : Math.min(12, Math.max(0.25, rSolarRaw));

    const rhoStarGcm3 = (massSun * 1.408) / Math.pow(rSolar, 3);
    const trueRatioCbrt = Math.cbrt(Math.max(0.01, rhoStarGcm3) / rhoPlanet);
    // For main sequence, apply gentle 1.48x tidal-heating/atmosphere envelope factor so Sun-like
    // fluid Roche lands right inside ~0.011–0.024 AU (matches real ultra-hot Jupiter regime like WASP-12b).
    const envelopeFactor = stage === 'main_sequence' || stage === 'protostar' ? 1.48 : 1.0;
    const rawFluidAu = 2.44 * rSolar * SOLAR_RADIUS_AU * trueRatioCbrt * envelopeFactor;
    fluidAu = Math.min(0.42, Math.max(0.0075, rawFluidAu));
    rigidAu = Math.min(fluidAu * 0.72, Math.max(0.0042, fluidAu * (1.26 / 2.44)));
  }

  const rigidAuScene = Number((rigidAu * SCENE_AU).toFixed(6));
  const fluidAuScene = Number((fluidAu * SCENE_AU).toFixed(6));

  let status: StarRocheLimitInfo['status'] = 'safe';
  let label = '안정 궤도';
  if (planet.semiMajorAxis < rigidAuScene) {
    status = 'danger';
    label = '항성 강체 로슈 한계 미만 (신장·파쇄)';
  } else if (planet.semiMajorAxis < fluidAuScene) {
    status = 'caution';
    label = '항성 유체 로슈 한계 내부 (조석 균열)';
  }
  return { rigidAuScene, fluidAuScene, status, label };
}

/**
 * Scaled Keplerian angular speed (rad/yr) around host planet.
 * Visually paced so moons orbit noticeably faster than their host planet's year.
 */
export function computeMoonKeplerAngularSpeed(
  planet: PlanetOrbit,
  semiMajorAxisRp: number
): number {
  const massEarth = estimatePlanetMassEarths(planet);
  const safeA = Math.max(1.2, semiMajorAxisRp);
  const raw = 2.2 * Math.sqrt(massEarth / Math.pow(safeA / 3.8, 3));
  return Number(Math.max(0.0001, Math.min(85.0, raw)).toFixed(4));
}

export function resolveMoonBaseColorHex(moon: MoonOrbit): string {
  const mType = moon.moonType ?? 'rocky';
  if (moon.surfaceColorAuto === false && moon.color) return moon.color;
  if (moon.surfaceMinerals && Object.keys(moon.surfaceMinerals).length > 0) {
    return resolvePlanetBaseColorHex({
      id: moon.id,
      planetType: mType,
      semiMajorAxis: 0.01,
      angle: 0,
      angularSpeed: 1,
      radius: 0.0001,
      color: moon.color || MOON_TYPE_META[mType].defaultColor,
      hasRing: false,
      inclination: 0,
      surfaceMinerals: moon.surfaceMinerals,
      surfaceColorAuto: true,
    });
  }
  return MOON_TYPE_META[mType]?.defaultColor ?? PLANET_TYPE_PRESETS.rocky.defaultColor;
}

export function buildMoonAsVirtualPlanet(hostPlanet: PlanetOrbit, moon: MoonOrbit): PlanetOrbit {
  const mType = moon.moonType ?? 'rocky';
  return {
    id: moon.id,
    name: moon.name ?? 'Moon',
    planetType: mType,
    semiMajorAxis: hostPlanet.semiMajorAxis,
    angle: hostPlanet.angle,
    angularSpeed: moon.angularSpeed,
    radius: Math.max(0.00003, hostPlanet.radius * moon.radius),
    color: resolveMoonBaseColorHex(moon),
    hasRing: false,
    inclination: moon.inclination,
    atmosphereGases: moon.atmosphereGases ?? {},
    surfaceMinerals: moon.surfaceMinerals ?? getDefaultMineralsForPlanet(mType),
    surfaceColorAuto: moon.surfaceColorAuto ?? false,
    axialSpinAngle: moon.axialSpinAngle ?? 0,
    axialRotationPeriodHours: moon.axialRotationPeriodHours ?? 28,
    tidallyLocked: moon.tidallyLocked ?? true,
  };
}

export function createDefaultMoon(
  hostPlanet: PlanetOrbit,
  moonType: PlanetType = 'rocky',
  existingCount = 0,
  id = `mn_${Math.random().toString(36).slice(2, 9)}`
): MoonOrbit {
  const meta = MOON_TYPE_META[moonType] ?? MOON_TYPE_META.rocky;
  const roche = computeRocheLimitRp(hostPlanet, { moonType, semiMajorAxis: 4.5 });
  const existingMax = (hostPlanet.moons ?? []).reduce(
    (m, cur) => Math.max(m, cur.semiMajorAxis),
    roche.safeMinRp - 1.6
  );
  const startAxis = Number(
    Math.min(
      MAX_MOON_SEMI_MAJOR_RP,
      Math.max(roche.safeMinRp + 0.65, existingMax + 1.85)
    ).toFixed(2)
  );
  const hostName = hostPlanet.name ?? 'Planet';
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const suffix = romans[existingCount] ?? String(existingCount + 1);

  return {
    id,
    name: `${hostName} ${suffix}`,
    moonType,
    semiMajorAxis: startAxis,
    angle: (existingCount * 2.1 + 0.45) % (Math.PI * 2),
    angularSpeed: computeMoonKeplerAngularSpeed(hostPlanet, startAxis),
    radius: meta.defaultRadiusRp,
    color: meta.defaultColor,
    inclination: Number((((existingCount % 3) - 1) * 0.08 + (moonType === 'gas_giant' ? 0.03 : 0)).toFixed(3)),
    atmosphereGases: { ...meta.defaultGases },
    surfaceMinerals: getDefaultMineralsForPlanet(moonType),
    surfaceColorAuto: false,
    axialSpinAngle: 0,
    axialRotationPeriodHours: 24 + existingCount * 12,
    tidallyLocked: meta.defaultTidallyLocked,
  };
}

export function normalizeMoonOrbit(raw: MoonOrbit, hostPlanet: PlanetOrbit): MoonOrbit {
  const mType: PlanetType = raw.moonType ?? 'rocky';
  const meta = MOON_TYPE_META[mType] ?? MOON_TYPE_META.rocky;
  const axis = Number.isFinite(raw.semiMajorAxis)
    ? Math.max(MIN_MOON_SEMI_MAJOR_RP, Math.min(MAX_MOON_SEMI_MAJOR_RP, raw.semiMajorAxis))
    : Math.max(3.6, computeRocheLimitRp(hostPlanet, { moonType: mType, semiMajorAxis: 4 }).safeMinRp);
  const rad = Number.isFinite(raw.radius)
    ? Math.max(MIN_MOON_RADIUS_RP, Math.min(MAX_MOON_RADIUS_RP, raw.radius))
    : meta.defaultRadiusRp;
  const cleanedGases: Record<string, number> = {};
  if (raw.atmosphereGases && typeof raw.atmosphereGases === 'object') {
    for (const [k, v] of Object.entries(raw.atmosphereGases)) {
      if (Number.isFinite(v) && v > 0) cleanedGases[k] = Math.max(0, Math.min(250, v));
    }
  } else {
    Object.assign(cleanedGases, getDefaultAtmosphereForPlanet(mType));
  }

  return {
    id: raw.id || `mn_${Math.random().toString(36).slice(2, 9)}`,
    name: raw.name || `${hostPlanet.name ?? 'Planet'} Moon`,
    moonType: mType,
    semiMajorAxis: axis,
    angle: Number.isFinite(raw.angle) ? raw.angle : 0,
    angularSpeed: Number.isFinite(raw.angularSpeed)
      ? Math.max(MIN_MOON_ANGULAR_SPEED, Math.min(MAX_MOON_ANGULAR_SPEED, raw.angularSpeed))
      : computeMoonKeplerAngularSpeed(hostPlanet, axis),
    radius: rad,
    color: raw.color || meta.defaultColor,
    inclination: Number.isFinite(raw.inclination) ? Math.max(-1.0, Math.min(1.0, raw.inclination)) : 0,
    atmosphereGases: cleanedGases,
    surfaceMinerals: raw.surfaceMinerals ?? getDefaultMineralsForPlanet(mType),
    surfaceColorAuto: raw.surfaceColorAuto ?? false,
    axialSpinAngle: Number.isFinite(raw.axialSpinAngle) ? raw.axialSpinAngle : 0,
    axialRotationPeriodHours: Number.isFinite(raw.axialRotationPeriodHours)
      ? raw.axialRotationPeriodHours
      : 28,
    tidallyLocked: raw.tidallyLocked ?? true,
    ascendingNode: Number.isFinite(raw.ascendingNode) ? raw.ascendingNode : 0,
    nodalPrecessionRate: Number.isFinite(raw.nodalPrecessionRate)
      ? raw.nodalPrecessionRate
      : computeDefaultNodalPrecessionRate(
          Number.isFinite(raw.angularSpeed)
            ? Math.max(MIN_MOON_ANGULAR_SPEED, Math.min(MAX_MOON_ANGULAR_SPEED, raw.angularSpeed))
            : computeMoonKeplerAngularSpeed(hostPlanet, axis)
        ),
  };
}

/**
 * Default retrograde nodal regression rate (rad/yr), analogous to the Moon's 18.6-yr cycle
 * (~-0.004x orbital mean motion, clamped so slow outer moons still precess within simulated spans).
 */
export function computeDefaultNodalPrecessionRate(moonAngularSpeedRadYr: number): number {
  const speed = Math.max(0.01, Math.abs(moonAngularSpeedRadYr));
  return -Math.max(0.015, Math.min(2.2, speed * 0.055));
}

export function computeMoonLocalPosRp(
  moon: Pick<MoonOrbit, 'angle' | 'semiMajorAxis' | 'inclination' | 'ascendingNode'>,
  out: [number, number, number]
): [number, number, number] {
  const omega = moon.ascendingNode ?? 0;
  const u = moon.angle - omega;
  const sinU = Math.sin(u);
  const cosU = Math.cos(u);
  const sinO = Math.sin(omega);
  const cosO = Math.cos(omega);
  const sinI = Math.sin(moon.inclination);
  const cosI = Math.cos(moon.inclination);
  const xNode = cosU * moon.semiMajorAxis;
  const zNode = sinU * moon.semiMajorAxis * cosI;
  out[0] = xNode * cosO - zNode * sinO;
  out[1] = sinU * moon.semiMajorAxis * sinI;
  out[2] = xNode * sinO + zNode * cosO;
  return out;
}

/**
 * Exact circle-circle angular overlap fraction [0..1] for solar eclipse calculation.
 * Returns 1.0 when moon completely covers the solar disk (total eclipse), 0.0 when disjoint.
 */
export function computeSolarEclipseFactor(
  sunDirX: number,
  sunDirY: number,
  sunDirZ: number,
  moonDirX: number,
  moonDirY: number,
  moonDirZ: number,
  sunAngRadiusRad: number,
  moonAngRadiusRad: number
): number {
  const dot = Math.max(-1, Math.min(1, sunDirX * moonDirX + sunDirY * moonDirY + sunDirZ * moonDirZ));
  if (dot <= 0) return 0;
  const d = Math.acos(dot);
  const r1 = Math.max(1e-4, sunAngRadiusRad);
  const r2 = Math.max(1e-4, moonAngRadiusRad);
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r2 - r1)) {
    // Either totality (r2 >= r1) or annular eclipse (r2 < r1)
    return r2 >= r1 ? 1.0 : Math.min(0.99, (r2 * r2) / (r1 * r1));
  }
  // Exact lens intersection area divided by solar disk area
  const d2 = d * d;
  const r1Sq = r1 * r1;
  const r2Sq = r2 * r2;
  const a1 = Math.acos(Math.max(-1, Math.min(1, (d2 + r1Sq - r2Sq) / (2 * d * r1))));
  const a2 = Math.acos(Math.max(-1, Math.min(1, (d2 + r2Sq - r1Sq) / (2 * d * r2))));
  const tri = 0.5 * Math.sqrt(Math.max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)));
  const area = r1Sq * a1 + r2Sq * a2 - tri;
  return Math.max(0, Math.min(1, area / (Math.PI * r1Sq)));
}

/**
 * Computes host planet cylindrical umbra/penumbra eclipse factor [0..1] on a moon.
 * 0.0 = sunlit, 1.0 = deep inside host planet umbra (blood moon reddish darkening).
 */
export function computeLunarEclipseFactor(
  sunDirX: number,
  sunDirY: number,
  sunDirZ: number,
  moonPosX: number,
  moonPosY: number,
  moonPosZ: number,
  planetRadius = 1.0
): number {
  // Anti-solar shadow axis points opposite sunDir
  const proj = -(moonPosX * sunDirX + moonPosY * sunDirY + moonPosZ * sunDirZ);
  if (proj <= 0) return 0;
  const perpSq = Math.max(
    0,
    moonPosX * moonPosX + moonPosY * moonPosY + moonPosZ * moonPosZ - proj * proj
  );
  const perp = Math.sqrt(perpSq);
  const umbraR = planetRadius * 0.96;
  const penumbraR = planetRadius * 1.24;
  if (perp >= penumbraR) return 0;
  if (perp <= umbraR) return 1.0;
  const t = 1 - (perp - umbraR) / Math.max(1e-4, penumbraR - umbraR);
  return t * t * (3 - 2 * t);
}

/**
 * Shared apparent angular radius (radians) of the host star matching the rendered 3D beacon disk.
 */
export function computeHostStarApparentRadiusRad(
  starX: number,
  starY: number,
  starZ: number,
  starLumSun: number,
  starTempK: number,
  isBlackHole: boolean,
  planetX: number,
  planetY: number,
  planetZ: number,
  sceneUnitsPerAu: number,
  inSurface: boolean
): number {
  const distScene = Math.max(
    0.0005,
    Math.hypot(starX - planetX, starY - planetY, starZ - planetZ)
  );
  const distAu = Math.max(0.05, distScene / sceneUnitsPerAu);
  const rSolar =
    Math.sqrt(Math.max(1e-6, starLumSun)) *
    Math.pow(5778 / Math.max(700, starTempK || 5778), 2);
  const physAng = Math.asin(Math.min(0.42, (rSolar * 0.00465047) / distAu));
  if (isBlackHole) {
    return Math.max(
      inSurface ? 0.026 : 0.024,
      Math.min(0.14, physAng * (inSurface ? 1.4 : 1.35))
    );
  }
  return Math.max(
    inSurface ? 0.020 : 0.024,
    Math.min(inSurface ? 0.135 : 0.18, physAng * 1.12)
  );
}

/**
 * Computes lunar eclipse totality [0..1] strictly when the moon is deep inside the host umbra.
 * Stays 0 during penumbra and partial eclipse so blood-moon reddening appears ONLY at totality.
 */
export function computeLunarEclipseTotality(
  sunDirX: number,
  sunDirY: number,
  sunDirZ: number,
  moonPosX: number,
  moonPosY: number,
  moonPosZ: number,
  moonRadiusRp: number,
  planetRadius = 1.0
): number {
  const proj = -(moonPosX * sunDirX + moonPosY * sunDirY + moonPosZ * sunDirZ);
  if (proj <= 0) return 0;
  const perpSq = Math.max(
    0,
    moonPosX * moonPosX + moonPosY * moonPosY + moonPosZ * moonPosZ - proj * proj
  );
  const perp = Math.sqrt(perpSq);
  const umbraR = planetRadius * 0.96;
  const rM = Math.max(0.02, moonRadiusRp);
  const deepInner = Math.max(0.05, umbraR - rM * 0.72);
  const deepOuter = Math.max(deepInner + 0.04, umbraR - rM * 0.08);
  if (perp >= deepOuter) return 0;
  if (perp <= deepInner) return 1.0;
  const t = 1 - (perp - deepInner) / Math.max(1e-4, deepOuter - deepInner);
  return t * t * (3 - 2 * t);
}

/**
 * Places a surface observer directly on the day-side intersection of the moon's shadow axis
 * with the host planet sphere (radius obsRadiusRp), eliminating lateral parallax miss during eclipses.
 */
export function computeSolarEclipseObserverRp(
  sunDirX: number,
  sunDirY: number,
  sunDirZ: number,
  moonPosX: number,
  moonPosY: number,
  moonPosZ: number,
  out: [number, number, number],
  obsRadiusRp = 1.008
): void {
  const proj = moonPosX * sunDirX + moonPosY * sunDirY + moonPosZ * sunDirZ;
  const px = moonPosX - proj * sunDirX;
  const py = moonPosY - proj * sunDirY;
  const pz = moonPosZ - proj * sunDirZ;
  const perpSq = px * px + py * py + pz * pz;
  const rSq = obsRadiusRp * obsRadiusRp;

  if (perpSq < rSq) {
    const along = Math.sqrt(Math.max(0, rSq - perpSq));
    out[0] = px + sunDirX * along;
    out[1] = py + sunDirY * along;
    out[2] = pz + sunDirZ * along;
  } else {
    // Shadow ray narrowly misses the planet sphere: pick closest day-hemisphere point facing the axis
    const pLen = Math.max(1e-6, Math.sqrt(perpSq));
    const nx = (px / pLen) * 0.985 + sunDirX * 0.172;
    const ny = (py / pLen) * 0.985 + sunDirY * 0.172;
    const nz = (pz / pLen) * 0.985 + sunDirZ * 0.172;
    const nLen = Math.max(1e-6, Math.hypot(nx, ny, nz));
    out[0] = (nx / nLen) * obsRadiusRp;
    out[1] = (ny / nLen) * obsRadiusRp;
    out[2] = (nz / nLen) * obsRadiusRp;
  }
}

