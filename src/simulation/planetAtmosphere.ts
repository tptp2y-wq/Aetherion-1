import {
  EvolutionStage,
  PlanetAtmosphereTelemetry,
  PlanetGasSpec,
  PlanetOrbit,
  PlanetType,
} from '../types/universe';
import { getDefaultAxialTiltDeg, SCENE_UNITS_PER_AU } from './universeConstants';

export const PLANET_GAS_CATALOG: PlanetGasSpec[] = [
  // Primary 5 gases shown in basic quick-slider mode
  {
    id: 'N2',
    formula: 'N₂',
    nameKo: '질소',
    category: 'primary',
    isPrimary: true,
    molarMass: 28.01,
    greenhouseWeight: 0.04,
    scatterColor: [0.24, 0.56, 0.98],
    hazeColor: [0.76, 0.84, 0.96],
    hazeFactor: 0.05,
    cloudFactor: 0.06,
    descKo: '청명한 레일리 청색 산란을 만드는 기본 대기 완충 기체',
  },
  {
    id: 'O2',
    formula: 'O₂',
    nameKo: '산소',
    category: 'primary',
    isPrimary: true,
    molarMass: 32.0,
    greenhouseWeight: 0.05,
    scatterColor: [0.2, 0.58, 1.0],
    hazeColor: [0.7, 0.85, 1.0],
    hazeFactor: 0.04,
    cloudFactor: 0.05,
    descKo: '생명권 호흡 및 맑은 하늘 산란을 강화하는 산화성 기체',
  },
  {
    id: 'CO2',
    formula: 'CO₂',
    nameKo: '이산화탄소',
    category: 'primary',
    isPrimary: true,
    molarMass: 44.01,
    greenhouseWeight: 1.45,
    scatterColor: [0.82, 0.58, 0.34],
    hazeColor: [0.96, 0.66, 0.36],
    hazeFactor: 0.22,
    cloudFactor: 0.14,
    descKo: '강력한 온실 효과와 황토·호박색 산란을 유발하는 기체',
  },
  {
    id: 'CH4',
    formula: 'CH₄',
    nameKo: '메탄',
    category: 'primary',
    isPrimary: true,
    molarMass: 16.04,
    greenhouseWeight: 2.35,
    scatterColor: [0.16, 0.72, 0.84],
    hazeColor: [0.82, 0.56, 0.28],
    hazeFactor: 0.36,
    cloudFactor: 0.22,
    descKo: '적색광을 흡수해 청록색 하늘과 유기 연무를 형성',
  },
  {
    id: 'H2O',
    formula: 'H₂O',
    nameKo: '수증기',
    category: 'primary',
    isPrimary: true,
    molarMass: 18.02,
    greenhouseWeight: 2.1,
    scatterColor: [0.46, 0.7, 0.96],
    hazeColor: [0.92, 0.94, 0.98],
    hazeFactor: 0.16,
    cloudFactor: 0.95,
    descKo: '구름층·강수·습윤 온실 피드백의 핵심 응축성 기체',
  },

  // Extended 33 real atmospheric gases (38 total)
  {
    id: 'H2',
    formula: 'H₂',
    nameKo: '수소',
    category: 'greenhouse',
    molarMass: 2.02,
    greenhouseWeight: 0.65,
    scatterColor: [0.28, 0.54, 0.98],
    hazeColor: [0.68, 0.8, 0.98],
    hazeFactor: 0.08,
    cloudFactor: 0.1,
    descKo: '가스 행성 대기 주성분 · 고압 충돌 유도 적외선 흡수',
  },
  {
    id: 'He',
    formula: 'He',
    nameKo: '헬륨',
    category: 'noble',
    molarMass: 4.0,
    greenhouseWeight: 0.02,
    scatterColor: [0.45, 0.65, 0.95],
    hazeColor: [0.75, 0.82, 0.94],
    hazeFactor: 0.03,
    cloudFactor: 0.02,
    descKo: '원시 행성 및 가스 거인 상층에 분포하는 경량 비활성 기체',
  },
  {
    id: 'Ar',
    formula: 'Ar',
    nameKo: '아르곤',
    category: 'noble',
    molarMass: 39.95,
    greenhouseWeight: 0.02,
    scatterColor: [0.42, 0.56, 0.92],
    hazeColor: [0.74, 0.76, 0.9],
    hazeFactor: 0.04,
    cloudFactor: 0.02,
    descKo: '방사성 붕괴로 축적되는 무거운 비활성 기체',
  },
  {
    id: 'Ne',
    formula: 'Ne',
    nameKo: '네온',
    category: 'noble',
    molarMass: 20.18,
    greenhouseWeight: 0.01,
    scatterColor: [0.5, 0.6, 0.94],
    hazeColor: [0.85, 0.72, 0.68],
    hazeFactor: 0.03,
    cloudFactor: 0.01,
    descKo: '고에너지 전리 시 붉은빛을 띠는 희소 비활성 기체',
  },
  {
    id: 'Kr',
    formula: 'Kr',
    nameKo: '크립톤',
    category: 'noble',
    molarMass: 83.8,
    greenhouseWeight: 0.03,
    scatterColor: [0.46, 0.62, 0.88],
    hazeColor: [0.78, 0.84, 0.92],
    hazeFactor: 0.04,
    cloudFactor: 0.02,
    descKo: '초기 미행성 기원을 추적하는 중량 비활성 기체',
  },
  {
    id: 'Xe',
    formula: 'Xe',
    nameKo: '제논',
    category: 'noble',
    molarMass: 131.29,
    greenhouseWeight: 0.04,
    scatterColor: [0.4, 0.54, 0.96],
    hazeColor: [0.74, 0.8, 0.96],
    hazeFactor: 0.05,
    cloudFactor: 0.02,
    descKo: '대기 하층에 가라앉는 초고분자량 비활성 기체',
  },
  {
    id: 'NH3',
    formula: 'NH₃',
    nameKo: '암모니아',
    category: 'greenhouse',
    molarMass: 17.03,
    greenhouseWeight: 3.1,
    scatterColor: [0.88, 0.78, 0.56],
    hazeColor: [0.96, 0.86, 0.64],
    hazeFactor: 0.42,
    cloudFactor: 0.88,
    descKo: '목성형 백색·황토색 구름 띠와 강한 온실 효과를 유발',
  },
  {
    id: 'SO2',
    formula: 'SO₂',
    nameKo: '이산화황',
    category: 'sulfur_halogen',
    molarMass: 64.07,
    greenhouseWeight: 2.4,
    scatterColor: [0.88, 0.78, 0.36],
    hazeColor: [0.98, 0.82, 0.4],
    hazeFactor: 0.68,
    cloudFactor: 0.56,
    descKo: '활발한 화산 활동 행성의 노란 황사 연무와 산성 대기',
  },
  {
    id: 'H2S',
    formula: 'H₂S',
    nameKo: '황화수소',
    category: 'sulfur_halogen',
    molarMass: 34.08,
    greenhouseWeight: 1.55,
    scatterColor: [0.74, 0.72, 0.44],
    hazeColor: [0.88, 0.82, 0.48],
    hazeFactor: 0.44,
    cloudFactor: 0.52,
    descKo: '얼음 거인 하층 및 화산 행성에 분포하는 유황성 구름 기체',
  },
  {
    id: 'H2SO4',
    formula: 'H₂SO₄',
    nameKo: '황산 증기',
    category: 'sulfur_halogen',
    molarMass: 98.08,
    greenhouseWeight: 2.6,
    scatterColor: [0.94, 0.84, 0.54],
    hazeColor: [1.0, 0.88, 0.58],
    hazeFactor: 0.85,
    cloudFactor: 1.15,
    descKo: '금성형 불투명 크림색 고반사 구름층을 덮는 기체',
  },
  {
    id: 'CO',
    formula: 'CO',
    nameKo: '일산화탄소',
    category: 'greenhouse',
    molarMass: 28.01,
    greenhouseWeight: 0.68,
    scatterColor: [0.58, 0.66, 0.82],
    hazeColor: [0.84, 0.76, 0.66],
    hazeFactor: 0.16,
    cloudFactor: 0.08,
    descKo: '이산화탄소 광분해로 형성되는 환원성 미량 기체',
  },
  {
    id: 'O3',
    formula: 'O₃',
    nameKo: '오존',
    category: 'greenhouse',
    molarMass: 48.0,
    greenhouseWeight: 3.8,
    scatterColor: [0.16, 0.36, 0.96],
    hazeColor: [0.52, 0.42, 0.92],
    hazeFactor: 0.1,
    cloudFactor: 0.04,
    descKo: '자외선 차단 및 박명 시 코발트·보라빛 하늘을 형성',
  },
  {
    id: 'N2O',
    formula: 'N₂O',
    nameKo: '아산화질소',
    category: 'greenhouse',
    molarMass: 44.01,
    greenhouseWeight: 5.4,
    scatterColor: [0.46, 0.66, 0.94],
    hazeColor: [0.82, 0.78, 0.92],
    hazeFactor: 0.12,
    cloudFactor: 0.08,
    descKo: '강력한 적외선 포획 능력을 지닌 미량 온실 기체',
  },
  {
    id: 'NO',
    formula: 'NO',
    nameKo: '일산화질소',
    category: 'greenhouse',
    molarMass: 30.01,
    greenhouseWeight: 0.9,
    scatterColor: [0.56, 0.64, 0.86],
    hazeColor: [0.88, 0.74, 0.62],
    hazeFactor: 0.2,
    cloudFactor: 0.06,
    descKo: '번개·고온 충격파 대기에서 생성되는 질소 산화물',
  },
  {
    id: 'NO2',
    formula: 'NO₂',
    nameKo: '이산화질소',
    category: 'greenhouse',
    molarMass: 46.01,
    greenhouseWeight: 1.85,
    scatterColor: [0.86, 0.44, 0.2],
    hazeColor: [0.96, 0.48, 0.22],
    hazeFactor: 0.75,
    cloudFactor: 0.22,
    descKo: '짙은 적갈색·호박색 광화학 스모그 하늘을 형성',
  },
  {
    id: 'C2H6',
    formula: 'C₂H₆',
    nameKo: '에탄',
    category: 'hydrocarbon',
    molarMass: 30.07,
    greenhouseWeight: 2.75,
    scatterColor: [0.76, 0.62, 0.34],
    hazeColor: [0.92, 0.66, 0.3],
    hazeFactor: 0.62,
    cloudFactor: 0.44,
    descKo: '타이탄 호수 및 주황색 탄화수소 안개를 만드는 기체',
  },
  {
    id: 'C2H4',
    formula: 'C₂H₄',
    nameKo: '에틸렌',
    category: 'hydrocarbon',
    molarMass: 28.05,
    greenhouseWeight: 2.45,
    scatterColor: [0.72, 0.6, 0.38],
    hazeColor: [0.9, 0.68, 0.34],
    hazeFactor: 0.56,
    cloudFactor: 0.32,
    descKo: '성층권 유기 에어로졸 광화학 연무의 중간 생성물',
  },
  {
    id: 'C2H2',
    formula: 'C₂H₂',
    nameKo: '아세틸렌',
    category: 'hydrocarbon',
    molarMass: 26.04,
    greenhouseWeight: 2.2,
    scatterColor: [0.78, 0.56, 0.28],
    hazeColor: [0.94, 0.62, 0.24],
    hazeFactor: 0.82,
    cloudFactor: 0.38,
    descKo: '진한 검댕·황금빛 톨린 안개층을 만드는 탄화수소',
  },
  {
    id: 'HCN',
    formula: 'HCN',
    nameKo: '시안화수소',
    category: 'hydrocarbon',
    molarMass: 27.03,
    greenhouseWeight: 2.5,
    scatterColor: [0.84, 0.58, 0.24],
    hazeColor: [0.96, 0.64, 0.22],
    hazeFactor: 0.9,
    cloudFactor: 0.36,
    descKo: '질소-메탄 대기의 자외선 반응으로 생성되는 짙은 주황 연무',
  },
  {
    id: 'PH3',
    formula: 'PH₃',
    nameKo: '포스핀',
    category: 'sulfur_halogen',
    molarMass: 34.0,
    greenhouseWeight: 2.15,
    scatterColor: [0.78, 0.72, 0.42],
    hazeColor: [0.92, 0.76, 0.44],
    hazeFactor: 0.45,
    cloudFactor: 0.34,
    descKo: '가스 행성 깊은 대류층에서 상승하는 인화수소 기체',
  },
  {
    id: 'HCl',
    formula: 'HCl',
    nameKo: '염화수소',
    category: 'sulfur_halogen',
    molarMass: 36.46,
    greenhouseWeight: 1.4,
    scatterColor: [0.72, 0.78, 0.56],
    hazeColor: [0.88, 0.88, 0.62],
    hazeFactor: 0.38,
    cloudFactor: 0.28,
    descKo: '화산 분출로 생성되는 산성 할로겐 미량 기체',
  },
  {
    id: 'HF',
    formula: 'HF',
    nameKo: '불화수소',
    category: 'sulfur_halogen',
    molarMass: 20.01,
    greenhouseWeight: 1.65,
    scatterColor: [0.76, 0.78, 0.66],
    hazeColor: [0.9, 0.88, 0.7],
    hazeFactor: 0.3,
    cloudFactor: 0.2,
    descKo: '초기 마그마 바다 탈기에서 방출되는 부식성 기체',
  },
  {
    id: 'Cl2',
    formula: 'Cl₂',
    nameKo: '염소 기체',
    category: 'sulfur_halogen',
    molarMass: 70.91,
    greenhouseWeight: 0.95,
    scatterColor: [0.64, 0.84, 0.38],
    hazeColor: [0.78, 0.92, 0.48],
    hazeFactor: 0.48,
    cloudFactor: 0.26,
    descKo: '하늘을 선명한 황록색으로 물들이는 할로겐 기체',
  },
  {
    id: 'F2',
    formula: 'F₂',
    nameKo: '불소 기체',
    category: 'sulfur_halogen',
    molarMass: 38.0,
    greenhouseWeight: 0.85,
    scatterColor: [0.84, 0.82, 0.44],
    hazeColor: [0.94, 0.9, 0.54],
    hazeFactor: 0.32,
    cloudFactor: 0.14,
    descKo: '극도로 반응성이 큰 연황색 할로겐 기체',
  },
  {
    id: 'SF6',
    formula: 'SF₆',
    nameKo: '육불화황',
    category: 'greenhouse',
    molarMass: 146.06,
    greenhouseWeight: 9.8,
    scatterColor: [0.54, 0.68, 0.92],
    hazeColor: [0.82, 0.86, 0.96],
    hazeFactor: 0.14,
    cloudFactor: 0.1,
    descKo: '지구 CO₂보다 수천 배 강한 극초강력 온실 기체',
  },
  {
    id: 'CF4',
    formula: 'CF₄',
    nameKo: '사불화탄소',
    category: 'greenhouse',
    molarMass: 88.0,
    greenhouseWeight: 7.4,
    scatterColor: [0.5, 0.66, 0.94],
    hazeColor: [0.8, 0.84, 0.96],
    hazeFactor: 0.12,
    cloudFactor: 0.08,
    descKo: '수만 년간 분해되지 않고 열을 가두는 퍼플루오로카본',
  },
  {
    id: 'SiO',
    formula: 'SiO',
    nameKo: '일산화규소',
    category: 'hot_exotic',
    molarMass: 44.08,
    greenhouseWeight: 3.4,
    scatterColor: [0.96, 0.52, 0.24],
    hazeColor: [1.0, 0.44, 0.18],
    hazeFactor: 0.92,
    cloudFactor: 0.72,
    descKo: '용암 행성 표면의 규산염 암석이 기화해 만드는 암석 증기',
  },
  {
    id: 'SiO2',
    formula: 'SiO₂',
    nameKo: '규산염 증기',
    category: 'hot_exotic',
    molarMass: 60.08,
    greenhouseWeight: 3.6,
    scatterColor: [0.92, 0.56, 0.3],
    hazeColor: [0.98, 0.5, 0.24],
    hazeFactor: 0.86,
    cloudFactor: 0.78,
    descKo: '고온 지각 용융 시 구름과 유리 비를 내리는 증기',
  },
  {
    id: 'Na',
    formula: 'Na',
    nameKo: '나트륨 증기',
    category: 'hot_exotic',
    molarMass: 22.99,
    greenhouseWeight: 1.9,
    scatterColor: [0.98, 0.64, 0.18],
    hazeColor: [0.96, 0.46, 0.62],
    hazeFactor: 0.54,
    cloudFactor: 0.22,
    descKo: '뜨거운 외계행성의 D-선 황금·보라빛 산란 스펙트럼',
  },
  {
    id: 'K',
    formula: 'K',
    nameKo: '칼륨 증기',
    category: 'hot_exotic',
    molarMass: 39.1,
    greenhouseWeight: 1.8,
    scatterColor: [0.84, 0.34, 0.66],
    hazeColor: [0.96, 0.32, 0.52],
    hazeFactor: 0.52,
    cloudFactor: 0.2,
    descKo: '초고온 대기에서 심홍·자줏빛 산란을 만드는 알칼리 증기',
  },
  {
    id: 'TiO',
    formula: 'TiO',
    nameKo: '산화티타늄',
    category: 'hot_exotic',
    molarMass: 63.87,
    greenhouseWeight: 4.5,
    scatterColor: [0.76, 0.22, 0.28],
    hazeColor: [0.94, 0.28, 0.22],
    hazeFactor: 0.78,
    cloudFactor: 0.48,
    descKo: '초고온 행성 성층권 열역전과 짙은 적흑색 하늘을 유발',
  },
  {
    id: 'VO',
    formula: 'VO',
    nameKo: '산화바나듐',
    category: 'hot_exotic',
    molarMass: 66.94,
    greenhouseWeight: 4.2,
    scatterColor: [0.68, 0.24, 0.34],
    hazeColor: [0.88, 0.3, 0.32],
    hazeFactor: 0.74,
    cloudFactor: 0.44,
    descKo: '가시광을 강하게 흡수하는 금속 산화물 고온 대기 성분',
  },
  {
    id: 'Fe',
    formula: 'Fe',
    nameKo: '철 증기',
    category: 'hot_exotic',
    molarMass: 55.85,
    greenhouseWeight: 3.1,
    scatterColor: [0.88, 0.34, 0.16],
    hazeColor: [1.0, 0.38, 0.14],
    hazeFactor: 0.88,
    cloudFactor: 0.65,
    descKo: '극고온 행성 밤쪽에서 액체 철 비로 응결하는 기화 금속',
  },
  {
    id: 'MgO',
    formula: 'MgO',
    nameKo: '산화마그네슘',
    category: 'hot_exotic',
    molarMass: 40.3,
    greenhouseWeight: 2.8,
    scatterColor: [0.9, 0.66, 0.48],
    hazeColor: [0.98, 0.62, 0.38],
    hazeFactor: 0.7,
    cloudFactor: 0.58,
    descKo: '마그마 지각이 증발할 때 형성되는 고온 광물 운무',
  },
  {
    id: 'CS2',
    formula: 'CS₂',
    nameKo: '이황화탄소',
    category: 'sulfur_halogen',
    molarMass: 76.14,
    greenhouseWeight: 2.1,
    scatterColor: [0.82, 0.74, 0.4],
    hazeColor: [0.94, 0.78, 0.36],
    hazeFactor: 0.6,
    cloudFactor: 0.42,
    descKo: '황화수소와 탄화수소가 결합한 황금빛 연무 전구체',
  },
  {
    id: 'CH3OH',
    formula: 'CH₃OH',
    nameKo: '메탄올 증기',
    category: 'hydrocarbon',
    molarMass: 32.04,
    greenhouseWeight: 2.8,
    scatterColor: [0.42, 0.68, 0.86],
    hazeColor: [0.84, 0.76, 0.66],
    hazeFactor: 0.32,
    cloudFactor: 0.62,
    descKo: '얼음 행성 극저온 분출에서 나오는 휘발성 유기 구름',
  },
];

