import React, { useRef, useState } from 'react';
import {
  Aperture,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Expand,
  Hand,
  Pause,
  PenTool,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import {
  BASE_MYR_PER_SEC,
  formatCosmicTimeSpan,
  formatPlanetTimeSpeed,
  formatSpeedMultiplier,
  MAX_PLANET_TIME_SPEED,
  MIN_PLANET_TIME_SPEED,
  PEN_LABELS,
  SPECTRAL_ORDER,
  STAGE_LABELS,
} from '../simulation/universeConstants';
import {
  applyBinaryArchetype,
  BINARY_ARCHETYPES,
  BINARY_SEPARATION_LABELS,
  BINARY_SEPARATION_VALUES,
  BINARY_STAGE_OPTIONS,
  DEFAULT_BINARY_CONFIG,
} from '../simulation/binaryPresets';
import {
  BinarySeparationTier,
  CosmicScale,
  EvolutionStage,
  InteractionTool,
  PenConfig,
  PenToolType,
  PickFilter,
  SpectralClass,
  TelemetrySnapshot,
} from '../types/universe';

interface BottomControlDockProps {
  telemetry: TelemetrySnapshot;
  collapsed: boolean;
  isMobileActive: boolean;
  onToggleCollapse: () => void;
  activeTool: InteractionTool;
  pickFilter: PickFilter;
  penConfig: PenConfig;
  onSelectTool: (tool: InteractionTool) => void;
  onSelectPickFilter: (filter: PickFilter) => void;
  onUpdatePenConfig: (patch: Partial<PenConfig>) => void;
  onJumpScale: (scale: CosmicScale) => void;
  onTogglePlay: () => void;
  onPlayReverse: () => void;
  onStepTime: (delta: number) => void;
  onSetSpeed: (speed: number) => void;
  onSetPlanetSpeed: (secPerSec: number) => void;
  onScrubStart: () => void;
  onScrubSeek: (time: number) => void;
  onScrubEnd: () => void;
  showDarkMatter: boolean;
  onToggleDarkMatter: () => void;
  onToggleConstellations: () => void;
  bloomEnabled: boolean;
  onToggleBloom: () => void;
  gravitationalLensing: boolean;
  onToggleLensing: () => void;
  expansionEnabled: boolean;
  darkEnergyDensity: number;
  onToggleExpansion: () => void;
  onChangeDarkEnergy: (val: number) => void;
}

const LOG_QUICK_SPEEDS = [0.0001, 0.01, 1, 100, 10000];
const PLANET_QUICK_SPEEDS = [1, 60, 3600, 86400, 31557600, 157680000];

const PEN_TYPES: PenToolType[] = [
  'single_star',
  'binary_star',
  'planetary_system',
  'black_hole',
  'open_cluster',
  'globular_cluster',
  'spiral_galaxy',
  'barred_galaxy',
  'elliptical_galaxy',
  'dwarf_galaxy',
  'ultracompact_dwarf',
  'galaxy_group',
];

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  telemetry,
  collapsed,
  isMobileActive,
  onToggleCollapse,
  activeTool,
  pickFilter,
  penConfig,
  onSelectTool,
  onSelectPickFilter,
  onUpdatePenConfig,
  onJumpScale,
  onTogglePlay,
  onPlayReverse,
  onStepTime,
  onSetSpeed,
  onSetPlanetSpeed,
  onScrubStart,
  onScrubSeek,
  onScrubEnd,
  showDarkMatter,
  onToggleDarkMatter,
  onToggleConstellations,
  bloomEnabled,
  onToggleBloom,
  gravitationalLensing,
  onToggleLensing,
  expansionEnabled,
  darkEnergyDensity,
  onToggleExpansion,
  onChangeDarkEnergy,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDraggingTrack, setIsDraggingTrack] = useState(false);

  const { timeline } = telemetry;
  const maxT = Math.max(0.00001, timeline.maxTime);
  const progressPct = Math.max(0, Math.min(100, (timeline.currentTime / maxT) * 100));
  const logSpeed = Math.max(-4, Math.min(4, Math.log10(Math.max(0.0001, timeline.speed))));
  const isSurfaceMode =
    telemetry.planetViewMode === 'planet_surface' ||
    telemetry.planetViewMode === 'planet_orbit';
  const maxPlanetLog = Math.log10(MAX_PLANET_TIME_SPEED);
  const planetLogSpeed = Math.max(
    0,
    Math.min(
      maxPlanetLog,
      Math.log10(Math.max(MIN_PLANET_TIME_SPEED, telemetry.planetTimeSpeedSecPerSec || 3600))
    )
  );
  const stepDeltaMyr = isSurfaceMode
    ? Math.max(1e-12, (telemetry.planetTimeSpeedSecPerSec * 0.5) / 3.15576e13)
    : Math.max(0.0000025, 0.5 * BASE_MYR_PER_SEC * timeline.speed);

  const computeRatioFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingTrack(true);
    onScrubStart();
    onScrubSeek(computeRatioFromClientX(e.clientX) * maxT);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = computeRatioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDraggingTrack) {
      onScrubSeek(ratio * maxT);
    }
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingTrack) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDraggingTrack(false);
      onScrubEnd();
    }
  };

  const btnMinH = isMobileActive ? 'min-h-[44px]' : '';

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center ${
        isMobileActive ? 'px-2 pb-2' : 'px-3 pb-4'
      }`}
    >
      <div
        data-safe-bottom="true"
        className="pointer-events-auto flex w-full max-w-[1120px] flex-col items-center transition-transform duration-300 ease-out"
        style={{
          transform: collapsed ? 'translateY(calc(100% - 28px))' : 'translateY(0)',
        }}
      >
        {/* Collapse / Expand Drawer Tab */}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#0B0F19]/94 border border-b-0 border-slate-800/90 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-sky-400" />
              <span>컨트롤 열기 (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span>컨트롤 숨기기 (H)</span>
            </>
          )}
        </button>

        {/* Main Dock Container */}
        <div
          className={`w-full rounded-xl bg-[#0B0F19]/94 border border-slate-800/90 shadow-2xl ${
            isMobileActive ? 'px-2.5 py-2' : 'px-4 py-3'
          }`}
        >
          {/* Pen Detail Settings Row */}
          {activeTool === 'paint' && (
            <div className="mb-2 pb-2 border-b border-slate-800/80 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 overflow-x-auto cosmos-scroll">
                <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5 shrink-0">
                  {PEN_TYPES.map((pType) => (
                    <button
                      key={pType}
                      type="button"
                      onClick={() => onUpdatePenConfig({ penType: pType })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        penConfig.penType === pType
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {PEN_LABELS[pType]}
                    </button>
                  ))}
                </div>

                {!isMobileActive && (
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    좌클릭·드래그 배치 · 우클릭 회전
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
                <div className="flex items-center gap-2">
                  <label htmlFor="pen-thickness" className="text-slate-400 whitespace-nowrap">
                    두께
                  </label>
                  <input
                    id="pen-thickness"
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    value={penConfig.thickness}
                    onChange={(e) => onUpdatePenConfig({ thickness: parseFloat(e.target.value) })}
                    className="cosmos-slider w-20"
                  />
                  <span className="font-mono-tabular text-sky-300 w-9">
                    {penConfig.thickness.toFixed(2)}x
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="pen-density" className="text-slate-400 whitespace-nowrap">
                    밀도
                  </label>
                  <input
                    id="pen-density"
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    value={penConfig.density}
                    onChange={(e) => onUpdatePenConfig({ density: parseFloat(e.target.value) })}
                    className="cosmos-slider amber w-20"
                  />
                  <span className="font-mono-tabular text-amber-300 w-9">
                    {penConfig.density.toFixed(2)}x
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="pen-dispersion" className="text-slate-400 whitespace-nowrap">
                    분산
                  </label>
                  <input
                    id="pen-dispersion"
                    type="range"
                    min={0.0}
                    max={2.0}
                    step={0.05}
                    value={penConfig.dispersion}
                    onChange={(e) => onUpdatePenConfig({ dispersion: parseFloat(e.target.value) })}
                    className="cosmos-slider w-16"
                  />
                  <span className="font-mono-tabular text-slate-300 w-8">
                    {penConfig.dispersion.toFixed(2)}
                  </span>
                </div>
              </div>

              {penConfig.penType === 'binary_star' && (() => {
                const bc = penConfig.binaryConfig ?? DEFAULT_BINARY_CONFIG;
                const updateBc = (patch: Partial<typeof bc>) =>
                  onUpdatePenConfig({
                    binaryConfig: { ...bc, archetype: 'custom', ...patch },
                  });
                return (
                  <div className="pt-1.5 border-t border-slate-800/70 flex flex-col gap-1.5">
                    <div className="flex items-center gap-1 overflow-x-auto cosmos-scroll">
                      {BINARY_ARCHETYPES.map((arch) => (
                        <button
                          key={arch.id}
                          type="button"
                          onClick={() =>
                            onUpdatePenConfig({
                              binaryConfig: applyBinaryArchetype(arch.id),
                            })
                          }
                          className={`px-2 py-0.5 rounded text-[10px] border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            bc.archetype === arch.id
                              ? 'bg-amber-500/20 text-amber-200 border-amber-500/50 font-semibold'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {arch.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
                      <div className="flex items-center gap-1">
                        <span className="text-slate-400">주성</span>
                        <select
                          value={bc.primaryClass}
                          onChange={(e) =>
                            updateBc({ primaryClass: e.target.value as SpectralClass })
                          }
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-100"
                        >
                          {SPECTRAL_ORDER.map((sc) => (
                            <option key={sc} value={sc}>
                              {sc}형
                            </option>
                          ))}
                        </select>
                        <select
                          value={bc.primaryStage}
                          onChange={(e) =>
                            updateBc({ primaryStage: e.target.value as EvolutionStage })
                          }
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-100"
                        >
                          {BINARY_STAGE_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {STAGE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="text-slate-400">동반성</span>
                        <select
                          value={bc.companionClass}
                          onChange={(e) =>
                            updateBc({ companionClass: e.target.value as SpectralClass })
                          }
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-100"
                        >
                          {SPECTRAL_ORDER.map((sc) => (
                            <option key={sc} value={sc}>
                              {sc}형
                            </option>
                          ))}
                        </select>
                        <select
                          value={bc.companionStage}
                          onChange={(e) =>
                            updateBc({ companionStage: e.target.value as EvolutionStage })
                          }
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-100"
                        >
                          {BINARY_STAGE_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {STAGE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="text-slate-400">간격</span>
                        {(['close', 'normal', 'wide'] as BinarySeparationTier[]).map((tier) => (
                          <button
                            key={tier}
                            type="button"
                            onClick={() =>
                              updateBc({
                                separationTier: tier,
                                separation: BINARY_SEPARATION_VALUES[tier],
                              })
                            }
                            className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                              bc.separationTier === tier
                                ? 'bg-sky-500/20 text-sky-200 border-sky-500/45'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {BINARY_SEPARATION_LABELS[tier]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* 1. Timeline Scrubber & Speed */}
          <div className="flex flex-col gap-1 pb-2 border-b border-slate-800/80">
            <div
              ref={trackRef}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onPointerLeave={() => setHoverRatio(null)}
              role="slider"
              aria-label="우주 시간 타임라인 스크러버"
              aria-valuemin={0}
              aria-valuemax={Number(maxT.toFixed(2))}
              aria-valuenow={Number(timeline.currentTime.toFixed(2))}
              tabIndex={0}
              className="relative h-4 flex items-center cursor-pointer group"
            >
              <div className="w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-slate-800 overflow-hidden relative">
                {hoverRatio !== null && (
                  <div
                    className="absolute inset-y-0 left-0 bg-slate-600/45 pointer-events-none"
                    style={{ width: `${hoverRatio * 100}%` }}
                  />
                )}
                <div
                  className="absolute inset-y-0 left-0 bg-sky-400 pointer-events-none"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {hoverRatio !== null && (
                <div
                  className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono-tabular text-slate-100 pointer-events-none whitespace-nowrap"
                  style={{ left: `${hoverRatio * 100}%` }}
                >
                  T+{formatCosmicTimeSpan(hoverRatio * maxT)}
                </div>
              )}

              <div
                className="absolute w-3.5 h-3.5 -ml-1.75 rounded-full bg-sky-400 border-2 border-[#0B0F19] shadow pointer-events-none transition-transform group-hover:scale-125"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 overflow-x-auto cosmos-scroll">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onStepTime(-stepDeltaMyr)}
                  title="이전 우주 스텝"
                  className={`${
                    isMobileActive ? 'min-w-[44px] min-h-[44px]' : 'p-1.5'
                  } flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer`}
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onPlayReverse}
                  title="역재생"
                  className={`flex items-center gap-1 px-2.5 py-1.5 ${btnMinH} rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    timeline.isPlaying && timeline.direction === -1
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <Rewind className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">역재생</span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  title="재생 / 일시정지 (Space)"
                  className={`flex items-center gap-1.5 px-3 py-1.5 ${btnMinH} rounded-md text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
                >
                  {timeline.isPlaying && timeline.direction === 1 ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      <span>일시정지</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>재생</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onStepTime(stepDeltaMyr)}
                  title="다음 우주 스텝"
                  className={`${
                    isMobileActive ? 'min-w-[44px] min-h-[44px]' : 'p-1.5'
                  } flex items-center justify-center rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer`}
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <span className="ml-1 text-xs font-mono-tabular text-slate-200 whitespace-nowrap">
                  {formatCosmicTimeSpan(timeline.currentTime)}
                  {!isMobileActive && (
                    <>
                      {' '}
                      <span className="text-slate-600">/</span>{' '}
                      <span className="text-slate-400">
                        {formatCosmicTimeSpan(timeline.maxTime)}
                      </span>
                    </>
                  )}
                </span>
              </div>

              {/* Dual Speed Control: Planetary Real-Time (1초/s .. 5년/s) vs Cosmic (0.0001x .. 10000x) */}
              {isSurfaceMode ? (
                <div className="flex items-center gap-2 bg-slate-900/90 border border-amber-500/35 rounded-lg px-2 py-1 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="planet-speed-slider"
                      className="text-[11px] text-amber-300 whitespace-nowrap hidden sm:inline"
                    >
                      행성 시간
                    </label>
                    <input
                      id="planet-speed-slider"
                      type="range"
                      min={0}
                      max={maxPlanetLog}
                      step={0.02}
                      value={planetLogSpeed}
                      onChange={(e) => onSetPlanetSpeed(Math.pow(10, parseFloat(e.target.value)))}
                      aria-label="행성 관측 시간 배속 (1초/s ~ 5년/s)"
                      className="cosmos-slider amber w-20 sm:w-28"
                    />
                    <span className="text-[11px] font-mono-tabular text-amber-300 font-semibold whitespace-nowrap">
                      {formatPlanetTimeSpeed(telemetry.planetTimeSpeedSecPerSec)}
                    </span>
                  </div>

                  <div className="hidden sm:flex items-center gap-0.5 border-l border-slate-800 pl-1.5">
                    {PLANET_QUICK_SPEEDS.map((spd) => {
                      const isActive =
                        Math.abs(
                          Math.log10(Math.max(1, telemetry.planetTimeSpeedSecPerSec)) -
                            Math.log10(spd)
                        ) < 0.25;
                      return (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onSetPlanetSpeed(spd)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isActive
                              ? 'bg-amber-500/25 text-amber-200 border border-amber-500/45 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {formatPlanetTimeSpeed(spd)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2 py-1 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="log-speed-slider"
                      className="text-[11px] text-slate-400 whitespace-nowrap hidden sm:inline"
                    >
                      시간 배속
                    </label>
                    <input
                      id="log-speed-slider"
                      type="range"
                      min={-4}
                      max={4}
                      step={0.02}
                      value={logSpeed}
                      onChange={(e) => onSetSpeed(Math.pow(10, parseFloat(e.target.value)))}
                      aria-label="로그 스케일 우주 시간 배속 (0.0001배 ~ 10000배)"
                      className="cosmos-slider w-20 sm:w-28"
                    />
                    <span className="text-[11px] font-mono-tabular text-sky-300 font-semibold whitespace-nowrap">
                      {formatSpeedMultiplier(timeline.speed)}
                      <span className="hidden md:inline text-slate-400 font-normal">
                        {' '}
                        · {formatCosmicTimeSpan(BASE_MYR_PER_SEC * timeline.speed)}/s
                      </span>
                    </span>
                  </div>

                  <div className="hidden sm:flex items-center gap-0.5 border-l border-slate-800 pl-1.5">
                    {LOG_QUICK_SPEEDS.map((spd) => {
                      const isActive = Math.abs(Math.log10(timeline.speed) - Math.log10(spd)) < 0.08;
                      return (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onSetSpeed(spd)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isActive
                              ? 'bg-sky-500/25 text-sky-300 border border-sky-500/40 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {formatSpeedMultiplier(spd)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Scale, Tool, Lensing, Dark Matter & Expansion Row */}
          <div className="pt-2 flex items-center justify-between gap-2 overflow-x-auto cosmos-scroll">
            {/* Scale Quick-Jump Switch */}
            <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5 shrink-0">
              {(
                [
                  { id: 'stellar', label: '항성' },
                  { id: 'galaxy', label: '은하' },
                  { id: 'cosmic_web', label: '거대구조' },
                ] as Array<{ id: CosmicScale; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onJumpScale(s.id)}
                  className={`px-2.5 py-1.5 ${btnMinH} rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    telemetry.scale === s.id
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Orbit / Paint Mode + Pick Target Priority */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => onSelectTool('orbit')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 ${btnMinH} rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTool === 'orbit'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>탐색·선택</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTool('paint')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 ${btnMinH} rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTool === 'paint'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>펜 배치</span>
                </button>
              </div>

              {activeTool === 'orbit' && !isMobileActive && (
                <div
                  className="flex items-center gap-0.5 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5"
                  title="클릭 선택 대상 우선순위"
                >
                  {(
                    [
                      { id: 'auto', label: '자동' },
                      { id: 'star', label: '항성' },
                      { id: 'galaxy', label: '은하' },
                    ] as Array<{ id: PickFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onSelectPickFilter(f.id)}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        pickFilter === f.id
                          ? 'bg-slate-700 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Bloom + Gravitational Lensing Toggle + Dark Matter + Cosmic Expansion */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleBloom}
                title="항성·성운 빛번짐(블룸) 효과 켜기/끄기"
                className={`flex items-center gap-1.5 px-2.5 py-1.5 ${btnMinH} rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  bloomEnabled
                    ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                    : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>빛번짐</span>
              </button>

              <button
                type="button"
                onClick={onToggleLensing}
                title="실시간 시공간 중력 렌즈 왜곡 토글"
                className={`flex items-center gap-1.5 px-2.5 py-1.5 ${btnMinH} rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  gravitationalLensing
                    ? 'bg-sky-500/20 text-sky-300 border-sky-400/50'
                    : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <Aperture className="w-3.5 h-3.5" />
                <span>중력 렌즈</span>
              </button>

              <button
                type="button"
                onClick={onToggleDarkMatter}
                title="은하별 NFW 암흑 물질 헤일로 와이어프레임 링 표시"
                className={`flex items-center gap-1.5 px-2.5 py-1.5 ${btnMinH} rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  showDarkMatter
                    ? 'bg-indigo-500/25 text-indigo-300 border-indigo-400/50'
                    : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-slate-200'
                }`}
              >
                <CircleDashed className="w-3.5 h-3.5" />
                <span>암흑 물질</span>
              </button>

              {telemetry.activePresetId === 'virgo_supercluster' && (
                <button
                  type="button"
                  onClick={onToggleConstellations}
                  title="황도 12궁 및 주요 별자리 연결선 표시 (현실 우주 프리셋 전용)"
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 ${btnMinH} rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    telemetry.showConstellations
                      ? 'bg-sky-500/25 text-sky-200 border-sky-400/55'
                      : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>별자리 선</span>
                </button>
              )}

              <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2 py-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleExpansion}
                  className={`flex items-center gap-1.5 px-2 py-1 ${
                    isMobileActive ? 'min-h-[36px]' : ''
                  } rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    expansionEnabled
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Expand className="w-3.5 h-3.5" />
                  <span>우주 팽창</span>
                </button>

                <div className="hidden md:flex items-center gap-1.5">
                  <label
                    htmlFor="dark-energy-slider"
                    className="text-[11px] text-slate-400 whitespace-nowrap"
                  >
                    ΩΛ
                  </label>
                  <input
                    id="dark-energy-slider"
                    type="range"
                    min={0}
                    max={2.4}
                    step={0.05}
                    value={darkEnergyDensity}
                    onChange={(e) => onChangeDarkEnergy(parseFloat(e.target.value))}
                    className="cosmos-slider amber w-16"
                  />
                  <span className="text-[11px] font-mono-tabular text-amber-300 w-8 text-right">
                    {darkEnergyDensity.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
