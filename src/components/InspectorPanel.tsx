import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Crosshair,
  Dices,
  Flame,
  Globe,
  LogOut,
  Magnet,
  Moon,
  Orbit,
  Plus,
  Save,
  Search,
  Shuffle,
  Sparkles,
  Sun,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ATMOSPHERE_PRESETS,
  computeKeplerAngularSpeed,
  getDefaultAtmosphereForPlanet,
  getDefaultRotationPeriodHours,
  PLANET_GAS_BY_ID,
  PRIMARY_PLANET_GASES,
  searchPlanetGases,
  solvePlanetAtmosphere,
} from '../simulation/planetAtmosphere';
import { solvePlanetMagnetosphere } from '../simulation/planetMagnetosphere';
import {
  getDefaultMineralsForPlanet,
  resolvePlanetBaseColorHex,
  solvePlanetMinerals,
  SURFACE_MINERAL_CATALOG,
  SURFACE_MINERAL_PRESETS,
} from '../simulation/planetMinerals';
import {
  PLANET_RING_LABELS,
  PLANET_RING_ORDER,
  resolveEffectiveRingPreset,
} from '../simulation/planetRings';
import {
  buildMoonAsVirtualPlanet,
  computeMoonKeplerAngularSpeed,
  computeRocheLimitRp,
  computeStarRocheLimitScene,
  getRocheBreakupStageLabel,
  MAX_MOON_ANGULAR_SPEED,
  MAX_MOON_RADIUS_RP,
  MAX_MOON_SEMI_MAJOR_RP,
  MIN_MOON_ANGULAR_SPEED,
  MIN_MOON_RADIUS_RP,
  MIN_MOON_SEMI_MAJOR_RP,
  MOON_ATMOSPHERE_PRESETS,
  MOON_TYPE_META,
  resolveMoonBaseColorHex,
} from '../simulation/planetMoons';
import {
  BINARY_ARCHETYPES,
  BINARY_SEPARATION_LABELS,
  BINARY_SEPARATION_VALUES,
  BINARY_STAGE_OPTIONS,
} from '../simulation/binaryPresets';
import {
  DEFAULT_APPROACH_DISTANCE_SCALE,
  describeGalaxyEpoch,
  EARTH_RADIUS_SCENE_UNITS,
  GALAXY_MORPHOLOGY_LABELS,
  getDefaultAxialTiltDeg,
  MAX_PLANET_ANGULAR_SPEED,
  MAX_PLANET_RADIUS,
  MAX_PLANET_SEMI_MAJOR,
  MAX_ROTATION_PERIOD_HOURS,
  MIN_PLANET_ANGULAR_SPEED,
  MIN_PLANET_RADIUS,
  MIN_PLANET_SEMI_MAJOR,
  MIN_ROTATION_PERIOD_HOURS,
  PLANET_TYPE_ORDER,
  PLANET_TYPE_PRESETS,
  SCENE_UNITS_PER_AU,
  SPECTRAL_ORDER,
  STAGE_LABELS,
} from '../simulation/universeConstants';
import {
  BinarySeparationTier,
  EvolutionStage,
  GalaxyUpdatePatch,
  InspectedObject,
  MoonOrbit,
  PlanetOrbit,
  PlanetType,
  PlanetViewMode,
  SpectralClass,
  StarUpdatePatch,
} from '../types/universe';

interface InspectorPanelProps {
  inspected: InspectedObject | null;
  selectedPlanetId: string | null;
  activeTab: 'star' | 'planets';
  isMobileActive: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  planetViewMode: PlanetViewMode;
  trackedPlanetId?: string | null;
  trackedMoonId?: string | null;
  onChangeTab: (tab: 'star' | 'planets') => void;
  onSelectPlanet: (planetId: string) => void;
  onAddPlanet: (starId: string, planetType: PlanetType) => void;
  onUpdatePlanet: (starId: string, planetId: string, patch: Partial<PlanetOrbit>) => void;
  onRandomizePlanet: (starId: string, planetId: string) => void;
  onRemovePlanet: (starId: string, planetId: string) => void;
  onAddMoon?: (starId: string, planetId: string, moonType: PlanetType) => void;
  onUpdateMoon?: (
    starId: string,
    planetId: string,
    moonId: string,
    patch: Partial<MoonOrbit>
  ) => void;
  onRemoveMoon?: (starId: string, planetId: string, moonId: string) => void;
  onEnterPlanetOrbit: (starId: string, planetId: string) => void;
  onEnterPlanetSurface: (starId: string, planetId: string) => void;
  onEnterMoonOrbit?: (starId: string, planetId: string, moonId: string) => void;
  onEnterMoonSurface?: (starId: string, planetId: string, moonId: string) => void;
  onAlignEclipse?: (
    starId: string,
    planetId: string,
    mode: 'solar' | 'lunar',
    moonId?: string
  ) => void;
  onExitPlanetView: () => void;
  onUpdateStar: (id: string, patch: StarUpdatePatch) => void;
  onUpdateGalaxy: (id: string, patch: GalaxyUpdatePatch) => void;
  onTriggerStarFormation: (galaxyId: string) => void;
  onSelectStarFromGalaxy: (starId: string) => void;
  onMaterializeVirtualStar: (galaxyId: string, query: string) => void;
  onMaterializeRandomVirtualStar: (galaxyId: string) => void;
  onAddCompanionStar?: (
    starId: string,
    opts?: {
      companionClass?: SpectralClass;
      companionStage?: EvolutionStage;
      separation?: number;
      eccentricity?: number;
    }
  ) => void;
  onUpdateBinarySystem?: (
    starId: string,
    patch: { separation?: number; eccentricity?: number; inclination?: number }
  ) => void;
  onSeparateBinaryStar?: (starId: string) => void;
  onSaveStarSystem?: (starId: string, name: string) => Promise<boolean> | void;
  onFocus: (zoomOverride?: number) => void;
  onTriggerSupernova: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const EVOLUTION_STAGES: EvolutionStage[] = [
  'main_sequence',
  'red_giant',
  'supergiant',
  'supernova',
  'white_dwarf',
  'neutron_star',
  'black_hole',
];

function pressureToSlider(bar: number): number {
  const clamped = Math.max(0, Math.min(30, bar));
  return Math.pow(clamped / 30, 1 / 2.8);
}

function sliderToPressure(val: number): number {
  if (val <= 0.001) return 0;
  return Number((Math.pow(Math.max(0, Math.min(1, val)), 2.8) * 30).toFixed(4));
}

function formatBarShort(bar: number): string {
  if (bar <= 0.00005) return '0';
  if (bar < 0.01) return bar.toFixed(4);
  if (bar < 1) return bar.toFixed(3);
  if (bar < 10) return bar.toFixed(2);
  return bar.toFixed(1);
}

function posLogToSlider(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, val));
  return Math.log(clamped / min) / Math.log(max / min);
}

function sliderToPosLog(t: number, min: number, max: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return min * Math.pow(max / min, clamped);
}

function signedLogToSlider(val: number, minAbs: number, maxAbs: number): number {
  const abs = Math.max(minAbs, Math.min(maxAbs, Math.abs(val)));
  const u = Math.log(abs / minAbs) / Math.log(maxAbs / minAbs);
  return val < 0 ? 0.48 * (1 - u) : 0.52 + 0.48 * u;
}

function sliderToSignedLog(t: number, minAbs: number, maxAbs: number): number {
  if (t < 0.5) {
    const u = Math.max(0, Math.min(1, 1 - t / 0.48));
    return -(minAbs * Math.pow(maxAbs / minAbs, u));
  }
  const u = Math.max(0, Math.min(1, (t - 0.52) / 0.48));
  return minAbs * Math.pow(maxAbs / minAbs, u);
}

function signedAsinhToSlider(val: number, maxAbs: number, knee: number): number {
  const clamped = Math.max(-maxAbs, Math.min(maxAbs, val));
  const maxS = Math.asinh(maxAbs / knee);
  return 0.5 + 0.5 * (Math.asinh(clamped / knee) / maxS);
}

function sliderToSignedAsinh(t: number, maxAbs: number, knee: number): number {
  const norm = Math.max(-1, Math.min(1, (t - 0.5) * 2));
  const maxS = Math.asinh(maxAbs / knee);
  const val = knee * Math.sinh(norm * maxS);
  return Math.abs(val) < 0.00005 ? 0 : val;
}

function formatOrbitPeriodText(omega: number, inOrbitOrSurface: boolean): string {
  const absW = Math.abs(omega);
  if (!Number.isFinite(absW) || absW < 1e-7) return '정지';
  const dir = omega < 0 ? ' (역행)' : '';
  if (inOrbitOrSurface) {
    const periodYears = (Math.PI * 2) / (absW * 6.0);
    const periodDays = periodYears * 365.25;
    if (periodDays < 1) {
      return `${(periodDays * 24).toFixed(periodDays * 24 < 10 ? 2 : 1)}시간${dir}`;
    }
    if (periodYears < 1) {
      return `${periodDays.toFixed(periodDays < 10 ? 2 : 1)}일${dir}`;
    }
    if (periodYears < 100) {
      return `${periodYears.toFixed(2)}년${dir}`;
    }
    return `${Math.round(periodYears).toLocaleString()}년${dir}`;
  }
  const periodSec = (Math.PI * 2) / absW;
  if (periodSec < 60) {
    return `${periodSec.toFixed(periodSec < 10 ? 2 : 1)}초${dir}`;
  }
  if (periodSec < 3600) {
    const mins = Math.floor(periodSec / 60);
    const secs = Math.round(periodSec % 60);
    return `${mins}분${secs > 0 ? ` ${secs}초` : ''}${dir}`;
  }
  if (periodSec < 86400) {
    return `${(periodSec / 3600).toFixed(2)}시간${dir}`;
  }
  if (periodSec < 86400 * 365.25) {
    return `${(periodSec / 86400).toFixed(2)}일${dir}`;
  }
  return `${(periodSec / (86400 * 365.25)).toFixed(2)}년${dir}`;
}

function formatLumShort(lum: number): string {
  if (lum < 0.01) return lum.toFixed(4);
  if (lum < 1) return lum.toFixed(2);
  if (lum < 100) return lum.toFixed(1);
  return Math.round(lum).toLocaleString();
}

interface CompactNumberInputProps {
  value: number;
  decimals: number;
  min?: number;
  max?: number;
  step?: number;
  unit: string;
  ariaLabel: string;
  disabled?: boolean;
  onCommit: (val: number) => void;
}

