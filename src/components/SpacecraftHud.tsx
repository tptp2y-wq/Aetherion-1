import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Globe,
  LogOut,
  Navigation,
  Rocket,
} from 'lucide-react';
import { SpacecraftScale, TelemetrySnapshot } from '../types/universe';

interface SpacecraftHudProps {
  telemetry: TelemetrySnapshot;
  isMobileActive: boolean;
  onToggleView: () => void;
  onSetThrottle: (val: number) => void;
  onAutopilot: () => void;
  onLand: () => void;
  onExit: () => void;
  onVirtualInput: (
    patch: Partial<{ forward: number; strafe: number; vertical: number; boost: boolean }>
  ) => void;
}

const SCALE_LABELS: Record<SpacecraftScale, string> = {
  surface: '지표면 · 저궤도 비행',
  system: '항성계 항행',
  interstellar: '항성 간 항행',
  intergalactic: '은하 간 항행',
};

export const SpacecraftHud: React.FC<SpacecraftHudProps> = ({
  telemetry,
  isMobileActive,
  onToggleView,
  onSetThrottle,
  onAutopilot,
  onLand,
  onExit,
  onVirtualInput,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  if (!telemetry.spacecraftActive) return null;

  const targetName = telemetry.inspected?.name ?? null;
  const throttlePct = Math.round(telemetry.spacecraftThrottle * 100);

  return (
    <>
      {/* Minimal center flight reticle (non-interactive, high clarity) */}
      <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
        <div className="relative w-12 h-12 opacity-60">
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-3 h-px bg-sky-300" />
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-px bg-sky-300" />
          <div className="absolute left-1/2 top-0 -translate-x-1/2 h-3 w-px bg-sky-300" />
          <div className="absolute left-1/2 bottom-0 -translate-x-1/2 h-3 w-px bg-sky-300" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full border border-sky-200/90" />
        </div>
      </div>

      {/* Bottom centered collapsible flight console */}
      <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[min(680px,calc(100vw-1rem))] flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0B0F19]/95 border border-slate-800/90 text-[10px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          {collapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>{collapsed ? '우주선 계기판 펼치기' : '계기판 숨기기'}</span>
        </button>

        {!collapsed && (
          <div className="w-full rounded-xl bg-[#0B0F19]/95 border border-slate-800/90 shadow-2xl px-3.5 py-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Rocket className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] min-w-0">
                  <span className="font-semibold text-slate-100 whitespace-nowrap">
                    {SCALE_LABELS[telemetry.spacecraftScale]}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono-tabular text-sky-300 whitespace-nowrap">
                    속도 {telemetry.spacecraftSpeedLabel}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono-tabular text-amber-300 whitespace-nowrap">
                    거리 {telemetry.spacecraftAltLabel}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleView}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-medium bg-slate-900 border border-slate-700 text-slate-200 hover:border-sky-500/50 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3 h-3 text-sky-400" />
                  <span>{telemetry.spacecraftView === 'cockpit' ? '3인칭 기체' : '1인칭 조종석'}</span>
                </button>

                <button
                  type="button"
                  onClick={onAutopilot}
                  disabled={!targetName}
                  title={targetName ? `${targetName} 방향으로 오토파일럿 이동 (R)` : '목표 천체를 먼저 선택하세요'}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-medium border transition-colors whitespace-nowrap ${
                    targetName
                      ? 'bg-sky-500/15 border-sky-400/45 text-sky-200 hover:bg-sky-500/25 cursor-pointer'
                      : 'bg-slate-900/60 border-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Navigation className="w-3 h-3" />
                  <span className="truncate max-w-[110px]">
                    {targetName ? `${targetName} 이동` : '오토파일럿'}
                  </span>
                </button>

                {telemetry.spacecraftCanLand && (
                  <button
                    type="button"
                    onClick={onLand}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Globe className="w-3 h-3" />
                    <span>현재 위치 착륙</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onExit}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/30 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3 h-3" />
                  <span>종료</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-800/80">
              <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                <span className="text-[10px] text-slate-400 whitespace-nowrap">추진 출력</span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={telemetry.spacecraftThrottle}
                  onChange={(e) => onSetThrottle(parseFloat(e.target.value))}
                  className="cosmos-slider flex-1"
                />
                <span className="w-10 text-right text-[10px] font-mono-tabular text-slate-200">
                  {throttlePct >= 0 ? `+${throttlePct}` : throttlePct}%
                </span>
                <button
                  type="button"
                  onClick={() => onSetThrottle(0)}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  정지
                </button>
              </div>

              {!isMobileActive ? (
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 whitespace-nowrap">
                  <Compass className="w-3 h-3 text-slate-500" />
                  <span>드래그 조향 · W/A/S/D · Q/E 상하 · Shift 워프 · V 시점 · R 자동항행</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 w-full justify-between">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ strafe: -1 })}
                      onPointerUp={() => onVirtualInput({ strafe: 0 })}
                      onPointerLeave={() => onVirtualInput({ strafe: 0 })}
                      className="min-w-[40px] min-h-[38px] rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-200"
                    >
                      좌
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ forward: 1 })}
                      onPointerUp={() => onVirtualInput({ forward: 0 })}
                      onPointerLeave={() => onVirtualInput({ forward: 0 })}
                      className="min-w-[44px] min-h-[38px] rounded-md bg-sky-500/20 border border-sky-400/50 text-xs text-sky-200 font-semibold"
                    >
                      전진
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ forward: -1 })}
                      onPointerUp={() => onVirtualInput({ forward: 0 })}
                      onPointerLeave={() => onVirtualInput({ forward: 0 })}
                      className="min-w-[44px] min-h-[38px] rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-200"
                    >
                      후진
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ strafe: 1 })}
                      onPointerUp={() => onVirtualInput({ strafe: 0 })}
                      onPointerLeave={() => onVirtualInput({ strafe: 0 })}
                      className="min-w-[40px] min-h-[38px] rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-200"
                    >
                      우
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ vertical: 1 })}
                      onPointerUp={() => onVirtualInput({ vertical: 0 })}
                      onPointerLeave={() => onVirtualInput({ vertical: 0 })}
                      className="min-w-[40px] min-h-[38px] rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-200"
                    >
                      상
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ vertical: -1 })}
                      onPointerUp={() => onVirtualInput({ vertical: 0 })}
                      onPointerLeave={() => onVirtualInput({ vertical: 0 })}
                      className="min-w-[40px] min-h-[38px] rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-200"
                    >
                      하
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => onVirtualInput({ boost: true })}
                      onPointerUp={() => onVirtualInput({ boost: false })}
                      onPointerLeave={() => onVirtualInput({ boost: false })}
                      className="min-w-[48px] min-h-[38px] rounded-md bg-amber-500/20 border border-amber-400/50 text-xs text-amber-200 font-semibold"
                    >
                      워프
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
};
