import { GalaxyMorphology, UniversePresetId } from '../types/universe';
import {
  getDefaultGalaxyFormationAgeGyr,
  GLOBULAR_CLUSTER_NAMES,
  hexToRgbUnit,
  pickRandomSpectralClass,
  sampleTemperatureInClass,
  SPECTRAL_PRESETS,
  temperatureToColorHex,
} from './universeConstants';
import { UniverseEngine } from './UniverseEngine';

const PRESERVED_REFERENCE_PREFIXES = [
  'Betelgeuse-Ref',
  'Procyon-WD',
  'Alpha-Tatooine',
  'Sirius-Pair',
  'Rigel-Alpha',
  'Helios-Prime',
  'Albireo-Binary',
  'Sol',
];

function deterministicUnit(idx: number, salt: number): number {
  const x = Math.sin((idx + 1) * 12.9898 + salt * 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministically redistributes preset main-sequence/giant/dwarf stars to match the
 * real IMF ordering (O <<< B < A < F < G < K < M + BD) modulated by host galaxy age,
 * while preserving named reference stars, galaxy cores, black holes, and neutron stars.
 */
function redistributePresetStarsToIMF(engine: UniverseEngine): void {
  const galaxyById = new Map(engine.galaxies.map((g) => [g.id, g]));
  for (let i = 0; i < engine.stars.length; i += 1) {
    const st = engine.stars[i];
    if (
      st.isGalaxyCore ||
      st.stage === 'black_hole' ||
      st.stage === 'neutron_star' ||
      st.spectralClass === 'BH' ||
      st.spectralClass === 'NS'
    ) {
      continue;
    }
    if (PRESERVED_REFERENCE_PREFIXES.some((prefix) => st.name.startsWith(prefix))) {
      continue;
    }

    const host = st.galaxyId ? galaxyById.get(st.galaxyId) : undefined;
    let bias: 'young' | 'old' | 'balanced' = 'balanced';
    if (host) {
      const ageGyr =
        host.formationAgeGyr ??
        getDefaultGalaxyFormationAgeGyr(host.morphology ?? 'SA_grand', host.seed ?? 1);
      if (st.stellarComponent !== 'disk' || host.morphology === 'S0_lenticular' || ageGyr >= 8.5) {
        bias = 'old';
      } else if (ageGyr <= 4.2) {
        bias = 'young';
      }
    }

    const uCls = deterministicUnit(i, 17);
    const uTemp = deterministicUnit(i, 53);
    const cls = pickRandomSpectralClass(bias, uCls);
    const preset = SPECTRAL_PRESETS[cls];
    st.spectralClass = cls;
    st.mass = preset.mass;
    st.baseRadius = preset.radius;
    st.lifespan = preset.lifespan;
    st.isNewlyFormed = cls === 'O' || cls === 'B';

    if (st.stage === 'red_giant') {
      st.temperature = Math.round(2800 + uTemp * 850);
      st.radius = Math.min(0.011, Math.max(0.0024, preset.radius * 2.5));
    } else if (st.stage === 'supergiant') {
      st.temperature =
        cls === 'O' || cls === 'B' || cls === 'A'
          ? Math.round(11500 + uTemp * 18000)
          : Math.round(3100 + uTemp * 1200);
      st.radius = Math.min(0.018, Math.max(0.0045, preset.radius * 3.8));
    } else if (st.stage === 'white_dwarf') {
      st.temperature = Math.round(14000 + uTemp * 28000);
      st.radius = Math.max(0.00028, preset.radius * 0.36);
    } else {
      st.temperature = sampleTemperatureInClass(cls, uTemp);
      st.radius = preset.radius;
    }

    st.colorHex = temperatureToColorHex(st.temperature);
    st.rgbCache = hexToRgbUnit(st.colorHex);
  }
}

/**
 * Generates an ultra-dense 3D Cosmic Web of 3,000+ galaxies using 64-seed Voronoi Void Ridges
 * + smooth Zel'dovich filament displacement + populated Cosmic Voids across 8 Hubble morphologies
 * + ultra-compact dwarf satellites.
 */
function seedVoronoiZeldovichCosmicWeb(
  engine: UniverseEngine,
  targetFilamentGalaxies: number,
  targetVoidGalaxies: number,
  starsPerWebGalaxy: number,
  excludeInnerRadius = 210,
  universeSeed = 421337
): void {
  const voidSeeds: Array<[number, number, number]> = [];
  const step = 1180;
  const sSalt = (universeSeed & 0xffff) * 0.137;
  for (let ix = -2; ix <= 1; ix += 1) {
    for (let iy = -2; iy <= 1; iy += 1) {
      for (let iz = -2; iz <= 1; iz += 1) {
        const h1 = Math.sin(ix * 12.9898 + iy * 78.233 + iz * 37.719 + sSalt) * 43758.5453;
        const h2 = Math.sin(ix * 39.346 + iy * 11.135 + iz * 83.155 + sSalt * 1.7) * 24634.6345;
        const h3 = Math.sin(ix * 73.156 + iy * 52.235 + iz * 19.832 + sSalt * 2.3) * 19283.4123;
        const jx = (h1 - Math.floor(h1) - 0.5) * 510;
        const jy = (h2 - Math.floor(h2) - 0.5) * 510;
        const jz = (h3 - Math.floor(h3) - 0.5) * 510;
        voidSeeds.push([(ix + 0.5) * step + jx, (iy + 0.5) * step + jy, (iz + 0.5) * step + jz]);
      }
    }
  }

  const filamentCandidates: Array<{
    x: number;
    y: number;
    z: number;
    ridgeScore: number;
    isKnot: boolean;
  }> = [];
  const voidCandidates: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < 48000; i += 1) {
    const rx = (Math.random() * 2 - 1) * 2350;
    const ry = (Math.random() * 2 - 1) * 1950;
    const rz = (Math.random() * 2 - 1) * 2350;
    if (Math.hypot(rx, ry, rz) < excludeInnerRadius) continue;

    let d1 = Infinity;
    let d2 = Infinity;
    let d3 = Infinity;
    let d4 = Infinity;
    for (let s = 0; s < voidSeeds.length; s += 1) {
      const seed = voidSeeds[s];
      const dx = rx - seed[0];
      const dy = ry - seed[1];
      const dz = rz - seed[2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < d1) {
        d4 = d3;
        d3 = d2;
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d4 = d3;
        d3 = d2;
        d2 = d;
      } else if (d < d3) {
        d4 = d3;
        d3 = d;
      } else if (d < d4) {
        d4 = d;
      }
    }

    const ridgeScore = (d2 - d1) * 0.72 + (d3 - d2) * 0.85;
    if (ridgeScore < 168) {
      const k = 0.0022;
      const zx = rx + Math.sin(ry * k) * 56 + Math.cos(rz * k) * 36;
      const zy = ry + Math.sin(rz * k) * 48 + Math.cos(rx * k) * 32;
      const zz = rz + Math.sin(rx * k) * 56 + Math.cos(ry * k) * 36;
      const isKnot = d4 - d1 < 250;
      filamentCandidates.push({ x: zx, y: zy, z: zz, ridgeScore, isKnot });
    } else if (d2 - d1 > 195 && voidCandidates.length < targetVoidGalaxies * 6) {
      voidCandidates.push({ x: rx, y: ry, z: rz });
    }
  }

  filamentCandidates.sort((a, b) => a.ridgeScore - b.ridgeScore);

  const cellMap = new Map<string, Array<{ x: number; y: number; z: number }>>();
  const spacingFilament = 34;
  const spacingFilamentSq = spacingFilament * spacingFilament;
  const cellLen = 50;

  const isFreeSpot = (x: number, y: number, z: number, minSq: number): boolean => {
    const cx = Math.floor(x / cellLen);
    const cy = Math.floor(y / cellLen);
    const cz = Math.floor(z / cellLen);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const list = cellMap.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k += 1) {
            const p = list[k];
            const ox = x - p.x;
            const oy = y - p.y;
            const oz = z - p.z;
            if (ox * ox + oy * oy + oz * oz < minSq) return false;
          }
        }
      }
    }
    return true;
  };

  const registerSpot = (x: number, y: number, z: number) => {
    const cx = Math.floor(x / cellLen);
    const cy = Math.floor(y / cellLen);
    const cz = Math.floor(z / cellLen);
    const key = `${cx},${cy},${cz}`;
    let list = cellMap.get(key);
    if (!list) {
      list = [];
      cellMap.set(key, list);
    }
    list.push({ x, y, z });
  };

  let filamentCount = 0;
  for (
    let i = 0;
    i < filamentCandidates.length && filamentCount < targetFilamentGalaxies;
    i += 1
  ) {
    const c = filamentCandidates[i];
    if (!isFreeSpot(c.x, c.y, c.z, spacingFilamentSq)) continue;
    registerSpot(c.x, c.y, c.z);
    filamentCount += 1;

    const r = Math.random();
    let morph: GalaxyMorphology;
    if (c.isKnot) {
      morph =
        r < 0.44
          ? 'E_giant'
          : r < 0.68
          ? 'S0_lenticular'
          : r < 0.84
          ? 'SB_barred'
          : 'SA_grand';
    } else {
      morph =
        r < 0.24
          ? 'SA_grand'
          : r < 0.43
          ? 'SA_flocculent'
          : r < 0.64
          ? 'SB_barred'
          : r < 0.74
          ? 'S0_lenticular'
          : r < 0.82
          ? 'Irr_starburst'
          : r < 0.92
          ? 'dIrr_dwarf'
          : 'dSph_ultracompact';
    }

    const galType =
      morph === 'E_giant'
        ? 'elliptical'
        : morph === 'dIrr_dwarf' || morph === 'dSph_ultracompact' || morph === 'Irr_starburst'
        ? 'dwarf'
        : 'spiral';

    const radius =
      morph === 'dSph_ultracompact'
        ? 1.5 + Math.random() * 1.7
        : morph === 'dIrr_dwarf'
        ? 7.2 + Math.random() * 3.8
        : morph === 'Irr_starburst'
        ? 9.5 + Math.random() * 3.5
        : morph === 'E_giant'
        ? 15 + Math.random() * 5.0
        : morph === 'S0_lenticular'
        ? 13 + Math.random() * 3.5
        : 12.5 + Math.random() * 4.5;

    const cpuStars = c.isKnot
      ? Math.max(4, Math.round(starsPerWebGalaxy * 1.4))
      : morph === 'dSph_ultracompact'
      ? Math.max(2, Math.round(starsPerWebGalaxy * 0.5))
      : galType === 'dwarf'
      ? Math.max(2, Math.round(starsPerWebGalaxy * 0.7))
      : Math.max(3, starsPerWebGalaxy);

    const visualStarCount = c.isKnot
      ? Math.round(90000 + Math.random() * 45000)
      : morph === 'dSph_ultracompact'
      ? Math.round(4200 + Math.random() * 4500)
      : galType === 'spiral'
      ? Math.round(48000 + Math.random() * 42000)
      : Math.round(16000 + Math.random() * 14000);

    const arms =
      morph === 'SA_flocculent'
        ? 4 + Math.floor(Math.random() * 3)
        : morph === 'SA_grand'
        ? 2 + Math.floor(Math.random() * 3)
        : morph === 'SB_barred'
        ? Math.random() < 0.65
          ? 2
          : 4
        : undefined;

    engine.spawnGalaxy({
      type: galType,
      morphology: morph,
      pos: [c.x, c.y, c.z],
      vel: [
        (Math.random() - 0.5) * 0.04,
        (Math.random() - 0.5) * 0.04,
        (Math.random() - 0.5) * 0.04,
      ],
      radius,
      starCount: cpuStars,
      visualStarCount,
      spiralArms: arms,
      dispersion: 0.24,
      tiltEuler: [(Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 2.2],
    });
  }

  // Populate Cosmic Voids with isolated dwarf, ultra-compact dSph, & field spiral galaxies
  const spacingVoidSq = 66 * 66;
  let voidCount = 0;
  for (let i = 0; i < voidCandidates.length && voidCount < targetVoidGalaxies; i += 1) {
    const v = voidCandidates[i];
    if (!isFreeSpot(v.x, v.y, v.z, spacingVoidSq)) continue;
    registerSpot(v.x, v.y, v.z);
    voidCount += 1;

    const rVoid = Math.random();
    const morph: GalaxyMorphology =
      rVoid < 0.36
        ? 'dSph_ultracompact'
        : rVoid < 0.72
        ? 'dIrr_dwarf'
        : rVoid < 0.88
        ? 'SB_barred'
        : 'SA_flocculent';
    const galType =
      morph === 'SB_barred' || morph === 'SA_flocculent' ? 'spiral' : 'dwarf';

    engine.spawnGalaxy({
      type: galType,
      morphology: morph,
      pos: [v.x, v.y, v.z],
      vel: [
        (Math.random() - 0.5) * 0.03,
        (Math.random() - 0.5) * 0.03,
        (Math.random() - 0.5) * 0.03,
      ],
      radius: morph === 'dSph_ultracompact' ? 1.8 : morph === 'dIrr_dwarf' ? 8.2 : 11.5,
      starCount: Math.max(2, Math.round(starsPerWebGalaxy * 0.6)),
      visualStarCount:
        morph === 'dSph_ultracompact'
          ? Math.round(4500 + Math.random() * 4000)
          : galType === 'spiral'
          ? Math.round(36000 + Math.random() * 20000)
          : Math.round(14000 + Math.random() * 10000),
      dispersion: 0.24,
      tiltEuler: [(Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 2.2],
    });
  }
}

export function loadUniversePreset(
  engine: UniverseEngine,
  presetId: UniversePresetId,
  seedOverride?: number
): void {
  const activeSeed =
    seedOverride !== undefined && Number.isFinite(seedOverride)
      ? Math.abs(Math.trunc(seedOverride)) >>> 0
      : engine.universeSeed >>> 0;
  engine.universeSeed = activeSeed;
  engine.activePresetId = presetId;

  const origRandom = Math.random;
  Math.random = mulberry32(activeSeed ^ 0x9e3779b9);

  try {
    loadUniversePresetInternal(engine, presetId, activeSeed);
  } finally {
    Math.random = origRandom;
  }
}

function loadUniversePresetInternal(
  engine: UniverseEngine,
  presetId: UniversePresetId,
  activeSeed: number
): void {
  engine.clearAll();
  engine.cosmology = {
    expansionEnabled: presetId === 'cosmic_web_filaments',
    darkEnergyDensity: 0.7,
    hubbleRate: 0.055,
    scaleFactor: 1.0,
    redshift: 0.0,
  };

  if (presetId === 'spiral_dwarf_merger') {
    engine.spawnGalaxy({
      name: 'Andromeda-Prime',
      type: 'spiral',
      morphology: 'SA_grand',
      pos: [-10, 0, 0],
      vel: [0.35, 0, -0.25],
      radius: 28,
      starCount: 1100,
      visualStarCount: 165000,
      coreMass: 240,
      gasReserve: 340,
      dispersion: 0.22,
      tiltEuler: [0.38, 0, -0.22],
      spiralArms: 4,
      pitchAngle: 5.85,
      bulgeFraction: 0.34,
    });

    engine.spawnGalaxy({
      name: 'NGC-Companion',
      type: 'dwarf',
      morphology: 'Irr_starburst',
      pos: [38, 10, 16],
      vel: [-1.15, -0.32, -1.55],
      radius: 13.5,
      starCount: 400,
      visualStarCount: 48000,
      coreMass: 85,
      gasReserve: 210,
      dispersion: 0.28,
      tiltEuler: [-0.62, 0, 0.42],
      spiralArms: 3,
    });

    // Nearby Barred Spiral + Lenticular + Ultra-Compact Dwarf satellites to showcase 8-morphology hierarchy immediately
    engine.spawnGalaxy({
      name: 'Sculptor-Bar',
      type: 'spiral',
      morphology: 'SB_barred',
      pos: [-74, -14, -46],
      vel: [0.22, 0.08, 0.35],
      radius: 23,
      starCount: 540,
      visualStarCount: 112000,
      coreMass: 195,
      gasReserve: 260,
      dispersion: 0.24,
      tiltEuler: [0.54, 0, 0.28],
      spiralArms: 2,
      pitchAngle: 4.15,
      bulgeFraction: 0.25,
    });

    engine.spawnGalaxy({
      name: 'Sombrero-S0',
      type: 'spiral',
      morphology: 'S0_lenticular',
      pos: [82, -18, -58],
      vel: [-0.15, 0.05, 0.25],
      radius: 21,
      starCount: 460,
      visualStarCount: 88000,
      coreMass: 205,
      gasReserve: 35,
      dispersion: 0.25,
      tiltEuler: [-0.92, 0, 0.16],
    });

    engine.spawnGalaxy({
      name: 'Segue-UCD-1',
      type: 'dwarf',
      morphology: 'dSph_ultracompact',
      pos: [-24, 15, 19],
      vel: [0.42, -0.58, 1.35],
      radius: 2.3,
      starCount: 95,
      visualStarCount: 6800,
      coreMass: 15,
      dispersion: 0.26,
      tiltEuler: [0.25, 0, -0.4],
    });

    engine.spawnGalaxy({
      name: 'Draco-UCD-2',
      type: 'dwarf',
      morphology: 'dSph_ultracompact',
      pos: [12, -14, -22],
      vel: [-0.82, 0.45, -1.05],
      radius: 1.8,
      starCount: 80,
      visualStarCount: 5400,
      coreMass: 12,
      dispersion: 0.24,
      tiltEuler: [-0.35, 0, 0.55],
    });

    // Surrounding dense 3,000+ galaxy Cosmic Web filaments + voids
    seedVoronoiZeldovichCosmicWeb(engine, 2650, 360, 3, 200, activeSeed);

    // Seed notable local binary star systems & evolved stellar stages near Andromeda-Prime for immediate discovery
    engine.addBinaryStarSystem({
      name: 'Alpha-Tatooine',
      groupName: 'Local-Group',
      pos: [-6.4, 0.45, 5.2],
      vel: [0.35, 0, -0.25],
      primaryClass: 'G',
      secondaryClass: 'K',
      separation: 0.016,
      withPlanets: true,
    });
    engine.addBinaryStarSystem({
      name: 'Sirius-Pair',
      groupName: 'Local-Group',
      pos: [-5.8, -0.3, 4.9],
      vel: [0.35, 0, -0.25],
      primaryClass: 'A',
      secondaryClass: 'B',
      separation: 0.018,
      withPlanets: false,
    });
    const rg = engine.addStar({
      name: 'Betelgeuse-Ref',
      groupName: 'Local-Group',
      pos: [-6.1, 0.2, 4.7],
      vel: [0.35, 0, -0.25],
      spectralClass: 'M',
      massOverride: 16.5,
      withPlanets: false,
    });
    rg.stage = 'supergiant';
    rg.temperature = 3500;
    rg.radius = 0.0085;
    const wd = engine.addStar({
      name: 'Procyon-WD',
      groupName: 'Local-Group',
      pos: [-6.25, 0.12, 5.05],
      vel: [0.35, 0, -0.25],
      spectralClass: 'A',
      withPlanets: false,
    });
    wd.stage = 'white_dwarf';
    wd.temperature = 26000;
    wd.radius = 0.00032;

    redistributePresetStarsToIMF(engine);
    engine.cameraTarget = [4, 2, 2];
    engine.cameraDistance = 94;
    engine.rebuildIndices();
    engine.rebuildCosmicFilaments();
    engine.initTimelineBaseline();
    engine.prewarmTimeline(35, 2.5);
    engine.isPlaying = true;
    engine.direction = 1;
    return;
  }

  if (presetId === 'stellar_nursery') {
    const hostClusterName = GLOBULAR_CLUSTER_NAMES[0];
    engine.addStar({
      name: `${hostClusterName} Core-BH`,
      groupName: hostClusterName,
      isGalaxyCore: true,
      stellarComponent: 'bulge',
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      spectralClass: 'BH',
      massOverride: 92,
      withPlanets: false,
    });
    engine.addStar({
      name: 'Helios-Prime',
      groupName: hostClusterName,
      stellarComponent: 'halo',
      pos: [6.8, 0.3, 0],
      vel: [0, 0.15, 4.7],
      spectralClass: 'G',
      withPlanets: true,
    });
    engine.addStar({
      name: 'Rigel-Alpha',
      groupName: hostClusterName,
      stellarComponent: 'halo',
      pos: [-7.4, -0.4, 1.2],
      vel: [0.15, -0.1, -4.4],
      spectralClass: 'O',
      isNewlyFormed: true,
      withPlanets: false,
    });

    engine.addBinaryStarSystem({
      name: 'Albireo-Binary',
      groupName: hostClusterName,
      stellarComponent: 'halo',
      pos: [3.6, 0.4, -3.2],
      vel: [2.8, 0.05, 3.1],
      primaryClass: 'K',
      secondaryClass: 'B',
      separation: 0.022,
      withPlanets: true,
    });

    for (let i = 0; i < 240; i += 1) {
      const theta = (i / 240) * Math.PI * 2 + Math.random() * 0.5;
      const r = 3.2 + Math.random() * 15.5;
      const y = (Math.random() - 0.5) * 4.2;
      const spd = Math.sqrt((1.65 * 92) / r);
      const cls = pickRandomSpectralClass('young');
      if (i % 18 === 3) {
        engine.addBinaryStarSystem({
          groupName: hostClusterName,
          stellarComponent: 'halo',
          pos: [Math.cos(theta) * r, y, Math.sin(theta) * r],
          vel: [-Math.sin(theta) * spd, (Math.random() - 0.5) * 0.35, Math.cos(theta) * spd],
          withPlanets: i % 36 === 3,
        });
      } else {
        const st = engine.addStar({
          name: `${hostClusterName} #${String(i + 1).padStart(3, '0')}`,
          groupName: hostClusterName,
          stellarComponent: 'halo',
          isNewlyFormed: cls === 'O' || cls === 'B',
          pos: [Math.cos(theta) * r, y, Math.sin(theta) * r],
          vel: [-Math.sin(theta) * spd, (Math.random() - 0.5) * 0.35, Math.cos(theta) * spd],
          spectralClass: cls,
          withPlanets: i % 16 === 0,
        });
        if (i % 29 === 5) {
          st.stage = 'red_giant';
          st.temperature = 3250;
          st.radius = 0.0042;
        } else if (i % 41 === 7) {
          st.stage = 'supergiant';
          st.temperature = i % 2 === 0 ? 3550 : 14500;
          st.radius = 0.0078;
        } else if (i % 33 === 11) {
          st.stage = 'white_dwarf';
          st.temperature = 26000;
          st.radius = 0.00032;
        }
      }
    }

    seedVoronoiZeldovichCosmicWeb(engine, 2600, 350, 3, 185, activeSeed);
    redistributePresetStarsToIMF(engine);
    engine.cameraTarget = [0, 0, 0];
    engine.cameraDistance = 19;
    engine.rebuildIndices();
    engine.rebuildCosmicFilaments();
    engine.initTimelineBaseline();
    engine.prewarmTimeline(25, 2.5);
    engine.isPlaying = true;
    engine.direction = 1;
    return;
  }

  if (presetId === 'virgo_supercluster') {
    // Compressed, visually balanced Local Group + nearby groups + Virgo Cluster core (M87)
    const milkyWay = engine.spawnGalaxy({
      name: 'Milky Way (우리은하)',
      type: 'spiral',
      morphology: 'SB_barred',
      pos: [0, 0, 0],
      vel: [0.06, 0.01, -0.04],
      radius: 26,
      starCount: 720,
      visualStarCount: 165000,
      coreMass: 210,
      gasReserve: 290,
      dispersion: 0.22,
      tiltEuler: [0.32, 0, -0.18],
      spiralArms: 4,
      pitchAngle: 5.4,
      barStrength: 0.45,
      bulgeFraction: 0.28,
    });

    // Local Group satellites & major companions
    engine.spawnGalaxy({
      name: 'Andromeda (M31)',
      type: 'spiral',
      morphology: 'SA_grand',
      pos: [48, 12, -34],
      vel: [-0.22, -0.06, 0.16],
      radius: 32,
      starCount: 780,
      visualStarCount: 185000,
      coreMass: 260,
      gasReserve: 240,
      dispersion: 0.22,
      tiltEuler: [0.68, 0, -0.44],
      spiralArms: 2,
      pitchAngle: 5.9,
      bulgeFraction: 0.36,
    });
    engine.spawnGalaxy({
      name: 'Triangulum (M33)',
      type: 'spiral',
      morphology: 'SA_flocculent',
      pos: [66, -4, -18],
      vel: [-0.14, 0.08, 0.09],
      radius: 15,
      starCount: 320,
      visualStarCount: 72000,
      coreMass: 85,
      gasReserve: 190,
      dispersion: 0.25,
      tiltEuler: [-0.45, 0, 0.32],
      spiralArms: 4,
    });
    engine.spawnGalaxy({
      name: 'LMC (대마젤란은하)',
      type: 'dwarf',
      morphology: 'dIrr_dwarf',
      pos: [-16, -9, 14],
      vel: [0.18, 0.12, -0.12],
      radius: 7.5,
      starCount: 150,
      visualStarCount: 28000,
      coreMass: 24,
      gasReserve: 140,
      dispersion: 0.28,
      tiltEuler: [0.5, 0, -0.3],
    });
    engine.spawnGalaxy({
      name: 'SMC (소마젤란은하)',
      type: 'dwarf',
      morphology: 'dIrr_dwarf',
      pos: [-23, -12, 19],
      vel: [0.22, 0.14, -0.09],
      radius: 4.8,
      starCount: 110,
      visualStarCount: 14000,
      coreMass: 14,
      gasReserve: 95,
      dispersion: 0.29,
      tiltEuler: [-0.35, 0, 0.42],
    });
    engine.spawnGalaxy({
      name: 'M32',
      type: 'dwarf',
      morphology: 'dSph_ultracompact',
      pos: [43, 15, -28],
      vel: [-0.18, -0.08, 0.14],
      radius: 2.2,
      starCount: 85,
      visualStarCount: 6400,
      coreMass: 16,
      dispersion: 0.25,
      tiltEuler: [0.2, 0, -0.3],
    });
    engine.spawnGalaxy({
      name: 'M110',
      type: 'dwarf',
      morphology: 'dSph_ultracompact',
      pos: [55, 19, -39],
      vel: [-0.25, -0.04, 0.19],
      radius: 3.1,
      starCount: 95,
      visualStarCount: 9500,
      coreMass: 19,
      dispersion: 0.25,
      tiltEuler: [-0.4, 0, 0.25],
    });
    engine.spawnGalaxy({
      name: 'NGC 6822 (Barnard)',
      type: 'dwarf',
      morphology: 'dIrr_dwarf',
      pos: [-18, 11, -24],
      vel: [0.1, -0.06, 0.08],
      radius: 4.2,
      starCount: 85,
      visualStarCount: 11000,
      coreMass: 11,
      dispersion: 0.28,
      tiltEuler: [0.25, 0, 0.55],
    });

    // Nearby galaxy groups
    engine.spawnGalaxy({
      name: 'NGC 253 (Sculptor)',
      type: 'spiral',
      morphology: 'SB_barred',
      pos: [-86, -24, -42],
      vel: [0.05, 0.02, 0.03],
      radius: 20,
      starCount: 240,
      visualStarCount: 88000,
      coreMass: 145,
      gasReserve: 260,
      dispersion: 0.24,
      tiltEuler: [1.15, 0, 0.25],
      spiralArms: 2,
    });
    engine.spawnGalaxy({
      name: 'M81 (Bode)',
      type: 'spiral',
      morphology: 'SA_grand',
      pos: [-72, 34, 62],
      vel: [0.04, -0.02, -0.03],
      radius: 22,
      starCount: 260,
      visualStarCount: 96000,
      coreMass: 165,
      gasReserve: 180,
      dispersion: 0.23,
      tiltEuler: [0.58, 0, -0.32],
      spiralArms: 2,
    });
    engine.spawnGalaxy({
      name: 'M82 (Cigar)',
      type: 'dwarf',
      morphology: 'Irr_starburst',
      pos: [-64, 38, 72],
      vel: [-0.08, -0.05, -0.09],
      radius: 11.5,
      starCount: 170,
      visualStarCount: 38000,
      coreMass: 68,
      gasReserve: 290,
      dispersion: 0.3,
      tiltEuler: [-0.92, 0, 0.45],
    });
    engine.spawnGalaxy({
      name: 'Centaurus A (NGC 5128)',
      type: 'spiral',
      morphology: 'S0_lenticular',
      pos: [74, -38, 68],
      vel: [-0.05, 0.03, -0.04],
      radius: 24,
      starCount: 260,
      visualStarCount: 110000,
      coreMass: 240,
      gasReserve: 90,
      dispersion: 0.26,
      tiltEuler: [-0.72, 0, 0.38],
    });
    engine.spawnGalaxy({
      name: 'Sombrero (M104)',
      type: 'spiral',
      morphology: 'S0_lenticular',
      pos: [108, -16, -24],
      vel: [-0.04, 0.02, 0.01],
      radius: 21,
      starCount: 260,
      visualStarCount: 94000,
      coreMass: 210,
      gasReserve: 45,
      dispersion: 0.24,
      tiltEuler: [1.38, 0, -0.14],
    });
    engine.spawnGalaxy({
      name: 'Whirlpool (M51)',
      type: 'spiral',
      morphology: 'SA_grand',
      pos: [24, 54, 118],
      vel: [0.02, -0.04, -0.08],
      radius: 21,
      starCount: 260,
      visualStarCount: 98000,
      coreMass: 155,
      gasReserve: 250,
      dispersion: 0.22,
      tiltEuler: [0.22, 0, 0.14],
      spiralArms: 2,
    });

    // Virgo Cluster Core (centered near [145, 22, 165] in compressed visual ratio)
    const virgoCenter: [number, number, number] = [145, 22, 165];
    engine.spawnGalaxy({
      name: 'M87 (Virgo A)',
      type: 'elliptical',
      morphology: 'E_giant',
      pos: virgoCenter,
      vel: [0, 0, 0],
      radius: 36,
      starCount: 540,
      visualStarCount: 210000,
      coreMass: 420,
      gasReserve: 60,
      dispersion: 0.28,
      tiltEuler: [0.18, 0, -0.12],
    });
    engine.spawnGalaxy({
      name: 'M49',
      type: 'elliptical',
      morphology: 'E_giant',
      pos: [virgoCenter[0] - 28, virgoCenter[1] - 32, virgoCenter[2] + 18],
      vel: [0.06, 0.08, -0.05],
      radius: 29,
      starCount: 300,
      visualStarCount: 155000,
      coreMass: 310,
      dispersion: 0.26,
      tiltEuler: [-0.25, 0, 0.3],
    });
    engine.spawnGalaxy({
      name: 'M60',
      type: 'elliptical',
      morphology: 'E_giant',
      pos: [virgoCenter[0] + 34, virgoCenter[1] - 8, virgoCenter[2] - 22],
      vel: [-0.07, 0.03, 0.06],
      radius: 25,
      starCount: 240,
      visualStarCount: 132000,
      coreMass: 255,
      dispersion: 0.26,
      tiltEuler: [0.35, 0, -0.2],
    });
    engine.spawnGalaxy({
      name: 'M84',
      type: 'elliptical',
      morphology: 'E_giant',
      pos: [virgoCenter[0] - 18, virgoCenter[1] + 12, virgoCenter[2] - 16],
      vel: [0.09, -0.05, 0.07],
      radius: 19,
      starCount: 190,
      visualStarCount: 105000,
      coreMass: 195,
      dispersion: 0.25,
      tiltEuler: [0.12, 0, 0.4],
    });
    engine.spawnGalaxy({
      name: 'M86',
      type: 'spiral',
      morphology: 'S0_lenticular',
      pos: [virgoCenter[0] - 11, virgoCenter[1] + 18, virgoCenter[2] - 21],
      vel: [0.12, -0.09, 0.1],
      radius: 21,
      starCount: 190,
      visualStarCount: 102000,
      coreMass: 190,
      gasReserve: 40,
      dispersion: 0.25,
      tiltEuler: [-0.55, 0, 0.22],
    });
    engine.spawnGalaxy({
      name: 'M58',
      type: 'spiral',
      morphology: 'SB_barred',
      pos: [virgoCenter[0] + 22, virgoCenter[1] + 14, virgoCenter[2] + 16],
      vel: [-0.06, -0.04, -0.05],
      radius: 20,
      starCount: 210,
      visualStarCount: 92000,
      coreMass: 160,
      gasReserve: 175,
      dispersion: 0.23,
      tiltEuler: [0.42, 0, -0.35],
      spiralArms: 2,
    });
    engine.spawnGalaxy({
      name: 'M90',
      type: 'spiral',
      morphology: 'SA_grand',
      pos: [virgoCenter[0] + 14, virgoCenter[1] + 26, virgoCenter[2] - 28],
      vel: [-0.08, -0.09, 0.06],
      radius: 22,
      starCount: 210,
      visualStarCount: 96000,
      coreMass: 168,
      gasReserve: 150,
      dispersion: 0.23,
      tiltEuler: [-0.82, 0, 0.28],
      spiralArms: 2,
    });
    engine.spawnGalaxy({
      name: 'M100',
      type: 'spiral',
      morphology: 'SA_grand',
      pos: [virgoCenter[0] - 32, virgoCenter[1] + 34, virgoCenter[2] + 24],
      vel: [0.05, -0.06, -0.06],
      radius: 23,
      starCount: 230,
      visualStarCount: 108000,
      coreMass: 175,
      gasReserve: 240,
      dispersion: 0.22,
      tiltEuler: [0.28, 0, -0.15],
      spiralArms: 4,
    });

    // Materialized recognizable Solar System inside the Milky Way Orion arm
    const sol = engine.addStar({
      name: 'Sol (태양)',
      galaxyId: milkyWay.id,
      groupName: milkyWay.name,
      stellarComponent: 'disk',
      pos: [8.4, 0.12, 4.6],
      vel: [0.06, 0.01, -0.04],
      spectralClass: 'G',
      massOverride: 1.0,
      withPlanets: false,
    });
    sol.temperature = 5778;
    sol.radius = 0.0012;
    sol.baseRadius = 0.0012;
    sol.colorHex = temperatureToColorHex(5778);
    sol.rgbCache = hexToRgbUnit(sol.colorHex);

    engine.addPlanet(sol.id, 'rocky', {
      name: 'Mercury (수성)',
      semiMajorAxis: 0.0038,
      radius: 0.00005,
      angularSpeed: 0.28,
      color: '#94A3B8',
      hasRing: false,
      atmosphereGases: {},
    });
    engine.addPlanet(sol.id, 'desert', {
      name: 'Venus (금성)',
      semiMajorAxis: 0.0062,
      radius: 0.000086,
      angularSpeed: 0.18,
      color: '#E2C391',
      hasRing: false,
      atmosphereGases: { CO2: 28.0, N2: 1.0, SO2: 0.12 },
      axialTiltDeg: 177,
    });
    const earth = engine.addPlanet(sol.id, 'ocean', {
      name: 'Earth (지구)',
      semiMajorAxis: 0.0086,
      radius: 0.00009,
      angularSpeed: 0.13,
      color: '#3B82F6',
      hasRing: false,
      atmosphereGases: { N2: 0.78, O2: 0.21, H2O: 0.015, Ar: 0.009, CO2: 0.0004 },
      axialTiltDeg: 23.4,
      axialRotationPeriodHours: 24,
    });
    if (earth) {
      engine.addMoon(sol.id, earth.id, 'rocky', {
        name: 'Moon (달)',
        semiMajorAxis: 7.2,
        radius: 0.273,
        angularSpeed: 0.22,
        color: '#CBD5E1',
        atmosphereGases: {},
        tidallyLocked: true,
      });
    }
    engine.addPlanet(sol.id, 'desert', {
      name: 'Mars (화성)',
      semiMajorAxis: 0.0124,
      radius: 0.000055,
      angularSpeed: 0.09,
      color: '#C26D4A',
      hasRing: false,
      atmosphereGases: { CO2: 0.0057, N2: 0.0002, Ar: 0.0001 },
      axialTiltDeg: 25.2,
    });
    const jupiter = engine.addPlanet(sol.id, 'gas_giant', {
      name: 'Jupiter (목성)',
      semiMajorAxis: 0.024,
      radius: 0.00042,
      angularSpeed: 0.048,
      color: '#D8B48A',
      hasRing: true,
      ringPreset: 'jupiter',
      atmosphereGases: { H2: 88.0, He: 16.0, CH4: 0.9, NH3: 0.32, H2O: 0.18 },
    });
    if (jupiter) {
      engine.addMoon(sol.id, jupiter.id, 'ocean', {
        name: 'Europa',
        semiMajorAxis: 5.5,
        radius: 0.12,
        color: '#E2E8F0',
        atmosphereGases: {},
        tidallyLocked: true,
      });
      engine.addMoon(sol.id, jupiter.id, 'rocky', {
        name: 'Ganymede',
        semiMajorAxis: 8.4,
        radius: 0.16,
        color: '#94A3B8',
        atmosphereGases: {},
        tidallyLocked: true,
      });
    }
    const saturn = engine.addPlanet(sol.id, 'gas_giant', {
      name: 'Saturn (토성)',
      semiMajorAxis: 0.036,
      radius: 0.00036,
      angularSpeed: 0.035,
      color: '#E5CFA3',
      hasRing: true,
      ringPreset: 'saturn',
      axialTiltDeg: 26.7,
      atmosphereGases: { H2: 96.0, He: 18.0, CH4: 1.4, NH3: 0.35, H2O: 0.25 },
    });
    if (saturn) {
      engine.addMoon(sol.id, saturn.id, 'ice_giant', {
        name: 'Titan',
        semiMajorAxis: 8.2,
        radius: 0.18,
        color: '#D97706',
        atmosphereGases: { N2: 1.38, CH4: 0.07, C2H6: 0.004, HCN: 0.0015 },
        tidallyLocked: true,
      });
    }
    engine.addPlanet(sol.id, 'ice_giant', {
      name: 'Uranus (천왕성)',
      semiMajorAxis: 0.05,
      radius: 0.00022,
      angularSpeed: 0.024,
      color: '#7DD3FC',
      hasRing: true,
      ringPreset: 'uranus',
      axialTiltDeg: 97.8,
      atmosphereGases: { H2: 52.0, He: 11.0, CH4: 2.8, H2S: 0.12 },
    });
    engine.addPlanet(sol.id, 'ice_giant', {
      name: 'Neptune (해왕성)',
      semiMajorAxis: 0.064,
      radius: 0.00021,
      angularSpeed: 0.018,
      color: '#3B82F6',
      hasRing: true,
      ringPreset: 'neptune',
      axialTiltDeg: 28.3,
      atmosphereGases: { H2: 52.0, He: 11.0, CH4: 2.8, H2S: 0.12 },
    });

    // Outer Voronoi cosmic web backdrop
    seedVoronoiZeldovichCosmicWeb(engine, 2400, 320, 3, 245, activeSeed);
    redistributePresetStarsToIMF(engine);

    engine.cameraTarget = [58, 10, 56];
    engine.cameraDistance = 260;
    engine.rebuildIndices();
    engine.rebuildCosmicFilaments();
    engine.initTimelineBaseline();
    engine.prewarmTimeline(35, 2.5);
    engine.isPlaying = true;
    engine.direction = 1;
    return;
  }

  // cosmic_web_filaments: 3,150+ galaxies across Voronoi ridges & voids
  engine.spawnGalaxy({
    name: 'Laniakea-Central',
    type: 'elliptical',
    morphology: 'E_giant',
    pos: [0, 0, 0],
    vel: [0, 0, 0],
    radius: 30,
    starCount: 950,
    visualStarCount: 185000,
    coreMass: 260,
    tiltEuler: [0.15, 0, 0.1],
  });
  engine.spawnGalaxy({
    name: 'Laniakea-UCD-Satellite',
    type: 'dwarf',
    morphology: 'dSph_ultracompact',
    pos: [28, 12, -16],
    vel: [-0.6, 0.25, 1.15],
    radius: 2.1,
    starCount: 85,
    visualStarCount: 6200,
    coreMass: 14,
    tiltEuler: [0.4, 0, -0.25],
  });
  seedVoronoiZeldovichCosmicWeb(engine, 2800, 380, 3, 165, activeSeed);
  redistributePresetStarsToIMF(engine);

  engine.cameraTarget = [0, 0, 0];
  engine.cameraDistance = 1850;
  engine.rebuildIndices();
  engine.rebuildCosmicFilaments();
  engine.initTimelineBaseline();
  engine.prewarmTimeline(35, 2.5);
  engine.isPlaying = true;
  engine.direction = 1;
}
