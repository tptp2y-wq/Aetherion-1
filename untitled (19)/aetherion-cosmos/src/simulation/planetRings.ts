import { PlanetOrbit, PlanetRingPreset } from '../types/universe';

export type ResolvedRingPreset = Exclude<PlanetRingPreset, 'auto'>;

export interface PlanetRingSpec {
  id: ResolvedRingPreset;
  code: number; // shader profile index 0..4
  label: string;
  innerRadius: number;
  outerRadius: number;
  tiltXRad: number;
  tiltZRad: number;
  colorInner: string;
  colorOuter: string;
  opacity: number;
  scatterGain: number;
}

export const PLANET_RING_ORDER: PlanetRingPreset[] = [
  'auto',
  'saturn',
  'uranus',
  'neptune',
  'jupiter',
  'chariklo',
];

export const PLANET_RING_LABELS: Record<PlanetRingPreset, string> = {
  auto: '자동',
  saturn: '토성형',
  uranus: '천왕성형',
  neptune: '해왕성형',
  jupiter: '목성형',
  chariklo: '이중 협대',
};

export const PLANET_RING_SPECS: Record<ResolvedRingPreset, PlanetRingSpec> = {
  saturn: {
    id: 'saturn',
    code: 0,
    label: '토성형',
    innerRadius: 1.24,
    outerRadius: 2.38,
    tiltXRad: Math.PI * 0.42,
    tiltZRad: 0.14,
    colorInner: '#c8b392',
    colorOuter: '#efe6d5',
    opacity: 0.94,
    scatterGain: 0.65,
  },
  uranus: {
    id: 'uranus',
    code: 1,
    label: '천왕성형',
    innerRadius: 1.56,
    outerRadius: 2.18,
    tiltXRad: Math.PI * 0.08, // Steep sideways Uranian axial tilt
    tiltZRad: 0.06,
    colorInner: '#64748b',
    colorOuter: '#93c5fd',
    opacity: 0.82,
    scatterGain: 0.48,
  },
  neptune: {
    id: 'neptune',
    code: 2,
    label: '해왕성형',
    innerRadius: 1.62,
    outerRadius: 2.52,
    tiltXRad: Math.PI * 0.36,
    tiltZRad: 0.12,
    colorInner: '#475569',
    colorOuter: '#94a3b8',
    opacity: 0.72,
    scatterGain: 0.78,
  },
  jupiter: {
    id: 'jupiter',
    code: 3,
    label: '목성형',
    innerRadius: 1.38,
    outerRadius: 2.28,
    tiltXRad: Math.PI * 0.48,
    tiltZRad: 0.04,
    colorInner: '#785a46',
    colorOuter: '#b89474',
    opacity: 0.42,
    scatterGain: 0.92,
  },
  chariklo: {
    id: 'chariklo',
    code: 4,
    label: '이중 협대',
    innerRadius: 1.88,
    outerRadius: 2.22,
    tiltXRad: Math.PI * 0.38,
    tiltZRad: -0.22,
    colorInner: '#cbd5e1',
    colorOuter: '#f8fafc',
    opacity: 0.92,
    scatterGain: 0.56,
  },
};

export function resolveEffectiveRingPreset(planet: Pick<PlanetOrbit, 'planetType' | 'ringPreset'>): ResolvedRingPreset {
  const chosen = planet.ringPreset ?? 'auto';
  if (chosen !== 'auto') return chosen;
  if (planet.planetType === 'ice_giant') return 'uranus';
  if (planet.planetType === 'gas_giant') return 'saturn';
  return 'chariklo';
}

export function getPlanetRingSpec(planet: Pick<PlanetOrbit, 'planetType' | 'ringPreset'>): PlanetRingSpec {
  return PLANET_RING_SPECS[resolveEffectiveRingPreset(planet)];
}
