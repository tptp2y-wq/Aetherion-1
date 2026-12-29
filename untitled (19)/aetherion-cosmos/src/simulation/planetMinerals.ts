import { PlanetOrbit, PlanetType } from '../types/universe';

export interface SurfaceMineralSpec {
  id: string;
  nameKo: string;
  formula: string;
  rgb: [number, number, number];
  albedo: number;
  roughness: number;
  descKo: string;
}

export const SURFACE_MINERAL_CATALOG: SurfaceMineralSpec[] = [
  {
    id: 'basalt',
    nameKo: '현무암',
    formula: 'Mg·Fe 규산염',
    rgb: [0.24, 0.25, 0.27],
    albedo: 0.11,
    roughness: 0.84,
    descKo: '어두운 화산 지각·달의 바다 기반 암석',
  },
  {
    id: 'granite',
    nameKo: '화강암',
    formula: 'SiO₂·장석',
    rgb: [0.64, 0.61, 0.56],
    albedo: 0.26,
    roughness: 0.72,
    descKo: '밝은 대륙 지각을 구성하는 규장질 암석',
  },
  {
    id: 'silicate',
    nameKo: '규산염 암석',
    formula: 'SiO₂',
    rgb: [0.54, 0.5, 0.44],
    albedo: 0.22,
    roughness: 0.76,
    descKo: '일반 암석 행성 표토 및 사암층',
  },
  {
    id: 'iron_oxide',
    nameKo: '산화철',
    formula: 'Fe₂O₃',
    rgb: [0.76, 0.34, 0.2],
    albedo: 0.18,
    roughness: 0.82,
    descKo: '화성형 붉은 사막과 녹슨 적토층',
  },
  {
    id: 'sulfur',
    nameKo: '유황',
    formula: 'S',
    rgb: [0.9, 0.78, 0.22],
    albedo: 0.52,
    roughness: 0.66,
    descKo: '이오형 화산 퇴적물과 노란 황화 광물',
  },
  {
    id: 'water_ice',
    nameKo: '수빙',
    formula: 'H₂O(s)',
    rgb: [0.84, 0.9, 0.96],
    albedo: 0.68,
    roughness: 0.34,
    descKo: '유로파·엔셀라두스형 고반사 얼음 지각',
  },
  {
    id: 'carbon',
    nameKo: '탄소질 암석',
    formula: 'C / 흑연',
    rgb: [0.14, 0.14, 0.16],
    albedo: 0.06,
    roughness: 0.68,
    descKo: '탄소 행성의 극저알베도 흑요·흑연 지각',
  },
  {
    id: 'feldspar',
    nameKo: '장석',
    formula: 'AlSi₃O₈',
    rgb: [0.74, 0.69, 0.62],
    albedo: 0.36,
    roughness: 0.62,
    descKo: '고지대 밝은 백색·베이지색 사질 암석',
  },
  {
    id: 'olivine',
    nameKo: '감람석',
    formula: '(Mg,Fe)₂SiO₄',
    rgb: [0.42, 0.54, 0.28],
    albedo: 0.21,
    roughness: 0.58,
    descKo: '초고철질 맨틀 노출 지대의 올리브 녹색 광물',
  },
  {
    id: 'regolith',
    nameKo: '월면 표토',
    formula: '미분 규산염',
    rgb: [0.48, 0.48, 0.5],
    albedo: 0.13,
    roughness: 0.94,
    descKo: '풍화되지 않은 미세 충돌 분진 레골리스',
  },
];

export const SURFACE_MINERAL_BY_ID: Record<string, SurfaceMineralSpec> = Object.fromEntries(
  SURFACE_MINERAL_CATALOG.map((m) => [m.id, m])
);

export interface SurfaceMineralPreset {
  id: string;
  label: string;
  minerals: Record<string, number>;
}

export const SURFACE_MINERAL_PRESETS: SurfaceMineralPreset[] = [
  {
    id: 'earth_crust',
    label: '지구 대륙',
    minerals: { granite: 42, silicate: 28, basalt: 18, feldspar: 12 },
  },
  {
    id: 'mars_rust',
    label: '화성 적토',
    minerals: { iron_oxide: 52, basalt: 28, silicate: 20 },
  },
  {
    id: 'lunar_regolith',
    label: '달 표토',
    minerals: { regolith: 52, basalt: 30, feldspar: 18 },
  },
  {
    id: 'io_sulfur',
    label: '이오 유황',
    minerals: { sulfur: 62, basalt: 26, silicate: 12 },
  },
  {
    id: 'europa_ice',
    label: '유로파 얼음',
    minerals: { water_ice: 72, iron_oxide: 14, silicate: 14 },
  },
  {
    id: 'basalt_lava',
    label: '현무암 지대',
    minerals: { basalt: 68, olivine: 18, carbon: 14 },
  },
  {
    id: 'carbon_world',
    label: '탄소 행성',
    minerals: { carbon: 68, basalt: 22, silicate: 10 },
  },
  {
    id: 'olivine_mantle',
    label: '감람석 맨틀',
    minerals: { olivine: 58, basalt: 24, feldspar: 18 },
  },
];

