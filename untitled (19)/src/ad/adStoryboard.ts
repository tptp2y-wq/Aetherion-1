import { WavelengthBand } from '../types/universe';

export type AdVariantId = 'short_20' | 'standard_42' | 'deep_80';
export type AdAspectRatio = '16:9' | '9:16';

export type AdCameraMode =
  | 'cosmic_web'
  | 'expansion_timeline'
  | 'galaxy_merger'
  | 'gravitational_lensing'
  | 'dark_matter'
  | 'multi_wavelength'
  | 'binary_system'
  | 'planet_system'
  | 'planet_atmosphere'
  | 'planet_orbit'
  | 'planet_surface';

export interface AdSceneSpec {
  id: string;
  cameraMode: AdCameraMode;
  chapterLabel: string;
  titleKo: string;
  subtitleKo: string;
  detailKo?: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  showDarkMatter: boolean;
  gravitationalLensing: boolean;
  falseColorWavelength: boolean;
  bloomEnabled: boolean;
  expansionEnabled: boolean;
  defaultWavelengths: WavelengthBand[];
  /** Soft dip-to-space veil at the start of this scene when view mode/scale jumps */
  dipInSec?: number;
  /** Soft dip-to-space veil at the end of this scene when view mode/scale jumps */
  dipOutSec?: number;
}

export interface AdVariantSpec {
  id: AdVariantId;
  shortLabelKo: string;
  labelKo: string;
  descriptionKo: string;
  durationSec: number;
  openingTaglineKo: string;
  endingTaglineKo: string;
  scenes: AdSceneSpec[];
  openingDurationSec: number;
  endingDurationSec: number;
}

interface RawSceneInput {
  id: string;
  cameraMode: AdCameraMode;
  chapterLabel: string;
  titleKo: string;
  subtitleKo: string;
  detailKo?: string;
  durationSec: number;
  showDarkMatter: boolean;
  gravitationalLensing: boolean;
  falseColorWavelength: boolean;
  bloomEnabled: boolean;
  expansionEnabled: boolean;
  defaultWavelengths: WavelengthBand[];
  dipInSec?: number;
  dipOutSec?: number;
}

function buildTimedScenes(raw: RawSceneInput[]): AdSceneSpec[] {
  let cursor = 0;
  return raw.map((item) => {
    const startSec = cursor;
    const endSec = cursor + item.durationSec;
    cursor = endSec;
    return {
      ...item,
      startSec,
      endSec,
    };
  });
}

const SHORT_20_SCENES = buildTimedScenes([
  {
    id: 'short_cosmic_web',
    cameraMode: 'cosmic_web',
    chapterLabel: '거대구조',
    titleKo: '3,000+ 은하 거대구조',
    subtitleKo: '보로노이 필라멘트를 가로지르는 실시간 우주 비행',
    durationSec: 4,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: true,
    defaultWavelengths: ['optical'],
    dipInSec: 0.45,
  },
  {
    id: 'short_galaxy_merger',
    cameraMode: 'galaxy_merger',
    chapterLabel: '은하 병합 · 렌즈',
    titleKo: '실시간 은하 병합과 중력 렌즈',
    subtitleKo: '조석 상호작용으로 휘어지는 별빛과 나선팔',
    durationSec: 4,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'short_multi_wavelength',
    cameraMode: 'multi_wavelength',
    chapterLabel: '다중 파장',
    titleKo: '적외선 · 자외선 · X선 관측',
    subtitleKo: '빛의 대역 전환으로 드러나는 우주의 숨은 구조',
    durationSec: 4,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: true,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['infrared'],
    dipOutSec: 0.45,
  },
  {
    id: 'short_planet_orbit',
    cameraMode: 'planet_orbit',
    chapterLabel: '행성 궤도 · 오로라',
    titleKo: '고리 행성 · 자기권 · 오로라',
    subtitleKo: '자기력선과 극지방 오로라를 궤도에서 실시간 조망',
    durationSec: 4,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.45,
    dipOutSec: 0.45,
  },
  {
    id: 'short_planet_surface',
    cameraMode: 'planet_surface',
    chapterLabel: '표면 은하',
    titleKo: '맑은 밤하늘 너머의 은하',
    subtitleKo: '암석 행성 표면에서 올려다보는 나선 은하 파노라마',
    durationSec: 4,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.45,
    dipOutSec: 0.55,
  },
]);

