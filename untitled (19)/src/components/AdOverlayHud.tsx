import React, { useRef } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Music,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AdExportEncodeMode,
  AdExportFps,
  AdExportResolution,
  AdExportSettings,
  OfflineExportProgress,
} from '../ad/adOfflineExporter';
import {
  AD_VARIANT_ORDER,
  AD_VARIANTS,
  AdAspectRatio,
  AdSceneSpec,
  AdTitleCardState,
  AdVariantId,
  AdVariantSpec,
  formatAdClock,
} from '../ad/adStoryboard';
import { AD_FONT_BODY, AD_FONT_DISPLAY, AD_FONT_MONO } from '../ad/adTypography';
import { CustomAdAudio } from '../ad/ambientAudio';
import { AD_MUSIC_TRACKS, AdMusicTrackId } from '../ad/musicCatalog';

interface AdOverlayHudProps {
  variant: AdVariantSpec;
  aspect: AdAspectRatio;
  scene: AdSceneSpec;
  sceneIndex: number;
  elapsedSec: number;
  captionOpacity: number;
  veilAlpha: number;
  titleCard: AdTitleCardState | null;
  dynamicNote?: string;
  isPaused: boolean;
  isMuted: boolean;
  musicTrackId: AdMusicTrackId;
  musicVolume: number;
  sceneChimeEnabled: boolean;
  customAudio: CustomAdAudio | null;
  musicMenuOpen: boolean;
  audioUploadError: string | null;
  isRecording: boolean;
  recordingElapsedSec: number;
  recordingSupported: boolean;
  exportSettings: AdExportSettings;
  exportMenuOpen: boolean;
  exportOutputPreview: string;
  exportProgress: OfflineExportProgress | null;
  showTitleLink: boolean;
  titleLinkText: string;
  notice: string | null;
  onSelectVariant: (variantId: AdVariantId) => void;
  onSelectAspect: (aspect: AdAspectRatio) => void;
  onTogglePause: () => void;
  onPrevScene: () => void;
  onNextScene: () => void;
  onSeekTime: (timeSec: number) => void;
  onToggleMute: () => void;
  onToggleMusicMenu: () => void;
  onSelectMusicTrack: (trackId: AdMusicTrackId) => void;
  onChangeMusicVolume: (volume: number) => void;
  onToggleSceneChime: () => void;
  onUploadCustomAudio: (file: File) => void;
  onRemoveCustomAudio: () => void;
  onToggleExportMenu: () => void;
  onUpdateExportSettings: (patch: Partial<AdExportSettings>) => void;
  onToggleShowTitleLink: () => void;
  onChangeTitleLinkText: (text: string) => void;
  onStartOrCancelExport: () => void;
  onExit: () => void;
}

const FPS_OPTIONS: Array<{ value: AdExportFps; label: string }> = [
  { value: 24, label: '24 fps (고속)' },
  { value: 30, label: '30 fps (기본)' },
];

const RES_OPTIONS: Array<{ value: AdExportResolution; label: string }> = [
  { value: '720p', label: '720p' },
  { value: '1080p', label: '1080p' },
  { value: 'native', label: '원본' },
];

const ENCODE_OPTIONS: Array<{ value: AdExportEncodeMode; label: string }> = [
  { value: 'hardware', label: '하드웨어 가속 우선' },
  { value: 'quality', label: '화질 우선' },
];

