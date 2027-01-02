import {
  CosmicScale,
  EvolutionStage,
  GalaxyMorphology,
  GraphicsConfig,
  GraphicsQualityPreset,
  PenToolType,
  PlanetType,
  SpectralClass,
  WavelengthBand,
} from '../types/universe';

export const MAX_TOTAL_STARS = 110000;
export const MAX_GPU_GALAXY_STARS = 4000000;
export const MAX_MOBILE_GPU_STARS = 600000;
export const MAX_GALAXY_TEXTURES = 4096; // 64x64 RGBA32F DataTexture
export const MAX_ACTIVE_NBODY_STARS = 450;
export const MAX_TRAIL_POINTS = 26;
export const MAX_TIMELINE_KEYFRAMES = 140;
export const KEYFRAME_REAL_INTERVAL_SEC = 0.25;

// Cosmic time calibration: 1x speed = 0.05 Myr/s (50 kyr/s), 10000x = 500 Myr/s (0.5 Gyr/s)
// 1 N-body dynamical time unit = 40 Myr (so galaxy rotation ~240 Myr, merger ~0.8-1.5 Gyr)
export const BASE_MYR_PER_SEC = 0.05;
export const MYR_PER_PHYSICS_UNIT = 40.0;
export const MIN_TIME_SPEED = 0.0001;
export const MAX_TIME_SPEED = 10000;

// Realistic compact stellar & planetary scale ratio (~9x tighter than prior 0.072 u/AU)
// 1.00 real AU maps to 0.008 scene units (Mercury ~0.0031, Earth 0.008, Mars 0.012, Jupiter 0.0416, Neptune 0.24, Kuiper ~0.40)
// Orbits stay isolated inside their host star's neighborhood while distant stars remain bright pinpoints.
export const MIN_CAMERA_DISTANCE = 0.00001;
export const MAX_CAMERA_DISTANCE = 5400;
export const SCENE_UNITS_PER_AU = 0.008;
export const EARTH_RADIUS_SCENE_UNITS = 0.00009;
export const PLANET_VISIBILITY_MAX_DIST = 0.56;
export const MIN_PLANET_SEMI_MAJOR = 0.00008; // 0.01 AU (ultra-short-period hot worlds)
export const MAX_PLANET_SEMI_MAJOR = 0.4; // 50.0 AU
export const MIN_PLANET_RADIUS = 0.000018; // ~0.20 R⊕
export const MAX_PLANET_RADIUS = 0.0022; // ~24.4 R⊕
export const MIN_ROTATION_PERIOD_HOURS = 1.5;
export const MAX_ROTATION_PERIOD_HOURS = 100_000;
export const MIN_PLANET_ANGULAR_SPEED = -32.0;
export const MAX_PLANET_ANGULAR_SPEED = 32.0;
export const DEFAULT_APPROACH_DISTANCE_SCALE = 1.04;
export const MIN_PLANET_TIME_SPEED = 1; // 1 sec / sec (real-time)
export const MAX_PLANET_TIME_SPEED = 157_680_000; // 5 yr / sec

export const SCALE_CAMERA_TARGETS: Record<CosmicScale, number> = {
  stellar: 0.095,
  galaxy: 86,
  cosmic_web: 1850,
};

export interface PlanetTypeSpec {
  id: PlanetType;
  label: string;
  defaultColor: string;
  defaultRadius: number;
  defaultRing: boolean;
  swatches: string[];
}

export const PLANET_TYPE_PRESETS: Record<PlanetType, PlanetTypeSpec> = {
  rocky: {
    id: 'rocky',
    label: '암석형',
    defaultColor: '#94A3B8',
    defaultRadius: 0.00009,
    defaultRing: false,
    swatches: ['#94A3B8', '#CBD5E1', '#A8A29E', '#78716C'],
  },
  ocean: {
    id: 'ocean',
    label: '해양형',
    defaultColor: '#38BDF8',
    defaultRadius: 0.00011,
    defaultRing: false,
    swatches: ['#38BDF8', '#2563EB', '#2DD4BF', '#34D399'],
  },
  desert: {
    id: 'desert',
    label: '사막형',
    defaultColor: '#FB923C',
    defaultRadius: 0.000085,
    defaultRing: false,
    swatches: ['#FB923C', '#EA580C', '#F59E0B', '#D97706'],
  },
  gas_giant: {
    id: 'gas_giant',
    label: '가스 거인',
    defaultColor: '#FBBF24',
    defaultRadius: 0.00068,
    defaultRing: true,
    swatches: ['#FBBF24', '#FDBA74', '#E2E8F0', '#F87171'],
  },
  ice_giant: {
    id: 'ice_giant',
    label: '얼음 거인',
    defaultColor: '#60A5FA',
    defaultRadius: 0.00036,
    defaultRing: true,
    swatches: ['#60A5FA', '#22D3EE', '#818CF8', '#A78BFA'],
  },
};

