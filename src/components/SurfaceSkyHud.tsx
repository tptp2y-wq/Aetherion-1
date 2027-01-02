import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Globe,
  LogOut,
  Magnet,
  Moon,
  Orbit,
  Pause,
  Play,
  Rocket,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import { solvePlanetAtmosphere } from '../simulation/planetAtmosphere';
import { solvePlanetMagnetosphere } from '../simulation/planetMagnetosphere';
import { formatPlanetTimeSpeed } from '../simulation/universeConstants';
import { PlanetOrbit, StarEntity, TelemetrySnapshot } from '../types/universe';

interface SurfaceSkyHudProps {
  telemetry: TelemetrySnapshot;
  hostStar: StarEntity;
  planet: PlanetOrbit;
  parentPlanetName?: string | null;
  onReturnToPlanet?: () => void;
  isMobileActive: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSwitchToSurface: () => void;
  onSwitchToOrbit: () => void;
  onExit: () => void;
  onToggleOrbitalAutoTour: (enabled: boolean) => void;
  onUpdateOrbitalIllumination: (
    auto: boolean,
    azimuthDeg?: number,
    elevationDeg?: number
  ) => void;
  onToggleMagneticFieldLines: (enabled: boolean) => void;
  onToggleMagnetotail: (enabled: boolean) => void;
  onToggleAurora: (enabled: boolean) => void;
  onToggleConstellations: () => void;
  canAlignEclipse?: boolean;
  onAlignEclipse?: (mode: 'solar' | 'lunar') => void;
  onSetSurfaceFov?: (deg: number) => void;
  onToggleSurfaceGround?: () => void;
  onEnterSpacecraft?: () => void;
}