export function getDefaultMineralsForPlanet(planetType?: PlanetType): Record<string, number> {
  switch (planetType) {
    case 'ocean':
      return { granite: 38, silicate: 32, basalt: 18, feldspar: 12 };
    case 'desert':
      return { iron_oxide: 46, silicate: 34, feldspar: 20 };
    case 'rocky':
    default:
      return { basalt: 38, silicate: 32, regolith: 18, iron_oxide: 12 };
  }
}

export interface PlanetMineralShare {
  id: string;
  nameKo: string;
  formula: string;
  weight: number;
  percent: number;
  hex: string;
}

export interface PlanetMineralTelemetry {
  isAutoColor: boolean;
  baseRgb: [number, number, number];
  baseHex: string;
  albedoHint: number;
  roughnessHint: number;
  dominantSummary: string;
  shares: PlanetMineralShare[];
}

function rgbToHex(rgb: [number, number, number]): string {
  const c = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

export function hexToUnitRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.55, 0.55, 0.55];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [0.55, 0.55, 0.55];
  }
  return [r, g, b];
}

export function solvePlanetMinerals(planet: PlanetOrbit): PlanetMineralTelemetry {
  const pType = planet.planetType ?? 'rocky';
  const raw = planet.surfaceMinerals ?? getDefaultMineralsForPlanet(pType);
  let total = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let albedo = 0;
  let roughness = 0;

  const active: Array<{ spec: SurfaceMineralSpec; w: number }> = [];
  for (const spec of SURFACE_MINERAL_CATALOG) {
    const w = Math.max(0, Number.isFinite(raw[spec.id]) ? raw[spec.id] : 0);
    if (w <= 0.001) continue;
    total += w;
    r += spec.rgb[0] * w;
    g += spec.rgb[1] * w;
    b += spec.rgb[2] * w;
    albedo += spec.albedo * w;
    roughness += spec.roughness * w;
    active.push({ spec, w });
  }

  if (total <= 0.001) {
    const fallback = getDefaultMineralsForPlanet(pType);
    for (const [id, w] of Object.entries(fallback)) {
      const spec = SURFACE_MINERAL_BY_ID[id];
      if (!spec || w <= 0) continue;
      total += w;
      r += spec.rgb[0] * w;
      g += spec.rgb[1] * w;
      b += spec.rgb[2] * w;
      albedo += spec.albedo * w;
      roughness += spec.roughness * w;
      active.push({ spec, w });
    }
  }

  const baseRgb: [number, number, number] =
    total > 0 ? [r / total, g / total, b / total] : [0.48, 0.48, 0.5];
  const baseHex = rgbToHex(baseRgb);

  active.sort((a, bItem) => bItem.w - a.w);
  const shares: PlanetMineralShare[] = active.map((entry) => ({
    id: entry.spec.id,
    nameKo: entry.spec.nameKo,
    formula: entry.spec.formula,
    weight: entry.w,
    percent: total > 0 ? Math.round((entry.w / total) * 100) : 0,
    hex: rgbToHex(entry.spec.rgb),
  }));

  const dominantSummary =
    shares.length > 0
      ? shares
          .slice(0, 2)
          .map((s) => `${s.nameKo} ${s.percent}%`)
          .join(' · ')
      : '기본 암석';

  const isAutoColor = planet.surfaceColorAuto === true;
  return {
    isAutoColor,
    baseRgb,
    baseHex,
    albedoHint: total > 0 ? albedo / total : 0.18,
    roughnessHint: total > 0 ? roughness / total : 0.78,
    dominantSummary,
    shares,
  };
}

export function resolvePlanetBaseColorHex(planet: PlanetOrbit): string {
  const pType = planet.planetType ?? 'rocky';
  if (pType === 'gas_giant' || pType === 'ice_giant') return planet.color;
  if (planet.surfaceColorAuto) {
    return solvePlanetMinerals(planet).baseHex;
  }
  return planet.color;
}