export const PLANET_GAS_BY_ID: Record<string, PlanetGasSpec> = Object.fromEntries(
  PLANET_GAS_CATALOG.map((g) => [g.id, g])
);

export const PRIMARY_PLANET_GASES = PLANET_GAS_CATALOG.filter((g) => g.isPrimary);

export interface AtmospherePresetSpec {
  id: string;
  label: string;
  gases: Record<string, number>;
}

export const ATMOSPHERE_PRESETS: AtmospherePresetSpec[] = [
  {
    id: 'earth',
    label: '지구형',
    gases: { N2: 0.78, O2: 0.21, H2O: 0.015, Ar: 0.009, CO2: 0.0004 },
  },
  {
    id: 'mars',
    label: '화성형',
    gases: { CO2: 0.0057, N2: 0.0002, Ar: 0.0001 },
  },
  {
    id: 'venus',
    label: '금성형',
    gases: { CO2: 88.5, N2: 3.2, SO2: 0.18, H2SO4: 0.12 },
  },
  {
    id: 'titan',
    label: '타이탄형',
    gases: { N2: 1.38, CH4: 0.07, C2H6: 0.004, HCN: 0.0015 },
  },
  {
    id: 'lava',
    label: '용암·규산',
    gases: { SiO: 0.22, CO2: 0.14, SO2: 0.08, Na: 0.06, Fe: 0.04 },
  },
  {
    id: 'hydrogen',
    label: '거대 가스',
    gases: { H2: 96.0, He: 18.0, CH4: 1.4, NH3: 0.35, H2O: 0.25 },
  },
  {
    id: 'vacuum',
    label: '진공 (0 bar)',
    gases: {},
  },
];