export const PLANET_TYPE_ORDER: PlanetType[] = [
  'rocky',
  'ocean',
  'desert',
  'gas_giant',
  'ice_giant',
];

export const DEFAULT_GRAPHICS_CONFIG: GraphicsConfig = {
  mobileMode: 'auto',
  qualityPreset: 'balanced',
  gravitationalLensing: true,
  lensingStrength: 1.15,
  bloomEnabled: true,
  bloomStrength: 1.12,
  dustLanesEnabled: true,
  diffractionSpikes: true,
  nebulaBackdrop: true,
  chromaticAberration: false,
  falseColorWavelength: true,
  showFilaments: false,
  exposure: 1.1,
  dynamicResolution: true,
};

export function getQualityDprCap(preset: GraphicsQualityPreset): number {
  if (preset === 'performance') return 1.0;
  if (preset === 'cinematic') return 2.0;
  return 1.25;
}

export function getDefaultAxialTiltDeg(planetType?: PlanetType): number {
  if (planetType === 'ocean') return 20.5;
  if (planetType === 'desert') return 25.2;
  if (planetType === 'gas_giant') return 12.0;
  if (planetType === 'ice_giant') return 28.3;
  return 23.4;
}

export function graphicsPresetPatch(preset: GraphicsQualityPreset): Partial<GraphicsConfig> {
  if (preset === 'performance') {
    return {
      qualityPreset: 'performance',
      gravitationalLensing: false,
      bloomEnabled: false,
      dustLanesEnabled: false,
      diffractionSpikes: false,
      nebulaBackdrop: true,
      chromaticAberration: false,
    };
  }
  if (preset === 'cinematic') {
    return {
      qualityPreset: 'cinematic',
      gravitationalLensing: true,
      lensingStrength: 1.35,
      bloomEnabled: true,
      bloomStrength: 1.35,
      dustLanesEnabled: true,
      diffractionSpikes: true,
      nebulaBackdrop: true,
      chromaticAberration: true,
    };
  }
  return {
    qualityPreset: 'balanced',
    gravitationalLensing: true,
    lensingStrength: 1.15,
    bloomEnabled: true,
    bloomStrength: 1.12,
    dustLanesEnabled: true,
    diffractionSpikes: true,
    nebulaBackdrop: true,
    chromaticAberration: false,
  };
}

export function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth < 768 ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1 && window.innerWidth < 1024)
  );
}

export function formatLargeStarCount(count: number): string {
  if (count >= 100_000_000) {
    return `${(count / 100_000_000).toFixed(1)}억`;
  }
  if (count >= 10_000) {
    return `${Math.round(count / 10_000).toLocaleString()}만`;
  }
  return count.toLocaleString();
}

export interface WavelengthSpec {
  id: WavelengthBand;
  bit: number;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  accentColor: string;
  desc: string;
}

