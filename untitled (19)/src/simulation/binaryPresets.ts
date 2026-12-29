import {
  BinaryArchetypeId,
  BinaryConfig,
  BinarySeparationTier,
  EvolutionStage,
  SpectralClass,
} from '../types/universe';

export interface BinaryArchetypePreset {
  id: Exclude<BinaryArchetypeId, 'custom'>;
  label: string;
  primaryClass: SpectralClass;
  primaryStage: EvolutionStage;
  companionClass: SpectralClass;
  companionStage: EvolutionStage;
  separationTier: BinarySeparationTier;
  separation: number;
  eccentricity: number;
}

export const BINARY_SEPARATION_VALUES: Record<BinarySeparationTier, number> = {
  close: 0.0085,
  normal: 0.018,
  wide: 0.042,
};

export const BINARY_SEPARATION_LABELS: Record<BinarySeparationTier, string> = {
  close: '근접',
  normal: '보통',
  wide: '광역',
};

export const BINARY_ARCHETYPES: BinaryArchetypePreset[] = [
  {
    id: 'main_sequence_pair',
    label: '주계열 쌍성',
    primaryClass: 'G',
    primaryStage: 'main_sequence',
    companionClass: 'K',
    companionStage: 'main_sequence',
    separationTier: 'normal',
    separation: BINARY_SEPARATION_VALUES.normal,
    eccentricity: 0.08,
  },
  {
    id: 'eclipsing_close',
    label: '근접 식쌍성',
    primaryClass: 'B',
    primaryStage: 'main_sequence',
    companionClass: 'A',
    companionStage: 'main_sequence',
    separationTier: 'close',
    separation: BINARY_SEPARATION_VALUES.close,
    eccentricity: 0.02,
  },
  {
    id: 'giant_white_dwarf',
    label: '거성+백색왜성',
    primaryClass: 'K',
    primaryStage: 'red_giant',
    companionClass: 'A',
    companionStage: 'white_dwarf',
    separationTier: 'normal',
    separation: 0.022,
    eccentricity: 0.14,
  },
  {
    id: 'xray_binary',
    label: 'X선 쌍성(BH/NS)',
    primaryClass: 'O',
    primaryStage: 'supergiant',
    companionClass: 'BH',
    companionStage: 'black_hole',
    separationTier: 'close',
    separation: 0.014,
    eccentricity: 0.1,
  },
  {
    id: 'brown_dwarf_pair',
    label: '갈색왜성 쌍성',
    primaryClass: 'BD',
    primaryStage: 'main_sequence',
    companionClass: 'BD',
    companionStage: 'main_sequence',
    separationTier: 'close',
    separation: 0.0085,
    eccentricity: 0.12,
  },
  {
    id: 'wide_binary',
    label: '광역 쌍성',
    primaryClass: 'F',
    primaryStage: 'main_sequence',
    companionClass: 'M',
    companionStage: 'main_sequence',
    separationTier: 'wide',
    separation: BINARY_SEPARATION_VALUES.wide,
    eccentricity: 0.28,
  },
];

export const DEFAULT_BINARY_CONFIG: BinaryConfig = {
  archetype: 'main_sequence_pair',
  primaryClass: 'G',
  primaryStage: 'main_sequence',
  companionClass: 'K',
  companionStage: 'main_sequence',
  separationTier: 'normal',
  separation: BINARY_SEPARATION_VALUES.normal,
  eccentricity: 0.08,
};

export const BINARY_STAGE_OPTIONS: EvolutionStage[] = [
  'main_sequence',
  'red_giant',
  'supergiant',
  'white_dwarf',
  'neutron_star',
  'black_hole',
];

export function applyBinaryArchetype(
  id: Exclude<BinaryArchetypeId, 'custom'>
): BinaryConfig {
  const found = BINARY_ARCHETYPES.find((a) => a.id === id) ?? BINARY_ARCHETYPES[0];
  return {
    archetype: found.id,
    primaryClass: found.primaryClass,
    primaryStage: found.primaryStage,
    companionClass: found.companionClass,
    companionStage: found.companionStage,
    separationTier: found.separationTier,
    separation: found.separation,
    eccentricity: found.eccentricity,
  };
}