export function searchPlanetGases(query: string): PlanetGasSpec[] {
  const q = query.trim().toLowerCase();
  if (!q) return PLANET_GAS_CATALOG;
  return PLANET_GAS_CATALOG.filter(
    (g) =>
      g.id.toLowerCase().includes(q) ||
      g.formula.toLowerCase().includes(q) ||
      g.nameKo.toLowerCase().includes(q) ||
      g.descKo.toLowerCase().includes(q)
  );
}

export function getDefaultAtmosphereForPlanet(planetType: PlanetType = 'rocky'): Record<string, number> {
  switch (planetType) {
    case 'ocean':
      return { N2: 0.78, O2: 0.21, H2O: 0.015, CO2: 0.0005, Ar: 0.009 };
    case 'desert':
      return { CO2: 0.32, N2: 0.08, Ar: 0.004, SO2: 0.002 };
    case 'gas_giant':
      return { H2: 88.0, He: 16.0, CH4: 0.9, NH3: 0.32, H2O: 0.18 };
    case 'ice_giant':
      return { H2: 52.0, He: 11.0, CH4: 2.8, H2S: 0.12 };
    case 'rocky':
    default:
      return { N2: 0.08, CO2: 0.16, Ar: 0.005, SO2: 0.004 };
  }
}

export function getDefaultRotationPeriodHours(planetType: PlanetType = 'rocky'): number {
  switch (planetType) {
    case 'gas_giant':
      return 9.9;
    case 'ice_giant':
      return 16.5;
    case 'ocean':
      return 24.0;
    case 'desert':
      return 24.6;
    case 'rocky':
    default:
      return 32.0;
  }
}