const CompactNumberInput: React.FC<CompactNumberInputProps> = ({
  value,
  decimals,
  min,
  max,
  step,
  unit,
  ariaLabel,
  disabled = false,
  onCommit,
}) => {
  const formatted = Number(value.toFixed(decimals)).toString();
  const [draft, setDraft] = useState(formatted);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(Number(value.toFixed(decimals)).toString());
    }
  }, [value, decimals, focused]);

  const tryCommit = (raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed)) {
      const clamped =
        min !== undefined && max !== undefined
          ? Math.max(min, Math.min(max, parsed))
          : parsed;
      onCommit(clamped);
    }
  };

  return (
    <div className="flex items-center gap-1 shrink-0">
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={focused ? draft : formatted}
        onFocus={() => {
          setFocused(true);
          setDraft(formatted);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const parsed = parseFloat(e.target.value);
          if (Number.isFinite(parsed)) {
            onCommit(parsed);
          }
        }}
        onBlur={() => {
          setFocused(false);
          tryCommit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            tryCommit(draft);
            (e.target as HTMLInputElement).blur();
          }
        }}
        aria-label={ariaLabel}
        className={`${
          decimals >= 4 ? 'w-[88px]' : 'w-[72px]'
        } px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 focus:border-sky-500 text-right font-mono-tabular text-[11px] text-slate-100 disabled:opacity-50 focus:outline-none`}
      />
      <span className="text-[10px] text-slate-400 font-mono-tabular min-w-[22px]">
        {unit}
      </span>
    </div>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  inspected,
  selectedPlanetId,
  activeTab,
  isMobileActive,
  collapsed,
  onToggleCollapse,
  planetViewMode,
  trackedPlanetId,
  trackedMoonId,
  onChangeTab,
  onSelectPlanet,
  onAddPlanet,
  onUpdatePlanet,
  onRandomizePlanet,
  onRemovePlanet,
  onAddMoon,
  onUpdateMoon,
  onRemoveMoon,
  onEnterPlanetOrbit,
  onEnterPlanetSurface,
  onEnterMoonOrbit,
  onEnterMoonSurface,
  onAlignEclipse,
  onExitPlanetView,
  onUpdateStar,
  onUpdateGalaxy,
  onTriggerStarFormation,
  onSelectStarFromGalaxy,
  onMaterializeVirtualStar,
  onMaterializeRandomVirtualStar,
  onAddCompanionStar,
  onUpdateBinarySystem,
  onSeparateBinaryStar,
  onSaveStarSystem,
  onFocus,
  onTriggerSupernova,
  onDelete,
  onClose,
}) => {
  const [nameDraft, setNameDraft] = useState('');
  const [planetNameDraft, setPlanetNameDraft] = useState('');
  const [advancedAtmoOpen, setAdvancedAtmoOpen] = useState(false);
  const [gasSearchQuery, setGasSearchQuery] = useState('');
  const [mineralAddId, setMineralAddId] = useState('olivine');
  const [companionClassDraft, setCompanionClassDraft] = useState<SpectralClass>('K');
  const [companionStageDraft, setCompanionStageDraft] =
    useState<EvolutionStage>('main_sequence');
  const [companionSepTier, setCompanionSepTier] = useState<BinarySeparationTier>('normal');
  const [companionEccDraft, setCompanionEccDraft] = useState(0.08);
  const [selectedMoonId, setSelectedMoonId] = useState<string | null>(null);
  const [moonNameDraft, setMoonNameDraft] = useState('');
  const [virtualStarQuery, setVirtualStarQuery] = useState('');
  const [starSaveOpen, setStarSaveOpen] = useState(false);
  const [starSaveNameDraft, setStarSaveNameDraft] = useState('');
  const [starSaveBusy, setStarSaveBusy] = useState(false);
  const [starSaveDone, setStarSaveDone] = useState(false);

  useEffect(() => {
    if (inspected) {
      setNameDraft(inspected.name);
    }
  }, [inspected?.id, inspected?.name]);

  useEffect(() => {
    setStarSaveOpen(false);
    setStarSaveDone(false);
    setStarSaveNameDraft('');
  }, [inspected?.id]);

  useEffect(() => {
    if (!starSaveDone) return;
    const timer = window.setTimeout(() => setStarSaveDone(false), 1800);
    return () => window.clearTimeout(timer);
  }, [starSaveDone]);

  const planets = inspected?.planets ?? [];
  const activePlanet =
    planets.find((p) => p.id === selectedPlanetId) ?? planets[0] ?? null;

  useEffect(() => {
    if (activePlanet) {
      setPlanetNameDraft(activePlanet.name ?? '');
    }
  }, [activePlanet?.id, activePlanet?.name]);

  const moons = activePlanet?.moons ?? [];
  const activeMoon =
    moons.find((m) => m.id === selectedMoonId) ?? moons[0] ?? null;

  useEffect(() => {
    if (activeMoon) {
      setSelectedMoonId(activeMoon.id);
      setMoonNameDraft(activeMoon.name ?? '');
    } else if (selectedMoonId !== null) {
      setSelectedMoonId(null);
      setMoonNameDraft('');
    }
  }, [activePlanet?.id, activeMoon?.id, activeMoon?.name]);

  if (!inspected) return null;

  const canHavePlanets = inspected.kind === 'star';

  const showPlanetsTab = canHavePlanets && activeTab === 'planets';

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === inspected.name) return;
    if (inspected.kind === 'star') {
      onUpdateStar(inspected.id, { name: trimmed });
    } else {
      onUpdateGalaxy(inspected.id, { name: trimmed, syncStarNames: true });
    }
  };

  const commitPlanetName = () => {
    if (!activePlanet || inspected.kind !== 'star') return;
    const trimmed = planetNameDraft.trim();
    if (!trimmed || trimmed === activePlanet.name) return;
    onUpdatePlanet(inspected.id, activePlanet.id, { name: trimmed });
  };

  const activeGases: Record<string, number> = activePlanet
    ? {
        ...(activePlanet.atmosphereGases ??
          getDefaultAtmosphereForPlanet(activePlanet.planetType ?? 'rocky')),
      }
    : {};

  const atmoTelemetry = activePlanet
    ? solvePlanetAtmosphere(activePlanet, {
        temperature: inspected.temperature,
        mass: inspected.mass,
        stage: inspected.stage,
      })
    : null;

  const magTelemetry = activePlanet
    ? solvePlanetMagnetosphere(
        activePlanet,
        {
          temperature: inspected.temperature,
          mass: inspected.mass,
          stage: inspected.stage,
        },
        atmoTelemetry ?? undefined
      )
    : null;

  const updateGasPartialPressure = (gasId: string, pressureBar: number) => {
    if (!activePlanet) return;
    const cleanP = Math.max(0, Math.min(250, Number.isFinite(pressureBar) ? pressureBar : 0));
    const nextGases = { ...activeGases };
    if (cleanP <= 0.00001) {
      delete nextGases[gasId];
    } else {
      nextGases[gasId] = cleanP;
    }
    onUpdatePlanet(inspected.id, activePlanet.id, { atmosphereGases: nextGases });
  };

  const primaryIdSet = new Set(PRIMARY_PLANET_GASES.map((g) => g.id));
  const extraGasIds = Object.keys(activeGases).filter(
    (id) => !primaryIdSet.has(id) && (activeGases[id] ?? 0) > 0
  );
  const searchedGases = searchPlanetGases(gasSearchQuery);
  const isThisPlanetActiveView =
    planetViewMode !== 'none' && trackedPlanetId === activePlanet?.id;

  const containerClass = isMobileActive
    ? 'fixed inset-x-0 bottom-0 z-30 max-h-[62vh] overflow-y-auto cosmos-scroll rounded-t-2xl bg-[#0B0F19]/96 border-t border-slate-700/90 px-4 pt-2.5 pb-5 shadow-2xl'
    : 'fixed top-[5.75rem] left-5 z-20 w-80 max-h-[calc(100vh-15.5rem)] overflow-y-auto cosmos-scroll rounded-xl bg-[#0B0F19]/95 border border-slate-800/90 p-4 shadow-2xl';

  if (collapsed) {
    return (
      <div
        className={
          isMobileActive
            ? 'fixed bottom-16 left-1/2 -translate-x-1/2 z-30'
            : 'fixed top-[5.75rem] left-5 z-20'
        }
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="정보 패널 펼치기"
          className={`flex items-center gap-1.5 ${
            isMobileActive ? 'px-3.5 min-h-[40px]' : 'px-3 py-2'
          } rounded-xl bg-[#0B0F19]/94 border border-slate-800/90 text-xs font-medium text-slate-100 hover:border-slate-700 hover:text-white shadow-xl transition-colors whitespace-nowrap cursor-pointer`}
        >
          <span className="truncate max-w-[160px] font-display font-bold">
            {inspected.name}
          </span>
          <span className="text-[11px] text-slate-400">펼치기</span>
          {isMobileActive ? (
            <ChevronUp className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          )}
        </button>
      </div>
    );
  }

  return (
    <aside className={containerClass}>
      {isMobileActive && (
        <div className="w-10 h-1 rounded-full bg-slate-700 mx-auto mb-2.5" aria-hidden="true" />
      )}

      {/* Header with Editable Name */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitName();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              aria-label="천체 이름 편집"
              className="w-full px-2 py-1 rounded bg-slate-900/90 border border-slate-800 focus:border-sky-500 text-sm font-display font-bold text-slate-100 focus:outline-none"
            />
          </div>
          <p className="text-[11px] text-slate-400 mt-1 truncate">
            {inspected.subtitle}
            {inspected.kind === 'star' && inspected.groupName ? ` · ${inspected.groupName}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {inspected.kind === 'star' && onSaveStarSystem && (
            <button
              type="button"
              onClick={() => {
                setStarSaveDone(false);
                setStarSaveOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setStarSaveNameDraft(
                      inspected.binaryPartnerId
                        ? `${inspected.name} 쌍성계`
                        : inspected.name
                    );
                  }
                  return next;
                });
              }}
              aria-label="이 항성계 저장"
              title={inspected.binaryPartnerId ? '이 항성계(쌍성 포함) 저장' : '이 항성계 저장'}
              className={`${
                isMobileActive ? 'min-w-[40px] min-h-[40px]' : 'p-1'
              } flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
                starSaveDone
                  ? 'text-emerald-400 bg-emerald-500/15'
                  : starSaveOpen
                  ? 'text-sky-300 bg-sky-500/20'
                  : 'text-sky-400 hover:text-sky-300 hover:bg-sky-500/15'
              }`}
            >
              {starSaveDone ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="정보 패널 접기"
            title="정보 패널 접기"
            className={`${
              isMobileActive ? 'min-w-[40px] min-h-[40px]' : 'p-1'
            } flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0`}
          >
            {isMobileActive ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="인스펙터 닫기"
            className={`${
              isMobileActive ? 'min-w-[40px] min-h-[40px]' : 'p-1'
            } flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Star System Save Bar */}
      {inspected.kind === 'star' && onSaveStarSystem && starSaveOpen && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (starSaveBusy) return;
            setStarSaveBusy(true);
            try {
              const fallback = inspected.binaryPartnerId
                ? `${inspected.name} 쌍성계`
                : inspected.name;
              const ok = await onSaveStarSystem(
                inspected.id,
                starSaveNameDraft.trim() || fallback
              );
              if (ok !== false) {
                setStarSaveOpen(false);
                setStarSaveDone(true);
              }
            } finally {
              setStarSaveBusy(false);
            }
          }}
          className="mt-2.5 flex items-center gap-1.5 p-2 rounded-lg bg-slate-900/90 border border-sky-500/35"
        >
          <input
            type="text"
            value={starSaveNameDraft}
            onChange={(e) => setStarSaveNameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setStarSaveOpen(false);
              }
            }}
            placeholder={
              inspected.binaryPartnerId ? `${inspected.name} 쌍성계` : inspected.name
            }
            aria-label="저장할 항성계 이름"
            className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-950 border border-slate-800 focus:border-sky-500 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={starSaveBusy}
            className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            {starSaveBusy ? '저장 중' : '저장'}
          </button>
        </form>
      )}

      {inspected.kind === 'star' && starSaveDone && !starSaveOpen && (
        <p className="mt-1.5 text-[11px] text-emerald-400">
          항성계 저장 완료 · 저장 모달의 항성계 탭에서 불러올 수 있습니다.
        </p>
      )}

      {/* Star / Planet Mode Tabs */}
      {canHavePlanets && (
        <div className="mt-3 grid grid-cols-2 gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-1">
          <button
            type="button"
            onClick={() => onChangeTab('star')}
            className={`${
              isMobileActive ? 'min-h-[40px]' : 'py-1.5'
            } px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              !showPlanetsTab
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            항성 속성
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeTab('planets');
              if (planets.length > 0 && !selectedPlanetId) {
                onSelectPlanet(planets[0].id);
              }
            }}
            className={`${
              isMobileActive ? 'min-h-[40px]' : 'py-1.5'
            } flex items-center justify-center gap-1 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showPlanetsTab
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>행성 편집 ({planets.length})</span>
          </button>
        </div>
      )}

      {/* PLANET EDIT MODE */}
      {showPlanetsTab && (
        <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-3 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-slate-400">행성 추가 (유형 선택)</span>
              <button
                type="button"
                onClick={() => onFocus(0.42)}
                className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                궤도 근접 확대
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {PLANET_TYPE_ORDER.map((pType) => (
                <button
                  key={pType}
                  type="button"
                  onClick={() => onAddPlanet(inspected.id, pType)}
                  className={`${
                    isMobileActive ? 'min-h-[38px]' : 'py-1'
                  } flex items-center justify-center gap-1 px-1.5 rounded bg-slate-900 border border-slate-800 hover:border-amber-500/45 text-[11px] text-slate-200 cursor-pointer whitespace-nowrap`}
                >
                  <Plus className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>{PLANET_TYPE_PRESETS[pType].label}</span>
                </button>
              ))}
            </div>
          </div>

          {(inspected.debrisStreams?.length ?? 0) > 0 && (
            <div className="p-2 rounded-lg bg-amber-950/25 border border-amber-500/40 space-y-1.5 text-[10px] text-amber-200">
              <div className="font-semibold flex items-center justify-between">
                <span>항성 파편대 공전 · 고리 확산 중</span>
                <span className="font-mono-tabular text-amber-300">
                  {inspected.debrisStreams!.length}개 파편대
                </span>
              </div>
              {inspected.debrisStreams!.map((st) => {
                const spreadPct = Math.round(Math.min(1, st.spreadProgress) * 100);
                const diffPct = Math.round(Math.min(1, st.ringDiffusion) * 100);
                return (
                  <div key={st.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular">
                      <span className="truncate max-w-[140px]">
                        {(st.semiMajorAxis / SCENE_UNITS_PER_AU).toFixed(3)} AU
                      </span>
                      <span>
                        확산 {spreadPct}% · 고리화 {diffPct}%
                      </span>
                    </div>
                    <div className="w-full h-1 rounded-full bg-slate-950/80 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{ width: `${Math.max(spreadPct * 0.4, diffPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {planets.length === 0 ? (
            <div className="py-5 text-center rounded-lg bg-slate-900/60 border border-slate-800/80 text-slate-400">
              이 항성에는 행성이 없습니다. 위에서 행성 유형을 눌러 추가해 보세요.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {planets.map((p) => {
                  const isSel = activePlanet?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectPlanet(p.id)}
                      className={`flex items-center gap-1.5 px-2.5 ${
                        isMobileActive ? 'min-h-[38px]' : 'py-1'
                      } rounded-lg text-[11px] border transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-sky-500/20 text-sky-200 border-sky-500/50 font-semibold'
                          : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate max-w-[84px]">{p.name ?? '행성'}</span>
                      <span className="text-slate-400 font-mono-tabular">
                        {p.semiMajorAxis / SCENE_UNITS_PER_AU < 0.2
                          ? (p.semiMajorAxis / SCENE_UNITS_PER_AU).toFixed(3)
                          : p.semiMajorAxis / SCENE_UNITS_PER_AU < 10
                          ? (p.semiMajorAxis / SCENE_UNITS_PER_AU).toFixed(2)
                          : (p.semiMajorAxis / SCENE_UNITS_PER_AU).toFixed(1)}{' '}
                        AU
                      </span>
                    </button>
                  );
                })}
              </div>

              {activePlanet && (
                <div className="p-3 rounded-lg bg-slate-900/75 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={planetNameDraft}
                      onChange={(e) => setPlanetNameDraft(e.target.value)}
                      onBlur={commitPlanetName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitPlanetName();
                          (e.target as HTMLInputElement).blur();
                        }
                      }}
                      aria-label="행성 이름"
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-100 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMoonId(null);
                        onRandomizePlanet(inspected.id, activePlanet.id);
                      }}
                      aria-label="행성 모든 세부항목 무작위 변경"
                      title="행성 모든 세부항목 무작위 변경 (대기·광물·궤도·고리·자기장·위성)"
                      className="p-1.5 rounded text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer shrink-0"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemovePlanet(inspected.id, activePlanet.id)}
                      aria-label="선택 행성 삭제"
                      className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Surface Landing & Close-Orbit Zoom Actions */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEnterPlanetOrbit(inspected.id, activePlanet.id)}
                      className={`flex items-center justify-center gap-1.5 px-2 ${
                        isMobileActive ? 'min-h-[40px]' : 'py-1.5'
                      } rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        isThisPlanetActiveView && planetViewMode === 'planet_orbit'
                          ? 'bg-sky-500/25 text-sky-200 border-sky-400/60'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/35 hover:bg-sky-500/25'
                      }`}
                    >
                      <Orbit className="w-3.5 h-3.5 shrink-0" />
                      <span>궤도 관측</span>
                    </button>

                    {isThisPlanetActiveView && planetViewMode === 'planet_surface' ? (
                      <button
                        type="button"
                        onClick={onExitPlanetView}
                        className={`flex items-center justify-center gap-1.5 px-2 ${
                          isMobileActive ? 'min-h-[40px]' : 'py-1.5'
                        } rounded-lg text-[11px] font-semibold bg-amber-500/25 text-amber-200 border border-amber-400/60 hover:bg-amber-500/35 transition-colors cursor-pointer whitespace-nowrap`}
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                        <span>지표 이륙</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEnterPlanetSurface(inspected.id, activePlanet.id)}
                        className={`flex items-center justify-center gap-1.5 px-2 ${
                          isMobileActive ? 'min-h-[40px]' : 'py-1.5'
                        } rounded-lg text-[11px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-500/45 hover:bg-amber-500/30 transition-colors cursor-pointer whitespace-nowrap`}
                      >
                        <Compass className="w-3.5 h-3.5 shrink-0" />
                        <span>지표면 착륙</span>
                      </button>
                    )}
                  </div>

                  {/* Closest Orbital Approach Distance */}
                  <div>
                    <div className="flex justify-between mb-0.5">
                      <span className="text-slate-400">최대 근접 거리</span>
                      <span className="font-mono-tabular text-sky-300">
                        {(activePlanet.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE).toFixed(2)} R
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.008}
                      max={2.5}
                      step={0.008}
                      value={activePlanet.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE}
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          approachDistanceScale: parseFloat(e.target.value),
                        })
                      }
                      className="cosmos-slider w-full"
                    />
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-400 block mb-1">행성 유형</span>
                    <div className="grid grid-cols-5 gap-1">
                      {PLANET_TYPE_ORDER.map((pt) => {
                        const active = (activePlanet.planetType ?? 'rocky') === pt;
                        return (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => {
                              const spec = PLANET_TYPE_PRESETS[pt];
                              const isSolid = pt === 'rocky' || pt === 'ocean' || pt === 'desert';
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                planetType: pt,
                                color: spec.defaultColor,
                                radius: spec.defaultRadius,
                                hasRing: spec.defaultRing,
                                ringPreset: 'auto',
                                surfaceMinerals: getDefaultMineralsForPlanet(pt),
                                surfaceColorAuto: isSolid,
                                atmosphereGases: getDefaultAtmosphereForPlanet(pt),
                                axialRotationPeriodHours: getDefaultRotationPeriodHours(pt),
                              });
                            }}
                            className={`py-1 rounded text-[10px] border transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-500/20 text-amber-200 border-amber-500/50 font-semibold'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {PLANET_TYPE_PRESETS[pt].label.replace(' 거인', '')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Atmospheric & Thermal Phase Readout */}
                  {atmoTelemetry && (
                    <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800/90 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-200">
                          대기 · 표면 상태
                        </span>
                        <span className="text-[11px] font-medium text-amber-300 truncate">
                          {atmoTelemetry.phaseLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-mono-tabular text-slate-400">
                        <span>
                          광도 {formatLumShort(atmoTelemetry.stellarLuminositySun)} L☉
                        </span>
                        <span>
                          일사{' '}
                          {atmoTelemetry.stellarFluxEarth < 0.1
                            ? atmoTelemetry.stellarFluxEarth.toFixed(3)
                            : atmoTelemetry.stellarFluxEarth < 10
                            ? atmoTelemetry.stellarFluxEarth.toFixed(2)
                            : Math.round(atmoTelemetry.stellarFluxEarth).toLocaleString()}{' '}
                          S⊕
                        </span>
                        <span>알베도 {atmoTelemetry.bondAlbedo.toFixed(2)}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tabular">
                        <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800/80">
                          <span className="text-[10px] text-slate-400 block">
                            기압 · 물 비등점
                          </span>
                          <span className="text-sky-300 font-semibold">
                            {formatBarShort(atmoTelemetry.totalPressureBar)} bar
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            {atmoTelemetry.isSupercriticalWater
                              ? '초임계 유체 (>221 bar)'
                              : !atmoTelemetry.isAboveTriplePoint
                              ? '삼중점 미만 (승화)'
                              : `비등점 ${Math.round(atmoTelemetry.waterBoilingTempK ?? 373)} K`}
                          </span>
                        </div>
                        <div className="px-2 py-1 rounded bg-slate-900 border border-slate-800/80">
                          <span className="text-[10px] text-slate-400 block">
                            표면 (평형 {Math.round(atmoTelemetry.equilibriumTempK)} + 온실 {Math.round(atmoTelemetry.greenhouseDeltaK)})
                          </span>
                          <span className="text-amber-300 font-semibold">
                            {Math.round(atmoTelemetry.surfaceTempK)} K (
                            {Math.round(atmoTelemetry.surfaceTempK - 273.15)}°C)
                          </span>
                        </div>
                      </div>

                      <div className="px-2 py-1 rounded bg-slate-900/80 border border-slate-800/80 flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-emerald-300 font-medium truncate">
                          {atmoTelemetry.biomeLabel}
                        </span>
                        <span className="font-mono-tabular text-slate-300 shrink-0">
                          식생 {Math.round(atmoTelemetry.vegetationCoverage * 100)}% · 거주성 {atmoTelemetry.habitabilityScore}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1 text-[10px] font-mono-tabular">
                        <div className="text-center px-1 py-0.5 rounded bg-slate-900/70 border border-slate-800/70">
                          <span className="text-slate-400 block">빙하</span>
                          <span className="text-cyan-300">
                            {Math.round(atmoTelemetry.iceCoverage * 100)}%
                          </span>
                        </div>
                        <div className="text-center px-1 py-0.5 rounded bg-slate-900/70 border border-slate-800/70">
                          <span className="text-slate-400 block">바다</span>
                          <span className="text-sky-300">
                            {Math.round(atmoTelemetry.oceanCoverage * 100)}%
                          </span>
                        </div>
                        <div className="text-center px-1 py-0.5 rounded bg-slate-900/70 border border-slate-800/70">
                          <span className="text-slate-400 block">용암</span>
                          <span className="text-orange-400">
                            {Math.round(atmoTelemetry.lavaIntensity * 100)}%
                          </span>
                        </div>
                        <div className="text-center px-1 py-0.5 rounded bg-slate-900/70 border border-slate-800/70">
                          <span className="text-slate-400 block">구름</span>
                          <span className="text-slate-200">
                            {Math.round(atmoTelemetry.cloudDensity * 100)}%
                          </span>
                        </div>
                      </div>

                      {/* Quick Atmosphere Presets */}
                      <div>
                        <span className="text-[10px] text-slate-400 block mb-1">대기 프리셋</span>
                        <div className="flex flex-wrap gap-1">
                          {ATMOSPHERE_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                onUpdatePlanet(inspected.id, activePlanet.id, {
                                  atmosphereGases: { ...preset.gases },
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 hover:border-sky-500/50 text-[10px] text-slate-300 hover:text-white cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Basic Mode: 5 Primary Gases */}
                      <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                        <span className="text-[10px] text-slate-400 block">
                          주요 대기 기체 분압 (bar)
                        </span>
                        {PRIMARY_PLANET_GASES.map((gas) => {
                          const pVal = activeGases[gas.id] ?? 0;
                          return (
                            <div key={gas.id} className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-slate-300 truncate">
                                  {gas.nameKo}{' '}
                                  <span className="text-slate-500 font-mono-tabular">
                                    {gas.formula}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <input
                                    type="number"
                                    min={0}
                                    max={250}
                                    step={pVal < 0.1 ? 0.01 : 0.1}
                                    value={Number(pVal.toFixed(pVal < 0.1 ? 3 : 2))}
                                    onChange={(e) => {
                                      const v = parseFloat(e.target.value);
                                      if (!Number.isNaN(v)) updateGasPartialPressure(gas.id, v);
                                    }}
                                    aria-label={`${gas.nameKo} 분압`}
                                    className="w-14 px-1 py-0.5 rounded bg-slate-900 border border-slate-800 text-right font-mono-tabular text-[10px] text-slate-200"
                                  />
                                  <span className="text-[10px] text-slate-500">bar</span>
                                </div>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={pressureToSlider(pVal)}
                                onChange={(e) =>
                                  updateGasPartialPressure(
                                    gas.id,
                                    sliderToPressure(parseFloat(e.target.value))
                                  )
                                }
                                className="cosmos-slider w-full"
                              />
                            </div>
                          );
                        })}
                      </div>

                      {/* Advanced Mode: 38-Gas Catalog Search & Partial Pressure Tuning */}
                      <div className="pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => setAdvancedAtmoOpen((prev) => !prev)}
                          className="w-full flex items-center justify-between py-1 text-[11px] font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
                        >
                          <span>고급 기체 조성 (38종 검색 · +{extraGasIds.length}종)</span>
                          {advancedAtmoOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {advancedAtmoOpen && (
                          <div className="mt-1.5 space-y-2">
                            {extraGasIds.length > 0 && (
                              <div className="space-y-1.5">
                                {extraGasIds.map((gId) => {
                                  const spec = PLANET_GAS_BY_ID[gId];
                                  const pVal = activeGases[gId] ?? 0;
                                  return (
                                    <div
                                      key={gId}
                                      className="p-1.5 rounded bg-slate-900/90 border border-slate-800 space-y-1"
                                    >
                                      <div className="flex items-center justify-between gap-1.5 text-[10px]">
                                        <span className="text-slate-200 truncate">
                                          {spec?.nameKo ?? gId}{' '}
                                          <span className="text-slate-500 font-mono-tabular">
                                            {spec?.formula ?? gId}
                                          </span>
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          <CompactNumberInput
                                            value={pVal}
                                            decimals={pVal < 1 ? 3 : pVal < 10 ? 2 : 1}
                                            min={0}
                                            max={250}
                                            step={pVal < 1 ? 0.01 : 0.1}
                                            unit="bar"
                                            ariaLabel={`${spec?.nameKo ?? gId} 부분압 (bar)`}
                                            onCommit={(val) => updateGasPartialPressure(gId, val)}
                                          />
                                          <button
                                            type="button"
                                            onClick={() => updateGasPartialPressure(gId, 0)}
                                            aria-label={`${spec?.nameKo ?? gId} 제거`}
                                            className="p-0.5 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </div>
                                      </div>
                                      <input
                                        type="range"
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        value={pressureToSlider(pVal)}
                                        onChange={(e) =>
                                          updateGasPartialPressure(
                                            gId,
                                            sliderToPressure(parseFloat(e.target.value))
                                          )
                                        }
                                        className="cosmos-slider amber w-full"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <div className="relative">
                              <Search className="w-3 h-3 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={gasSearchQuery}
                                onChange={(e) => setGasSearchQuery(e.target.value)}
                                placeholder="기체 검색 (SO2, 황산, 메탄, TiO...)"
                                className="w-full pl-6 pr-2 py-1 rounded bg-slate-900 border border-slate-800 focus:border-sky-500 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
                              />
                            </div>

                            <div className="max-h-36 overflow-y-auto cosmos-scroll rounded bg-slate-900/75 border border-slate-800 divide-y divide-slate-800/60">
                              {searchedGases.map((gas) => {
                                const curP = activeGases[gas.id] ?? 0;
                                return (
                                  <button
                                    key={gas.id}
                                    type="button"
                                    onClick={() =>
                                      updateGasPartialPressure(
                                        gas.id,
                                        curP > 0 ? curP + 0.05 : 0.05
                                      )
                                    }
                                    className="w-full px-2 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-[11px] text-slate-200 truncate">
                                        {gas.nameKo}{' '}
                                        <span className="font-mono-tabular text-slate-400">
                                          {gas.formula}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        {gas.descKo}
                                      </div>
                                    </div>
                                    <span className="text-[10px] font-mono-tabular text-sky-400 shrink-0">
                                      {curP > 0 ? `${formatBarShort(curP)} bar` : '+ 추가'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Magnetic Field & Aurora Composition Control Block */}
                  {magTelemetry && (
                    <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800/90 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                          <Magnet className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          자기장 및 오로라
                        </span>
                        <div className="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                magneticFieldAuto: true,
                                magneticFieldStrengthGauss: undefined,
                                magneticTiltDeg: undefined,
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] transition-colors cursor-pointer ${
                              magTelemetry.isAuto
                                ? 'bg-sky-500/25 text-sky-200 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            자동 추정
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                magneticFieldAuto: false,
                                magneticFieldStrengthGauss: magTelemetry.strengthGauss,
                                magneticTiltDeg: magTelemetry.tiltDeg,
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] transition-colors cursor-pointer ${
                              !magTelemetry.isAuto
                                ? 'bg-amber-500/25 text-amber-200 font-semibold'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            수동 설정
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] font-mono-tabular text-slate-400">
                        <span>
                          태양풍{' '}
                          {magTelemetry.windPressureIndex < 1
                            ? magTelemetry.windPressureIndex.toFixed(2)
                            : magTelemetry.windPressureIndex.toFixed(1)}
                          ×
                        </span>
                        {magTelemetry.hasField ? (
                          <>
                            <span>자기권계면 {magTelemetry.standoffRp.toFixed(1)} Rₚ</span>
                            <span>오로라 위도 {Math.round(magTelemetry.ovalLatDeg)}°</span>
                          </>
                        ) : (
                          <span className="text-amber-300 font-sans">자기권 없음</span>
                        )}
                      </div>

                      {/* Strength (Gauss) log slider + numeric input */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="text-[11px] text-slate-400">쌍극자 세기</span>
                          <CompactNumberInput
                            value={magTelemetry.strengthGauss}
                            decimals={magTelemetry.strengthGauss < 0.2 ? 3 : 2}
                            min={0}
                            max={25}
                            step={0.05}
                            unit="G"
                            ariaLabel="행성 자기장 세기 (Gauss)"
                            onCommit={(gVal) =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                magneticFieldAuto: false,
                                magneticFieldStrengthGauss: Math.max(0, Math.min(25, gVal)),
                                magneticTiltDeg: magTelemetry.tiltDeg,
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.005}
                          value={
                            magTelemetry.strengthGauss <= 0.001
                              ? 0
                              : Math.max(
                                  0,
                                  Math.min(
                                    1,
                                    Math.log(1 + magTelemetry.strengthGauss * 20) /
                                      Math.log(1 + 25 * 20)
                                  )
                                )
                          }
                          onChange={(e) => {
                            const t = parseFloat(e.target.value);
                            const gVal =
                              t <= 0.005
                                ? 0
                                : Number(((Math.pow(1 + 25 * 20, t) - 1) / 20).toFixed(3));
                            onUpdatePlanet(inspected.id, activePlanet.id, {
                              magneticFieldAuto: false,
                              magneticFieldStrengthGauss: gVal,
                              magneticTiltDeg: magTelemetry.tiltDeg,
                            });
                          }}
                          className="cosmos-slider w-full"
                        />
                      </div>

                      {/* Magnetic Dipole Tilt (deg) slider + numeric input */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="text-[11px] text-slate-400">자북 기울기</span>
                          <CompactNumberInput
                            value={magTelemetry.tiltDeg}
                            decimals={1}
                            min={0}
                            max={90}
                            step={1}
                            unit="°"
                            ariaLabel="행성 자기장 기울기 (도)"
                            onCommit={(degVal) =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                magneticFieldAuto: false,
                                magneticFieldStrengthGauss: magTelemetry.strengthGauss,
                                magneticTiltDeg: Math.max(0, Math.min(90, degVal)),
                              })
                            }
                          />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={90}
                          step={0.5}
                          value={magTelemetry.tiltDeg}
                          onChange={(e) =>
                            onUpdatePlanet(inspected.id, activePlanet.id, {
                              magneticFieldAuto: false,
                              magneticFieldStrengthGauss: magTelemetry.strengthGauss,
                              magneticTiltDeg: parseFloat(e.target.value),
                            })
                          }
                          className="cosmos-slider amber w-full"
                        />
                      </div>

                      {/* Dominant Emission Gas Swatches & Status */}
                      <div className="pt-1 border-t border-slate-800/80 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-slate-400">발광 상태</span>
                          <span
                            className={`font-medium truncate ${
                              magTelemetry.hasField && magTelemetry.hasAtmosphere
                                ? 'text-emerald-300'
                                : 'text-amber-300'
                            }`}
                          >
                            {magTelemetry.statusLabel}
                          </span>
                        </div>

                        {magTelemetry.dominantGases.length > 0 && magTelemetry.hasAtmosphere && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] font-mono-tabular text-slate-300">
                            {magTelemetry.dominantGases.map((g) => (
                              <span key={g.id} className="flex items-center gap-1">
                                <span
                                  className="inline-block w-2.5 h-2.5 rounded-sm border border-white/15 shrink-0"
                                  style={{
                                    background: `linear-gradient(180deg, ${g.secondaryHex}, ${g.primaryHex})`,
                                  }}
                                />
                                <span>{g.formula}</span>
                                <span className="text-slate-500">
                                  {Math.round(g.share * 100)}%
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 1. Semi-major Axis (Log Slider + AU Numeric Input) */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-slate-400">궤도 반경 (로그)</span>
                      <CompactNumberInput
                        value={activePlanet.semiMajorAxis / SCENE_UNITS_PER_AU}
                        decimals={activePlanet.semiMajorAxis / SCENE_UNITS_PER_AU < 2 ? 3 : 2}
                        min={MIN_PLANET_SEMI_MAJOR / SCENE_UNITS_PER_AU}
                        max={MAX_PLANET_SEMI_MAJOR / SCENE_UNITS_PER_AU}
                        step={activePlanet.semiMajorAxis / SCENE_UNITS_PER_AU < 0.1 ? 0.001 : 0.05}
                        unit="AU"
                        ariaLabel="궤도 반경 (AU)"
                        onCommit={(auVal) =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            semiMajorAxis: auVal * SCENE_UNITS_PER_AU,
                          })
                        }
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.002}
                      value={posLogToSlider(
                        activePlanet.semiMajorAxis,
                        MIN_PLANET_SEMI_MAJOR,
                        MAX_PLANET_SEMI_MAJOR
                      )}
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          semiMajorAxis: sliderToPosLog(
                            parseFloat(e.target.value),
                            MIN_PLANET_SEMI_MAJOR,
                            MAX_PLANET_SEMI_MAJOR
                          ),
                        })
                      }
                      className="cosmos-slider w-full"
                    />
                    {(() => {
                      const sRoche = computeStarRocheLimitScene(
                        {
                          radius: inspected.radius,
                          mass: inspected.mass,
                          stage: inspected.stage,
                          temperature: inspected.temperature,
                        },
                        activePlanet
                      );
                      const pRd = activePlanet.rocheDisruption ?? 0;
                      if (sRoche.status === 'safe' && pRd <= 0.005) return null;
                      const stageLabel = getRocheBreakupStageLabel(pRd);
                      const cardCls =
                        sRoche.status === 'danger'
                          ? 'border-rose-500/60 bg-rose-950/35 text-rose-200'
                          : 'border-amber-500/50 bg-amber-950/30 text-amber-200';
                      return (
                        <div className={`mt-1.5 p-2 rounded border text-[10px] space-y-1 ${cardCls}`}>
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <span>{sRoche.label}</span>
                            <span className="font-mono-tabular whitespace-nowrap">
                              {stageLabel} · {Math.round(pRd * 100)}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-950/80 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                sRoche.status === 'danger' ? 'bg-rose-400' : 'bg-amber-400'
                              }`}
                              style={{ width: `${Math.min(100, Math.round(pRd * 100))}%` }}
                            />
                          </div>
                          <div className="opacity-90 font-mono-tabular">
                            강체 {(sRoche.rigidAuScene / SCENE_UNITS_PER_AU).toFixed(3)} AU · 유체{' '}
                            {(sRoche.fluidAuScene / SCENE_UNITS_PER_AU).toFixed(3)} AU (신장→분열→파편대→고리 확산)
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* 2. Planet Radius (Log Slider + Earth Radii Numeric Input) */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-slate-400">행성 크기 (로그)</span>
                      <CompactNumberInput
                        value={activePlanet.radius / EARTH_RADIUS_SCENE_UNITS}
                        decimals={2}
                        min={MIN_PLANET_RADIUS / EARTH_RADIUS_SCENE_UNITS}
                        max={MAX_PLANET_RADIUS / EARTH_RADIUS_SCENE_UNITS}
                        step={0.1}
                        unit="R⊕"
                        ariaLabel="행성 반경 (지구 반지름 배수)"
                        onCommit={(reVal) =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            radius: reVal * EARTH_RADIUS_SCENE_UNITS,
                          })
                        }
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.002}
                      value={posLogToSlider(
                        activePlanet.radius,
                        MIN_PLANET_RADIUS,
                        MAX_PLANET_RADIUS
                      )}
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          radius: sliderToPosLog(
                            parseFloat(e.target.value),
                            MIN_PLANET_RADIUS,
                            MAX_PLANET_RADIUS
                          ),
                        })
                      }
                      className="cosmos-slider amber w-full"
                    />
                  </div>

                  {/* 3. Axial Rotation Period (Signed-Log Slider + Hours Input + Tidal Lock) */}
                  <div>
                    <div className="flex items-center justify-between gap-1.5 mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-slate-400 truncate">자전 주기</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePlanet(inspected.id, activePlanet.id, {
                              tidallyLocked: !activePlanet.tidallyLocked,
                            })
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors cursor-pointer shrink-0 ${
                            activePlanet.tidallyLocked
                              ? 'bg-sky-500/20 text-sky-200 border-sky-500/50'
                              : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          조석 고정
                        </button>
                      </div>
                      <CompactNumberInput
                        value={
                          activePlanet.axialRotationPeriodHours ??
                          getDefaultRotationPeriodHours(activePlanet.planetType)
                        }
                        decimals={
                          Math.abs(
                            activePlanet.axialRotationPeriodHours ??
                              getDefaultRotationPeriodHours(activePlanet.planetType)
                          ) >= 100
                            ? 0
                            : 1
                        }
                        min={-MAX_ROTATION_PERIOD_HOURS}
                        max={MAX_ROTATION_PERIOD_HOURS}
                        step={1}
                        unit="h"
                        disabled={Boolean(activePlanet.tidallyLocked)}
                        ariaLabel="자전 주기 (시간)"
                        onCommit={(hoursVal) =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            axialRotationPeriodHours:
                              Math.abs(hoursVal) < MIN_ROTATION_PERIOD_HOURS
                                ? hoursVal < 0
                                  ? -MIN_ROTATION_PERIOD_HOURS
                                  : MIN_ROTATION_PERIOD_HOURS
                                : hoursVal,
                          })
                        }
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.002}
                      disabled={Boolean(activePlanet.tidallyLocked)}
                      value={signedLogToSlider(
                        activePlanet.axialRotationPeriodHours ??
                          getDefaultRotationPeriodHours(activePlanet.planetType),
                        MIN_ROTATION_PERIOD_HOURS,
                        MAX_ROTATION_PERIOD_HOURS
                      )}
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          axialRotationPeriodHours: sliderToSignedLog(
                            parseFloat(e.target.value),
                            MIN_ROTATION_PERIOD_HOURS,
                            MAX_ROTATION_PERIOD_HOURS
                          ),
                        })
                      }
                      className="cosmos-slider w-full disabled:opacity-45"
                    />
                  </div>

                  {/* 3b. Axial Tilt (Obliquity) & Automatic Season Simulation */}
                  <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800/90 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-200">
                        자전축 기울기 · 자동 계절
                      </span>
                      <CompactNumberInput
                        value={
                          activePlanet.axialTiltDeg ??
                          getDefaultAxialTiltDeg(activePlanet.planetType)
                        }
                        decimals={1}
                        min={0}
                        max={180}
                        step={0.5}
                        unit="°"
                        ariaLabel="자전축 기울기 (도)"
                        onCommit={(val) =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            axialTiltDeg: val,
                          })
                        }
                      />
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={0.5}
                      value={
                        activePlanet.axialTiltDeg ??
                        getDefaultAxialTiltDeg(activePlanet.planetType)
                      }
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          axialTiltDeg: parseFloat(e.target.value),
                        })
                      }
                      aria-label="자전축 기울기 (도)"
                      className="cosmos-slider amber w-full"
                    />

                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { label: '수직 0°', val: 0 },
                        { label: '지구 23.4°', val: 23.4 },
                        { label: '화성 25.2°', val: 25.2 },
                        { label: '천왕성 97.8°', val: 97.8 },
                      ].map((preset) => {
                        const cur =
                          activePlanet.axialTiltDeg ??
                          getDefaultAxialTiltDeg(activePlanet.planetType);
                        const active = Math.abs(cur - preset.val) < 0.3;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                axialTiltDeg: preset.val,
                              })
                            }
                            className={`py-1 rounded text-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-amber-500/20 text-amber-200 border-amber-500/45 font-semibold'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    {atmoTelemetry && (
                      <div className="pt-1 border-t border-slate-800/80 space-y-0.5 text-[10px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">현재 계절</span>
                          <span className="text-amber-300 font-medium">
                            {atmoTelemetry.seasonSummaryKo}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 font-mono-tabular text-slate-400">
                          <span>
                            태양 직사 위도 {atmoTelemetry.subsolarLatitudeDeg >= 0 ? '+' : ''}
                            {atmoTelemetry.subsolarLatitudeDeg.toFixed(1)}°
                          </span>
                          <span>계절 편차 ±{atmoTelemetry.seasonalTempDeltaK.toFixed(1)} K</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4. Orbital Angular Speed (Symmetric Signed Weak-Log Slider + Input + Kepler Sync) */}
                  <div>
                    <div className="flex items-center justify-between gap-1.5 mb-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-slate-400 truncate">공전 속도</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePlanet(inspected.id, activePlanet.id, {
                              angularSpeed: computeKeplerAngularSpeed(
                                inspected.mass,
                                activePlanet.semiMajorAxis
                              ),
                            })
                          }
                          className="px-1.5 py-0.5 rounded text-[10px] bg-slate-950 text-sky-300 border border-slate-800 hover:border-sky-500/50 transition-colors cursor-pointer shrink-0"
                        >
                          케플러 동기화
                        </button>
                      </div>
                      <CompactNumberInput
                        value={activePlanet.angularSpeed}
                        decimals={
                          Math.abs(activePlanet.angularSpeed) > 0 &&
                          Math.abs(activePlanet.angularSpeed) < 0.01
                            ? 6
                            : Math.abs(activePlanet.angularSpeed) < 1
                            ? 5
                            : 4
                        }
                        min={MIN_PLANET_ANGULAR_SPEED}
                        max={MAX_PLANET_ANGULAR_SPEED}
                        step={0.0001}
                        unit="rad/s"
                        ariaLabel="공전 각속도 (rad/s)"
                        onCommit={(spdVal) =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            angularSpeed: spdVal,
                          })
                        }
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.002}
                      value={signedAsinhToSlider(
                        activePlanet.angularSpeed,
                        MAX_PLANET_ANGULAR_SPEED,
                        0.12
                      )}
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          angularSpeed: sliderToSignedAsinh(
                            parseFloat(e.target.value),
                            MAX_PLANET_ANGULAR_SPEED,
                            0.12
                          ),
                        })
                      }
                      className="cosmos-slider w-full"
                    />
                    <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
                      <span>1회전 시간</span>
                      <span className="text-sky-300">
                        {formatOrbitPeriodText(
                          activePlanet.angularSpeed,
                          planetViewMode !== 'none'
                        )}{' '}
                        <span className="text-slate-500 font-sans">
                          ({planetViewMode !== 'none' ? '궤도·지표 시뮬 기준' : '1배속 기준'})
                        </span>
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-slate-400">궤도 경사각</span>
                      <CompactNumberInput
                        value={(activePlanet.inclination * 180) / Math.PI}
                        decimals={1}
                        min={-43}
                        max={43}
                        step={0.5}
                        unit="°"
                        ariaLabel="행성 궤도 경사각 (도)"
                        onCommit={(deg) =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            inclination: (deg * Math.PI) / 180,
                          })
                        }
                      />
                    </div>
                    <input
                      type="range"
                      min={-0.75}
                      max={0.75}
                      step={0.02}
                      value={activePlanet.inclination}
                      onChange={(e) =>
                        onUpdatePlanet(inspected.id, activePlanet.id, {
                          inclination: parseFloat(e.target.value),
                        })
                      }
                      className="cosmos-slider w-full"
                    />
                  </div>

                  {/* Surface Mineral Composition & Base Albedo */}
                  {(() => {
                    const pType = activePlanet.planetType ?? 'rocky';
                    const isSolid =
                      pType === 'rocky' || pType === 'ocean' || pType === 'desert';
                    if (!isSolid) {
                      return (
                        <div className="px-2.5 py-2 rounded-lg bg-slate-950/75 border border-slate-800/80 text-[10px] text-slate-400">
                          가스·얼음 거대 행성은 지표면 광물 대신 대기 구름층 색상이 기본 표면색을 결정합니다.
                        </div>
                      );
                    }
                    const mineralInfo = solvePlanetMinerals(activePlanet);
                    const rawMinerals: Record<string, number> =
                      activePlanet.surfaceMinerals ?? getDefaultMineralsForPlanet(pType);
                    const availableToAdd = SURFACE_MINERAL_CATALOG.filter(
                      (m) => !(m.id in rawMinerals) || rawMinerals[m.id] <= 0.01
                    );
                    const effectiveBaseHex = resolvePlanetBaseColorHex(activePlanet);

                    return (
                      <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800/90 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-3 h-3 rounded-sm border border-slate-600 shrink-0"
                              style={{ backgroundColor: effectiveBaseHex }}
                            />
                            <span className="text-[11px] font-semibold text-slate-200">
                              지표면 광물 조성
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                surfaceColorAuto: !mineralInfo.isAutoColor,
                              })
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                              mineralInfo.isAutoColor
                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/45'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            {mineralInfo.isAutoColor ? '광물 자동색' : '수동 색'}
                          </button>
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="truncate">{mineralInfo.dominantSummary}</span>
                          <span className="font-mono-tabular text-slate-300 shrink-0 ml-2">
                            {effectiveBaseHex.toUpperCase()}
                          </span>
                        </div>

                        {/* Surface Crust Presets */}
                        <div className="grid grid-cols-4 gap-1">
                          {SURFACE_MINERAL_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                onUpdatePlanet(inspected.id, activePlanet.id, {
                                  surfaceMinerals: { ...preset.minerals },
                                  surfaceColorAuto: true,
                                })
                              }
                              className="py-1 px-1 rounded text-[10px] border border-slate-800 bg-slate-900/80 text-slate-300 hover:border-sky-500/45 hover:text-white transition-colors truncate cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        {/* Active Mineral Sliders */}
                        <div className="space-y-1.5 pt-0.5">
                          {mineralInfo.shares.map((share) => (
                            <div key={share.id} className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-sm border border-slate-700 shrink-0"
                                style={{ backgroundColor: share.hex }}
                              />
                              <span className="w-16 text-[10px] text-slate-300 truncate">
                                {share.nameKo}
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={1}
                                value={Math.round(share.weight)}
                                onChange={(e) => {
                                  const next = { ...rawMinerals };
                                  const v = parseFloat(e.target.value);
                                  if (v <= 0) {
                                    delete next[share.id];
                                  } else {
                                    next[share.id] = v;
                                  }
                                  onUpdatePlanet(inspected.id, activePlanet.id, {
                                    surfaceMinerals: next,
                                    surfaceColorAuto: true,
                                  });
                                }}
                                aria-label={`${share.nameKo} 비율`}
                                className="cosmos-slider flex-1"
                              />
                              <CompactNumberInput
                                value={Math.round(share.weight)}
                                decimals={0}
                                min={0}
                                max={100}
                                step={1}
                                unit="%"
                                ariaLabel={`${share.nameKo} 비중`}
                                onCommit={(val) => {
                                  const next = { ...rawMinerals };
                                  if (val <= 0) {
                                    delete next[share.id];
                                  } else {
                                    next[share.id] = val;
                                  }
                                  onUpdatePlanet(inspected.id, activePlanet.id, {
                                    surfaceMinerals: next,
                                    surfaceColorAuto: true,
                                  });
                                }}
                              />
                              {mineralInfo.shares.length > 1 && (
                                <button
                                  type="button"
                                  aria-label={`${share.nameKo} 제거`}
                                  onClick={() => {
                                    const next = { ...rawMinerals };
                                    delete next[share.id];
                                    onUpdatePlanet(inspected.id, activePlanet.id, {
                                      surfaceMinerals: next,
                                      surfaceColorAuto: true,
                                    });
                                  }}
                                  className="text-slate-500 hover:text-rose-300 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Add Mineral Row */}
                        {availableToAdd.length > 0 && (
                          <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/70">
                            <select
                              value={
                                availableToAdd.some((m) => m.id === mineralAddId)
                                  ? mineralAddId
                                  : availableToAdd[0].id
                              }
                              onChange={(e) => setMineralAddId(e.target.value)}
                              className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-200 focus:outline-none focus:border-sky-500"
                            >
                              {availableToAdd.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.nameKo} ({m.formula})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const pickId = availableToAdd.some((m) => m.id === mineralAddId)
                                  ? mineralAddId
                                  : availableToAdd[0].id;
                                onUpdatePlanet(inspected.id, activePlanet.id, {
                                  surfaceMinerals: {
                                    ...rawMinerals,
                                    [pickId]: 20,
                                  },
                                  surfaceColorAuto: true,
                                });
                              }}
                              className="px-2 py-1 rounded border border-sky-500/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 text-[10px] cursor-pointer shrink-0"
                            >
                              광물 추가
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Color Swatches & Ring Toggle */}
                  <div className="space-y-2 pt-1 border-t border-slate-800/70">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-400">색상</span>
                        {PLANET_TYPE_PRESETS[
                          activePlanet.planetType ?? 'rocky'
                        ].swatches.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              onUpdatePlanet(inspected.id, activePlanet.id, {
                                color: hex,
                                surfaceColorAuto: false,
                              })
                            }
                            aria-label={`색상 ${hex}`}
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              !activePlanet.surfaceColorAuto &&
                              activePlanet.color.toLowerCase() === hex.toLowerCase()
                                ? 'border-white scale-110'
                                : 'border-slate-700'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <input
                          type="color"
                          value={resolvePlanetBaseColorHex(activePlanet)}
                          onChange={(e) =>
                            onUpdatePlanet(inspected.id, activePlanet.id, {
                              color: e.target.value,
                              surfaceColorAuto: false,
                            })
                          }
                          aria-label="사용자 지정 행성 색상"
                          className="w-6 h-5 bg-transparent border-0 cursor-pointer p-0"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePlanet(inspected.id, activePlanet.id, {
                            hasRing: !activePlanet.hasRing,
                          })
                        }
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                          activePlanet.hasRing
                            ? 'bg-sky-500/20 text-sky-300 border-sky-500/45'
                            : 'bg-slate-950 text-slate-400 border-slate-800'
                        }`}
                      >
                        고리 {activePlanet.hasRing ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {activePlanet.hasRing && (
                      <div className="p-2 rounded-lg bg-slate-950/90 border border-slate-800/90 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-400">고리 유형 프리셋</span>
                          <span className="text-sky-300">
                            {PLANET_RING_LABELS[resolveEffectiveRingPreset(activePlanet)]}
                            {(activePlanet.ringPreset ?? 'auto') === 'auto' ? ' (자동)' : ''}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {PLANET_RING_ORDER.map((rKey) => {
                            const active = (activePlanet.ringPreset ?? 'auto') === rKey;
                            return (
                              <button
                                key={rKey}
                                type="button"
                                onClick={() =>
                                  onUpdatePlanet(inspected.id, activePlanet.id, {
                                    ringPreset: rKey,
                                  })
                                }
                                className={`py-1 rounded text-[10px] border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-sky-500/20 text-sky-200 border-sky-500/50 font-semibold'
                                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                }`}
                              >
                                {PLANET_RING_LABELS[rKey]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* NATURAL MOONS SECTION */}
                  {onAddMoon && onUpdateMoon && onRemoveMoon && (
                    <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                          <Orbit className="w-3.5 h-3.5 text-sky-400" />
                          위성 ({moons.length}/10)
                        </span>
                        <span className="text-[10px] text-slate-400">
                          위상 · 일식 · 로슈 한계
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1">
                        {PLANET_TYPE_ORDER.map((mType) => (
                          <button
                            key={mType}
                            type="button"
                            disabled={moons.length >= 10}
                            onClick={() => onAddMoon(inspected.id, activePlanet.id, mType)}
                            className="py-1 px-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-sky-500/40 text-[10px] text-slate-200 disabled:opacity-40 transition-colors cursor-pointer"
                            title={`${MOON_TYPE_META[mType].label} 위성 추가`}
                          >
                            +{MOON_TYPE_META[mType].label}
                          </button>
                        ))}
                      </div>

                      {(activePlanet.debrisStreams?.length ?? 0) > 0 && (
                        <div className="p-2 rounded-lg bg-amber-950/25 border border-amber-500/40 space-y-1.5 text-[10px] text-amber-200">
                          <div className="font-semibold flex items-center justify-between">
                            <span>위성 파편대 공전 · 고리 확산 중</span>
                            <span className="font-mono-tabular text-amber-300">
                              {activePlanet.debrisStreams!.length}개 파편대
                            </span>
                          </div>
                          {activePlanet.debrisStreams!.map((st) => {
                            const spreadPct = Math.round(Math.min(1, st.spreadProgress) * 100);
                            const diffPct = Math.round(Math.min(1, st.ringDiffusion) * 100);
                            return (
                              <div key={st.id} className="space-y-0.5">
                                <div className="flex items-center justify-between font-mono-tabular">
                                  <span>{st.semiMajorAxis.toFixed(2)} Rp</span>
                                  <span>
                                    확산 {spreadPct}% · 고리화 {diffPct}%
                                  </span>
                                </div>
                                <div className="w-full h-1 rounded-full bg-slate-950/80 overflow-hidden">
                                  <div
                                    className="h-full bg-amber-400 transition-all"
                                    style={{ width: `${Math.max(spreadPct * 0.4, diffPct)}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {moons.length === 0 ? (
                        <div className="p-2 rounded-lg bg-slate-950/60 border border-dashed border-slate-800 text-[10px] text-slate-400 text-center">
                          추가된 위성이 없습니다. 위 유형 버튼을 눌러 자연 위성을 추가하세요.
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-1">
                            {moons.map((m) => {
                              const rInfo = computeRocheLimitRp(activePlanet, m);
                              const isSel = activeMoon?.id === m.id;
                              const dotColor =
                                rInfo.status === 'danger'
                                  ? 'bg-rose-400'
                                  : rInfo.status === 'caution'
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400';
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => setSelectedMoonId(m.id)}
                                  className={`px-2 py-1 rounded text-[10px] border flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    isSel
                                      ? 'bg-sky-500/20 text-sky-100 border-sky-500/60 font-semibold'
                                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                                  }`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                                  <span className="truncate max-w-[90px]">{m.name ?? '위성'}</span>
                                </button>
                              );
                            })}
                          </div>

                          {activeMoon &&
                            (() => {
                              const mRoche = computeRocheLimitRp(activePlanet, activeMoon);
                              const mType = activeMoon.moonType ?? 'rocky';
                              const mGases = activeMoon.atmosphereGases ?? {};
                              const mVirtual = buildMoonAsVirtualPlanet(activePlanet, activeMoon);
                              const mHostStar = {
                                temperature: inspected.temperature ?? 5778,
                                mass: inspected.mass ?? 1,
                                stage: inspected.stage ?? 'main_sequence',
                                colorHex: '#FFF7E6',
                              };
                              const mAtmo = solvePlanetAtmosphere(mVirtual, mHostStar);
                              const mBaseColor = resolveMoonBaseColorHex(activeMoon);
                              const rocheBorder =
                                mRoche.status === 'danger'
                                  ? 'border-rose-500/60 bg-rose-950/35 text-rose-200'
                                  : mRoche.status === 'caution'
                                  ? 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                                  : 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200';
                              const moonGasIds = ['N2', 'O2', 'CO2', 'CH4', 'H2O', 'SO2'];
                              const updateMoonGas = (gasId: string, val: number) => {
                                const nextGases = { ...mGases };
                                if (val <= 0.0005) delete nextGases[gasId];
                                else nextGases[gasId] = val;
                                onUpdateMoon(inspected.id, activePlanet.id, activeMoon.id, {
                                  atmosphereGases: nextGases,
                                });
                              };
                              const skyHex = `rgb(${Math.round(mAtmo.skyScatterRgb[0] * 255)}, ${Math.round(mAtmo.skyScatterRgb[1] * 255)}, ${Math.round(mAtmo.skyScatterRgb[2] * 255)})`;

                              return (
                                <div className="p-2.5 rounded-lg bg-slate-950/85 border border-slate-800 space-y-2.5">
                                  {/* Name & Delete */}
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={moonNameDraft}
                                      onChange={(e) => setMoonNameDraft(e.target.value)}
                                      onBlur={() => {
                                        const trimmed = moonNameDraft.trim();
                                        if (trimmed && trimmed !== activeMoon.name) {
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { name: trimmed }
                                          );
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          (e.target as HTMLInputElement).blur();
                                        }
                                      }}
                                      className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-800 focus:border-sky-500 text-[11px] text-slate-100 focus:outline-none"
                                      aria-label="위성 이름"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onRemoveMoon(inspected.id, activePlanet.id, activeMoon.id)
                                      }
                                      className="p-1.5 rounded bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/50 text-rose-300 cursor-pointer"
                                      title="위성 삭제"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {/* Moon Orbit & Surface Landing Buttons */}
                                  {onEnterMoonOrbit && onEnterMoonSurface && (
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          trackedMoonId === activeMoon.id &&
                                          planetViewMode === 'planet_orbit'
                                            ? onExitPlanetView()
                                            : onEnterMoonOrbit(
                                                inspected.id,
                                                activePlanet.id,
                                                activeMoon.id
                                              )
                                        }
                                        className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                                          trackedMoonId === activeMoon.id &&
                                          planetViewMode === 'planet_orbit'
                                            ? 'bg-sky-500/25 border-sky-400/70 text-sky-100'
                                            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 hover:border-sky-500/50 text-slate-200'
                                        }`}
                                      >
                                        <Orbit className="w-3 h-3 text-sky-400" />
                                        <span>
                                          {trackedMoonId === activeMoon.id &&
                                          planetViewMode === 'planet_orbit'
                                            ? '궤도 이탈'
                                            : '위성 궤도'}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          trackedMoonId === activeMoon.id &&
                                          planetViewMode === 'planet_surface'
                                            ? onExitPlanetView()
                                            : onEnterMoonSurface(
                                                inspected.id,
                                                activePlanet.id,
                                                activeMoon.id
                                              )
                                        }
                                        className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                                          trackedMoonId === activeMoon.id &&
                                          planetViewMode === 'planet_surface'
                                            ? 'bg-amber-500/25 border-amber-400/70 text-amber-100'
                                            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 hover:border-amber-500/50 text-slate-200'
                                        }`}
                                      >
                                        <Compass className="w-3 h-3 text-amber-400" />
                                        <span>
                                          {trackedMoonId === activeMoon.id &&
                                          planetViewMode === 'planet_surface'
                                            ? '표면 이륙'
                                            : '위성 표면'}
                                        </span>
                                      </button>
                                    </div>
                                  )}

                                  {/* Roche Limit Guidance Card */}
                                  <div className={`p-2 rounded border text-[10px] space-y-1 ${rocheBorder}`}>
                                    <div className="flex items-center justify-between font-semibold">
                                      <span>{mRoche.label}</span>
                                      <span className="font-mono-tabular">
                                        {activeMoon.semiMajorAxis.toFixed(2)} Rp
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between opacity-90">
                                      <span>
                                        강체 {mRoche.rigidRp}Rp · 유체 {mRoche.fluidRp}Rp
                                      </span>
                                      {mRoche.status !== 'safe' && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              {
                                                semiMajorAxis: mRoche.safeMinRp,
                                                angularSpeed: computeMoonKeplerAngularSpeed(
                                                  activePlanet,
                                                  mRoche.safeMinRp
                                                ),
                                              }
                                            )
                                          }
                                          className="px-1.5 py-0.5 rounded bg-slate-950/70 hover:bg-slate-900 border border-current text-[10px] cursor-pointer"
                                        >
                                          안전 궤도로 이동
                                        </button>
                                      )}
                                    </div>
                                    {(activeMoon.rocheDisruption ?? 0) > 0.005 && (
                                      <div className="pt-1 space-y-0.5">
                                        <div className="flex items-center justify-between gap-2 text-[10px]">
                                          <span>
                                            {getRocheBreakupStageLabel(activeMoon.rocheDisruption ?? 0)}
                                          </span>
                                          <span className="font-mono-tabular font-semibold">
                                            {Math.round((activeMoon.rocheDisruption ?? 0) * 100)}%
                                          </span>
                                        </div>
                                        <div className="w-full h-1.5 rounded-full bg-slate-950/80 overflow-hidden">
                                          <div
                                            className={`h-full transition-all ${
                                              mRoche.status === 'danger'
                                                ? 'bg-rose-400'
                                                : 'bg-amber-400'
                                            }`}
                                            style={{
                                              width: `${Math.min(
                                                100,
                                                Math.round((activeMoon.rocheDisruption ?? 0) * 100)
                                              )}%`,
                                            }}
                                          />
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  {onAlignEclipse && (
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onAlignEclipse(
                                            inspected.id,
                                            activePlanet.id,
                                            'solar',
                                            activeMoon.id
                                          )
                                        }
                                        title="카메라 유지 상태로 이 위성을 일식(0°) 위치에 정렬"
                                        className="py-1 px-2 rounded-lg text-[10px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Sun className="w-3 h-3" />
                                        <span>일식 보기</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onAlignEclipse(
                                            inspected.id,
                                            activePlanet.id,
                                            'lunar',
                                            activeMoon.id
                                          )
                                        }
                                        title="카메라 유지 상태로 이 위성을 월식(180°) 위치에 정렬"
                                        className="py-1 px-2 rounded-lg text-[10px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Moon className="w-3 h-3" />
                                        <span>월식 보기</span>
                                      </button>
                                    </div>
                                  )}

                                  {/* Moon Type */}
                                  <div className="grid grid-cols-5 gap-1">
                                    {PLANET_TYPE_ORDER.map((t) => (
                                      <button
                                        key={t}
                                        type="button"
                                        onClick={() =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { moonType: t }
                                          )
                                        }
                                        className={`py-1 rounded text-[10px] border cursor-pointer ${
                                          mType === t
                                            ? 'bg-sky-500/20 text-sky-200 border-sky-500/50 font-semibold'
                                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                                        }`}
                                      >
                                        {MOON_TYPE_META[t].label}
                                      </button>
                                    ))}
                                  </div>

                                  {/* Orbit & Size Sliders */}
                                  <div className="space-y-2">
                                    <div>
                                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                                        <span className="text-slate-400">궤도 반지름</span>
                                        <CompactNumberInput
                                          value={activeMoon.semiMajorAxis}
                                          decimals={2}
                                          min={MIN_MOON_SEMI_MAJOR_RP}
                                          max={MAX_MOON_SEMI_MAJOR_RP}
                                          step={0.05}
                                          unit="Rp"
                                          ariaLabel="위성 궤도 반지름 (Rp)"
                                          onCommit={(val) =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              { semiMajorAxis: val }
                                            )
                                          }
                                        />
                                      </div>
                                      <input
                                        type="range"
                                        min={MIN_MOON_SEMI_MAJOR_RP}
                                        max={MAX_MOON_SEMI_MAJOR_RP}
                                        step={0.05}
                                        value={activeMoon.semiMajorAxis}
                                        onChange={(e) =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { semiMajorAxis: parseFloat(e.target.value) }
                                          )
                                        }
                                        className="cosmos-slider w-full"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                                        <span className="text-slate-400">위성 크기</span>
                                        <CompactNumberInput
                                          value={activeMoon.radius}
                                          decimals={2}
                                          min={MIN_MOON_RADIUS_RP}
                                          max={MAX_MOON_RADIUS_RP}
                                          step={0.01}
                                          unit="Rp"
                                          ariaLabel="위성 크기 (Rp)"
                                          onCommit={(val) =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              { radius: val }
                                            )
                                          }
                                        />
                                      </div>
                                      <input
                                        type="range"
                                        min={MIN_MOON_RADIUS_RP}
                                        max={MAX_MOON_RADIUS_RP}
                                        step={0.01}
                                        value={activeMoon.radius}
                                        onChange={(e) =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { radius: parseFloat(e.target.value) }
                                          )
                                        }
                                        className="cosmos-slider w-full"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                                        <span className="text-slate-400">궤도 경사각</span>
                                        <CompactNumberInput
                                          value={(activeMoon.inclination * 180) / Math.PI}
                                          decimals={1}
                                          min={-43}
                                          max={43}
                                          step={0.5}
                                          unit="°"
                                          ariaLabel="위성 궤도 경사각 (도)"
                                          onCommit={(deg) =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              { inclination: (deg * Math.PI) / 180 }
                                            )
                                          }
                                        />
                                      </div>
                                      <input
                                        type="range"
                                        min={-0.75}
                                        max={0.75}
                                        step={0.01}
                                        value={activeMoon.inclination}
                                        onChange={(e) =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { inclination: parseFloat(e.target.value) }
                                          )
                                        }
                                        className="cosmos-slider w-full"
                                      />
                                    </div>

                                    <div>
                                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] mb-0.5">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-slate-400">공전 속도</span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onUpdateMoon(
                                                inspected.id,
                                                activePlanet.id,
                                                activeMoon.id,
                                                {
                                                  angularSpeed: computeMoonKeplerAngularSpeed(
                                                    activePlanet,
                                                    activeMoon.semiMajorAxis
                                                  ),
                                                }
                                              )
                                            }
                                            className="px-1.5 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[9px] cursor-pointer"
                                          >
                                            케플러 자동
                                          </button>
                                        </div>
                                        <CompactNumberInput
                                          value={activeMoon.angularSpeed}
                                          decimals={
                                            Math.abs(activeMoon.angularSpeed) > 0 &&
                                            Math.abs(activeMoon.angularSpeed) < 0.01
                                              ? 6
                                              : Math.abs(activeMoon.angularSpeed) < 1
                                              ? 5
                                              : 4
                                          }
                                          min={MIN_MOON_ANGULAR_SPEED}
                                          max={MAX_MOON_ANGULAR_SPEED}
                                          step={0.0001}
                                          unit="rad/s"
                                          ariaLabel="위성 공전 각속도 (rad/s)"
                                          onCommit={(spdVal) =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              { angularSpeed: spdVal }
                                            )
                                          }
                                        />
                                      </div>
                                      <input
                                        type="range"
                                        min={Math.max(-45, MIN_MOON_ANGULAR_SPEED)}
                                        max={Math.min(45, MAX_MOON_ANGULAR_SPEED)}
                                        step={0.01}
                                        value={Math.max(-45, Math.min(45, activeMoon.angularSpeed))}
                                        onChange={(e) =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { angularSpeed: parseFloat(e.target.value) }
                                          )
                                        }
                                        className="cosmos-slider w-full"
                                      />
                                      <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
                                        <span>1회전 시간</span>
                                        <span className="text-sky-300">
                                          {formatOrbitPeriodText(
                                            activeMoon.angularSpeed,
                                            planetViewMode !== 'none'
                                          )}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Tidal Lock & Rotation */}
                                  <div className="p-2 rounded bg-slate-900/80 border border-slate-800/80 space-y-1.5">
                                    <label className="flex items-center justify-between text-[10px] cursor-pointer">
                                      <span className="text-slate-300">조석 고정 (항상 같은 면)</span>
                                      <input
                                        type="checkbox"
                                        checked={Boolean(activeMoon.tidallyLocked)}
                                        onChange={(e) =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { tidallyLocked: e.target.checked }
                                          )
                                        }
                                        className="accent-sky-500"
                                      />
                                    </label>
                                    {!activeMoon.tidallyLocked && (
                                      <div>
                                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                                          <span className="text-slate-400">자전 주기</span>
                                          <CompactNumberInput
                                            value={Math.abs(activeMoon.axialRotationPeriodHours ?? 28)}
                                            decimals={0}
                                            min={4}
                                            max={240}
                                            step={1}
                                            unit="h"
                                            ariaLabel="위성 자전 주기 (시간)"
                                            onCommit={(val) =>
                                              onUpdateMoon(
                                                inspected.id,
                                                activePlanet.id,
                                                activeMoon.id,
                                                { axialRotationPeriodHours: val }
                                              )
                                            }
                                          />
                                        </div>
                                        <input
                                          type="range"
                                          min={4}
                                          max={240}
                                          step={1}
                                          value={Math.abs(activeMoon.axialRotationPeriodHours ?? 28)}
                                          onChange={(e) =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              {
                                                axialRotationPeriodHours: parseFloat(
                                                  e.target.value
                                                ),
                                              }
                                            )
                                          }
                                          className="cosmos-slider w-full"
                                        />
                                      </div>
                                    )}
                                  </div>

                                  {/* Surface Color */}
                                  <div className="flex items-center justify-between gap-2 text-[10px]">
                                    <span className="text-slate-400">표면 색상</span>
                                    <div className="flex items-center gap-2">
                                      <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(activeMoon.surfaceColorAuto)}
                                          onChange={(e) =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              { surfaceColorAuto: e.target.checked }
                                            )
                                          }
                                          className="accent-sky-500"
                                        />
                                        광물 자동
                                      </label>
                                      <input
                                        type="color"
                                        value={mBaseColor}
                                        disabled={Boolean(activeMoon.surfaceColorAuto)}
                                        onChange={(e) =>
                                          onUpdateMoon(
                                            inspected.id,
                                            activePlanet.id,
                                            activeMoon.id,
                                            { surfaceColorAuto: false, color: e.target.value }
                                          )
                                        }
                                        className="w-6 h-5 rounded border border-slate-700 bg-transparent cursor-pointer disabled:opacity-40"
                                      />
                                    </div>
                                  </div>

                                  {/* Atmosphere & Clouds Editor */}
                                  <div className="pt-2 border-t border-slate-800/80 space-y-2">
                                    <div className="flex items-center justify-between text-[10px]">
                                      <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                                        <span
                                          className="w-2.5 h-2.5 rounded-full border border-white/20"
                                          style={{ backgroundColor: skyHex }}
                                        />
                                        위성 대기 · 구름
                                      </span>
                                      <span className="font-mono-tabular text-slate-400">
                                        {formatBarShort(mAtmo.totalPressureBar)} bar · 구름{' '}
                                        {Math.round(mAtmo.cloudDensity * 100)}%
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-5 gap-1">
                                      {MOON_ATMOSPHERE_PRESETS.map((preset) => (
                                        <button
                                          key={preset.id}
                                          type="button"
                                          onClick={() =>
                                            onUpdateMoon(
                                              inspected.id,
                                              activePlanet.id,
                                              activeMoon.id,
                                              { atmosphereGases: { ...preset.gases } }
                                            )
                                          }
                                          className="py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[9px] text-slate-300 cursor-pointer"
                                        >
                                          {preset.label}
                                        </button>
                                      ))}
                                    </div>

                                    <div className="space-y-1.5">
                                      {moonGasIds.map((gid) => {
                                        const gMeta = PLANET_GAS_BY_ID[gid];
                                        if (!gMeta) return null;
                                        const curBar = mGases[gid] ?? 0;
                                        return (
                                          <div key={gid}>
                                            <div className="flex items-center justify-between text-[10px]">
                                              <span className="text-slate-400">
                                                {gMeta.formula} ({gMeta.nameKo})
                                              </span>
                                              <CompactNumberInput
                                                value={curBar}
                                                decimals={curBar < 1 ? 3 : curBar < 10 ? 2 : 1}
                                                min={0}
                                                max={250}
                                                step={curBar < 1 ? 0.01 : 0.1}
                                                unit="bar"
                                                ariaLabel={`${gMeta.nameKo} 부분압 (bar)`}
                                                onCommit={(val) => updateMoonGas(gid, val)}
                                              />
                                            </div>
                                            <input
                                              type="range"
                                              min={0}
                                              max={1}
                                              step={0.01}
                                              value={pressureToSlider(curBar)}
                                              onChange={(e) =>
                                                updateMoonGas(
                                                  gid,
                                                  sliderToPressure(parseFloat(e.target.value))
                                                )
                                              }
                                              className="cosmos-slider w-full"
                                            />
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* STAR EDITOR */}
      {inspected.kind === 'star' && !showPlanetsTab && (
        <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-3 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-slate-400">질량 (M☉)</span>
              <input
                type="number"
                step="0.05"
                min="0.02"
                max="2000"
                value={Number(inspected.mass.toFixed(2))}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) onUpdateStar(inspected.id, { mass: val });
                }}
                className="w-20 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-right font-mono-tabular text-slate-100"
              />
            </div>
            <input
              type="range"
              min={0.02}
              max={250}
              step={0.5}
              value={Math.min(250, inspected.mass)}
              onChange={(e) => onUpdateStar(inspected.id, { mass: parseFloat(e.target.value) })}
              className="cosmos-slider w-full"
            />
          </div>

          {inspected.stage !== 'black_hole' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-400">표면 온도 (K)</span>
                <span className="font-mono-tabular text-amber-300">
                  {Math.round(inspected.temperature ?? 5780).toLocaleString()} K
                </span>
              </div>
              <input
                type="range"
                min={700}
                max={45000}
                step={100}
                value={Math.min(45000, Math.max(700, inspected.temperature ?? 5780))}
                onChange={(e) =>
                  onUpdateStar(inspected.id, { temperature: parseFloat(e.target.value) })
                }
                className="cosmos-slider amber w-full"
              />
            </div>
          )}

          <div>
            <span className="text-slate-400 block mb-1.5">분광형 (온도 연동)</span>
            <div className="grid grid-cols-5 gap-1">
              {SPECTRAL_ORDER.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => onUpdateStar(inspected.id, { spectralClass: cls })}
                  className={`py-1 rounded text-[11px] font-mono-tabular transition-colors cursor-pointer ${
                    inspected.spectralClass === cls
                      ? 'bg-sky-500/25 text-sky-300 border border-sky-500/45 font-semibold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {cls}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="star-stage-select" className="text-slate-400 block mb-1">
              진화 단계
            </label>
            <select
              id="star-stage-select"
              value={inspected.stage}
              onChange={(e) =>
                onUpdateStar(inspected.id, { stage: e.target.value as EvolutionStage })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {EVOLUTION_STAGES.map((st) => (
                <option key={st} value={st}>
                  {STAGE_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-1 border-t border-slate-800/70">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-slate-400">쌍성계</span>
              {inspected.binaryPartnerId ? (
                <span className="text-[10px] font-mono-tabular text-amber-300">
                  {inspected.binaryRole === 'primary' ? '주성' : '동반성'}
                </span>
              ) : (
                <span className="text-[10px] text-slate-500">단일 항성</span>
              )}
            </div>
            {inspected.binaryPartnerId ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-300 px-2 py-1.5 rounded bg-slate-900/70 border border-slate-800">
                  <div className="min-w-0">
                    <div className="truncate">{inspected.binaryPartnerName ?? '동반성'}</div>
                    <div className="text-[10px] text-slate-400">
                      {inspected.binaryPartnerClass ?? '?'}형
                      {inspected.binaryPartnerStage
                        ? ` · ${STAGE_LABELS[inspected.binaryPartnerStage]}`
                        : ''}
                    </div>
                  </div>
                  {typeof inspected.binarySeparation === 'number' && (
                    <span className="font-mono-tabular text-[10px] text-slate-400 shrink-0 ml-2">
                      d={(inspected.binarySeparation * 1000).toFixed(1)}
                    </span>
                  )}
                </div>

                {onUpdateBinarySystem && (
                  <div className="p-2 rounded bg-slate-950/80 border border-slate-800/90 space-y-2">
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="text-slate-400">궤도 간격</span>
                        <span className="font-mono-tabular text-sky-300">
                          {((inspected.binarySeparation ?? 0.018) * 1000).toFixed(1)}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 mb-1.5">
                        {(['close', 'normal', 'wide'] as BinarySeparationTier[]).map((tier) => {
                          const targetVal = BINARY_SEPARATION_VALUES[tier];
                          const isClose =
                            Math.abs((inspected.binarySeparation ?? 0.018) - targetVal) < 0.004;
                          return (
                            <button
                              key={tier}
                              type="button"
                              onClick={() =>
                                onUpdateBinarySystem(inspected.id, { separation: targetVal })
                              }
                              className={`py-0.5 rounded text-[10px] border cursor-pointer ${
                                isClose
                                  ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
                                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                              }`}
                            >
                              {BINARY_SEPARATION_LABELS[tier]}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="range"
                        min={0.006}
                        max={0.09}
                        step={0.001}
                        value={Math.max(0.006, Math.min(0.09, inspected.binarySeparation ?? 0.018))}
                        onChange={(e) =>
                          onUpdateBinarySystem(inspected.id, {
                            separation: parseFloat(e.target.value),
                          })
                        }
                        aria-label="쌍성 궤도 간격"
                        className="cosmos-slider w-full"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="text-slate-400">이심률 (e)</span>
                        <span className="font-mono-tabular text-amber-300">
                          {(inspected.binaryEccentricity ?? 0.08).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.8}
                        step={0.01}
                        value={Math.max(0, Math.min(0.8, inspected.binaryEccentricity ?? 0.08))}
                        onChange={(e) =>
                          onUpdateBinarySystem(inspected.id, {
                            eccentricity: parseFloat(e.target.value),
                          })
                        }
                        aria-label="쌍성 이심률"
                        className="cosmos-slider amber w-full"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectStarFromGalaxy(inspected.binaryPartnerId!)}
                    className="py-1 rounded-md border border-sky-500/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 text-[11px] transition-colors cursor-pointer"
                  >
                    동반성 이동
                  </button>
                  {onSeparateBinaryStar && (
                    <button
                      type="button"
                      onClick={() => onSeparateBinaryStar(inspected.id)}
                      className="py-1 rounded-md border border-rose-500/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 text-[11px] transition-colors cursor-pointer"
                    >
                      쌍성 분리
                    </button>
                  )}
                </div>
              </div>
            ) : (
              onAddCompanionStar && (
                <div className="p-2 rounded bg-slate-950/80 border border-slate-800/90 space-y-2">
                  <div className="grid grid-cols-2 gap-1">
                    {BINARY_ARCHETYPES.slice(0, 4).map((arch) => (
                      <button
                        key={arch.id}
                        type="button"
                        onClick={() => {
                          setCompanionClassDraft(arch.companionClass);
                          setCompanionStageDraft(arch.companionStage);
                          setCompanionSepTier(arch.separationTier);
                          setCompanionEccDraft(arch.eccentricity);
                        }}
                        className="py-1 px-1.5 rounded text-[10px] border border-slate-800 bg-slate-900/80 text-slate-300 hover:border-amber-500/45 hover:text-amber-200 truncate cursor-pointer"
                      >
                        {arch.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="text-[10px] text-slate-400 block mb-0.5">동반성 분광형</span>
                      <select
                        value={companionClassDraft}
                        onChange={(e) => setCompanionClassDraft(e.target.value as SpectralClass)}
                        className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-100"
                      >
                        {SPECTRAL_ORDER.map((sc) => (
                          <option key={sc} value={sc}>
                            {sc}형
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block mb-0.5">진화 단계</span>
                      <select
                        value={companionStageDraft}
                        onChange={(e) => setCompanionStageDraft(e.target.value as EvolutionStage)}
                        className="w-full px-1.5 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-100"
                      >
                        {BINARY_STAGE_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {STAGE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['close', 'normal', 'wide'] as BinarySeparationTier[]).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setCompanionSepTier(tier)}
                        className={`py-0.5 rounded text-[10px] border cursor-pointer ${
                          companionSepTier === tier
                            ? 'bg-amber-500/20 text-amber-200 border-amber-500/45'
                            : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {BINARY_SEPARATION_LABELS[tier]}
                      </button>
                    ))}
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[10px] mb-0.5">
                      <span className="text-slate-400">이심률 (e)</span>
                      <span className="font-mono-tabular text-amber-300">
                        {companionEccDraft.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.8}
                      step={0.01}
                      value={companionEccDraft}
                      onChange={(e) => setCompanionEccDraft(parseFloat(e.target.value))}
                      aria-label="동반성 이심률"
                      className="cosmos-slider amber w-full"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAddCompanionStar(inspected.id, {
                        companionClass: companionClassDraft,
                        companionStage: companionStageDraft,
                        separation: BINARY_SEPARATION_VALUES[companionSepTier],
                        eccentricity: companionEccDraft,
                      })
                    }
                    className="w-full py-1.5 rounded-md border border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 text-[11px] transition-colors cursor-pointer"
                  >
                    동반성 추가 (쌍성계 구성)
                  </button>
                </div>
              )
            )}
          </div>

          <div>
            <span className="text-slate-400 block mb-1">속도 벡터 (Vx, Vy, Vz)</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['vx', 'vy', 'vz'] as const).map((axis, i) => (
                <input
                  key={axis}
                  type="number"
                  step="0.25"
                  value={Number(inspected.velocity[i].toFixed(2))}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) onUpdateStar(inspected.id, { [axis]: val });
                  }}
                  className="px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono-tabular text-[11px] text-slate-100 text-right"
                />
              ))}
            </div>
          </div>

          <div>
            <span className="text-slate-400 block mb-1">3D 좌표 (X, Y, Z)</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['x', 'y', 'z'] as const).map((axis, i) => (
                <input
                  key={axis}
                  type="number"
                  step="0.5"
                  value={Number(inspected.position[i].toFixed(2))}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) onUpdateStar(inspected.id, { [axis]: val });
                  }}
                  className="px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono-tabular text-[11px] text-slate-100 text-right"
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* GALAXY EDITOR */}
      {inspected.kind === 'galaxy' && (
        <div className="mt-3 pt-3 border-t border-slate-800/80 space-y-3 text-xs">
          <div className="space-y-1">
            {inspected.morphology && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 shrink-0">허블 형태 분류</span>
                <span className="text-sky-300 font-medium truncate">
                  {GALAXY_MORPHOLOGY_LABELS[inspected.morphology]}
                </span>
              </div>
            )}
            {(inspected.spiralArms ?? 0) > 0 &&
              (inspected.morphology === 'SA_grand' ||
                inspected.morphology === 'SA_flocculent' ||
                inspected.morphology === 'SB_barred' ||
                (!inspected.morphology && inspected.galaxyType === 'spiral')) && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">나선팔 구조</span>
                <span className="font-mono-tabular text-slate-200">
                  주 나선팔 {inspected.spiralArms}개 · 곁가지
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-400">가시 항성 질량</span>
              <span className="font-mono-tabular text-slate-100">
                {inspected.mass.toFixed(0)} M☉ (단위)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-indigo-300">암흑 물질 헤일로 (NFW)</span>
              <span className="font-mono-tabular text-indigo-300">
                {(inspected.darkMatterMass ?? 0).toFixed(0)} M☉ · R₂₀₀{' '}
                {(inspected.haloRadius ?? 0).toFixed(0)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">성간 분자 가스</span>
              <span className="font-mono-tabular text-amber-300">
                {(inspected.gasReserve ?? 0).toFixed(0)} 단위
              </span>
            </div>
          </div>

          {(() => {
            const ageGyr = Number((inspected.formationAgeGyr ?? 6.2).toFixed(1));
            const epoch = describeGalaxyEpoch(ageGyr);
            return (
              <div className="pt-2.5 border-t border-slate-800/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">형성 시기 (은하 나이)</span>
                  <span className="font-mono-tabular text-slate-100 flex items-center gap-1.5">
                    <span
                      className="inline-block w-2 h-2 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: epoch.colorHex }}
                    />
                    {ageGyr.toFixed(1)} Gyr
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-200 font-medium truncate">{epoch.label}</span>
                  <span className="text-slate-400 truncate text-right">{epoch.popSummary}</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={13.5}
                  step={0.1}
                  value={ageGyr}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) {
                      onUpdateGalaxy(inspected.id, { formationAgeGyr: val });
                    }
                  }}
                  aria-label="은하 형성 시기 조절"
                  className="w-full accent-sky-400 cursor-pointer"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { label: '초기 적색', value: 11.5 },
                    { label: '중기 황백', value: 6.2 },
                    { label: '최근 청보라', value: 1.4 },
                  ].map((preset) => {
                    const active = Math.abs(ageGyr - preset.value) <= 0.6;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          onUpdateGalaxy(inspected.id, { formationAgeGyr: preset.value })
                        }
                        className={`py-1 px-1.5 rounded border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                            : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            onClick={() => onTriggerStarFormation(inspected.id)}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>은하 내부 별 생성 촉발 (+24 신생 항성)</span>
          </button>

          {(() => {
            const totalSlots = Math.max(
              1,
              Math.min(240000, inspected.visualStarCount ?? inspected.starCount ?? 1)
            );
            const submitLookup = (e: React.FormEvent) => {
              e.preventDefault();
              const q = virtualStarQuery.trim();
              if (!q) return;
              onMaterializeVirtualStar(inspected.id, q);
            };
            return (
              <div className="p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-sky-300 flex items-center gap-1">
                    <Search className="w-3 h-3" />
                    미렌더링 항성 번호 · 시드 편집
                  </span>
                  <span className="text-[10px] font-mono-tabular text-slate-400">
                    0 ~ {(totalSlots - 1).toLocaleString()}
                  </span>
                </div>
                <form onSubmit={submitLookup} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={virtualStarQuery}
                    onChange={(e) => setVirtualStarQuery(e.target.value)}
                    placeholder={`번호(0~${totalSlots - 1}) 또는 시드 문자`}
                    aria-label="은하 항성 번호 또는 시드 입력"
                    className="flex-1 min-w-0 px-2 py-1.5 rounded bg-slate-950/90 border border-slate-700/80 text-[11px] font-mono-tabular text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    disabled={!virtualStarQuery.trim()}
                    className="px-2.5 py-1.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-200 hover:bg-sky-500/30 disabled:opacity-45 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                  >
                    찾아 편집
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => onMaterializeRandomVirtualStar(inspected.id)}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-slate-800/80 border border-slate-700 hover:border-emerald-400/50 hover:text-emerald-200 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  <Dices className="w-3.5 h-3.5 text-emerald-300" />
                  <span>무작위 항성 실체화해 편집</span>
                </button>
              </div>
            );
          })()}

          <div>
            <span className="text-slate-400 block mb-1.5">암흑 물질 헤일로 질량 조절</span>
            <div className="grid grid-cols-4 gap-1.5">
              {[0.5, 0.8, 1.5, 2.0].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateGalaxy(inspected.id, { darkMatterScale: ratio })}
                  className="py-1 rounded bg-slate-900 border border-slate-800 hover:border-indigo-400/60 font-mono-tabular text-[11px] text-indigo-200 cursor-pointer"
                >
                  ×{ratio}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-slate-400 block mb-1.5">가시 항성 질량 일괄 조절</span>
            <div className="grid grid-cols-4 gap-1.5">
              {[0.5, 0.8, 1.25, 2.0].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateGalaxy(inspected.id, { massScale: ratio })}
                  className="py-1 rounded bg-slate-900 border border-slate-800 hover:border-sky-500/50 font-mono-tabular text-[11px] text-slate-200 cursor-pointer"
                >
                  ×{ratio}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-slate-400 block mb-1">은하 이동 속도 (Vx, Vy, Vz)</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['vx', 'vy', 'vz'] as const).map((axis, i) => (
                <input
                  key={axis}
                  type="number"
                  step="0.25"
                  value={Number(inspected.velocity[i].toFixed(2))}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) onUpdateGalaxy(inspected.id, { [axis]: val });
                  }}
                  className="px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono-tabular text-[11px] text-slate-100 text-right"
                />
              ))}
            </div>
          </div>

          <div>
            <span className="text-slate-400 block mb-1">은하 중심 좌표 (X, Y, Z)</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['x', 'y', 'z'] as const).map((axis, i) => (
                <input
                  key={axis}
                  type="number"
                  step="2"
                  value={Number(inspected.position[i].toFixed(1))}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val)) onUpdateGalaxy(inspected.id, { [axis]: val });
                  }}
                  className="px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono-tabular text-[11px] text-slate-100 text-right"
                />
              ))}
            </div>
          </div>

          {inspected.memberStars && inspected.memberStars.length > 0 && (
            <div>
              <span className="text-slate-400 block mb-1.5">
                소속 항성 바로 편집 ({(inspected.visualStarCount ?? inspected.starCount ?? 0).toLocaleString()}개)
              </span>
              <div className="max-h-32 overflow-y-auto cosmos-scroll rounded-lg bg-slate-900/70 border border-slate-800 divide-y divide-slate-800/60">
                {inspected.memberStars.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onSelectStarFromGalaxy(st.id)}
                    className="w-full px-2.5 py-1.5 flex items-center justify-between text-left hover:bg-slate-800/70 transition-colors cursor-pointer"
                  >
                    <span className="text-[11px] text-slate-200 truncate">{st.name}</span>
                    <span className="text-[10px] font-mono-tabular text-sky-400 shrink-0 ml-2">
                      {st.spectralClass} · {st.mass.toFixed(1)}M☉
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Footer Actions */}
      <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center gap-2">
        {inspected.kind === 'galaxy' ? (
          <button
            type="button"
            onClick={() => onFocus(Math.max(16, (inspected.radius ?? 22) * 1.15))}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 ${
              isMobileActive ? 'min-h-[44px]' : 'py-1.5'
            } rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 transition-colors cursor-pointer whitespace-nowrap`}
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>은하 내부 확대</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onFocus()}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 ${
              isMobileActive ? 'min-h-[44px]' : 'py-1.5'
            } rounded-lg text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 transition-colors cursor-pointer whitespace-nowrap`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>추적</span>
          </button>
        )}

        {inspected.kind === 'star' &&
          inspected.stage !== 'black_hole' &&
          inspected.stage !== 'neutron_star' &&
          inspected.stage !== 'supernova' && (
            <button
              type="button"
              onClick={onTriggerSupernova}
              className={`flex items-center justify-center gap-1 px-2.5 ${
                isMobileActive ? 'min-h-[44px]' : 'py-1.5'
              } rounded-lg text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 transition-colors cursor-pointer whitespace-nowrap`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>초신성</span>
            </button>
          )}

        <button
          type="button"
          onClick={onDelete}
          aria-label="천체 삭제"
          title="천체 삭제"
          className={`${
            isMobileActive ? 'min-w-[44px] min-h-[44px]' : 'p-1.5'
          } flex items-center justify-center rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
};
