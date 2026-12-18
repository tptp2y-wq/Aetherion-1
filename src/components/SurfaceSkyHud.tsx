import React from 'react';
import { Compass, Globe, LogOut, Orbit } from 'lucide-react';
import { solvePlanetAtmosphere } from '../simulation/planetAtmosphere';
import { formatPlanetTimeSpeed } from '../simulation/universeConstants';
import { PlanetOrbit, StarEntity, TelemetrySnapshot } from '../types/universe';

interface SurfaceSkyHudProps {
  telemetry: TelemetrySnapshot;
  hostStar: StarEntity;
  planet: PlanetOrbit;
  isMobileActive: boolean;
  onSwitchToSurface: () => void;
  onSwitchToOrbit: () => void;
  onExit: () => void;
}

export const SurfaceSkyHud: React.FC<SurfaceSkyHudProps> = ({
  telemetry,
  hostStar,
  planet,
  isMobileActive,
  onSwitchToSurface,
  onSwitchToOrbit,
  onExit,
}) => {
  const mode = telemetry.planetViewMode;
  if (mode === 'none') return null;

  const isSurface = mode === 'planet_surface';
  const atmo = solvePlanetAtmosphere(planet, hostStar);
  const tempC = atmo.surfaceTempK - 273.15;
  const az = ((Math.round(telemetry.surfaceAzimuthDeg) % 360) + 360) % 360;
  const el = Math.round(telemetry.surfaceElevationDeg);

  return (
    <div
      className={`pointer-events-auto fixed z-20 rounded-xl bg-[#0B0F19]/94 border border-slate-800/90 shadow-2xl ${
        isMobileActive
          ? 'inset-x-2.5 top-12 px-3 py-2'
          : 'top-16 right-5 w-auto max-w-[440px] px-3.5 py-2.5'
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
            <span className="text-slate-600">·</span>
            <span className="text-[11px] font-medium text-sky-300 shrink-0">
              {isSurface ? '지표면 천구 관측' : '근접 궤도 선회'}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-slate-300">
            <span className="text-amber-300">
              {Math.round(atmo.surfaceTempK)} K ({tempC >= 0 ? `+${Math.round(tempC)}` : Math.round(tempC)}°C)
            </span>
            <span className="text-slate-600">·</span>
            <span>{atmo.totalPressureBar.toFixed(atmo.totalPressureBar < 0.1 ? 3 : 2)} bar</span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">{atmo.phaseLabel}</span>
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
                <span>궤도로</span>
              </>
            ) : (
              <>
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span>지표 착륙</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExit}
            title="우주 탐색으로 돌아가기 (Esc)"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-500/20 border border-amber-500/45 text-amber-200 hover:bg-amber-500/30 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>이륙</span>
          </button>
        </div>
      </div>

      {isSurface && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
          <span className="font-mono-tabular text-slate-300">
            방위 {az}° · 고도 {el >= 0 ? `+${el}` : el}° · 배속 {formatPlanetTimeSpeed(telemetry.planetTimeSpeedSecPerSec)}
          </span>
          <span className="text-slate-400">
            드래그 시야 회전 · 클릭 정보 · 더블클릭 천체로 이동 · Esc 이륙
          </span>
        </div>
      )}
    </div>
  );
};