export const SurfaceSkyHud: React.FC<SurfaceSkyHudProps> = ({
  telemetry,
  hostStar,
  planet,
  parentPlanetName,
  onReturnToPlanet,
  isMobileActive,
  collapsed,
  onToggleCollapse,
  onSwitchToSurface,
  onSwitchToOrbit,
  onExit,
  onToggleOrbitalAutoTour,
  onUpdateOrbitalIllumination,
  onToggleMagneticFieldLines,
  onToggleMagnetotail,
  onToggleAurora,
  onToggleConstellations,
  canAlignEclipse = false,
  onAlignEclipse,
  onSetSurfaceFov,
  onToggleSurfaceGround,
  onEnterSpacecraft,
}) => {
  const mode = telemetry.planetViewMode;
  if (mode === 'none') return null;

  const isSurface = mode === 'planet_surface';
  const atmo = solvePlanetAtmosphere(planet, hostStar);
  const mag = !isSurface ? solvePlanetMagnetosphere(planet, hostStar, atmo) : null;
  const tempC = atmo.surfaceTempK - 273.15;
  const az = ((Math.round(telemetry.surfaceAzimuthDeg) % 360) + 360) % 360;
  const el = Math.round(telemetry.surfaceElevationDeg);

  const boilSummary = atmo.isSupercriticalWater
    ? '초임계 유체'
    : !atmo.isAboveTriplePoint
    ? '삼중점 미만'
    : `비등점 ${Math.round(atmo.waterBoilingTempK ?? 373)} K`;

  if (collapsed) {
    return (
      <div
        className={`pointer-events-auto fixed z-20 rounded-xl bg-[#0B0F19]/95 border border-slate-800/90 shadow-2xl ${
          isMobileActive
            ? 'inset-x-2.5 top-12 px-3 py-2'
            : 'top-[4.75rem] right-5 px-3 py-2'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="행성 HUD 펼치기"
            className="flex items-center gap-1.5 text-xs font-display font-bold text-slate-100 hover:text-white cursor-pointer min-w-0"
          >
            {isSurface ? (
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Orbit className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            )}
            <span className="truncate">{planet.name ?? '행성'}</span>
            <span className="text-[10px] font-sans font-normal text-amber-300/90 hidden sm:inline truncate">
              · {atmo.seasonSummaryKo}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onExit}
            title="우주 탐색으로 돌아가기 (Esc)"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/20 border border-amber-500/45 text-amber-200 hover:bg-amber-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3 h-3" />
            <span>이륙</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-auto fixed z-20 rounded-xl bg-[#0B0F19]/95 border border-slate-800/90 shadow-2xl ${
        isMobileActive
          ? 'inset-x-2.5 top-12 px-3 py-2'
          : 'top-[4.75rem] right-5 w-auto max-w-[490px] px-3.5 py-2.5'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-display font-bold text-slate-100 truncate">
            {isSurface ? (
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Orbit className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            )}
            <span className="truncate">{planet.name ?? '행성'}</span>
            {parentPlanetName && (
              <span className="text-[10px] font-sans font-medium text-sky-300/85 shrink-0">
                ({parentPlanetName} 위성)
              </span>
            )}
            <span className="text-slate-600">·</span>
            <span className="text-[11px] font-medium text-sky-300 shrink-0">
              {isSurface ? '지표면 천구 관측' : '궤도 관측 모드'}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-slate-300">
            <span className="text-amber-300">
              {Math.round(atmo.surfaceTempK)} K ({tempC >= 0 ? `+${Math.round(tempC)}` : Math.round(tempC)}°C)
            </span>
            <span className="text-slate-600">·</span>
            <span>{atmo.totalPressureBar.toFixed(atmo.totalPressureBar < 0.1 ? 3 : 2)} bar</span>
            <span className="text-slate-600">·</span>
            <span className="text-sky-300">
              {atmo.orbitalDistanceAu < 1
                ? atmo.orbitalDistanceAu.toFixed(2)
                : atmo.orbitalDistanceAu.toFixed(1)}{' '}
              AU
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">{boilSummary}</span>
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] text-slate-400">
            <span className="text-emerald-300/90 font-medium">{atmo.biomeLabel}</span>
            <span className="text-slate-600">·</span>
            <span className="text-amber-300/95 font-medium">{atmo.seasonSummaryKo}</span>
            <span className="text-slate-600">·</span>
            <span className="font-mono-tabular">
              기울기 {atmo.axialTiltDeg.toFixed(1)}° · 거주성 {atmo.habitabilityScore}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={isSurface ? onSwitchToOrbit : onSwitchToSurface}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 hover:border-sky-500/50 text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSurface ? (
              <>
                <Orbit className="w-3.5 h-3.5 text-sky-400" />
                <span>궤도 관측</span>
              </>
            ) : (
              <>
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span>지표 착륙</span>
              </>
            )}
          </button>

          {parentPlanetName && onReturnToPlanet && (
            <button
              type="button"
              onClick={onReturnToPlanet}
              title={`${parentPlanetName} 궤도로 돌아가기`}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-500/15 border border-sky-500/45 text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>모행성</span>
            </button>
          )}

          {onEnterSpacecraft && (
            <button
              type="button"
              onClick={onEnterSpacecraft}
              title="우주선 자유 비행 모드 (관측 지점·항성·은하 간 이동)"
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-500/15 border border-sky-400/45 text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Rocket className="w-3.5 h-3.5" />
              <span>우주선</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            title="우주 탐색으로 돌아가기 (Esc)"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-500/20 border border-amber-500/45 text-amber-200 hover:bg-amber-500/30 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>이륙</span>
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="행성 HUD 접기"
            title="행성 HUD 접기"
            className="flex items-center justify-center w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isSurface ? (
        <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 space-y-1.5 text-[10px] text-slate-400">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-tabular text-slate-300">
              방위 {az}° · 고도 {el >= 0 ? `+${el}` : el}° · 시야각 {Math.round(telemetry.surfaceFovDeg)}° · 배속{' '}
              {formatPlanetTimeSpeed(telemetry.planetTimeSpeedSecPerSec)}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {onAlignEclipse && (
                <>
                  <button
                    type="button"
                    disabled={!canAlignEclipse}
                    onClick={() => onAlignEclipse('solar')}
                    title={
                      canAlignEclipse
                        ? '실제 시간과 교점 회귀를 고속 진행해 일식 시작점에 정지하고 관측 지점을 자동 이동'
                        : '정렬할 위성이 없습니다'
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                      canAlignEclipse
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25 cursor-pointer'
                        : 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>일식 보기</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canAlignEclipse}
                    onClick={() => onAlignEclipse('lunar')}
                    title={
                      canAlignEclipse
                        ? '실제 시간과 교점 회귀를 고속 진행해 월식 시작점에 정지하고 관측 지점을 자동 이동'
                        : '정렬할 위성이 없습니다'
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                      canAlignEclipse
                        ? 'bg-rose-500/15 border-rose-400/45 text-rose-200 hover:bg-rose-500/25 cursor-pointer'
                        : 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>월식 보기</span>
                  </button>
                </>
              )}
              {onToggleSurfaceGround && (
                <button
                  type="button"
                  onClick={onToggleSurfaceGround}
                  title="360° 전천구 관측 시 지표면 표시 또는 숨김"
                  className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    telemetry.showSurfaceGround
                      ? 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                      : 'bg-sky-500/25 border-sky-400/55 text-sky-200'
                  }`}
                >
                  {telemetry.showSurfaceGround ? (
                    <Eye className="w-3 h-3" />
                  ) : (
                    <EyeOff className="w-3 h-3" />
                  )}
                  <span>{telemetry.showSurfaceGround ? '지표면 표시' : '지표면 숨김'}</span>
                </button>
              )}
              {telemetry.activePresetId === 'virgo_supercluster' && (
                <button
                  type="button"
                  onClick={onToggleConstellations}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    telemetry.showConstellations
                      ? 'bg-sky-500/25 border-sky-400/55 text-sky-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>별자리 선 {telemetry.showConstellations ? 'ON' : 'OFF'}</span>
                </button>
              )}
            </div>
          </div>

          {onSetSurfaceFov && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-400 whitespace-nowrap">시야각</span>
              <input
                type="range"
                min={28}
                max={360}
                step={1}
                value={telemetry.surfaceFovDeg}
                onChange={(e) => onSetSurfaceFov(parseFloat(e.target.value))}
                aria-label="지표면 시야각 (28°~360°)"
                className="cosmos-slider flex-1 min-w-[90px]"
              />
              <div className="flex items-center gap-1 shrink-0">
                {[56, 120, 180, 360].map((fovPreset) => {
                  const active = Math.abs(telemetry.surfaceFovDeg - fovPreset) < 4;
                  return (
                    <button
                      key={fovPreset}
                      type="button"
                      onClick={() => onSetSurfaceFov(fovPreset)}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-sky-500/25 border-sky-400/55 text-sky-100'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {fovPreset}°
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="text-slate-400">
            드래그 시야 회전 · 휠/핀치 축소(360° 전천구) · 클릭 정보 · Esc 이륙
          </div>
        </div>
      ) : (
        <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleOrbitalAutoTour(!telemetry.orbitalAutoTour)}
                className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                  telemetry.orbitalAutoTour
                    ? 'bg-sky-500/20 border-sky-500/45 text-sky-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {telemetry.orbitalAutoTour ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3" />
                )}
                <span>저궤도 선회 {telemetry.orbitalAutoTour ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateOrbitalIllumination(
                    !telemetry.orbitalIlluminationAuto,
                    telemetry.orbitalIlluminationAzimuthDeg,
                    telemetry.orbitalIlluminationElevationDeg
                  )
                }
                className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                  !telemetry.orbitalIlluminationAuto
                    ? 'bg-amber-500/20 border-amber-500/45 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>
                  조명 각도: {telemetry.orbitalIlluminationAuto ? '실제 항성 방향' : '수동 위상'}
                </span>
              </button>

              {onAlignEclipse && (
                <>
                  <button
                    type="button"
                    disabled={!canAlignEclipse}
                    onClick={() => onAlignEclipse('solar')}
                    title={
                      canAlignEclipse
                        ? '카메라 유지 상태로 위성을 일식(0°) 위치에 정렬'
                        : '정렬할 위성이 없습니다'
                    }
                    className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                      canAlignEclipse
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25 cursor-pointer'
                        : 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>일식 보기</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canAlignEclipse}
                    onClick={() => onAlignEclipse('lunar')}
                    title={
                      canAlignEclipse
                        ? '카메라 유지 상태로 위성을 월식(180°) 위치에 정렬'
                        : '정렬할 위성이 없습니다'
                    }
                    className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                      canAlignEclipse
                        ? 'bg-rose-500/15 border-rose-400/45 text-rose-200 hover:bg-rose-500/25 cursor-pointer'
                        : 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>월식 보기</span>
                  </button>
                </>
              )}
            </div>

            <span className="text-[10px] text-slate-500">드래그 회전 · 휠 확대 · Esc 복귀</span>
          </div>

          {!telemetry.orbitalIlluminationAuto && (
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>조명 방위각</span>
                  <span className="font-mono-tabular text-amber-300">
                    {Math.round(telemetry.orbitalIlluminationAzimuthDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={telemetry.orbitalIlluminationAzimuthDeg}
                  onChange={(e) =>
                    onUpdateOrbitalIllumination(
                      false,
                      parseFloat(e.target.value),
                      telemetry.orbitalIlluminationElevationDeg
                    )
                  }
                  className="cosmos-slider amber w-full"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>조명 고도</span>
                  <span className="font-mono-tabular text-amber-300">
                    {Math.round(telemetry.orbitalIlluminationElevationDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-65}
                  max={65}
                  step={1}
                  value={telemetry.orbitalIlluminationElevationDeg}
                  onChange={(e) =>
                    onUpdateOrbitalIllumination(
                      false,
                      telemetry.orbitalIlluminationAzimuthDeg,
                      parseFloat(e.target.value)
                    )
                  }
                  className="cosmos-slider amber w-full"
                />
              </div>
            </div>
          )}
          {mag && (
            <div className="pt-1.5 border-t border-slate-800/70 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleMagneticFieldLines(!telemetry.showMagneticFieldLines)}
                    className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      telemetry.showMagneticFieldLines
                        ? 'bg-sky-500/20 border-sky-500/45 text-sky-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Magnet className="w-3 h-3" />
                    <span>자기력선</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleMagnetotail(!telemetry.showMagnetotail)}
                    className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      telemetry.showMagnetotail
                        ? 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Wind className="w-3 h-3" />
                    <span>자기꼬리</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleAurora(!telemetry.showAurora)}
                    className={`flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      telemetry.showAurora
                        ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>오로라</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-mono-tabular text-slate-400">
                <span className="text-sky-300">
                  자기장 {mag.strengthGauss < 0.1 ? mag.strengthGauss.toFixed(3) : mag.strengthGauss.toFixed(2)} G
                </span>
                <span className="text-slate-600">·</span>
                <span>기울기 {Math.round(mag.tiltDeg)}°</span>
                {mag.hasField && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span>자기권계면 {mag.standoffRp.toFixed(1)} Rₚ</span>
                  </>
                )}
                <span className="text-slate-600">·</span>
                {mag.hasField && mag.hasAtmosphere && mag.dominantGases.length > 0 ? (
                  <span className="flex items-center gap-1 text-slate-300">
                    <span
                      className="inline-block w-2 h-2 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(180deg, ${mag.dominantGases[0].secondaryHex}, ${mag.dominantGases[0].primaryHex})`,
                      }}
                    />
                    {mag.dominantGases.slice(0, 2).map((g) => g.formula).join('/')} 오로라
                  </span>
                ) : (
                  <span className="text-amber-300/90 font-sans">{mag.statusLabel}</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
