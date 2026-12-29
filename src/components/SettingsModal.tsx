import React, { useState } from 'react';
import {
  Aperture,
  CircleDashed,
  Radio,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { graphicsPresetPatch, WAVELENGTH_BANDS } from '../simulation/universeConstants';
import {
  CrossValidationReport,
  GraphicsConfig,
  GraphicsQualityPreset,
  MobileModeSetting,
  WavelengthBand,
} from '../types/universe';

interface SettingsModalProps {
  open: boolean;
  wavelengthBands: WavelengthBand[];
  showDarkMatter: boolean;
  autoStarFormation: boolean;
  graphicsConfig: GraphicsConfig;
  isMobileActive: boolean;
  crossValidation?: CrossValidationReport;
  onRunCrossValidation?: () => void;
  onToggleWavelength: (band: WavelengthBand) => void;
  onToggleDarkMatter: () => void;
  onToggleAutoStarFormation: () => void;
  onUpdateGraphics: (patch: Partial<GraphicsConfig>) => void;
  onClose: () => void;
}

const BAND_ACTIVE_CLASSES: Record<WavelengthBand, string> = {
  optical: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
  infrared: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
  ultraviolet: 'bg-violet-500/20 text-violet-300 border-violet-500/50',
  xray: 'bg-blue-500/20 text-blue-300 border-blue-500/50',
  radio: 'bg-teal-500/20 text-teal-300 border-teal-500/50',
  gamma: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/50',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  wavelengthBands,
  showDarkMatter,
  autoStarFormation,
  graphicsConfig,
  isMobileActive,
  crossValidation,
  onRunCrossValidation,
  onToggleWavelength,
  onToggleDarkMatter,
  onToggleAutoStarFormation,
  onUpdateGraphics,
  onClose,
}) => {
  const [tab, setTab] = useState<'obs' | 'graphics'>('obs');

  if (!open) return null;

  const activeSpecs = WAVELENGTH_BANDS.filter((w) => wavelengthBands.includes(w.id));

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[86vh] overflow-y-auto cosmos-scroll rounded-xl bg-[#0B0F19] border border-slate-800 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h2 className="font-display text-base font-bold text-slate-100">
            관측 파장 · 그래픽 · 모바일 설정
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 닫기"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Category Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setTab('obs')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              tab === 'obs'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/45 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>관측 파장 · 천체</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('graphics')}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              tab === 'graphics'
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/45 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>그래픽 · 렌즈 · 모바일</span>
          </button>
        </div>

        {tab === 'obs' && (
          <div className="mt-4 space-y-5">
            {/* Multi-Select Wavelength Observation Band Toggles */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-sky-400" />
                  <span>다중 관측 파장 선택 (중복 선택 가능)</span>
                </span>
                <span className="text-[11px] font-mono-tabular text-sky-400">
                  {activeSpecs.length === 1
                    ? activeSpecs[0].rangeLabel
                    : `${activeSpecs.length}개 파장 가산 합성`}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 bg-slate-900/90 border border-slate-800 rounded-lg p-1">
                {WAVELENGTH_BANDS.map((band) => {
                  const active = wavelengthBands.includes(band.id);
                  return (
                    <button
                      key={band.id}
                      type="button"
                      onClick={() => onToggleWavelength(band.id)}
                      aria-pressed={active}
                      className={`py-2 px-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? `${BAND_ACTIVE_CLASSES[band.id]} font-semibold`
                          : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                    >
                      {band.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 max-h-28 overflow-y-auto cosmos-scroll space-y-1.5">
                {activeSpecs.map((spec) => (
                  <p key={spec.id} className="text-xs text-slate-400 leading-relaxed">
                    <span className="text-slate-200 font-medium">
                      {spec.label} ({spec.rangeLabel})
                    </span>{' '}
                    — {spec.desc}
                  </p>
                ))}
              </div>

              {/* JWST-Style False-Color Mode Toggle for Non-Optical Wavelengths */}
              <div className="mt-3 pt-3 border-t border-slate-800/70 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>타 파장 의사색상 (JWST 모드)</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    가시광선은 항상 실제 분광색을 표시하며, 켜짐 시 적외선·자외선·X선·전파·감마선에 파장별 의사색상을 입힙니다. 끄면 순수 복사 강도(단색)로 표시됩니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateGraphics({
                      falseColorWavelength: !graphicsConfig.falseColorWavelength,
                    })
                  }
                  aria-pressed={graphicsConfig.falseColorWavelength}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    graphicsConfig.falseColorWavelength
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/45'
                      : 'bg-slate-900 text-slate-300 border border-slate-800 hover:text-white'
                  }`}
                >
                  {graphicsConfig.falseColorWavelength ? '의사색상' : '광도 단색'}
                </button>
              </div>
            </div>

            {/* Dark Matter Halo & Internal Star Formation Toggles */}
            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <CircleDashed className="w-3.5 h-3.5 text-indigo-400" />
                    <span>은하 암흑 물질 헤일로 표시</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    각 은하의 NFW 외곽 비리얼 반경(R₂₀₀)과 중심 스케일 반경(rₛ)을 와이어프레임 링으로 표시합니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleDarkMatter}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showDarkMatter
                      ? 'bg-indigo-500/25 text-indigo-300 border border-indigo-400/50'
                      : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {showDarkMatter ? '표시 중' : '숨김'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>은하 내부 자동 별 생성</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    나선팔 밀도파와 은하 병합 충격파에서 분자 가스가 압축되어 젊은 O·B형 항성이 탄생합니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onToggleAutoStarFormation}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoStarFormation
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/45'
                      : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {autoStarFormation ? '자동 생성 켜짐' : '꺼짐'}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'graphics' && (
          <div className="mt-4 space-y-4 text-xs">
            {/* Mobile Optimization Mode Switch */}
            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-teal-400" />
                  <span>모바일 최적화 모드 (경량 GPU 개별 항성 풀)</span>
                </span>
                <span className="text-[11px] font-mono-tabular text-teal-300">
                  {isMobileActive ? '모바일 경로 활성' : 'GPU 하이브리드 활성'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 bg-slate-950 border border-slate-800 rounded-lg p-1">
                {(
                  [
                    { id: 'auto', label: '자동 감지' },
                    { id: 'on', label: '켜기 (모바일)' },
                    { id: 'off', label: '끄기 (GPU)' },
                  ] as Array<{ id: MobileModeSetting; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onUpdateGraphics({ mobileMode: m.id })}
                    className={`py-1.5 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      graphicsConfig.mobileMode === m.id
                        ? 'bg-teal-500/25 text-teal-200 border border-teal-500/45 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                모바일 모드에서도 2D 임포스터 없이 실제 개별 GPU 항성(최대 60만 정점 풀)과 절두체 우선 할당으로 모든 은하를 쾌적하게 렌더링합니다. (데스크톱은 최대 400만 정점 풀, 35B/정점 무손실 정밀도)
              </p>
            </div>

            {/* Global Screen Brightness (Tone Mapping Exposure) */}
            <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>전체 화면 밝기 (노출)</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-tabular text-amber-300">
                    {(graphicsConfig.exposure ?? 1.1).toFixed(2)}×
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateGraphics({ exposure: 1.1 })}
                    className="px-2 py-0.5 rounded text-[10px] border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    초기화
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0.35}
                max={2.4}
                step={0.05}
                value={graphicsConfig.exposure ?? 1.1}
                onChange={(e) =>
                  onUpdateGraphics({ exposure: parseFloat(e.target.value) })
                }
                aria-label="전체 화면 밝기 (노출)"
                className="cosmos-slider amber w-full"
              />
              <p className="text-[11px] text-slate-400 leading-relaxed">
                항성·은하·행성의 색온도 비율을 유지하면서 전체 장면의 노출 밝기만 조절합니다. (기본값 1.10×)
              </p>
            </div>

            {/* Quality Presets */}
            <div>
              <span className="text-slate-400 block mb-1.5">그래픽 프리셋</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'performance', label: '성능 우선' },
                    { id: 'balanced', label: '균형 (추천)' },
                    { id: 'cinematic', label: '시네마틱' },
                  ] as Array<{ id: GraphicsQualityPreset; label: string }>
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onUpdateGraphics(graphicsPresetPatch(q.id))}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      graphicsConfig.qualityPreset === q.id
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/45 font-semibold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Gravitational Lensing Toggle & Strength */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Aperture className="w-3.5 h-3.5 text-sky-400" />
                    <span>실시간 중력 렌즈 왜곡</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    은하핵과 블랙홀 주변 시공간을 휘어 아인슈타인 고리 및 호를 생성합니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateGraphics({
                      gravitationalLensing: !graphicsConfig.gravitationalLensing,
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                    graphicsConfig.gravitationalLensing
                      ? 'bg-sky-500/25 text-sky-300 border border-sky-500/50'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  {graphicsConfig.gravitationalLensing ? '켜짐' : '꺼짐'}
                </button>
              </div>
              {graphicsConfig.gravitationalLensing && (
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">렌즈 강도</span>
                  <input
                    type="range"
                    min={0.3}
                    max={2.4}
                    step={0.05}
                    value={graphicsConfig.lensingStrength}
                    onChange={(e) =>
                      onUpdateGraphics({ lensingStrength: parseFloat(e.target.value) })
                    }
                    className="cosmos-slider flex-1"
                  />
                  <span className="font-mono-tabular text-sky-300 w-10 text-right">
                    {graphicsConfig.lensingStrength.toFixed(2)}x
                  </span>
                </div>
              )}
            </div>

            {/* HDR Bloom */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-200">HDR 항성 블룸 (Bloom)</div>
                  <p className="text-[11px] text-slate-400">
                    고온 항성과 은하핵의 광학적 대기 산란 글로우를 강조합니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateGraphics({ bloomEnabled: !graphicsConfig.bloomEnabled })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                    graphicsConfig.bloomEnabled
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/45'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  {graphicsConfig.bloomEnabled ? '켜짐' : '꺼짐'}
                </button>
              </div>
              {graphicsConfig.bloomEnabled && (
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">블룸 강도</span>
                  <input
                    type="range"
                    min={0.1}
                    max={2.0}
                    step={0.05}
                    value={graphicsConfig.bloomStrength}
                    onChange={(e) =>
                      onUpdateGraphics({ bloomStrength: parseFloat(e.target.value) })
                    }
                    className="cosmos-slider amber flex-1"
                  />
                  <span className="font-mono-tabular text-amber-300 w-10 text-right">
                    {graphicsConfig.bloomStrength.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {/* Extra Graphical Effects */}
            <div className="pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-2">
              {(
                [
                  {
                    key: 'dustLanesEnabled',
                    label: '은하 먼지띠 · HII 성운',
                  },
                  {
                    key: 'diffractionSpikes',
                    label: '항성 회절 스파이크 (JWST)',
                  },
                  {
                    key: 'nebulaBackdrop',
                    label: '심우주 성운 배경',
                  },
                  {
                    key: 'chromaticAberration',
                    label: '광학 색수차 · 비네팅',
                  },
                  {
                    key: 'showFilaments',
                    label: '우주망 필라멘트 선 (기본 OFF)',
                  },
                ] as const
              ).map((item) => {
                const active = graphicsConfig[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onUpdateGraphics({ [item.key]: !active })}
                    className={`px-2.5 py-2 rounded-lg text-[11px] font-medium border transition-colors text-left cursor-pointer ${
                      active
                        ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/45 font-semibold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {item.label}: {active ? 'ON' : 'OFF'}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  onUpdateGraphics({
                    dynamicResolution: graphicsConfig.dynamicResolution === false,
                  })
                }
                className={`px-2.5 py-2 rounded-lg text-[11px] font-medium border transition-colors text-left cursor-pointer ${
                  graphicsConfig.dynamicResolution !== false
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/45 font-semibold'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                동적 해상도 자동 조절: {graphicsConfig.dynamicResolution !== false ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Unified GPU↔CPU Cross-Validation & Tiered IMF / Planet Diagnostics */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-200">
                    통합 GPU↔CPU 교차검증 · IMF 진단
                  </div>
                  <p className="text-[11px] text-slate-400">
                    모든 항성을 단일 GPU 셰이더로 연산하고 병렬 CPU 워커가 전수 검증·자동 보정합니다.
                  </p>
                </div>
                {onRunCrossValidation && (
                  <button
                    type="button"
                    onClick={onRunCrossValidation}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    전수 교차검증 재실행
                  </button>
                )}
              </div>

              {crossValidation ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1.5 font-mono-tabular text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">권한 모드</span>
                    <span className="text-slate-100">
                      {crossValidation.mode === 'gpu-lead'
                        ? 'GPU 주도'
                        : crossValidation.mode === 'balanced'
                        ? '균형 병렬'
                        : 'CPU 검증 집중'}
                      {crossValidation.freeWorldStarCount > 0
                        ? ` · 자유좌표 ${crossValidation.freeWorldStarCount}`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">전수 검증</span>
                    <span className="text-sky-300">
                      {crossValidation.auditedSlots.toLocaleString()} /{' '}
                      {crossValidation.totalSlots.toLocaleString()} ({crossValidation.progressPct}%)
                      · {crossValidation.lastSweepMs}ms
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">자동 보정 (NaN / 좌표 / IMF)</span>
                    <span className="text-slate-200">
                      {crossValidation.nanFixed} / {crossValidation.posFixed} /{' '}
                      {crossValidation.imfFixed}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">전역 IMF · B/O 비율</span>
                    <span
                      className={
                        crossValidation.imfGlobalOk ? 'text-emerald-300' : 'text-amber-300'
                      }
                    >
                      {crossValidation.imfGlobalOk ? '통과' : '점검 필요'} · B/O{' '}
                      {crossValidation.bToORatio}:1
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/70">
                    <span>
                      대형 은하 {crossValidation.largeGalaxiesOk}/
                      {crossValidation.largeGalaxiesChecked} · 소형/고령 예외{' '}
                      {crossValidation.smallOrOldExceptions}
                    </span>
                    <span>
                      행성 감지{' '}
                      {crossValidation.planetChecked > 0
                        ? `${Math.round(
                            (crossValidation.planetsDetected / crossValidation.planetChecked) * 100
                          )}%`
                        : '-'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 pt-0.5 leading-relaxed">
                    O:{crossValidation.imfCounts.O.toLocaleString()} · B:
                    {crossValidation.imfCounts.B.toLocaleString()} · A:
                    {crossValidation.imfCounts.A.toLocaleString()} · F:
                    {crossValidation.imfCounts.F.toLocaleString()} · G:
                    {crossValidation.imfCounts.G.toLocaleString()} · K:
                    {crossValidation.imfCounts.K.toLocaleString()} · M:
                    {crossValidation.imfCounts.M.toLocaleString()}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-slate-400">
                  첫 번째 CPU 전수 교차검증을 대기 중입니다.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