export const WAVELENGTH_BANDS: WavelengthSpec[] = [
  {
    id: 'optical',
    bit: 1,
    label: '가시광선',
    shortLabel: '가시광',
    rangeLabel: '380–750 nm',
    accentColor: '#38BDF8',
    desc: '항성의 실제 흑체 복사 분광색(O~M형·갈색왜성)과 나선팔을 보여줍니다.',
  },
  {
    id: 'infrared',
    bit: 2,
    label: '적외선',
    shortLabel: '적외선',
    rangeLabel: '1–30 μm',
    accentColor: '#F59E0B',
    desc: '가시광에서 어둡던 갈색왜성·적색왜성과 성간 먼지 속 원시별이 밝게 빛납니다.',
  },
  {
    id: 'ultraviolet',
    bit: 4,
    label: '자외선',
    shortLabel: '자외선',
    rangeLabel: '100–320 nm',
    accentColor: '#A78BFA',
    desc: '고온 O·B·A형 청색 별, 백색왜성, 갓 탄생한 별 생성 영역을 강조합니다.',
  },
  {
    id: 'xray',
    bit: 8,
    label: 'X선',
    shortLabel: 'X선',
    rangeLabel: '0.1–10 nm',
    accentColor: '#60A5FA',
    desc: '블랙홀 주변, 중성자별, 초신성 잔해, 뜨거운 은하핵의 고에너지 방출을 포착합니다.',
  },
  {
    id: 'radio',
    bit: 16,
    label: '전파 · Hα',
    shortLabel: '전파',
    rangeLabel: '21 cm / Hα',
    accentColor: '#2DD4BF',
    desc: '중성 수소(HI) 가스 원반, 성간 구름, 거대구조 필라멘트를 시각화합니다.',
  },
  {
    id: 'gamma',
    bit: 32,
    label: '감마선',
    shortLabel: '감마선',
    rangeLabel: '< 0.01 nm',
    accentColor: '#E879F9',
    desc: '블랙홀 상대론적 제트, 펄서, 초신성 감마선 폭발 같은 극고에너지 천체만 포착합니다.',
  },
];

export const WAVELENGTH_BIT: Record<WavelengthBand, number> = {
  optical: 1,
  infrared: 2,
  ultraviolet: 4,
  xray: 8,
  radio: 16,
  gamma: 32,
};

export function computeWavelengthMask(bands: WavelengthBand[]): number {
  let mask = 0;
  for (const b of bands) {
    mask |= WAVELENGTH_BIT[b] ?? 0;
  }
  return mask === 0 ? 1 : mask;
}

export const SPECTRAL_ORDER: SpectralClass[] = [
  'O',
  'B',
  'A',
  'F',
  'G',
  'K',
  'M',
  'BD',
  'NS',
  'BH',
];

export interface SpectralPreset {
  spectralClass: SpectralClass;
  label: string;
  mass: number;
  radius: number;
  temperature: number;
  lifespan: number;
  colorHex: string;
}

export const SPECTRAL_PRESETS: Record<SpectralClass, SpectralPreset> = {
  O: {
    spectralClass: 'O',
    label: 'O형 청보라 초거성',
    mass: 28.0,
    radius: 0.0032,
    temperature: 41000,
    lifespan: 12,
    colorHex: '#7A54FF',
  },
  B: {
    spectralClass: 'B',
    label: 'B형 청색 주계열성',
    mass: 11.5,
    radius: 0.0024,
    temperature: 19500,
    lifespan: 45,
    colorHex: '#5B8DFF',
  },
  A: {
    spectralClass: 'A',
    label: 'A형 청백색 주계열성',
    mass: 2.3,
    radius: 0.0018,
    temperature: 9100,
    lifespan: 380,
    colorHex: '#B8D4FF',
  },
  F: {
    spectralClass: 'F',
    label: 'F형 황백색 주계열성',
    mass: 1.45,
    radius: 0.0014,
    temperature: 6700,
    lifespan: 2200,
    colorHex: '#FFF2CC',
  },
  G: {
    spectralClass: 'G',
    label: 'G형 태양형 항성',
    mass: 1.0,
    radius: 0.0011,
    temperature: 5780,
    lifespan: 10000,
    colorHex: '#FFD27A',
  },
  K: {
    spectralClass: 'K',
    label: 'K형 주황색 왜성',
    mass: 0.72,
    radius: 0.00085,
    temperature: 4350,
    lifespan: 35000,
    colorHex: '#FF8633',
  },
  M: {
    spectralClass: 'M',
    label: 'M형 적색 왜성',
    mass: 0.28,
    radius: 0.0006,
    temperature: 3050,
    lifespan: 120000,
    colorHex: '#EC2E1E',
  },
  BD: {
    spectralClass: 'BD',
    label: '갈색 왜성 (L/T형)',
    mass: 0.055,
    radius: 0.00048,
    temperature: 1450,
    lifespan: 999999,
    colorHex: '#8C1022',
  },
  NS: {
    spectralClass: 'NS',
    label: '중성자별 (펄서)',
    mass: 1.85,
    radius: 0.00045,
    temperature: 650000,
    lifespan: 999999,
    colorHex: '#67E8F9',
  },
  BH: {
    spectralClass: 'BH',
    label: '항성 질량 블랙홀',
    mass: 14.0,
    radius: 0.00055,
    temperature: 0,
    lifespan: 999999,
    colorHex: '#475569',
  },
};