export const AdOverlayHud: React.FC<AdOverlayHudProps> = ({
  variant,
  aspect,
  scene,
  sceneIndex,
  elapsedSec,
  captionOpacity,
  veilAlpha,
  titleCard,
  dynamicNote,
  isPaused,
  isMuted,
  musicTrackId,
  musicVolume,
  sceneChimeEnabled,
  customAudio,
  musicMenuOpen,
  audioUploadError,
  isRecording,
  recordingElapsedSec,
  recordingSupported,
  exportSettings,
  exportMenuOpen,
  exportOutputPreview,
  exportProgress,
  showTitleLink,
  titleLinkText,
  notice,
  onSelectVariant,
  onSelectAspect,
  onTogglePause,
  onPrevScene,
  onNextScene,
  onSeekTime,
  onToggleMute,
  onToggleMusicMenu,
  onSelectMusicTrack,
  onChangeMusicVolume,
  onToggleSceneChime,
  onUploadCustomAudio,
  onRemoveCustomAudio,
  onToggleExportMenu,
  onUpdateExportSettings,
  onToggleShowTitleLink,
  onChangeTitleLinkText,
  onStartOrCancelExport,
  onExit,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isExporting = exportProgress !== null;
  const isPortrait = aspect === '9:16';
  const progressPct = Math.max(0, Math.min(100, (elapsedSec / variant.durationSec) * 100));
  const sceneNum = String(sceneIndex + 1).padStart(2, '0');
  const totalNum = String(variant.scenes.length).padStart(2, '0');
  const eyebrowText = dynamicNote
    ? `${sceneNum} / ${totalNum} · ${dynamicNote}`
    : `${sceneNum} / ${totalNum} · ${scene.chapterLabel}`;
  const activeTrackShortLabel =
    musicTrackId === 'custom' && customAudio
      ? '내 음악'
      : AD_MUSIC_TRACKS.find((t) => t.id === musicTrackId)?.shortLabelKo ?? '배경음악';

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekTime(ratio * variant.durationSec);
  };

  const phaseLabel =
    exportProgress?.phase === 'fonts'
      ? '웹폰트 로딩 확인 중'
      : exportProgress?.phase === 'audio'
      ? '오디오 트랙 오프라인 합성 중'
      : exportProgress?.phase === 'finalizing'
      ? 'WebM 파일 병합 중'
      : exportProgress?.phase === 'preparing'
      ? `내보내기 준비 중 (${exportProgress.outputLabel})`
      : `무렉 프레임 렌더링 중 (${exportProgress?.outputLabel ?? ''})`;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* Smooth dip-to-space transition veil matching exported video 1:1 */}
      {veilAlpha > 0.008 && (
        <div
          className="pointer-events-none fixed inset-0 z-0 bg-[#04060B]"
          style={{ opacity: veilAlpha }}
          aria-hidden="true"
        />
      )}

      {/* Centered Opening / Ending Aetherion Cosmos Title Card (matching canvas typography 1:1) */}
      {titleCard && titleCard.opacity > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-6"
          style={{
            opacity: titleCard.opacity,
            background:
              titleCard.kind === 'ending'
                ? 'radial-gradient(circle at center, rgba(4,6,11,0.72) 0%, rgba(4,6,11,0.42) 55%, rgba(4,6,11,0.14) 100%)'
                : 'radial-gradient(circle at center, rgba(4,6,11,0.56) 0%, rgba(4,6,11,0.24) 50%, rgba(4,6,11,0) 100%)',
          }}
        >
          <div
            className="text-center max-w-3xl"
            style={{
              transform: `translateY(${isPortrait ? '-4vh' : '-2vh'})`,
            }}
          >
            <p
              className="text-sky-300/95 uppercase mb-3"
              style={{
                fontFamily: AD_FONT_MONO,
                fontSize: isPortrait ? '11px' : '12px',
                fontWeight: 500,
                letterSpacing: isPortrait ? '0.22em' : '0.32em',
              }}
            >
              {titleCard.kind === 'opening'
                ? 'INTERACTIVE UNIVERSE SIMULATOR'
                : 'EXPLORE BEYOND HORIZONS'}
            </p>
            <h1
              className="text-slate-50 font-bold leading-[1.08]"
              style={{
                fontFamily: AD_FONT_DISPLAY,
                fontSize: isPortrait
                  ? 'clamp(2.1rem, 7vw, 3.2rem)'
                  : 'clamp(2.6rem, 5.2vw, 4.4rem)',
                letterSpacing: '-0.025em',
                textShadow: '0 0 28px rgba(56, 189, 248, 0.24)',
              }}
            >
              {titleCard.title}
            </h1>
            <div className="mx-auto my-4 h-[2px] w-24 bg-sky-400/75" />
            <p
              className="text-slate-200/95"
              style={{
                fontFamily: AD_FONT_BODY,
                fontSize: isPortrait ? '0.95rem' : '1.1rem',
                letterSpacing: '-0.01em',
              }}
            >
              {titleCard.taglineKo}
            </p>
            {titleCard.linkText && (
              <p
                className="mt-3 break-all"
                style={{
                  fontFamily: AD_FONT_MONO,
                  fontSize: isPortrait ? '0.78rem' : '0.9rem',
                  fontWeight: 500,
                  letterSpacing: '0.06em',
                  color: 'rgba(125, 211, 252, 0.96)',
                }}
              >
                {titleCard.linkText}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Top-right compact ad controls (no backdrop-blur over WebGL) */}
      <div className="relative z-20 flex flex-col items-end p-3 sm:p-4 gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 bg-[#0B0F19]/92 border border-slate-800/90 rounded-lg px-1.5 py-1.5">
          {/* 3-version segmented selector */}
          <div className="flex items-center bg-slate-950/70 rounded-md p-0.5 border border-slate-800/70">
            {AD_VARIANT_ORDER.map((vid) => {
              const spec = AD_VARIANTS[vid];
              const active = variant.id === vid;
              return (
                <button
                  key={vid}
                  type="button"
                  disabled={isExporting || isRecording}
                  onClick={() => onSelectVariant(vid)}
                  title={spec.descriptionKo}
                  className={`h-7 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-sky-500/22 text-sky-200'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {spec.shortLabelKo}
                </button>
              );
            })}
          </div>

          {/* Aspect ratio selector (16:9 / 9:16) */}
          <div className="flex items-center bg-slate-950/70 rounded-md p-0.5 border border-slate-800/70">
            {(['16:9', '9:16'] as AdAspectRatio[]).map((ratio) => {
              const active = aspect === ratio;
              return (
                <button
                  key={ratio}
                  type="button"
                  disabled={isExporting || isRecording}
                  onClick={() => onSelectAspect(ratio)}
                  title={ratio === '9:16' ? '세로 숏폼 비율 (9:16)' : '가로 와이드 비율 (16:9)'}
                  className={`h-7 px-2 rounded text-[11px] font-mono-tabular font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-slate-700/80 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {ratio}
                </button>
              );
            })}
          </div>

          <span className="h-4 w-px bg-slate-800 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={onPrevScene}
            disabled={isExporting}
            title="이전 장면 (←)"
            aria-label="이전 장면"
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            disabled={isExporting}
            title={isPaused ? '재생 (Space)' : '일시정지 (Space)'}
            aria-label={isPaused ? '재생' : '일시정지'}
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate-100 hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onNextScene}
            disabled={isExporting}
            title="다음 장면 (→)"
            aria-label="다음 장면"
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <span className="h-4 w-px bg-slate-800 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleMute}
            disabled={isExporting}
            title={isMuted ? '소리 켜기 (M)' : '음소거 (M)'}
            aria-label={isMuted ? '소리 켜기' : '음소거'}
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-sky-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMusicMenu}
            disabled={isExporting}
            title="저작권 프리 배경음악 선택 및 내 음악 업로드"
            className={`flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              musicMenuOpen
                ? 'bg-sky-500/20 text-sky-100 border border-sky-500/40'
                : 'text-slate-200 hover:text-white hover:bg-slate-800/80 border border-transparent'
            }`}
          >
            <Music className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">{activeTrackShortLabel}</span>
          </button>

          {/* Export / Cancel button */}
          <button
            type="button"
            onClick={isExporting || isRecording ? onStartOrCancelExport : onToggleExportMenu}
            disabled={!recordingSupported && !isRecording && !isExporting}
            title={
              isExporting || isRecording
                ? '영상 생성 중지 (R)'
                : '화질·프레임·하드웨어 가속 옵션으로 WebM 저장'
            }
            className={`flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              isExporting || isRecording
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                : exportMenuOpen
                ? 'bg-sky-500/20 text-sky-100 border border-sky-500/40'
                : 'text-slate-200 hover:text-white hover:bg-slate-800/80 border border-transparent'
            }`}
          >
            {isExporting ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span className="font-mono-tabular">취소 {exportProgress.percent}%</span>
              </>
            ) : isRecording ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span className="font-mono-tabular">중지 {formatAdClock(recordingElapsedSec)}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <span>무렉 저장</span>
              </>
            )}
          </button>

          <span className="h-4 w-px bg-slate-800 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={onExit}
            title="광고 종료 (Esc)"
            className="flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>종료</span>
          </button>
        </div>

        {/* Background Music Selector Popover */}
        {musicMenuOpen && !isExporting && (
          <div className="pointer-events-auto w-[304px] rounded-lg bg-[#0B0F19]/96 border border-slate-700/90 p-3.5 text-xs text-slate-200 shadow-2xl">
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-semibold text-slate-100">배경음악 선택</span>
              <span className="text-[10.5px] text-sky-300">저작권 프리</span>
            </div>

            <div className="space-y-1">
              {AD_MUSIC_TRACKS.map((track) => {
                const selected = musicTrackId === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => onSelectMusicTrack(track.id)}
                    className={`w-full flex items-start justify-between gap-2 text-left rounded-md px-2.5 py-2 border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sky-500/18 border-sky-500/45 text-slate-50'
                        : 'bg-slate-950/50 border-slate-800/80 text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium truncate">{track.titleKo}</span>
                      </div>
                      <p className="text-[10.5px] text-slate-400 truncate mt-0.5">
                        {track.bpmLabel} · {track.subtitleKo}
                      </p>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" />}
                  </button>
                );
              })}

              {/* User Uploaded Local Audio Track */}
              {customAudio && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-2 border transition-colors ${
                    musicTrackId === 'custom'
                      ? 'bg-sky-500/18 border-sky-500/45 text-slate-50'
                      : 'bg-slate-950/50 border-slate-800/80 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectMusicTrack('custom')}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium truncate">{customAudio.name}</span>
                    </div>
                    <p className="text-[10.5px] font-mono-tabular text-slate-400 mt-0.5">
                      내 파일 · {formatAdClock(customAudio.durationSec)}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {musicTrackId === 'custom' && (
                      <Check className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    <button
                      type="button"
                      onClick={onRemoveCustomAudio}
                      title="업로드 파일 제거"
                      aria-label="업로드 파일 제거"
                      className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onUploadCustomAudio(file);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2 w-full h-8 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/90 text-slate-200 hover:text-white text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              <span>내 음악 파일 올리기 (MP3·WAV 등)</span>
            </button>

            {audioUploadError && (
              <p className="mt-1.5 text-[10.5px] text-rose-300 leading-snug">
                {audioUploadError}
              </p>
            )}

            <div className="mt-3 pt-2.5 border-t border-slate-800/90 space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-400">음악 볼륨</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(musicVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(musicVolume * 100)}
                  onChange={(e) => onChangeMusicVolume(Number(e.target.value) / 100)}
                  aria-label="배경음악 볼륨"
                  className="cosmos-slider w-full"
                />
              </div>

              <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                <span>장면 전환 효과음(차임)</span>
                <input
                  type="checkbox"
                  checked={sceneChimeEnabled}
                  onChange={onToggleSceneChime}
                  className="accent-sky-400 cursor-pointer"
                />
              </label>

              <p className="text-[10.5px] leading-relaxed text-slate-400">
                모든 내장 곡은 100% 저작권 프리 오리지널 음악이며, 저장되는 WebM 영상에 선택한 음악과 볼륨이 자동 합성됩니다.
              </p>
            </div>
          </div>
        )}

        {/* Compact Export Settings Popover */}
        {exportMenuOpen && !isExporting && !isRecording && (
          <div className="pointer-events-auto w-[280px] rounded-lg bg-[#0B0F19]/96 border border-slate-700/90 p-3.5 text-xs text-slate-200 shadow-2xl">
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-semibold text-slate-100">무렉 영상 저장 옵션</span>
              <span className="font-mono-tabular text-[11px] text-sky-300">
                {variant.shortLabelKo} · {aspect}
              </span>
            </div>

            <div className="space-y-2.5">
              <div>
                <p className="text-[11px] text-slate-400 mb-1">프레임레이트</p>
                <div className="grid grid-cols-2 gap-1 bg-slate-950/80 p-0.5 rounded-md border border-slate-800">
                  {FPS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateExportSettings({ fps: opt.value })}
                      className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        exportSettings.fps === opt.value
                          ? 'bg-sky-500/25 text-sky-100'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] text-slate-400 mb-1">해상도</p>
                <div className="grid grid-cols-3 gap-1 bg-slate-950/80 p-0.5 rounded-md border border-slate-800">
                  {RES_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateExportSettings({ resolution: opt.value })}
                      className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        exportSettings.resolution === opt.value
                          ? 'bg-sky-500/25 text-sky-100'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] text-slate-400 mb-1">인코딩 모드</p>
                <div className="grid grid-cols-2 gap-1 bg-slate-950/80 p-0.5 rounded-md border border-slate-800">
                  {ENCODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onUpdateExportSettings({ encodeMode: opt.value })}
                      className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        exportSettings.encodeMode === opt.value
                          ? 'bg-sky-500/25 text-sky-100'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-1.5 border-t border-slate-800/90 space-y-2">
                <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                  <span>처음/마지막에 링크 표시</span>
                  <input
                    type="checkbox"
                    checked={showTitleLink}
                    onChange={onToggleShowTitleLink}
                    className="accent-sky-400 cursor-pointer"
                  />
                </label>
                {showTitleLink && (
                  <input
                    type="text"
                    value={titleLinkText}
                    onChange={(e) => onChangeTitleLinkText(e.target.value)}
                    placeholder="예: my-app.vercel.app"
                    aria-label="영상 처음과 마지막에 표시할 링크"
                    className="w-full h-8 px-2.5 rounded-md border border-slate-700/90 bg-slate-950/90 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70"
                    style={{ fontFamily: AD_FONT_MONO }}
                  />
                )}
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/90 text-[11px] text-slate-400">
                <span>출력 규격</span>
                <span className="font-mono-tabular text-slate-200">{exportOutputPreview}</span>
              </div>

              <p className="text-[10.5px] leading-relaxed text-slate-400">
                저장 파일에는 하단 파란 진행 막대가 제외되며, 웹폰트 로딩 확인 후 원본 3D 화질 그대로 렌더링됩니다.
              </p>

              <button
                type="button"
                onClick={onStartOrCancelExport}
                className="w-full h-8 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
              >
                저장 시작
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom notice, export progress, caption & LIVE-ONLY progress bar */}
      <div className="relative z-20 flex flex-col justify-end">
        {exportProgress && (
          <div className="pointer-events-auto mx-auto mb-3 w-[min(92vw,440px)] rounded-lg bg-[#0B0F19]/95 border border-slate-700/90 px-4 py-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-100 font-medium">{phaseLabel}</span>
              <span className="font-mono-tabular text-sky-300">{exportProgress.percent}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${exportProgress.percent}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
              <span>
                {exportProgress.frameIndex.toLocaleString()} /{' '}
                {exportProgress.totalFrames.toLocaleString()} 프레임
              </span>
              <span>
                {exportProgress.etaSec !== null && exportProgress.etaSec > 0
                  ? `약 ${Math.ceil(exportProgress.etaSec)}초 남음`
                  : '원본 화질 유지'}
              </span>
            </div>
          </div>
        )}

        {!exportProgress && notice && (
          <div className="mx-auto mb-3 px-4 py-2 rounded-lg bg-[#0B0F19]/94 border border-slate-700/80 text-xs text-slate-100">
            {notice}
          </div>
        )}

        {/* Measured dark gradient scrim with concise Korean caption (+ detailKo in 80s deep version) */}
        <div
          className={`w-full pt-24 px-6 text-center ${isPortrait ? 'pb-12' : 'pb-7'}`}
          style={{
            background:
              'linear-gradient(to top, rgba(4, 6, 11, 0.9) 0%, rgba(4, 6, 11, 0.56) 52%, rgba(4, 6, 11, 0) 100%)',
          }}
        >
          <div
            className={`mx-auto transition-transform duration-300 ease-out ${
              isPortrait ? 'max-w-[360px]' : 'max-w-2xl'
            }`}
            style={{
              opacity: captionOpacity,
              transform: `translateY(${(1 - captionOpacity) * 8}px)`,
            }}
          >
            <p
              className="text-sky-300 mb-1.5"
              style={{
                fontFamily: AD_FONT_MONO,
                fontSize: isPortrait ? '11px' : '12px',
                fontWeight: 500,
                letterSpacing: '0.08em',
              }}
            >
              {eyebrowText}
            </p>
            <h2
              className="text-slate-50 font-bold text-balance leading-[1.24]"
              style={{
                fontFamily: AD_FONT_DISPLAY,
                fontSize: isPortrait
                  ? 'clamp(1.25rem, 4.2vw, 1.65rem)'
                  : 'clamp(1.5rem, 2.7vw, 2.0rem)',
                letterSpacing: '-0.02em',
                textShadow: '0 2px 10px rgba(4, 6, 11, 0.55)',
              }}
            >
              {scene.titleKo}
            </h2>
            <p
              className="text-slate-200/95 mt-1.5 leading-[1.42]"
              style={{
                fontFamily: AD_FONT_BODY,
                fontSize: isPortrait ? '0.85rem' : '0.96rem',
                letterSpacing: '-0.01em',
              }}
            >
              {scene.subtitleKo}
            </p>
            {scene.detailKo && (
              <p
                className="text-slate-400 mt-1.5 leading-[1.45]"
                style={{
                  fontFamily: AD_FONT_BODY,
                  fontSize: isPortrait ? '0.74rem' : '0.8rem',
                }}
              >
                {scene.detailKo}
              </p>
            )}
          </div>
        </div>

        {/* Clickable subtle bottom progress bar (LIVE PREVIEW ONLY — never baked into saved WebM) */}
        <div
          onClick={handleProgressClick}
          role="slider"
          aria-label="광고 영상 진행 위치"
          aria-valuemin={0}
          aria-valuemax={variant.durationSec}
          aria-valuenow={Math.round(elapsedSec)}
          tabIndex={0}
          className="pointer-events-auto relative w-full h-2 cursor-pointer group flex items-end bg-transparent"
        >
          <div className="w-full h-[3px] group-hover:h-[5px] transition-all bg-slate-500/25 overflow-hidden">
            <div className="h-full bg-sky-400" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
};