const STEFAN_BOLTZMANN = 5.670374419e-8;
const WATER_TRIPLE_PRESSURE_BAR = 0.00611657;
const WATER_CRITICAL_PRESSURE_BAR = 220.64;

/**
 * Computes stellar bolometric luminosity in units of L☉ from stellar mass,
 * effective photosphere temperature, and evolutionary stage.
 */
export function computeStellarLuminositySun(hostStar?: {
  temperature?: number;
  mass?: number;
  stage?: EvolutionStage;
}): number {
  const stage = hostStar?.stage ?? 'main_sequence';
  const mass = Math.max(0.05, Math.min(2000, hostStar?.mass ?? 1.0));
  const temp = Math.max(0, Math.min(800000, hostStar?.temperature ?? 5780));

  if (stage === 'black_hole') {
    return 0.0012;
  }
  if (stage === 'neutron_star') {
    return Math.max(0.004, Math.min(2.5, 0.04 * Math.pow(Math.max(5000, temp) / 100000, 2.0)));
  }
  if (stage === 'white_dwarf') {
    return Math.max(0.0002, Math.min(18, 0.00012 * Math.pow(Math.max(2500, temp) / 5780, 4.0)));
  }
  if (stage === 'red_giant') {
    return Math.max(
      25,
      Math.min(120_000, 220 * Math.pow(Math.min(40, mass), 1.35) * Math.pow(Math.max(2200, temp) / 3400, 2.2))
    );
  }
  if (stage === 'supernova') {
    return 250_000;
  }

  // Main-sequence broken power-law mass-luminosity relation + manual T_eff adjustment
  let baseL: number;
  if (mass < 0.43) {
    baseL = 0.23 * Math.pow(mass, 2.3);
  } else if (mass <= 2.0) {
    baseL = Math.pow(mass, 4.0);
  } else if (mass <= 25.0) {
    baseL = 1.4 * Math.pow(mass, 3.5);
  } else {
    baseL = 2900 * mass;
  }

  const expectedMsTemp = 5780 * Math.pow(Math.min(50, mass), 0.54);
  const tempMod =
    temp > 0
      ? Math.max(0.12, Math.min(16, Math.pow(temp / Math.max(1500, expectedMsTemp), 1.8)))
      : 1.0;

  return Math.max(0.0002, Math.min(500_000, baseL * tempMod));
}