export const STAGE_INDEX: Record<EvolutionStage, number> = {
  main_sequence: 0,
  red_giant: 1,
  supernova: 2,
  white_dwarf: 3,
  neutron_star: 4,
  black_hole: 5,
  supergiant: 6,
};

export const INDEX_TO_STAGE: EvolutionStage[] = [
  'main_sequence',
  'red_giant',
  'supernova',
  'white_dwarf',
  'neutron_star',
  'black_hole',
  'supergiant',
];

export const STAGE_LABELS: Record<EvolutionStage, string> = {
  main_sequence: '주계열성',
  red_giant: '적색거성',
  supergiant: '초거성',
  supernova: '초신성 폭발',
  white_dwarf: '백색왜성',
  neutron_star: '중성자별',
  black_hole: '블랙홀',
};

export const GALAXY_MORPHOLOGY_LABELS: Record<GalaxyMorphology, string> = {
  SA_grand: '정상 웅장 나선은하 (SA)',
  SA_flocculent: '양모형 다중 나선은하 (SAc)',
  SB_barred: '막대 나선은하 (SB)',
  S0_lenticular: '렌즈형 은하 (S0)',
  E_giant: '거대 타원은하 (E)',
  Irr_starburst: '불규칙 · 고리 은하 (Irr)',
  dIrr_dwarf: '왜소 불규칙 은하 (dIrr)',
  dSph_ultracompact: '초소형 왜소은하 (dSph/UCD)',
};

export const PEN_LABELS: Record<PenToolType, string> = {
  single_star: '단일 항성',
  binary_star: '쌍성계',
  planetary_system: '행성계',
  black_hole: '블랙홀',
  open_cluster: '산개성단',
  globular_cluster: '구상성단',
  spiral_galaxy: '나선은하',
  barred_galaxy: '막대은하',
  elliptical_galaxy: '타원은하',
  dwarf_galaxy: '왜소은하',
  ultracompact_dwarf: '초소형 왜소은하',
  galaxy_group: '은하군',
};