const STANDARD_42_SCENES = buildTimedScenes([
  {
    id: 'cosmic_web',
    cameraMode: 'cosmic_web',
    chapterLabel: '우주 거대구조',
    titleKo: '우주 거대구조 탐험',
    subtitleKo: '3,000여 개 은하와 보로노이 필라멘트를 자유롭게 유영하세요',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: true,
    defaultWavelengths: ['optical'],
    dipInSec: 0.5,
  },
  {
    id: 'galaxy_merger',
    cameraMode: 'galaxy_merger',
    chapterLabel: '은하 병합',
    titleKo: '실시간 은하 병합',
    subtitleKo: '중력 렌즈와 조석 상호작용으로 맞부딪히는 은하 시뮬레이션',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'dark_matter',
    cameraMode: 'dark_matter',
    chapterLabel: '암흑 물질',
    titleKo: '암흑 물질 헤일로 시각화',
    subtitleKo: '보이지 않는 거대 질량 분포를 입체적인 구조선으로 관측합니다',
    durationSec: 5,
    showDarkMatter: true,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'multi_wavelength',
    cameraMode: 'multi_wavelength',
    chapterLabel: '다중 파장',
    titleKo: '다중 파장 천문 관측',
    subtitleKo: '적외선부터 자외선·X선까지, 빛의 대역으로 우주의 다른 얼굴을 봅니다',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: true,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['infrared'],
    dipOutSec: 0.55,
  },
  {
    id: 'binary_system',
    cameraMode: 'binary_system',
    chapterLabel: '쌍성계',
    titleKo: '쌍성계와 행성 궤도',
    subtitleKo: '질량과 표면 온도가 살아 움직이는 항성과 공전 행성계',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.55,
    dipOutSec: 0.5,
  },
  {
    id: 'planet_orbit',
    cameraMode: 'planet_orbit',
    chapterLabel: '행성 궤도',
    titleKo: '고리 행성 · 자기장 · 오로라',
    subtitleKo: '자기력선과 자기꼬리, 극지방 오로라를 행성 궤도에서 실시간 관찰',
    durationSec: 7,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.5,
    dipOutSec: 0.55,
  },
  {
    id: 'planet_surface',
    cameraMode: 'planet_surface',
    chapterLabel: '표면 은하',
    titleKo: '맑은 암석 행성에서 바라본 은하',
    subtitleKo: '지평선 너머로 펼쳐진 나선 은하와 별빛을 지금 바로 탐험하세요',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.55,
    dipOutSec: 0.65,
  },
]);