/**
 * Computes water boiling point (K) via Clausius-Clapeyron relation.
 * Returns null below triple point (0.00612 bar -> sublimates directly)
 * or at/above critical point (220.64 bar -> supercritical fluid).
 */
export function computeWaterBoilingPointK(pressureBar: number): {
  boilingK: number | null;
  isAboveTriplePoint: boolean;
  isSupercriticalWater: boolean;
} {
  if (pressureBar < WATER_TRIPLE_PRESSURE_BAR) {
    return { boilingK: null, isAboveTriplePoint: false, isSupercriticalWater: false };
  }
  if (pressureBar >= WATER_CRITICAL_PRESSURE_BAR) {
    return { boilingK: null, isAboveTriplePoint: true, isSupercriticalWater: true };
  }
  // R_v / dH_vap = 461.5 / 2.257e6 = 2.0447e-4 K^-1
  const invT = 1 / 373.15 - 0.00020447 * Math.log(pressureBar / 1.01325);
  const boilingK = Math.max(273.16, Math.min(647.096, 1 / invT));
  return { boilingK, isAboveTriplePoint: true, isSupercriticalWater: false };
}

/**
 * Suggests Keplerian scene angular speed scaled from solar ~0.045 at 1 AU (0.008 u).
 */
export function computeKeplerAngularSpeed(starMass: number, semiMajorAxis: number): number {
  const au = Math.max(0.08, semiMajorAxis / SCENE_UNITS_PER_AU);
  const raw = 0.045 * Math.sqrt(Math.max(0.05, starMass) / Math.pow(au, 3));
  return Math.max(0.0001, Math.min(32.0, Number(raw.toFixed(5))));
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes real-time planetary radiative equilibrium, multi-gas Eddington greenhouse +
 * Clausius-Clapeyron vapor feedback, pressure-dependent liquid/ice/magma phase fractions,
 * biome & vegetation distribution, and Rayleigh/Mie atmospheric scattering RGB.
 */
export function solvePlanetAtmosphere(
  planet: PlanetOrbit,
  hostStar?: { temperature?: number; mass?: number; stage?: EvolutionStage }
): PlanetAtmosphereTelemetry {
  const pType: PlanetType = planet.planetType ?? 'rocky';
  const gases = planet.atmosphereGases ?? getDefaultAtmosphereForPlanet(pType);

  let totalPressureBar = 0;
  let traceTauRaw = 0;
  let continuumTauRaw = 0;
  let nonCondensingPressure = 0;
  let cloudWeighted = 0;
  let hazeWeighted = 0;
  let sulfurCloudWeight = 0;
  let scatterR = 0;
  let scatterG = 0;
  let scatterB = 0;
  let horizonR = 0;
  let horizonG = 0;
  let horizonB = 0;

  for (const [gasId, rawP] of Object.entries(gases)) {
    const p = Math.max(0, Number.isFinite(rawP) ? rawP : 0);
    if (p <= 1e-6) continue;
    totalPressureBar += p;
    const spec = PLANET_GAS_BY_ID[gasId];
    if (!spec) continue;

    if (gasId !== 'H2O') {
      nonCondensingPressure += p;
    }
    if (gasId === 'SO2' || gasId === 'H2SO4' || gasId === 'NH3') {
      sulfurCloudWeight += p * spec.cloudFactor;
    }

    // 1. Saturated IR dipole bands (CO2, CH4, H2O, N2O, NH3...) saturating near ~0.00018 bar
    if (spec.greenhouseWeight >= 0.35) {
      traceTauRaw += 0.036 * spec.greenhouseWeight * Math.log1p(p / 0.00018);
    }
    // 2. Pressure-broadened continuum & Collision-Induced Absorption (Venus CO2, Gas Giant H2-He)
    continuumTauRaw += spec.greenhouseWeight * Math.pow(p, 1.04) * 0.72;

    // Spectral Rayleigh/Mie tint weights
    const optWeight = Math.pow(p, 0.72);
    scatterR += spec.scatterColor[0] * optWeight;
    scatterG += spec.scatterColor[1] * optWeight;
    scatterB += spec.scatterColor[2] * optWeight;

    horizonR += spec.hazeColor[0] * optWeight;
    horizonG += spec.hazeColor[1] * optWeight;
    horizonB += spec.hazeColor[2] * optWeight;

    cloudWeighted += Math.log1p(p * 6.5) * spec.cloudFactor;
    hazeWeighted += Math.log1p(p * 5.0) * spec.hazeFactor;
  }

  const totalOptWeight =
    Math.max(scatterR, scatterG, scatterB) > 1e-5
      ? scatterR * 0.25 + scatterG * 0.4 + scatterB * 0.35
      : 0;

  const skyScatterRgb: [number, number, number] =
    totalOptWeight > 1e-5
      ? [
          Math.min(1, (scatterR / Math.max(0.001, scatterR + scatterG + scatterB)) * 1.95),
          Math.min(1, (scatterG / Math.max(0.001, scatterR + scatterG + scatterB)) * 1.95),
          Math.min(1, (scatterB / Math.max(0.001, scatterR + scatterG + scatterB)) * 1.95),
        ]
      : [0.22, 0.52, 0.96];

  const skyHorizonRgb: [number, number, number] =
    totalOptWeight > 1e-5
      ? [
          Math.min(1, (horizonR / Math.max(0.001, horizonR + horizonG + horizonB)) * 2.15),
          Math.min(1, (horizonG / Math.max(0.001, horizonR + horizonG + horizonB)) * 2.15),
          Math.min(1, (horizonB / Math.max(0.001, horizonR + horizonG + horizonB)) * 2.15),
        ]
      : [0.85, 0.72, 0.58];

  // Host star bolometric luminosity & exact AU irradiance
  const starMass = Math.max(0.05, Math.min(2000, hostStar?.mass ?? 1.0));
  const stellarLuminositySun = computeStellarLuminositySun(hostStar);
  const orbitalDistanceAu = Math.max(0.05, planet.semiMajorAxis / SCENE_UNITS_PER_AU);
  const stellarFluxEarth = stellarLuminositySun / (orbitalDistanceAu * orbitalDistanceAu);
  const insolationWm2 = 1361 * stellarFluxEarth;
  const orbitalPeriodDays = 365.25 * Math.sqrt(Math.pow(orbitalDistanceAu, 3) / Math.max(0.05, starMass));

  const cloudDensityRaw = Math.min(
    1,
    cloudWeighted * 0.52 * Math.min(1, totalPressureBar * 3.5 + 0.015)
  );
  const hazeDensity = Math.min(
    1,
    hazeWeighted * 0.38 * Math.min(1, totalPressureBar * 4.0 + 0.01)
  );

  // Two-pass radiative equilibrium & ice-albedo / water-vapor positive feedback
  const surfaceClearAlbedo =
    pType === 'ocean'
      ? 0.12
      : pType === 'ice_giant'
      ? 0.34
      : pType === 'gas_giant'
      ? 0.34
      : pType === 'desert'
      ? 0.28
      : 0.14;

  const pressureBroadening = 1 + 0.22 * Math.log10(1 + totalPressureBar);
  const ciaBackground = 0.004 * Math.pow(nonCondensingPressure, 1.35);
  const sulfurAlbedoLift = Math.min(0.32, sulfurCloudWeight * 0.32);

  // Pass 1 baseline albedo & temperature estimate
  const initCloudAlbedo =
    cloudDensityRaw * (0.28 + sulfurAlbedoLift) + hazeDensity * 0.12;
  const initAlbedo = Math.min(0.78, Math.max(0.05, surfaceClearAlbedo * (1 - cloudDensityRaw * 0.55) + initCloudAlbedo));
  const internalFluxWm2 = pType === 'gas_giant' ? 7.5 : pType === 'ice_giant' ? 1.2 : 0;

  const pass1EqK = Math.max(
    18,
    Math.pow((insolationWm2 * (1 - initAlbedo)) / (4 * STEFAN_BOLTZMANN), 0.25)
  );

  const hasWaterReservoir =
    pType === 'ocean' ||
    (gases.H2O ?? 0) >= 0.003 ||
    (pType !== 'gas_giant' && pType !== 'ice_giant' && totalPressureBar >= 0.05 && (gases.H2O ?? 0) > 0.001);

  const phaseBoiling = computeWaterBoilingPointK(totalPressureBar);

  const isGiant = pType === 'gas_giant' || pType === 'ice_giant';

  // Moist Clausius-Clapeyron water-vapor feedback when oceans / humid H2O reservoir exist
  const vaporFeedbackRaw =
    hasWaterReservoir && phaseBoiling.isAboveTriplePoint && !isGiant
      ? smoothstepJS(232, 295, pass1EqK) * (pType === 'ocean' ? 0.38 : 0.24)
      : 0;

  // Solid-surface worlds accumulate full column greenhouse depth (Earth ~288K, Venus runaway CO2).
  // Giant planets lack a solid floor: reported temperature reflects the ~0.1-1 bar radiative cloud deck,
  // where greenhouse bands saturate logarithmically rather than exploding linearly with deep pressure.
  const tauEff = isGiant
    ? Math.min(
        2.6,
        (Math.log1p(traceTauRaw * 0.72) * 0.36 +
          Math.log1p(continuumTauRaw * 0.12) * 0.30 +
          Math.log1p(ciaBackground * 0.18) * 0.18) *
          Math.min(1.28, pressureBroadening)
      )
    : Math.min(
        220,
        (traceTauRaw + vaporFeedbackRaw) * pressureBroadening +
          continuumTauRaw * pressureBroadening +
          ciaBackground
      );

  // Ice coverage feedback refines Bond Albedo in pass 2
  const approxSurfK = Math.pow(
    (insolationWm2 * (1 - initAlbedo) * (1 + 0.75 * tauEff)) / (4 * STEFAN_BOLTZMANN) +
      internalFluxWm2 / STEFAN_BOLTZMANN,
    0.25
  );

  let iceCoverage = 0;
  if (approxSurfK < 292) {
    iceCoverage = clamp01((292 - approxSurfK) / 72);
  }
  if (pType === 'ice_giant') {
    iceCoverage = Math.max(iceCoverage, 0.38);
  }

  // Hot worlds boil away low clouds unless refractory clouds (H2SO4, SiO, TiO) remain
  const liquidCloudRetain =
    approxSurfK > 540
      ? Math.max(0.16, 1 - (approxSurfK - 540) / 800) +
        Math.min(0.85, (gases.H2SO4 ?? 0) * 1.5 + (gases.SiO ?? 0) + (gases.SiO2 ?? 0) + (gases.Fe ?? 0))
      : 1.0;
  const cloudDensity = clamp01(cloudDensityRaw * liquidCloudRetain);

  const iceReflectLift =
    pType === 'gas_giant' || pType === 'ice_giant' ? 0 : iceCoverage * 0.26 * (1 - cloudDensity * 0.65);
  const bondAlbedo = Math.max(
    0.05,
    Math.min(
      0.84,
      surfaceClearAlbedo * (1 - iceCoverage * 0.65) * (1 - cloudDensity * 0.55) +
        iceReflectLift +
        cloudDensity * (0.28 + sulfurAlbedoLift) +
        hazeDensity * 0.12
    )
  );

  // Final pass 2 Stefan-Boltzmann + Eddington grey greenhouse equilibrium
  const equilibriumTempK = Math.max(
    18,
    Math.pow((insolationWm2 * (1 - bondAlbedo)) / (4 * STEFAN_BOLTZMANN), 0.25)
  );
  const surfaceTempK = Math.max(
    equilibriumTempK,
    Math.pow(
      (insolationWm2 * (1 - bondAlbedo) * (1 + 0.75 * tauEff)) / (4 * STEFAN_BOLTZMANN) +
        internalFluxWm2 / STEFAN_BOLTZMANN,
      0.25
    )
  );
  const greenhouseDeltaK = Math.max(0, surfaceTempK - equilibriumTempK);

  // Re-evaluate final ice & pressure-dependent liquid ocean coverage
  iceCoverage = 0;
  if (surfaceTempK < 292) {
    iceCoverage = clamp01((292 - surfaceTempK) / 72);
  }
  if (pType === 'ice_giant') {
    iceCoverage = Math.max(iceCoverage, 0.38);
  }

  const freezingK = Math.max(266, 273.15 - Math.min(6, totalPressureBar * 0.08));
  let oceanCoverage = 0;
  const effectiveBoilLimitK = phaseBoiling.isSupercriticalWater
    ? 647.1
    : phaseBoiling.boilingK ?? 0;

  if (
    pType !== 'gas_giant' &&
    pType !== 'ice_giant' &&
    phaseBoiling.isAboveTriplePoint &&
    hasWaterReservoir &&
    surfaceTempK >= freezingK - 10 &&
    surfaceTempK <= effectiveBoilLimitK
  ) {
    const freezeFade = smoothstepJS(freezingK - 10, freezingK + 12, surfaceTempK);
    const boilFade = smoothstepJS(effectiveBoilLimitK, effectiveBoilLimitK - 28, surfaceTempK);
    const baseOcean =
      pType === 'ocean' ? 0.68 : Math.min(0.62, 0.16 + (gases.H2O ?? 0) * 1.8);
    oceanCoverage = baseOcean * freezeFade * boilFade;
  }

  let lavaIntensity = 0;
  const meltingCrustK = 880;
  if (pType !== 'gas_giant' && pType !== 'ice_giant' && surfaceTempK > meltingCrustK) {
    lavaIntensity = clamp01((surfaceTempK - meltingCrustK) / 520);
  }

  // Moisture, Vegetation & Biome Modeling
  const isTerrestrial = pType === 'rocky' || pType === 'ocean' || pType === 'desert';
  const moistureLevel = isTerrestrial
    ? clamp01(
        oceanCoverage * 1.15 +
          Math.min(0.35, (gases.H2O ?? 0) * 14) * (phaseBoiling.isAboveTriplePoint ? 1 : 0.15)
      )
    : 0;

  const tempBioScore =
    smoothstepJS(264, 281, surfaceTempK) * smoothstepJS(344, 322, surfaceTempK);
  const pressBioScore = smoothstepJS(0.08, 0.35, totalPressureBar) * smoothstepJS(45, 8, totalPressureBar);
  const co2O2Support = Math.max(
    0.15,
    Math.min(1.0, ((gases.CO2 ?? 0) > 0.00005 ? 0.55 : 0.15) + ((gases.O2 ?? 0) > 0.01 ? 0.45 : 0.2))
  );
  const toxicPenalty =
    1 - clamp01(((gases.H2SO4 ?? 0) * 4 + (gases.Cl2 ?? 0) * 5 + (gases.HF ?? 0) * 6) * 0.45);
  const vegetationCoverage = isTerrestrial
    ? clamp01(
        tempBioScore *
          pressBioScore *
          smoothstepJS(0.06, 0.45, moistureLevel) *
          co2O2Support *
          toxicPenalty *
          (1 - lavaIntensity) *
          (1 - iceCoverage * 0.72) *
          1.15
      )
    : 0;

  // Earth-Similarity & Habitability Score (0..100)
  let habitabilityScore = 0;
  if (isTerrestrial) {
    const tHab = Math.exp(-Math.pow((surfaceTempK - 288) / 28, 2));
    const pHab =
      totalPressureBar >= 0.05 && totalPressureBar <= 15
        ? Math.exp(-Math.pow(Math.log10(Math.max(0.02, totalPressureBar)), 2) / 1.1)
        : 0;
    const waterHab = oceanCoverage > 0.05 ? 0.6 + 0.4 * smoothstepJS(0.05, 0.55, oceanCoverage) : 0.08;
    const breathHab = clamp01(
      0.35 + ((gases.O2 ?? 0) >= 0.08 && (gases.O2 ?? 0) <= 0.45 ? 0.45 : 0) + ((gases.N2 ?? 0) >= 0.2 ? 0.2 : 0)
    );
    habitabilityScore = Math.round(clamp01(tHab * pHab * waterHab * breathHab * toxicPenalty) * 100);
  }

  let phaseLabel = '건조 암석 지대';
  let biomeLabel = '황무지 · 암석 크레이터';
  if (lavaIntensity > 0.22) {
    phaseLabel = '지각 용융 · 용암 바다';
    biomeLabel = '용암 대양 · 규산염 열곡';
  } else if (totalPressureBar < 0.002) {
    phaseLabel = surfaceTempK < 250 ? '진공 동결 세계' : '무대기 진공 세계';
    biomeLabel = surfaceTempK < 250 ? '진공 빙하 크레이터' : '노출 암반 · 레골리스';
  } else if (!phaseBoiling.isAboveTriplePoint && pType !== 'gas_giant' && pType !== 'ice_giant') {
    phaseLabel = '삼중점 미만 (승화 영역)';
    biomeLabel = surfaceTempK < 255 ? '극저압 드라이아이스 사막' : '초희박 대기 건조 지대';
  } else if (pType === 'gas_giant') {
    phaseLabel = surfaceTempK > 750 ? '열목성 대류 대기' : '다층 암모니아 구름 대기';
    biomeLabel = surfaceTempK > 750 ? '금속 증기 제트기류' : '암모니아·수증기 띠 구름';
  } else if (pType === 'ice_giant') {
    phaseLabel = '메탄 · 얼음 대류권';
    biomeLabel = '메탄 상층운 · 초이온 맨틀';
  } else if (phaseBoiling.isSupercriticalWater && surfaceTempK > 640 && (gases.H2O ?? 0) > 0.05) {
    phaseLabel = '초임계 증기 대기';
    biomeLabel = '고압 스팀 온실 환경';
  } else if (vegetationCoverage >= 0.42 && oceanCoverage >= 0.16) {
    phaseLabel = '생명권 · 액체 해양 안정';
    biomeLabel = surfaceTempK > 296 ? '열대 우림 · 군도 해양' : '온대 활엽수림 · 대륙 하천';
  } else if (vegetationCoverage >= 0.15) {
    phaseLabel = oceanCoverage >= 0.22 ? '해양 · 아한대 식생' : '스텝 초원 · 오아시스';
    biomeLabel = surfaceTempK < 279 ? '타이가 침엽수 · 툰드라' : '초원 · 사바나 유역';
  } else if (oceanCoverage >= 0.22) {
    phaseLabel = iceCoverage > 0.35 ? '해양 · 광역 빙하 공존' : '액체 해양 안정';
    biomeLabel = iceCoverage > 0.35 ? '극지 빙붕 · 한랭 해양' : '나암 대륙 · 원시 해양';
  } else if (iceCoverage >= 0.65) {
    phaseLabel = '전구 빙하기';
    biomeLabel = '전지구 빙상 · 동결 고원';
  } else if (surfaceTempK > (effectiveBoilLimitK || 373)) {
    phaseLabel = totalPressureBar > 10 ? '초고압 폭주 온실' : '물 비등점 초과 (증발)';
    biomeLabel = '작열 사막 · 열수 분출구';
  } else if (oceanCoverage > 0.02) {
    phaseLabel = '얕은 분지 · 오아시스';
    biomeLabel = '건조 분지 · 계절성 호수';
  }

  // Axial tilt & orbital seasonal cycle (aligned 1:1 with heroPlanetTiltPivot rotation.z = -tiltRad)
  const axialTiltDeg = Math.max(
    0,
    Math.min(180, planet.axialTiltDeg ?? getDefaultAxialTiltDeg(pType))
  );
  const tiltRad = (axialTiltDeg * Math.PI) / 180;
  const effObliquityDeg = Math.min(axialTiltDeg, 180 - axialTiltDeg);
  const orbitInc = planet.inclination ?? 0;
  const sx = -Math.cos(planet.angle);
  const sy = -Math.sin(planet.angle) * Math.sin(orbitInc);
  const sz = -Math.sin(planet.angle);
  const sLen = Math.max(1e-6, Math.hypot(sx, sy, sz));
  const subsolarSin = Math.max(
    -1,
    Math.min(1, (Math.sin(tiltRad) * sx + Math.cos(tiltRad) * sy) / sLen)
  );
  const subsolarLatitudeDeg = (Math.asin(subsolarSin) * 180) / Math.PI;
  // Orbital derivative of subsolar latitude tells whether the northern hemisphere is warming or cooling
  const subsolarVel = Math.sin(tiltRad) * Math.sin(planet.angle) - Math.cos(tiltRad) * Math.cos(planet.angle) * Math.sin(orbitInc);
  const maxSubSin = Math.max(0.001, Math.sin((effObliquityDeg * Math.PI) / 180));
  const seasonShiftNorth =
    effObliquityDeg < 0.8 ? 0 : Math.max(-1, Math.min(1, subsolarSin / maxSubSin));

  const formatSeason = (shift: number, warming: boolean): string => {
    if (effObliquityDeg < 2.0) return '계절 없음';
    if (shift >= 0.42) return effObliquityDeg > 60 ? '극한 여름' : '여름';
    if (shift <= -0.42) return effObliquityDeg > 60 ? '극한 겨울' : '겨울';
    return warming ? '봄' : '가을';
  };

  const seasonNorthKo = formatSeason(seasonShiftNorth, subsolarVel >= 0);
  const seasonSouthKo = formatSeason(-seasonShiftNorth, subsolarVel < 0);
  const seasonSummaryKo =
    effObliquityDeg < 2.0
      ? '연중 일정 (기울기 미미)'
      : `북반구 ${seasonNorthKo} · 남반구 ${seasonSouthKo}`;

  // Hemispheric seasonal temperature swing (modulated moderately on ocean-buffered worlds)
  const thermalInertiaFactor = pType === 'ocean' ? 0.68 : pType === 'gas_giant' || pType === 'ice_giant' ? 0.35 : 1.0;
  const maxSeasonalSwingK = Math.min(48, effObliquityDeg * 0.56 * thermalInertiaFactor);
  const seasonalTempDeltaK = Math.round(maxSeasonalSwingK * Math.abs(seasonShiftNorth) * 10) / 10;

  return {
    totalPressureBar,
    surfaceTempK,
    equilibriumTempK,
    greenhouseDeltaK,
    iceCoverage,
    oceanCoverage,
    lavaIntensity,
    cloudDensity,
    hazeDensity,
    skyScatterRgb,
    skyHorizonRgb,
    phaseLabel,
    stellarLuminositySun,
    orbitalDistanceAu,
    stellarFluxEarth,
    insolationWm2,
    orbitalPeriodDays,
    bondAlbedo,
    waterBoilingTempK: phaseBoiling.boilingK,
    isAboveTriplePoint: phaseBoiling.isAboveTriplePoint,
    isSupercriticalWater: phaseBoiling.isSupercriticalWater,
    vegetationCoverage,
    moistureLevel,
    habitabilityScore,
    biomeLabel,
    axialTiltDeg,
    subsolarLatitudeDeg,
    seasonNorthKo,
    seasonSouthKo,
    seasonSummaryKo,
    seasonalTempDeltaK,
    seasonShiftNorth,
  };
}