export function hexToRgbUnit(hex: string): [number, number, number] {
  if (hex.length === 7 && hex.charCodeAt(0) === 35) {
    const n = parseInt(hex.slice(1), 16);
    if (!Number.isNaN(n)) {
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
  }
  return [1, 0.92, 0.8];
}

export function temperatureToSpectralClass(kelvin: number): SpectralClass {
  if (kelvin >= 30000) return 'O';
  if (kelvin >= 10000) return 'B';
  if (kelvin >= 7500) return 'A';
  if (kelvin >= 6000) return 'F';
  if (kelvin >= 5200) return 'G';
  if (kelvin >= 3700) return 'K';
  if (kelvin >= 2300) return 'M';
  return 'BD';
}

// Extended chroma-rich Planckian ramp: deep crimson (700K) -> fiery orange -> gold -> white -> sapphire -> blue-violet (45000K)
const BLACKBODY_STOPS: Array<[number, number, number, number]> = [
  [700, 123, 10, 22],
  [1450, 184, 24, 26],
  [2300, 232, 42, 24],
  [3050, 255, 62, 28],
  [3750, 255, 108, 36],
  [4600, 255, 162, 62],
  [5750, 255, 214, 122],
  [6800, 250, 244, 226],
  [8500, 198, 224, 255],
  [12500, 134, 182, 255],
  [19500, 91, 141, 255],
  [29000, 92, 88, 255],
  [38000, 123, 77, 255],
  [45000, 146, 78, 255],
];

export function temperatureToRgbBytes(kelvin: number): [number, number, number] {
  const t = Math.max(700, Math.min(45000, kelvin));
  for (let i = 0; i < BLACKBODY_STOPS.length - 1; i += 1) {
    const a = BLACKBODY_STOPS[i];
    const b = BLACKBODY_STOPS[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const u = (t - a[0]) / (b[0] - a[0]);
      // Smooth hermite interpolation for zero banding
      const s = u * u * (3 - 2 * u);
      return [
        Math.round(a[1] + (b[1] - a[1]) * s),
        Math.round(a[2] + (b[2] - a[2]) * s),
        Math.round(a[3] + (b[3] - a[3]) * s),
      ];
    }
  }
  const last = BLACKBODY_STOPS[BLACKBODY_STOPS.length - 1];
  return [last[1], last[2], last[3]];
}

export function temperatureToColorHex(kelvin: number): string {
  const [r, g, b] = temperatureToRgbBytes(kelvin);
  const hex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function inferScaleFromDistance(distance: number): CosmicScale {
  if (distance < 2.2) return 'stellar';
  if (distance < 340) return 'galaxy';
  return 'cosmic_web';
}

export function formatCosmicDistance(distance: number): string {
  if (distance < 0.85) {
    const au = Math.max(0.05, distance / SCENE_UNITS_PER_AU);
    return `${au < 1 ? au.toFixed(2) : au < 10 ? au.toFixed(1) : Math.round(au)} AU`;
  }
  if (distance < 12) {
    const parsecs = Math.max(0.01, (distance - 0.7) * 0.45);
    return `${parsecs.toFixed(2)} pc`;
  }
  if (distance < 340) {
    const kpc = (distance - 8) * 0.55;
    return `${kpc.toFixed(1)} kpc`;
  }
  const mpc = (distance - 180) * 0.62;
  return `${mpc.toFixed(0)} Mpc`;
}

export function formatCosmicTimeSpan(myr: number): string {
  const abs = Math.abs(myr);
  if (abs < 1e-6) return '0 yr';
  if (abs < 0.001) {
    const yr = myr * 1_000_000;
    return `${Math.abs(yr) < 10 ? yr.toFixed(1) : Math.round(yr).toLocaleString()} yr`;
  }
  if (abs < 1) {
    const kyr = myr * 1000;
    return `${kyr < 100 ? kyr.toFixed(1) : Math.round(kyr).toLocaleString()} kyr`;
  }
  if (abs < 1000) {
    return `${myr < 100 ? myr.toFixed(2) : myr.toFixed(1)} Myr`;
  }
  return `${(myr / 1000).toFixed(3)} Gyr`;
}

export function formatSpeedMultiplier(speed: number): string {
  if (speed < 0.00095) return `${speed.toFixed(4)}x`;
  if (speed < 0.0095) return `${speed.toFixed(3)}x`;
  if (speed < 0.095) return `${speed.toFixed(2)}x`;
  if (speed < 9.95) return `${Number(speed.toFixed(2))}x`;
  if (speed < 99.5) return `${Number(speed.toFixed(1))}x`;
  return `${Math.round(speed).toLocaleString()}x`;
}

export function formatPlanetTimeSpeed(secPerSec: number): string {
  const s = Math.max(1, secPerSec);
  if (s < 59.5) return `${Math.round(s)}초/s`;
  if (s < 3599) return `${(s / 60).toFixed(s < 600 ? 1 : 0).replace(/\.0$/, '')}분/s`;
  if (s < 86399) return `${(s / 3600).toFixed(s < 36000 ? 1 : 0).replace(/\.0$/, '')}시간/s`;
  if (s < 2591999) return `${(s / 86400).toFixed(s < 864000 ? 1 : 0).replace(/\.0$/, '')}일/s`;
  if (s < 31535999) return `${(s / 2592000).toFixed(1).replace(/\.0$/, '')}달/s`;
  return `${(s / 31536000).toFixed(2).replace(/\.?0+$/, '')}년/s`;
}

/**
 * Real NASA/Kepler/Gaia exoplanet occurrence probability (fraction of stars hosting >= 1 planet).
 * Low-mass M/K/G dwarfs dominate small rocky/sub-Neptune occurrence; massive O/B/A stars are
 * rare hosts favoring distant gas giants; BH hosts zero primordial bound planets.
 */
export function getPlanetOccurrenceProbability(spectralClass: SpectralClass): number {
  switch (spectralClass) {
    case 'M':
      return 0.88;
    case 'K':
      return 0.82;
    case 'G':
      return 0.72;
    case 'F':
      return 0.54;
    case 'A':
      return 0.32;
    case 'B':
      return 0.12;
    case 'O':
      return 0.02;
    case 'BD':
      return 0.28;
    case 'NS':
      return 0.005;
    case 'BH':
    default:
      return 0.0;
  }
}

export function pickKeplerPlanetType(
  spectralClass: SpectralClass,
  roll: number,
  orbitIndex: number
): PlanetType {
  const r = Math.max(0, Math.min(0.999999, roll));
  const isOuter = orbitIndex >= 2;
  if (spectralClass === 'O' || spectralClass === 'B' || spectralClass === 'A') {
    if (r < 0.62) return 'gas_giant';
    if (r < 0.88) return 'ice_giant';
    return 'desert';
  }
  if (spectralClass === 'F') {
    if (isOuter) {
      if (r < 0.45) return 'gas_giant';
      if (r < 0.78) return 'ice_giant';
      return 'rocky';
    }
    if (r < 0.36) return 'rocky';
    if (r < 0.56) return 'desert';
    if (r < 0.72) return 'ocean';
    return 'gas_giant';
  }
  if (spectralClass === 'G' || spectralClass === 'K') {
    if (isOuter) {
      if (r < 0.38) return 'gas_giant';
      if (r < 0.74) return 'ice_giant';
      return 'rocky';
    }
    if (r < 0.34) return 'rocky';
    if (r < 0.58) return 'ocean';
    if (r < 0.78) return 'desert';
    if (r < 0.90) return 'ice_giant';
    return 'gas_giant';
  }
  if (spectralClass === 'BD' || spectralClass === 'NS') {
    if (r < 0.52) return 'rocky';
    if (r < 0.84) return 'ice_giant';
    return 'desert';
  }
  // M dwarfs: rocky, ocean/sub-Neptune, desert dominate
  if (isOuter) {
    if (r < 0.44) return 'ice_giant';
    if (r < 0.72) return 'rocky';
    if (r < 0.88) return 'ocean';
    return 'gas_giant';
  }
  if (r < 0.42) return 'rocky';
  if (r < 0.68) return 'desert';
  if (r < 0.88) return 'ocean';
  return 'ice_giant';
}

export function pickRandomSpectralClass(
  bias: 'young' | 'old' | 'balanced' = 'balanced',
  uRoll?: number
): SpectralClass {
  const r = uRoll !== undefined ? Math.max(0, Math.min(0.999999, uRoll)) : Math.random();
  // Strict Kroupa/Chabrier IMF ordering: O <<< B < A < F < G < K < M (B/O >= 25 even in young populations)
  if (bias === 'young') {
    if (r < 0.00025) return 'O'; // 0.025%
    if (r < 0.00675) return 'B'; // 0.65% (26x O)
    if (r < 0.03075) return 'A'; // 2.4%
    if (r < 0.07875) return 'F'; // 4.8%
    if (r < 0.17075) return 'G'; // 9.2%
    if (r < 0.33575) return 'K'; // 16.5%
    if (r < 0.91) return 'M'; // 57.425%
    return 'BD'; // 9.0%
  }
  if (bias === 'old') {
    // O/B virtually extinct in ancient quenched populations; strictly A < F < G < K < M
    if (r < 0.004) return 'A'; // 0.4%
    if (r < 0.022) return 'F'; // 1.8%
    if (r < 0.09) return 'G'; // 6.8%
    if (r < 0.25) return 'K'; // 16.0%
    if (r < 0.88) return 'M'; // 63.0%
    return 'BD'; // 12.0%
  }
  if (r < 0.00015) return 'O'; // 0.015%
  if (r < 0.00465) return 'B'; // 0.45% (30x O)
  if (r < 0.02265) return 'A'; // 1.8%
  if (r < 0.06465) return 'F'; // 4.2%
  if (r < 0.14965) return 'G'; // 8.5%
  if (r < 0.31465) return 'K'; // 16.5%
  if (r < 0.9) return 'M'; // 58.535%
  return 'BD'; // 10.0%
}

export function getDefaultGalaxyFormationAgeGyr(
  morph: GalaxyMorphology,
  seed = 1
): number {
  const jitter = ((Math.abs(Math.sin(seed * 0.00173)) * 1000) % 1) - 0.5;
  switch (morph) {
    case 'E_giant':
      return Number(Math.max(9.2, Math.min(13.2, 11.4 + jitter * 2.8)).toFixed(1));
    case 'S0_lenticular':
      return Number(Math.max(8.2, Math.min(12.2, 10.2 + jitter * 2.4)).toFixed(1));
    case 'dSph_ultracompact':
      return Number(Math.max(9.8, Math.min(13.4, 11.8 + jitter * 2.2)).toFixed(1));
    case 'SA_grand':
      return Number(Math.max(4.5, Math.min(8.8, 6.4 + jitter * 2.6)).toFixed(1));
    case 'SB_barred':
      return Number(Math.max(4.2, Math.min(8.5, 6.0 + jitter * 2.4)).toFixed(1));
    case 'SA_flocculent':
      return Number(Math.max(2.6, Math.min(6.4, 4.3 + jitter * 2.2)).toFixed(1));
    case 'Irr_starburst':
      return Number(Math.max(0.4, Math.min(2.8, 1.4 + jitter * 1.4)).toFixed(1));
    case 'dIrr_dwarf':
    default:
      return Number(Math.max(1.2, Math.min(4.8, 2.8 + jitter * 2.0)).toFixed(1));
  }
}

export function describeGalaxyEpoch(ageGyr: number): {
  label: string;
  colorHex: string;
  popSummary: string;
} {
  if (ageGyr >= 9.5) {
    return {
      label: '초기 우주 · 고령 적색',
      colorHex: '#E06B3E',
      popSummary: '적색·주황 항성종족 II 우세',
    };
  }
  if (ageGyr >= 6.8) {
    return {
      label: '성숙기 · 황백 혼합',
      colorHex: '#F0B663',
      popSummary: '황색 팽대부 · 중간 원반 혼합',
    };
  }
  if (ageGyr >= 3.5) {
    return {
      label: '중기 활동 · 청백 나선',
      colorHex: '#89B8FF',
      popSummary: '젊은 청색 별과 노년 팽대부 공존',
    };
  }
  return {
    label: '최근 형성 · 청보라 폭발',
    colorHex: '#8F6CFF',
    popSummary: '고온 O·B형 청보라 별 생성 활발',
  };
}

export function sampleTemperatureInClass(cls: SpectralClass, u: number): number {
  const t = Math.max(0, Math.min(1, u));
  switch (cls) {
    case 'O':
      return Math.round(30000 + t * 15000);
    case 'B':
      return Math.round(10500 + t * 18500);
    case 'A':
      return Math.round(7500 + t * 2500);
    case 'F':
      return Math.round(6000 + t * 1450);
    case 'G':
      return Math.round(5200 + t * 750);
    case 'K':
      return Math.round(3700 + t * 1450);
    case 'M':
      return Math.round(2300 + t * 1350);
    case 'BD':
      return Math.round(800 + t * 1400);
    default:
      return SPECTRAL_PRESETS[cls].temperature;
  }
}

export const STAR_PREFIXES = [
  'Vega', 'Altair', 'Rigel', 'Sirius', 'Betelgeuse', 'Arcturus', 'Capella',
  'Aldebaran', 'Antares', 'Deneb', 'Procyon', 'Spica', 'Fomalhaut', 'Polaris',
  'Cygnus', 'Lyra', 'Kepler', 'Helios', 'Solis', 'Aether',
];

export const OPEN_CLUSTER_NAMES = [
  'Pleiades', 'Hyades', 'Praesepe', 'Persei', 'Carina-OC', 'Rosette-OC', 'Orion-Trapezium',
];

export const GLOBULAR_CLUSTER_NAMES = [
  'Omega-Cen', 'M13-Hercules', 'Tucanae-47', 'M15-Pegasus', 'M22-Sagittarius', 'Palomar-GC',
];

export const GALAXY_CATALOG_NAMES = [
  'Andromeda', 'Whirlpool', 'Triangulum', 'Sombrero', 'Centaurus', 'Pinwheel',
  'Cartwheel', 'Sculptor', 'Fornax', 'Perseus', 'Coma', 'Virgo', 'Bode', 'Cigar',
  'Sunflower', 'Tadpole', 'Hoag', 'Markarian', 'Abell', 'Laniakea',
];