const DEEP_80_SCENES = buildTimedScenes([
  {
    id: 'deep_cosmic_web',
    cameraMode: 'cosmic_web',
    chapterLabel: '우주 거대구조',
    titleKo: '보로노이 우주 거대구조',
    subtitleKo: '64개 공극 시드와 젤도비치 필라멘트로 빚은 3,000+ 은하 지도',
    detailKo: '나선 · 막대 · 렌즈 · 타원 · 왜소 은하까지 8종 허블 형태를 실시간 GPU 인스턴싱으로 렌더링합니다',
    durationSec: 8,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: true,
    defaultWavelengths: ['optical'],
    dipInSec: 0.55,
  },
  {
    id: 'deep_expansion',
    cameraMode: 'expansion_timeline',
    chapterLabel: '암흑 에너지 팽창',
    titleKo: '우주 팽창과 시간 타임라인',
    subtitleKo: '허블 상수와 암흑 에너지 밀도에 따른 실시간 스케일 인자 변화',
    detailKo: '적색편이 추이를 관측하며 시뮬레이션 배속 조절·일시정지·역재생 탐색을 지원합니다',
    durationSec: 7,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: true,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'deep_merger',
    cameraMode: 'galaxy_merger',
    chapterLabel: '은하 형태 · 병합',
    titleKo: '실시간 은하 병합 역학',
    subtitleKo: '주 나선은하와 위성 은하의 조석 상호작용 및 별빛 재분포',
    detailKo: '은하별 질량·가스 보유량·나선팔 개수·기울기를 편집해 다양한 충돌 시나리오를 실험할 수 있습니다',
    durationSec: 8,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'deep_lensing',
    cameraMode: 'gravitational_lensing',
    chapterLabel: '중력 렌즈',
    titleKo: '실시간 중력 렌즈 왜곡',
    subtitleKo: '고질량 은하핵 주변의 시공간 곡률로 배경 별빛이 휘는 현상',
    detailKo: '깊이 버퍼 기반 후처리 셰이더로 전경 천체와 원거리 배경광의 아인슈타인 링 효과를 표현합니다',
    durationSec: 7,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'deep_dark_matter',
    cameraMode: 'dark_matter',
    chapterLabel: '암흑 물질 헤일로',
    titleKo: '보이지 않는 질량, 암흑 물질',
    subtitleKo: '은하 회전 곡선을 지탱하는 거대 헤일로 구조를 3D 가이드선으로 투시',
    detailKo: '은하핵과 필라멘트 주변의 암흑 물질 분포 강도를 토글로 비교하며 직관적으로 이해할 수 있습니다',
    durationSec: 7,
    showDarkMatter: true,
    gravitationalLensing: true,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
  },
  {
    id: 'deep_multi_wavelength',
    cameraMode: 'multi_wavelength',
    chapterLabel: '다중 파장 관측',
    titleKo: '전 대역 다중 파장 천문 관측',
    subtitleKo: '적외선 · 자외선 · X선 · 전파 · 가시광 의사색 실시간 전환',
    detailKo: '저온 먼지 원반부터 고온 초거성·고에너지 X선 영역까지 파장 필터 조합으로 분리 관측합니다',
    durationSec: 9,
    showDarkMatter: false,
    gravitationalLensing: true,
    falseColorWavelength: true,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['infrared'],
    dipOutSec: 0.55,
  },
  {
    id: 'deep_binary',
    cameraMode: 'binary_system',
    chapterLabel: '항성 진화 · 쌍성계',
    titleKo: '항성 진화와 쌍성 공전 역학',
    subtitleKo: '주계열성 · 적색거성 · 초거성 · 백색왜성과 쌍성 질량 중심 공전',
    detailKo: '분광형(O~M·BD)과 표면 온도에 따라 달라지는 광도 및 복사 에너지를 실시간 계산합니다',
    durationSec: 8,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.55,
  },
  {
    id: 'deep_planet_system',
    cameraMode: 'planet_system',
    chapterLabel: '행성계 · 궤도',
    titleKo: '행성 유형과 케플러 궤도 편집',
    subtitleKo: '암석 · 해양 · 사막 · 가스 · 얼음 행성과 고리 구조의 정밀 시뮬레이션',
    detailKo: '장반경·이심률·자전 주기·조석 고정 상태를 바꾸면 궤도 속도와 낮·밤 분포가 즉시 반영됩니다',
    durationSec: 7,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipOutSec: 0.5,
  },
  {
    id: 'deep_atmosphere',
    cameraMode: 'planet_atmosphere',
    chapterLabel: '대기 산란 · 구름',
    titleKo: '대기 가스 조성과 광학 산란',
    subtitleKo: '질소 · 산소 · 메탄 · 이산화탄소 비율에 따른 실시간 대기광과 구름층',
    detailKo: '기압과 온실효과가 표면 온도·빙하·해양 비율·대기 림 산란 색상을 물리적으로 결정합니다',
    durationSec: 7,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.5,
  },
  {
    id: 'deep_magnetosphere',
    cameraMode: 'planet_orbit',
    chapterLabel: '자기권 · 오로라',
    titleKo: '행성 자기권과 극지방 오로라',
    subtitleKo: '항성풍이 빚어내는 자기꼬리와 대기 성분별 오로라 발광 연출',
    detailKo: '고리 행성 궤도를 선회하며 자기력선·자기꼬리·극지 오로라의 입체 구조를 한눈에 살펴봅니다',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipOutSec: 0.55,
  },
  {
    id: 'deep_surface',
    cameraMode: 'planet_surface',
    chapterLabel: '표면 은하 파노라마',
    titleKo: '암석 행성 표면에서 본 나선 은하',
    subtitleKo: '얇고 맑은 대기 너머 지평선 위에 떠 있는 은하와 수많은 별들',
    detailKo: '고리 행성 궤도에서 맑은 암석 행성 지표면으로 내려와 우주 거대구조와 하나 되는 경험을 완성합니다',
    durationSec: 6,
    showDarkMatter: false,
    gravitationalLensing: false,
    falseColorWavelength: false,
    bloomEnabled: true,
    expansionEnabled: false,
    defaultWavelengths: ['optical'],
    dipInSec: 0.55,
    dipOutSec: 0.7,
  },
]);

