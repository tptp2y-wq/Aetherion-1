import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Dices,
  EyeOff,
  Film,
  HelpCircle,
  Rocket,
  Settings,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  formatCosmicTimeSpan,
  formatLargeStarCount,
  WAVELENGTH_BANDS,
} from '../simulation/universeConstants';
import { CosmicScale, TelemetrySnapshot, WavelengthBand } from '../types/universe';

interface TopTelemetryBarProps {
  telemetry: TelemetrySnapshot;
  expansionEnabled: boolean;
  wavelengthBands: WavelengthBand[];
  falseColorWavelength: boolean;
  showDarkMatter: boolean;
  gravitationalLensing: boolean;
  isMobileActive: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onHideAllUi: () => void;
  onToggleMobileQuick: () => void;
  onOpenSaveModal: () => void;
  onOpenPresets: () => void;
  onStartAdMode: () => void;
  onOpenSettings: () => void;
  onToggleHelp: () => void;
  onChangeUniverseSeed: (seed: number) => void;
  onRandomizeUniverseSeed: () => void;
  onToggleSpacecraft?: () => void;
}

const SCALE_LABELS: Record<CosmicScale, string> = {
  stellar: '항성 근접 영역',
  galaxy: '은하 영역',
  cosmic_web: '우주 거대구조',
};

