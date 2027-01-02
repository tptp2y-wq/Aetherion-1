import React from 'react';
import { Moon, Play, Sun, X } from 'lucide-react';
import { EclipseSeekState } from '../types/universe';

interface EclipseSeekBarProps {
  seek: EclipseSeekState | null;
  onCancel: () => void;
  onResumePlay: () => void;
}

export const EclipseSeekBar: React.FC<EclipseSeekBarProps> = ({
  seek,
  onCancel,
  onResumePlay,
}) => {
  if (!seek) return null;

  const isSolar = seek.mode === 'solar';
  const isArrived = seek.status === 'arrived';
  const accentText = isSolar ? 'text-amber-300' : 'text-rose-300';
  const barFill = isSolar ? 'bg-amber-400' : 'bg-rose-400';
  const statusLabel = isArrived
    ? `${isSolar ? '일식' : '월식'} 시작점 도달 · 정지됨`
    : seek.status === 'approaching'
    ? `접촉 임박 감속 중 · ${seek.moonName}`
    : `교점 회귀 고속 진행 중 · ${seek.moonName}`;

  const simDays =
    seek.simDaysElapsed >= 365
      ? `${(seek.simDaysElapsed / 365.25).toFixed(2)}년`
      : seek.simDaysElapsed >= 1
      ? `${seek.simDaysElapsed.toFixed(1)}일`
      : `${(seek.simDaysElapsed * 24).toFixed(1)}시간`;

  return (
    <div className="pointer-events-auto fixed bottom-20 left-1/2 -translate-x-1/2 z-30 w-[min(460px,calc(100vw-1.5rem))] rounded-xl bg-[#0B0F19]/95 border border-slate-700/90 shadow-2xl px-3.5 py-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className={`flex items-center gap-1.5 font-semibold min-w-0 ${accentText}`}>
          {isSolar ? <Sun className="w-3.5 h-3.5 shrink-0" /> : <Moon className="w-3.5 h-3.5 shrink-0" />}
          <span className="truncate">{statusLabel}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isArrived ? (
            <button
              type="button"
              onClick={onResumePlay}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              <span>식 진행 재생</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onCancel}
            aria-label={isArrived ? '알림 닫기' : '식 탐색 중단'}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium bg-slate-900 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap"
          >
            <X className="w-3 h-3" />
            <span>{isArrived ? '닫기' : '중단'}</span>
          </button>
        </div>
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-950 overflow-hidden">
        <div
          className={`h-full transition-all duration-100 ${barFill}`}
          style={{ width: `${Math.round(Math.max(4, Math.min(100, seek.progress * 100)))}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-tabular text-slate-400">
        <span>
          경과 {simDays} · 위상 오차 {seek.phaseErrDeg.toFixed(1)}° · 황위 {seek.eclipticLatDeg.toFixed(1)}°
        </span>
        <span className="text-slate-300">{Math.round(seek.progress * 100)}%</span>
      </div>
    </div>
  );
};