export const AD_VARIANTS: Record<AdVariantId, AdVariantSpec> = {
  short_20: {
    id: 'short_20',
    shortLabelKo: '20초',
    labelKo: '숏폼 20초',
    descriptionKo: 'SNS·쇼츠·릴스용 빠른 하이라이트',
    durationSec: 20,
    openingTaglineKo: '3D 실시간 우주 시뮬레이터',
    endingTaglineKo: '거대구조부터 행성 표면 은하까지',
    scenes: SHORT_20_SCENES,
    openingDurationSec: 2.0,
    endingDurationSec: 2.6,
  },
  standard_42: {
    id: 'standard_42',
    shortLabelKo: '42초',
    labelKo: '표준 42초',
    descriptionKo: '핵심 7개 장면 풀코스 버전',
    durationSec: 42,
    openingTaglineKo: '거대구조에서 행성 표면까지, 살아 있는 우주',
    endingTaglineKo: '지금 바로 당신만의 우주를 탐험하세요',
    scenes: STANDARD_42_SCENES,
    openingDurationSec: 2.2,
    endingDurationSec: 3.0,
  },
  deep_80: {
    id: 'deep_80',
    shortLabelKo: '80초',
    labelKo: '심층 80초',
    descriptionKo: '11개 장면 · 세부 기능 해설 버전',
    durationSec: 80,
    openingTaglineKo: '전 기능 심층 천체 시뮬레이션 투어',
    endingTaglineKo: '거대구조 · 중력 렌즈 · 다중 파장 · 행성 대기까지',
    scenes: DEEP_80_SCENES,
    openingDurationSec: 2.4,
    endingDurationSec: 3.2,
  },
};

export const AD_VARIANT_ORDER: AdVariantId[] = ['short_20', 'standard_42', 'deep_80'];

export function getAdVariantSpec(variantId: AdVariantId): AdVariantSpec {
  return AD_VARIANTS[variantId] ?? AD_VARIANTS.standard_42;
}

export function wrapAdTimeForVariant(timeSec: number, durationSec: number): number {
  const m = timeSec % durationSec;
  return m < 0 ? m + durationSec : m;
}

export function getAdSceneAtTimeForVariant(
  variant: AdVariantSpec,
  timeSec: number
): {
  scene: AdSceneSpec;
  sceneIndex: number;
  localProgress: number; // 0..1
  localTimeSec: number;
} {
  const t = wrapAdTimeForVariant(timeSec, variant.durationSec);
  const { scenes } = variant;
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    if (t >= scene.startSec && t < scene.endSec) {
      const localTimeSec = t - scene.startSec;
      return {
        scene,
        sceneIndex: i,
        localProgress: Math.max(0, Math.min(1, localTimeSec / scene.durationSec)),
        localTimeSec,
      };
    }
  }
  const last = scenes[scenes.length - 1];
  return {
    scene: last,
    sceneIndex: scenes.length - 1,
    localProgress: 1,
    localTimeSec: last.durationSec,
  };
}

