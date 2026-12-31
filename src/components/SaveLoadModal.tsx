import React, { useRef, useState } from 'react';
import { Download, FolderOpen, Plus, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import {
  SavedStarSystemSlot,
  SavedUniverseSlot,
  UniversePresetId,
} from '../types/universe';

interface SelectedStarSaveSummary {
  id: string;
  name: string;
  isBinary: boolean;
  planetCount: number;
  moonCount: number;
}

interface SaveLoadModalProps {
  mode: 'presets' | 'saves' | 'help' | null;
  saves: SavedUniverseSlot[];
  starSystemSaves?: SavedStarSystemSlot[];
  selectedStarForSave?: SelectedStarSaveSummary | null;
  isSaving?: boolean;
  saveError?: string | null;
  saveNotice?: string | null;
  onClose: () => void;
  onSelectPreset: (preset: UniversePresetId) => void;
  onClearUniverse: () => void;
  onSaveSlot: (name: string) => void;
  onLoadSlot: (slot: SavedUniverseSlot) => void;
  onDeleteSlot: (id: string) => void;
  onSaveStarSystem?: (starId: string, name: string) => Promise<boolean> | void;
  onAddStarSystem?: (slot: SavedStarSystemSlot) => void;
  onLoadStarSystemSolo?: (slot: SavedStarSystemSlot) => void;
  onDeleteStarSystem?: (id: string) => void;
  onDownloadUniverseSlot?: (slot: SavedUniverseSlot) => void;
  onDownloadCurrentUniverse?: (name: string) => void;
  onDownloadStarSystemSlot?: (slot: SavedStarSystemSlot) => void;
  onDownloadCurrentStarSystem?: (starId: string, name: string) => void;
  onImportBackupFile?: (file: File) => Promise<'universe' | 'star_system' | null>;
  onClearFeedback?: () => void;
}

const PRESETS: Array<{
  id: UniversePresetId;
  title: string;
  scale: string;
  desc: string;
}> = [
  {
    id: 'spiral_dwarf_merger',
    title: '나선은하와 왜소은하 병합',
    scale: '은하 · 15만+ 항성/은하',
    desc: '팽대부·나선팔·먼지띠·암흑물질 헤일로를 갖춘 15만여 항성의 나선은하와 왜소은하가 수억~수십억 년 규모로 중력 병합하며, 배경에는 3,000개 이상의 거대구조 은하망이 펼쳐집니다.',
  },
  {
    id: 'stellar_nursery',
    title: '블랙홀과 구상성단 요람',
    scale: '항성 · 행성계 편집',
    desc: '중심 블랙홀의 실시간 시공간 중력렌즈·강착원반과 행성계(클릭해 행성 크기·궤도·고리 편집 가능), O/B형 젊은 별들이 궤도를 비틀며 진화합니다.',
  },
  {
    id: 'cosmic_web_filaments',
    title: '보로노이 우주 거대구조 망',
    scale: '거대구조 · 3,100+ 은하',
    desc: '보로노이 필라멘트 능선을 따라 2,800여 개의 은하가 줄지어 그물을 이루고, 거대 보이드(Void) 내부에도 380여 개의 은하가 분포한 1억 5천만+ 항성 규모의 통합 우주입니다.',
  },
  {
    id: 'virgo_supercluster',
    title: '처녀자리 초은하단 (국부은하군 포함)',
    scale: '실제 우주 · 90+ 은하 · 22 별자리',
    desc: '실제 거리 비율을 넓혀 배치한 국부은하군·주변 은하군·처녀자리 은하단의 90여 실제 은하와, 우리은하 #001을 태양(Sol)으로 삼은 태양계·근방 50항성·황도 12궁 포함 22개 실제 3D 별자리(전용 토글 지원)를 수록했습니다.',
  },
];

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  mode,
  saves,
  starSystemSaves = [],
  selectedStarForSave = null,
  isSaving = false,
  saveError = null,
  saveNotice = null,
  onClose,
  onSelectPreset,
  onClearUniverse,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onSaveStarSystem,
  onAddStarSystem,
  onLoadStarSystemSolo,
  onDeleteStarSystem,
  onDownloadUniverseSlot,
  onDownloadCurrentUniverse,
  onDownloadStarSystemSlot,
  onDownloadCurrentStarSystem,
  onImportBackupFile,
  onClearFeedback,
}) => {
  const [saveName, setSaveName] = useState('');
  const [starSysName, setStarSysName] = useState('');
  const [savesTab, setSavesTab] = useState<'universe' | 'star_system'>('universe');
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!mode) return null;

  const handleClose = () => {
    onClearFeedback?.();
    onClose();
  };

  const handleSwitchTab = (tab: 'universe' | 'star_system') => {
    if (tab !== savesTab) {
      onClearFeedback?.();
      setSavesTab(tab);
    }
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSlot(saveName);
    setSaveName('');
  };

  const handleSaveStarSystemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStarForSave || !onSaveStarSystem) return;
    const defaultLabel = selectedStarForSave.isBinary
      ? `${selectedStarForSave.name} 쌍성계`
      : selectedStarForSave.name;
    await onSaveStarSystem(selectedStarForSave.id, starSysName.trim() || defaultLabel);
    setStarSysName('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackupFile) return;
    setIsImporting(true);
    try {
      const importedKind = await onImportBackupFile(file);
      if (importedKind === 'universe' || importedKind === 'star_system') {
        setSavesTab(importedKind);
      }
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg max-h-[86vh] overflow-y-auto cosmos-scroll rounded-xl bg-[#0B0F19] border border-slate-800 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h2 className="font-display text-base font-bold text-slate-100">
            {mode === 'presets'
              ? '우주 시나리오 프리셋'
              : mode === 'saves'
              ? '로컬 저장 및 불러오기'
              : '3D 우주 시뮬레이터 조작 안내'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'presets' && (
          <div className="mt-4 flex flex-col gap-3">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelectPreset(p.id);
                  onClose();
                }}
                className="text-left p-3.5 rounded-lg bg-slate-900/80 border border-slate-800 hover:border-sky-500/50 hover:bg-slate-900 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    {p.title}
                  </span>
                  <span className="text-xs font-mono-tabular text-sky-400">{p.scale}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{p.desc}</p>
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                onClearUniverse();
                onClose();
              }}
              className="mt-1 w-full py-2.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-900/50 border border-slate-800 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
            >
              빈 우주 공간에서 새로 시작하기
            </button>
          </div>
        )}

        {mode === 'saves' && (
          <div className="mt-4 flex flex-col gap-3.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-800">
              <button
                type="button"
                onClick={() => handleSwitchTab('universe')}
                className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  savesTab === 'universe'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                전체 우주 ({saves.length})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab('star_system')}
                className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  savesTab === 'star_system'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                항성계 ({starSystemSaves.length})
              </button>
            </div>

            {saveError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                {saveError}
              </p>
            )}

            {saveNotice && !saveError && (
              <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                {saveNotice}
              </p>
            )}

            {savesTab === 'universe' && (
              <>
                <form onSubmit={handleSaveSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    placeholder="저장할 우주 이름 입력..."
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSaving ? '저장 중...' : '현재 상태 저장'}</span>
                  </button>
                </form>

                {(onDownloadCurrentUniverse || onImportBackupFile) && (
                  <div className="flex items-center justify-end gap-2">
                    {onDownloadCurrentUniverse && (
                      <button
                        type="button"
                        onClick={() => onDownloadCurrentUniverse(saveName)}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-sky-500/40 hover:text-sky-300 hover:bg-sky-500/10 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>현재 상태 파일 받기</span>
                      </button>
                    )}
                    {onImportBackupFile && (
                      <button
                        type="button"
                        disabled={isImporting}
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-emerald-500/40 hover:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isImporting ? '불러오는 중...' : '파일 불러오기'}</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="max-h-64 overflow-y-auto cosmos-scroll flex flex-col gap-2">
                  {saves.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      저장된 우주가 없습니다. 현재 장면을 저장하거나 JSON 파일을 불러오세요.
                    </div>
                  ) : (
                    saves.map((slot) => (
                      <div
                        key={slot.id}
                        className="flex items-center justify-between gap-2.5 p-3 rounded-lg bg-slate-900/80 border border-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {slot.name}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                            {slot.presetHint} · 은하 {slot.galaxyCount} · 항성 {slot.starCount} ·{' '}
                            {new Date(slot.savedAt).toLocaleString('ko-KR', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onDownloadUniverseSlot && (
                            <button
                              type="button"
                              onClick={() => onDownloadUniverseSlot(slot)}
                              aria-label="JSON 파일로 다운로드"
                              title="JSON 파일로 다운로드"
                              className="p-1.5 rounded text-slate-400 hover:text-sky-300 hover:bg-sky-500/15 transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onLoadSlot(slot);
                              handleClose();
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 text-xs font-medium cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>열기</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSlot(slot.id)}
                            aria-label="저장 슬롯 삭제"
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {savesTab === 'star_system' && (
              <>
                {selectedStarForSave && onSaveStarSystem ? (
                  <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                      <span className="truncate font-semibold text-slate-100">
                        선택 항성: {selectedStarForSave.name}
                        {selectedStarForSave.isBinary ? ' (쌍성 포함)' : ''}
                      </span>
                      <span className="font-mono-tabular text-slate-400 shrink-0">
                        행성 {selectedStarForSave.planetCount} · 위성 {selectedStarForSave.moonCount}
                      </span>
                    </div>
                    <form onSubmit={handleSaveStarSystemSubmit} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={starSysName}
                        onChange={(e) => setStarSysName(e.target.value)}
                        placeholder={
                          selectedStarForSave.isBinary
                            ? `${selectedStarForSave.name} 쌍성계`
                            : selectedStarForSave.name
                        }
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{isSaving ? '저장 중...' : '항성계 저장'}</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="px-3 py-2.5 rounded-lg bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
                    항성계를 저장하려면 먼저 3D 화면에서 저장할 항성을 클릭해 선택해 주세요.
                  </div>
                )}

                {((selectedStarForSave && onDownloadCurrentStarSystem) || onImportBackupFile) && (
                  <div className="flex items-center justify-end gap-2">
                    {selectedStarForSave && onDownloadCurrentStarSystem && (
                      <button
                        type="button"
                        onClick={() =>
                          onDownloadCurrentStarSystem(
                            selectedStarForSave.id,
                            starSysName.trim() ||
                              (selectedStarForSave.isBinary
                                ? `${selectedStarForSave.name} 쌍성계`
                                : selectedStarForSave.name)
                          )
                        }
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-sky-500/40 hover:text-sky-300 hover:bg-sky-500/10 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>선택 항성계 파일 받기</span>
                      </button>
                    )}
                    {onImportBackupFile && (
                      <button
                        type="button"
                        disabled={isImporting}
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-emerald-500/40 hover:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isImporting ? '불러오는 중...' : '파일 불러오기'}</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="max-h-64 overflow-y-auto cosmos-scroll flex flex-col gap-2">
                  {starSystemSaves.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      저장된 항성계가 없습니다. 항성계를 저장하거나 JSON 파일을 불러오세요.
                    </div>
                  ) : (
                    starSystemSaves.map((slot) => (
                      <div
                        key={slot.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-900/80 border border-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-100 truncate">
                              {slot.name}
                            </span>
                            <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700 shrink-0">
                              {slot.spectralClass}
                            </span>
                            {slot.isBinary && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                                쌍성
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono-tabular mt-1 truncate">
                            행성 {slot.planetCount} · 위성 {slot.moonCount} ·{' '}
                            {new Date(slot.savedAt).toLocaleString('ko-KR', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onDownloadStarSystemSlot && (
                            <button
                              type="button"
                              onClick={() => onDownloadStarSystemSlot(slot)}
                              aria-label="항성계 JSON 파일로 다운로드"
                              title="JSON 파일로 다운로드"
                              className="p-1.5 rounded text-slate-400 hover:text-sky-300 hover:bg-sky-500/15 transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onAddStarSystem?.(slot);
                              handleClose();
                            }}
                            title="현재 우주에 이 항성계를 추가합니다"
                            className="flex items-center gap-1 px-2 py-1.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            <span>추가</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onLoadStarSystemSolo?.(slot);
                              handleClose();
                            }}
                            title="빈 우주 공간에 이 항성계만 단독으로 엽니다"
                            className="flex items-center gap-1 px-2 py-1.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>단독 열기</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteStarSystem?.(slot.id)}
                            aria-label="항성계 저장 슬롯 삭제"
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {mode === 'help' && (
          <div className="mt-4 space-y-3 text-xs text-slate-300 leading-relaxed">
            <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="font-semibold text-slate-100 mb-1">GPU 하이브리드 & 모바일 최적화</div>
              <p className="text-slate-400">
                데스크톱에서는 최대 400만 개별 GPU 항성 정점(35B/정점 정밀도)과 3,000+ 은하를 GPU 데이터 텍스처로 시뮬레이션하고,{' '}
                <span className="text-teal-300">모바일 모드</span>에서는 경량 개별 GPU 항성 풀(최대 60만 정점)과 절두체 우선 할당으로 쾌적하게 유지합니다.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="font-semibold text-slate-100 mb-1">행성 편집 모드</div>
              <p className="text-slate-400">
                항성이나 궤도를 도는 3D 행성을 직접 클릭하면 인스펙터의{' '}
                <span className="text-amber-300">행성 편집</span> 탭에서 행성을 추가·삭제하고 궤도 반경, 공전 속도(역행 포함), 경사각, 크기, 색상, 고리를 실시간으로 수정할 수 있습니다.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="font-semibold text-slate-100 mb-1">실시간 중력 렌즈 & 그래픽</div>
              <p className="text-slate-400">
                하단 <span className="text-sky-300">중력 렌즈</span> 토글로 블랙홀·은하핵의 시공간 왜곡 렌즈를 켜고 끄며, 상단{' '}
                <span className="text-indigo-300">설정 → 그래픽</span> 탭에서 블룸·먼지띠·회절 스파이크·성운 배경을 세밀하게 조정할 수 있습니다.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800">
              <div className="font-semibold text-slate-100 mb-1">모바일 터치 제스처</div>
              <p className="text-slate-400">
                한 손가락 드래그로 3D 회전, 두 손가락 핀치로 연속 줌(거대구조 ↔ 행성계), 두 손가락 드래그로 시점 이동을 지원합니다.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