export const TopTelemetryBar: React.FC<TopTelemetryBarProps> = ({
  telemetry,
  expansionEnabled,
  wavelengthBands,
  falseColorWavelength,
  showDarkMatter,
  gravitationalLensing,
  isMobileActive,
  collapsed,
  onToggleCollapse,
  onHideAllUi,
  onToggleMobileQuick,
  onOpenSaveModal,
  onOpenPresets,
  onStartAdMode,
  onOpenSettings,
  onToggleHelp,
  onChangeUniverseSeed,
  onRandomizeUniverseSeed,
  onToggleSpacecraft,
}) => {
  const [seedDraft, setSeedDraft] = useState(String(telemetry.universeSeed ?? 421337));

  useEffect(() => {
    setSeedDraft(String(telemetry.universeSeed ?? 421337));
  }, [telemetry.universeSeed]);

  const commitSeed = () => {
    const cleaned = seedDraft.replace(/[^\d]/g, '');
    if (!cleaned) {
      setSeedDraft(String(telemetry.universeSeed ?? 421337));
      return;
    }
    const parsed = parseInt(cleaned, 10);
    if (!Number.isFinite(parsed)) {
      setSeedDraft(String(telemetry.universeSeed ?? 421337));
      return;
    }
    const nextSeed = (Math.abs(Math.trunc(parsed)) >>> 0) % 1000000000;
    setSeedDraft(String(nextSeed));
    if (nextSeed !== telemetry.universeSeed) {
      onChangeUniverseSeed(nextSeed);
    }
  };

  const activeLabels = WAVELENGTH_BANDS.filter((w) => wavelengthBands.includes(w.id)).map(
    (w) => w.shortLabel
  );
  const waveLabel =
    activeLabels.length === 0
      ? '가시광'
      : activeLabels.length <= 2
      ? activeLabels.join('+')
      : `${activeLabels.slice(0, 2).join('+')}+${activeLabels.length - 2}`;

  const totalStarLabel = formatLargeStarCount(
    Math.max(telemetry.starCount, telemetry.visualStarCount)
  );

  if (collapsed) {
    return (
      <header
        data-safe-top="true"
        className={`pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 ${
          isMobileActive ? 'px-2.5 py-2' : 'px-5 py-3.5'
        }`}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="상단 바 펼치기"
          title="상단 바 펼치기"
          className={`pointer-events-auto flex items-center gap-1.5 ${
            isMobileActive ? 'px-3 min-h-[40px]' : 'px-3 py-1.5'
          } rounded-lg bg-[#0B0F19]/92 border border-slate-800/90 text-xs font-display font-bold text-slate-100 hover:border-slate-700 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <span>Aetherion</span>
          <ChevronDown className="w-3.5 h-3.5 text-sky-400" />
        </button>

        <button
          type="button"
          onClick={onHideAllUi}
          aria-label="전체 UI 숨기기"
          title="전체 UI 숨기기 (H)"
          className={`pointer-events-auto flex items-center gap-1.5 ${
            isMobileActive ? 'px-2.5 min-h-[40px]' : 'px-2.5 py-1.5'
          } rounded-lg bg-[#0B0F19]/92 border border-slate-800/90 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <EyeOff className="w-3.5 h-3.5 text-slate-400" />
          <span className="hidden sm:inline">UI 숨김</span>
        </button>
      </header>
    );
  }

  return (
    <header
      data-safe-top="true"
      className={`pointer-events-none fixed top-0 left-0 right-0 z-20 flex flex-wrap items-start justify-between gap-2 max-w-full ${
        isMobileActive ? 'px-2.5 py-2' : 'px-4 py-2.5'
      }`}
    >
      <div
        className={`pointer-events-auto flex flex-wrap items-center gap-x-2.5 gap-y-0.5 bg-[#0B0F19]/92 border border-slate-800/90 rounded-lg min-w-0 max-w-full ${
          isMobileActive ? 'px-2.5 py-1.5 flex-1' : 'px-3.5 py-1.5 flex-1 basis-[260px]'
        }`}
      >
        <span
          className={`font-display font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 ${
            isMobileActive ? 'text-xs' : 'text-sm xl:text-base'
          }`}
        >
          {isMobileActive ? 'Aetherion' : 'Aetherion Cosmos'}
        </span>
        <span className="text-slate-700 hidden sm:inline shrink-0" aria-hidden="true">
          |
        </span>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] xl:text-xs text-slate-300 font-mono-tabular min-w-0">
          <span className="text-sky-400 font-medium whitespace-nowrap">
            {SCALE_LABELS[telemetry.scale]}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="whitespace-nowrap">{telemetry.distanceLabel}</span>
          <span className="text-slate-600 hidden md:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden md:inline text-slate-300 whitespace-nowrap">
            은하 {telemetry.galaxyCount.toLocaleString()} · 실렌더{' '}
            {formatLargeStarCount(telemetry.renderedGpuStarCount ?? 0)} / {totalStarLabel}{' '}
            (편집 {telemetry.starCount.toLocaleString()})
          </span>
          <span className="text-slate-600 hidden xl:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden xl:inline text-slate-400 whitespace-nowrap">
            {telemetry.cosmicAgeGyr.toFixed(3)} Gyr (+
            {formatCosmicTimeSpan(telemetry.timeline.currentTime)}) · a{' '}
            {telemetry.scaleFactor.toFixed(3)} · {waveLabel}
            {wavelengthBands.some((b) => b !== 'optical')
              ? falseColorWavelength
                ? ' (의사색)'
                : ' (광도단색)'
              : ''}
            {gravitationalLensing ? ' · 렌즈' : ''}
            {showDarkMatter ? ' · 암흑물질' : ''}
            {expansionEnabled ? ' · 팽창' : ''}
          </span>
        </div>
      </div>

      <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 max-w-full min-w-0">
        <button
          type="button"
          onClick={onToggleMobileQuick}
          title="모바일 최적화 모드 빠른 전환"
          className={`flex items-center gap-1 ${
            isMobileActive ? 'px-2 min-h-[38px]' : 'px-2 py-1.5'
          } rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isMobileActive
              ? 'bg-teal-500/20 border-teal-500/45 text-teal-200'
              : 'bg-[#0B0F19]/92 border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-teal-400" />
          <span className="hidden 2xl:inline">모바일</span>
        </button>

        {onToggleSpacecraft && (
          <button
            type="button"
            onClick={onToggleSpacecraft}
            title="우주선 자유 비행 모드 전환 (관측 지점·항성·은하 간 이동)"
            className={`flex items-center gap-1 ${
              isMobileActive ? 'px-2 min-h-[38px]' : 'px-2.5 py-1.5'
            } rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              telemetry.spacecraftActive
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-[#0B0F19]/92 border-slate-800/90 text-slate-200 hover:text-white hover:border-sky-400/50'
            }`}
          >
            <Rocket className={`w-3.5 h-3.5 ${telemetry.spacecraftActive ? 'text-emerald-300' : 'text-sky-400'}`} />
            <span className="hidden sm:inline">{telemetry.spacecraftActive ? '비행 중' : '우주선'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onStartAdMode}
          title="자동 카메라 광고 영상 재생"
          className={`flex items-center gap-1 ${
            isMobileActive ? 'px-2 min-h-[38px]' : 'px-2.5 py-1.5'
          } rounded-lg text-xs font-medium bg-sky-500/15 border border-sky-400/40 text-sky-200 hover:bg-sky-500/25 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <Film className="w-3.5 h-3.5 text-sky-300" />
          <span className="hidden lg:inline">광고 영상</span>
          <span className="hidden sm:inline lg:hidden">광고</span>
        </button>

        <div
          className={`flex items-center rounded-lg bg-[#0B0F19]/92 border border-slate-800/90 overflow-hidden shrink-0 ${
            isMobileActive ? 'h-[38px]' : 'h-[32px]'
          }`}
          title="전체 우주 시드 (은하·항성·행성 전체 재생성)"
        >
          <span className="hidden 2xl:inline pl-2 pr-1 text-[10px] font-medium text-slate-400 whitespace-nowrap select-none">
            시드
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={seedDraft}
            onChange={(e) => setSeedDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
            onBlur={commitSeed}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.currentTarget as HTMLInputElement).blur();
              } else if (e.key === 'Escape') {
                setSeedDraft(String(telemetry.universeSeed ?? 421337));
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            aria-label="전체 우주 시드 번호"
            className={`${
              isMobileActive ? 'w-[58px] text-[11px] px-1.5' : 'w-[70px] text-xs px-1.5'
            } h-full bg-transparent text-slate-100 font-mono-tabular text-right focus:outline-none focus:bg-slate-900/90`}
          />
          <button
            type="button"
            onClick={onRandomizeUniverseSeed}
            aria-label="전체 우주 시드 무작위 변경"
            title="전체 우주 시드 무작위 변경"
            className="px-2 h-full border-l border-slate-800/90 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200 transition-colors flex items-center justify-center cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenPresets}
          className={`flex items-center gap-1 ${
            isMobileActive ? 'px-2 min-h-[38px]' : 'px-2.5 py-1.5'
          } rounded-lg text-xs font-medium bg-[#0B0F19]/92 border border-slate-800/90 text-slate-200 hover:text-white hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>프리셋</span>
        </button>

        <button
          type="button"
          onClick={onOpenSaveModal}
          className={`flex items-center gap-1 ${
            isMobileActive ? 'px-2 min-h-[38px]' : 'px-2.5 py-1.5'
          } rounded-lg text-xs font-medium bg-[#0B0F19]/92 border border-slate-800/90 text-slate-200 hover:text-white hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <Bookmark className="w-3.5 h-3.5 text-sky-400" />
          <span className="hidden 2xl:inline">저장 / 불러오기</span>
          <span className="2xl:hidden">저장</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="설정"
          className={`flex items-center gap-1 ${
            isMobileActive ? 'px-2 min-h-[38px]' : 'px-2.5 py-1.5'
          } rounded-lg text-xs font-medium bg-[#0B0F19]/92 border border-slate-800/90 text-slate-200 hover:text-white hover:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <Settings className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden lg:inline">설정</span>
        </button>

        <button
          type="button"
          onClick={onToggleHelp}
          aria-label="조작 안내"
          title="조작 안내"
          className={`flex items-center justify-center ${
            isMobileActive ? 'w-[38px] h-[38px]' : 'w-8 h-8'
          } rounded-lg bg-[#0B0F19]/92 border border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700 transition-colors shrink-0 cursor-pointer`}
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onHideAllUi}
          aria-label="전체 UI 숨기기"
          title="전체 UI 숨기기 (H)"
          className={`flex items-center justify-center ${
            isMobileActive ? 'w-[38px] h-[38px]' : 'w-8 h-8'
          } rounded-lg bg-[#0B0F19]/92 border border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700 transition-colors shrink-0 cursor-pointer`}
        >
          <EyeOff className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="상단 바 접기"
          title="상단 바 접기"
          className={`flex items-center justify-center ${
            isMobileActive ? 'w-[38px] h-[38px]' : 'w-8 h-8'
          } rounded-lg bg-[#0B0F19]/92 border border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700 transition-colors shrink-0 cursor-pointer`}
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