export function getWavelengthSubStep(localProgress: number): {
  bands: WavelengthBand[];
  labelKo: string;
} {
  if (localProgress < 0.25) {
    return { bands: ['infrared'], labelKo: '적외선 관측 (IR)' };
  }
  if (localProgress < 0.5) {
    return { bands: ['ultraviolet'], labelKo: '자외선 관측 (UV)' };
  }
  if (localProgress < 0.72) {
    return { bands: ['xray'], labelKo: 'X선 관측 (X-Ray)' };
  }
  if (localProgress < 0.86) {
    return { bands: ['radio'], labelKo: '전파 관측 (Radio)' };
  }
  return { bands: ['optical'], labelKo: '가시광선 관측 (Optical)' };
}

export interface AdTitleCardState {
  kind: 'opening' | 'ending';
  title: string;
  taglineKo: string;
  linkText?: string;
  opacity: number; // 0..1
}

export function getAdTitleCardState(
  variant: AdVariantSpec,
  timeSec: number,
  linkText?: string
): AdTitleCardState | null {
  const t = wrapAdTimeForVariant(timeSec, variant.durationSec);
  const cleanLink = linkText?.trim() || undefined;

  if (t < variant.openingDurationSec) {
    const fadeIn = Math.min(1, t / 0.55);
    const fadeOut = Math.min(1, (variant.openingDurationSec - t) / 0.65);
    const opacity = easeInOutSine(Math.max(0, Math.min(fadeIn, fadeOut)));
    if (opacity > 0.01) {
      return {
        kind: 'opening',
        title: 'Aetherion Cosmos',
        taglineKo: variant.openingTaglineKo,
        linkText: cleanLink,
        opacity,
      };
    }
  }

  const endStart = Math.max(0, variant.durationSec - variant.endingDurationSec);
  if (t >= endStart) {
    const local = t - endStart;
    const fadeIn = Math.min(1, local / 0.7);
    const fadeOut = Math.min(1, (variant.durationSec - t) / 0.55);
    const opacity = easeInOutSine(Math.max(0, Math.min(fadeIn, fadeOut)));
    if (opacity > 0.01) {
      return {
        kind: 'ending',
        title: 'Aetherion Cosmos',
        taglineKo: variant.endingTaglineKo,
        linkText: cleanLink,
        opacity,
      };
    }
  }

  return null;
}

/**
 * Returns opacity (0..1) of the subtle deep-space (#04060B) dissolve veil
 * around major scale/camera mode switches so cuts never feel abrupt.
 */
export function getAdTransitionVeilAlpha(
  variant: AdVariantSpec,
  timeSec: number
): number {
  const { scene, localTimeSec } = getAdSceneAtTimeForVariant(variant, timeSec);
  let veil = 0;

  if (scene.dipInSec && scene.dipInSec > 0 && localTimeSec < scene.dipInSec) {
    const k = 1 - localTimeSec / scene.dipInSec;
    veil = Math.max(veil, easeInOutSine(k));
  }

  const remaining = scene.durationSec - localTimeSec;
  if (scene.dipOutSec && scene.dipOutSec > 0 && remaining < scene.dipOutSec) {
    const k = 1 - remaining / scene.dipOutSec;
    veil = Math.max(veil, easeInOutSine(k));
  }

  return Math.max(0, Math.min(0.96, veil));
}

export function getAdCaptionOpacity(
  variant: AdVariantSpec,
  scene: AdSceneSpec,
  localTimeSec: number,
  timeSec: number
): number {
  const titleCard = getAdTitleCardState(variant, timeSec);
  // Gently dim bottom caption during peak centered opening/ending title so text never competes
  const titleSuppress = titleCard ? Math.max(0, 1 - titleCard.opacity * 1.15) : 1;
  const fadeIn = Math.min(1, localTimeSec / 0.55);
  const fadeOut = Math.min(1, (scene.durationSec - localTimeSec) / 0.55);
  return Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut) * titleSuppress));
}

export function easeInOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

export function easeInOutSine(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function formatAdClock(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
