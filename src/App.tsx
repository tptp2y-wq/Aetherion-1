import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import {
  AdSurfaceAngles,
  applyAdCameraForMode,
  findAdHeroSelection,
  getAdGalaxyShowcaseTarget,
} from './ad/adDirector';
import {
  AdExportSettings,
  computeAdOutputDimensions,
  DEFAULT_AD_EXPORT_SETTINGS,
  exportAdVideoOffline,
  isOfflineWebCodecsExportSupported,
  OfflineExportProgress,
} from './ad/adOfflineExporter';
import { AdVideoRecorder } from './ad/adRecorder';
import {
  AdAspectRatio,
  AdCameraMode,
  AdSceneSpec,
  AdVariantId,
  getAdCaptionOpacity,
  getAdSceneAtTimeForVariant,
  getAdTitleCardState,
  getAdTransitionVeilAlpha,
  getAdVariantSpec,
  getWavelengthSubStep,
  wrapAdTimeForVariant,
} from './ad/adStoryboard';
import { ensureAdFontsLoaded } from './ad/adTypography';
import {
  CosmicAmbientAudio,
  CustomAdAudio,
  decodeCustomAudioFile,
} from './ad/ambientAudio';
import { AdMusicTrackId } from './ad/musicCatalog';
import { AdOverlayHud } from './components/AdOverlayHud';
import { BottomControlDock } from './components/BottomControlDock';
import { EclipseSeekBar } from './components/EclipseSeekBar';
import { InspectorPanel } from './components/InspectorPanel';
import { SaveLoadModal } from './components/SaveLoadModal';
import { SettingsModal } from './components/SettingsModal';
import { SpacecraftHud } from './components/SpacecraftHud';
import { SurfaceSkyHud } from './components/SurfaceSkyHud';
import { TopTelemetryBar } from './components/TopTelemetryBar';
import { UniverseSceneController } from './engine/UniverseSceneController';
import { loadUniversePreset } from './simulation/presets';
import {
  downloadStarSystemJson,
  downloadUniverseJson,
  parseBackupJsonFile,
} from './simulation/universeBackup';
import {
  deleteSavedSlot,
  deleteSavedStarSystemSlot,
  loadSavedSlots,
  loadSavedStarSystems,
  saveStarSystemSlot,
  saveUniverseSlot,
} from './simulation/universeStorage';
import {
  DEFAULT_GRAPHICS_CONFIG,
  detectMobileViewport,
} from './simulation/universeConstants';
import { DEFAULT_BINARY_CONFIG } from './simulation/binaryPresets';
import { buildMoonAsVirtualPlanet } from './simulation/planetMoons';
import { UniverseEngine } from './simulation/UniverseEngine';
import {
  CosmicScale,
  EvolutionStage,
  GalaxyUpdatePatch,
  GraphicsConfig,
  InteractionTool,
  MoonOrbit,
  PenConfig,
  PickFilter,
  PlanetOrbit,
  PlanetType,
  SavedStarSystemSlot,
  SavedUniverseSlot,
  SpectralClass,
  StarUpdatePatch,
  TelemetrySnapshot,
  UniversePresetId,
  WavelengthBand,
} from './types/universe';

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<UniverseEngine | null>(null);
  const controllerRef = useRef<UniverseSceneController | null>(null);
  const wasPlayingBeforeScrubRef = useRef(false);
  const audioRef = useRef<CosmicAmbientAudio | null>(null);
  const recorderRef = useRef<AdVideoRecorder | null>(null);
  const adTimeRef = useRef(0);
  const adActiveRef = useRef(false);
  const adPausedRef = useRef(false);
  const adSceneIndexRef = useRef(-1);
  const adPrevCameraModeRef = useRef<AdCameraMode | null>(null);
  const adSurfaceAnglesRef = useRef<AdSurfaceAngles>({ azimuthRad: 0, elevationRad: 0.46 });
  const adVariantIdRef = useRef<AdVariantId>('standard_42');
  const adAspectRef = useRef<AdAspectRatio>('16:9');
  const adExportSettingsRef = useRef<AdExportSettings>({ ...DEFAULT_AD_EXPORT_SETTINGS });
  const adMusicTrackIdRef = useRef<AdMusicTrackId>('stellar_piano');
  const adMusicVolumeRef = useRef(0.78);
  const adSceneChimeEnabledRef = useRef(true);
  const adCustomAudioRef = useRef<CustomAdAudio | null>(null);
  const adShowTitleLinkRef = useRef(false);
  const adTitleLinkTextRef = useRef('');
  const adWaveKeyRef = useRef('');
  const adLastUiSyncMsRef = useRef(0);
  const adRecordingStartTimeRef = useRef<number | null>(null);
  const adRecordingElapsedRef = useRef(0);
  const adLastWallMsRef = useRef(0);
  const adLastRecSecShownRef = useRef(-1);
  const adLastFalseColorRef = useRef<boolean | null>(null);
  const adExportAbortRef = useRef<AbortController | null>(null);
  const adNoticeTimerRef = useRef<number | null>(null);
  const adSnapshotRef = useRef<{
    showDarkMatter: boolean;
    wavelengthBands: WavelengthBand[];
    graphicsConfig: GraphicsConfig;
    expansionEnabled: boolean;
    darkEnergyDensity: number;
    isPlaying: boolean;
    direction: 1 | -1;
    speed: number;
    camera: ReturnType<UniverseSceneController['getCameraPoseSnapshot']>;
  } | null>(null);

  const [contextLost, setContextLost] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [topBarCollapsed, setTopBarCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [surfaceHudCollapsed, setSurfaceHudCollapsed] = useState(false);
  const [allUiHidden, setAllUiHidden] = useState(false);
  const [activeTool, setActiveTool] = useState<InteractionTool>('orbit');
  const [pickFilter, setPickFilter] = useState<PickFilter>('auto');
  const [penConfig, setPenConfig] = useState<PenConfig>({
    penType: 'open_cluster',
    thickness: 1.0,
    density: 1.0,
    dispersion: 0.6,
    binaryConfig: { ...DEFAULT_BINARY_CONFIG },
  });
  const [showDarkMatter, setShowDarkMatter] = useState(false);
  const [wavelengthBands, setWavelengthBands] = useState<WavelengthBand[]>(['optical']);
  const [autoStarFormation, setAutoStarFormation] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [graphicsConfig, setGraphicsConfig] = useState<GraphicsConfig>({
    ...DEFAULT_GRAPHICS_CONFIG,
  });
  const [inspectorTab, setInspectorTab] = useState<'star' | 'planets'>('star');

  const [expansionEnabled, setExpansionEnabled] = useState(false);
  const [darkEnergyDensity, setDarkEnergyDensity] = useState(0.7);
  const [modalMode, setModalMode] = useState<'presets' | 'saves' | 'help' | null>(null);
  const [saves, setSaves] = useState<SavedUniverseSlot[]>([]);
  const [starSystemSaves, setStarSystemSaves] = useState<SavedStarSystemSlot[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [adModeActive, setAdModeActive] = useState(false);
  const [adVariantId, setAdVariantId] = useState<AdVariantId>('standard_42');
  const [adAspect, setAdAspect] = useState<AdAspectRatio>('16:9');
  const [adExportSettings, setAdExportSettings] = useState<AdExportSettings>({
    ...DEFAULT_AD_EXPORT_SETTINGS,
  });
  const [adExportMenuOpen, setAdExportMenuOpen] = useState(false);
  const [adMusicMenuOpen, setAdMusicMenuOpen] = useState(false);
  const [adMusicTrackId, setAdMusicTrackId] = useState<AdMusicTrackId>('stellar_piano');
  const [adMusicVolume, setAdMusicVolume] = useState(0.78);
  const [adSceneChimeEnabled, setAdSceneChimeEnabled] = useState(true);
  const [adCustomAudio, setAdCustomAudio] = useState<CustomAdAudio | null>(null);
  const [adAudioUploadError, setAdAudioUploadError] = useState<string | null>(null);
  const [adShowTitleLink, setAdShowTitleLink] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aetherion_ad_show_link') === 'true';
    } catch {
      return false;
    }
  });
  const [adTitleLinkText, setAdTitleLinkText] = useState<string>(() => {
    try {
      return localStorage.getItem('aetherion_ad_link_url') ?? '';
    } catch {
      return '';
    }
  });
  const [adPaused, setAdPaused] = useState(false);
  const [adMuted, setAdMuted] = useState(false);
  const [adSceneIndex, setAdSceneIndex] = useState(0);
  const [adElapsedSec, setAdElapsedSec] = useState(0);
  const [adCaptionOpacity, setAdCaptionOpacity] = useState(1);
  const [adDynamicNote, setAdDynamicNote] = useState<string | undefined>(undefined);
  const [adIsRecording, setAdIsRecording] = useState(false);
  const [adRecordingElapsedSec, setAdRecordingElapsedSec] = useState(0);
  const [adRecordingSupported, setAdRecordingSupported] = useState(true);
  const [adExportProgress, setAdExportProgress] = useState<OfflineExportProgress | null>(null);
  const [adNotice, setAdNotice] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    scale: 'galaxy',
    cameraDistance: 105,
    distanceLabel: '41.4 kpc',
    cosmicAgeGyr: 13.8,
    scaleFactor: 1.0,
    redshift: 0.0,
    starCount: 0,
    visualStarCount: 0,
    activeNBodyCount: 0,
    galaxyCount: 0,
    selectedPlanetId: null,
    isMobileActive: detectMobileViewport(),
    planetViewMode: 'none',
    planetTimeSpeedSecPerSec: 3600,
    surfaceAltitudeKm: 0,
    surfaceAzimuthDeg: 0,
    surfaceElevationDeg: 42,
    surfaceFovDeg: 56,
    showSurfaceGround: true,
    eclipseSeek: null,
    spacecraftActive: false,
    spacecraftView: 'chase',
    spacecraftScale: 'system',
    spacecraftSpeedLabel: '0 km/s',
    spacecraftAltLabel: '0 km',
    spacecraftThrottle: 0,
    spacecraftCanLand: false,
    orbitalAutoTour: false,
    orbitalIlluminationAuto: true,
    orbitalIlluminationAzimuthDeg: 35,
    orbitalIlluminationElevationDeg: 18,
    showMagneticFieldLines: true,
    showMagnetotail: true,
    showAurora: true,
    timeline: {
      currentTime: 0,
      maxTime: 0.00001,
      isPlaying: true,
      direction: 1,
      speed: 1,
    },
    inspected: null,
    universeSeed: 421337,
    activePresetId: 'spiral_dwarf_merger',
    showConstellations: false,
  });

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new UniverseEngine();
    loadUniversePreset(engine, 'spiral_dwarf_merger');
    engineRef.current = engine;

    const controller = new UniverseSceneController(
      host,
      engine,
      (snap) => {
        setTelemetry(snap);
      },
      () => setContextLost(true),
      () => {
        setInspectorTab('planets');
      }
    );
    controllerRef.current = controller;
    controller.emitTelemetryNow();

    const recorder = new AdVideoRecorder();
    recorderRef.current = recorder;
    setAdRecordingSupported(isOfflineWebCodecsExportSupported() || recorder.isSupported());

    loadSavedSlots().then((list) => setSaves(list));
    loadSavedStarSystems().then((list) => setStarSystemSaves(list));

    return () => {
      if (adNoticeTimerRef.current !== null) {
        window.clearTimeout(adNoticeTimerRef.current);
      }
      adExportAbortRef.current?.abort();
      adExportAbortRef.current = null;
      recorderRef.current?.cancelWithoutDownload();
      recorderRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
      controller.setOnBeforeFrame(null);
      controller.setOnFrameRendered(null);
      controller.dispose();
      controllerRef.current = null;
      engineRef.current = null;
    };
  }, []);

  const handleSelectTool = useCallback(
    (tool: InteractionTool) => {
      setActiveTool(tool);
      controllerRef.current?.setTool(tool, penConfig);
    },
    [penConfig]
  );

  const handleSelectPickFilter = useCallback((filter: PickFilter) => {
    setPickFilter(filter);
    controllerRef.current?.setPickFilter(filter);
  }, []);

  const handleUpdatePenConfig = useCallback(
    (patch: Partial<PenConfig>) => {
      setPenConfig((prev) => {
        const next = { ...prev, ...patch };
        controllerRef.current?.setTool(activeTool, next);
        return next;
      });
    },
    [activeTool]
  );

  const handleToggleDarkMatter = useCallback(() => {
    setShowDarkMatter((prev) => {
      const next = !prev;
      controllerRef.current?.setShowDarkMatter(next);
      return next;
    });
  }, []);

  const handleToggleWavelength = useCallback((band: WavelengthBand) => {
    setWavelengthBands((prev) => {
      const exists = prev.includes(band);
      let next: WavelengthBand[];
      if (exists) {
        if (prev.length <= 1) return prev;
        next = prev.filter((b) => b !== band);
      } else {
        next = [...prev, band];
      }
      controllerRef.current?.setWavelengthBands(next);
      return next;
    });
  }, []);

  const handleToggleAutoStarFormation = useCallback(() => {
    setAutoStarFormation((prev) => {
      const next = !prev;
      if (engineRef.current) {
        engineRef.current.autoStarFormation = next;
      }
      return next;
    });
  }, []);

  const handleUpdateGraphics = useCallback((patch: Partial<GraphicsConfig>) => {
    setGraphicsConfig((prev) => {
      const next = { ...prev, ...patch };
      controllerRef.current?.setGraphicsConfig(next);
      return next;
    });
  }, []);

  const handleToggleLensing = useCallback(() => {
    setGraphicsConfig((prev) => {
      const next = { ...prev, gravitationalLensing: !prev.gravitationalLensing };
      controllerRef.current?.setGraphicsConfig(next);
      return next;
    });
  }, []);

  const handleToggleBloom = useCallback(() => {
    setGraphicsConfig((prev) => {
      const next = { ...prev, bloomEnabled: !prev.bloomEnabled };
      controllerRef.current?.setGraphicsConfig(next);
      return next;
    });
  }, []);

  const handleToggleMobileQuick = useCallback(() => {
    const nextMode = telemetry.isMobileActive ? 'off' : 'on';
    handleUpdateGraphics({ mobileMode: nextMode });
  }, [telemetry.isMobileActive, handleUpdateGraphics]);

  const handleJumpScale = useCallback((scale: CosmicScale) => {
    controllerRef.current?.flyToScale(scale);
  }, []);

  const handleTogglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isPlaying && engine.direction === 1) {
      engine.isPlaying = false;
    } else {
      if (engine.eclipseSeek?.status === 'arrived') {
        engine.cancelEclipseSeek();
      }
      engine.direction = 1;
      engine.isPlaying = true;
    }
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handlePlayReverse = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.isPlaying && engine.direction === -1) {
      engine.isPlaying = false;
    } else if (engine.currentTime > 0.01) {
      engine.direction = -1;
      engine.isPlaying = true;
    }
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleStepTime = useCallback((delta: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.isPlaying = false;
    engine.stepByDelta(delta);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleSetSpeed = useCallback((speed: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setSpeed(speed);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleSetPlanetSpeed = useCallback((secPerSec: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPlanetTimeSpeed(secPerSec);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleScrubStart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    wasPlayingBeforeScrubRef.current = engine.isPlaying;
    engine.isPlaying = false;
  }, []);

  const handleScrubSeek = useCallback((time: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.seekToTime(time);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleScrubEnd = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (wasPlayingBeforeScrubRef.current) {
      engine.direction = 1;
      engine.isPlaying = true;
    }
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleToggleExpansion = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !engine.cosmology.expansionEnabled;
    engine.setExpansionEnabled(next);
    setExpansionEnabled(next);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleChangeDarkEnergy = useCallback((val: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setDarkEnergyDensity(val);
    setDarkEnergyDensity(val);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleSelectPreset = useCallback((preset: UniversePresetId) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    loadUniversePreset(engine, preset);
    setInspectorTab('star');
    setExpansionEnabled(engine.cosmology.expansionEnabled);
    setDarkEnergyDensity(engine.cosmology.darkEnergyDensity);
    ctrl.syncCameraFromEngine();
    ctrl.emitTelemetryNow();
  }, []);

  const handleChangeUniverseSeed = useCallback((nextSeed: number) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const normalized = (Math.abs(Math.trunc(nextSeed)) >>> 0) % 1000000000;
    loadUniversePreset(engine, engine.activePresetId, normalized);
    setInspectorTab('star');
    setExpansionEnabled(engine.cosmology.expansionEnabled);
    setDarkEnergyDensity(engine.cosmology.darkEnergyDensity);
    ctrl.syncCameraFromEngine();
    ctrl.emitTelemetryNow();
  }, []);

  const handleRandomizeUniverseSeed = useCallback(() => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const randomSeed = Math.floor(Math.random() * 999999999) + 1;
    loadUniversePreset(engine, engine.activePresetId, randomSeed);
    setInspectorTab('star');
    setExpansionEnabled(engine.cosmology.expansionEnabled);
    setDarkEnergyDensity(engine.cosmology.darkEnergyDensity);
    ctrl.syncCameraFromEngine();
    ctrl.emitTelemetryNow();
  }, []);

  const handleToggleConstellations = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || engine.activePresetId !== 'virgo_supercluster') return;
    engine.showConstellations = !engine.showConstellations;
    engine.constellationsDirty = true;
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleClearUniverse = useCallback(() => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    engine.clearAll();
    engine.rebuildIndices();
    engine.initTimelineBaseline();
    engine.isPlaying = true;
    engine.direction = 1;
    setInspectorTab('star');
    setActiveTool('paint');
    ctrl.setTool('paint', penConfig);
    ctrl.emitTelemetryNow();
  }, [penConfig]);

  const handleSaveSlot = useCallback(
    async (name: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      setIsSaving(true);
      setSaveError(null);
      try {
        const slot = engine.buildSaveSlot(name, saves.length);
        const res = await saveUniverseSlot(slot);
        setSaves(res.saves);
        if (res.error) setSaveError(res.error);
      } catch {
        setSaveError('브라우저 저장 중 예기치 않은 오류가 발생했습니다.');
      } finally {
        setIsSaving(false);
      }
    },
    [saves.length]
  );

  const handleLoadSlot = useCallback((slot: SavedUniverseSlot) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    engine.loadSerializedState(slot.payload);
    setInspectorTab('star');
    setExpansionEnabled(engine.cosmology.expansionEnabled);
    setDarkEnergyDensity(engine.cosmology.darkEnergyDensity);
    ctrl.syncCameraFromEngine();
    ctrl.emitTelemetryNow();
  }, []);

  const handleDeleteSlot = useCallback(async (id: string) => {
    const updated = await deleteSavedSlot(id);
    setSaves(updated);
  }, []);

  const handleSaveStarSystem = useCallback(
    async (starId: string, name: string): Promise<boolean> => {
      const engine = engineRef.current;
      if (!engine) return false;
      setIsSaving(true);
      setSaveError(null);
      try {
        const slot = engine.buildStarSystemSaveSlot(starId, name);
        if (!slot) {
          setSaveError('선택한 항성 정보를 찾을 수 없습니다.');
          return false;
        }
        const res = await saveStarSystemSlot(slot);
        setStarSystemSaves(res.saves);
        if (res.error) {
          setSaveError(res.error);
          return false;
        }
        return true;
      } catch {
        setSaveError('항성계 저장 중 예기치 않은 오류가 발생했습니다.');
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    []
  );

  const handleAddStarSystem = useCallback((slot: SavedStarSystemSlot) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const primaryId = engine.addStarSystemToUniverse(slot);
    if (!primaryId) return;
    setInspectorTab('star');
    setInspectorCollapsed(false);
    ctrl.selectAndFocusById('star', primaryId);
  }, []);

  const handleLoadStarSystemSolo = useCallback((slot: SavedStarSystemSlot) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const primaryId = engine.loadStarSystemSolo(slot);
    if (!primaryId) return;
    setInspectorTab('star');
    setInspectorCollapsed(false);
    setExpansionEnabled(engine.cosmology.expansionEnabled);
    setDarkEnergyDensity(engine.cosmology.darkEnergyDensity);
    ctrl.syncCameraFromEngine();
    ctrl.selectAndFocusById('star', primaryId, engine.cameraDistance);
  }, []);

  const handleDeleteStarSystem = useCallback(async (id: string) => {
    const updated = await deleteSavedStarSystemSlot(id);
    setStarSystemSaves(updated);
  }, []);

  const handleClearSaveFeedback = useCallback(() => {
    setSaveError(null);
    setSaveNotice(null);
  }, []);

  const handleDownloadUniverseSlot = useCallback((slot: SavedUniverseSlot) => {
    setSaveError(null);
    try {
      downloadUniverseJson(slot);
      setSaveNotice(`'${slot.name}' 우주 파일을 다운로드했습니다.`);
    } catch {
      setSaveError('우주 JSON 파일을 생성하지 못했습니다.');
    }
  }, []);

  const handleDownloadCurrentUniverse = useCallback(
    (name: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      setSaveError(null);
      try {
        const slot = engine.buildSaveSlot(name, saves.length);
        downloadUniverseJson(slot);
        setSaveNotice(`'${slot.name}' 우주 파일을 다운로드했습니다.`);
      } catch {
        setSaveError('현재 우주를 JSON 파일로 내보내지 못했습니다.');
      }
    },
    [saves.length]
  );

  const handleDownloadStarSystemSlot = useCallback((slot: SavedStarSystemSlot) => {
    setSaveError(null);
    try {
      downloadStarSystemJson(slot);
      setSaveNotice(`'${slot.name}' 항성계 파일을 다운로드했습니다.`);
    } catch {
      setSaveError('항성계 JSON 파일을 생성하지 못했습니다.');
    }
  }, []);

  const handleDownloadCurrentStarSystem = useCallback((starId: string, name: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    setSaveError(null);
    try {
      const slot = engine.buildStarSystemSaveSlot(starId, name);
      if (!slot) {
        setSaveError('선택한 항성 정보를 찾을 수 없습니다.');
        return;
      }
      downloadStarSystemJson(slot);
      setSaveNotice(`'${slot.name}' 항성계 파일을 다운로드했습니다.`);
    } catch {
      setSaveError('선택 항성계를 JSON 파일로 내보내지 못했습니다.');
    }
  }, []);

  const handleImportBackupFile = useCallback(
    async (file: File): Promise<'universe' | 'star_system' | null> => {
      setSaveError(null);
      setSaveNotice(null);
      const parsed = await parseBackupJsonFile(file);
      if (!parsed.ok) {
        setSaveError(parsed.error);
        return null;
      }
      if (parsed.kind === 'universe') {
        const res = await saveUniverseSlot(parsed.slot);
        setSaves(res.saves);
        if (res.error) {
          setSaveError(res.error);
          return null;
        }
        setSaveNotice(`'${parsed.slot.name}' 우주를 목록에 불러왔습니다.`);
        return 'universe';
      }
      const res = await saveStarSystemSlot(parsed.slot);
      setStarSystemSaves(res.saves);
      if (res.error) {
        setSaveError(res.error);
        return null;
      }
      setSaveNotice(`'${parsed.slot.name}' 항성계를 목록에 불러왔습니다.`);
      return 'star_system';
    },
    []
  );

  const handleUpdateStar = useCallback((id: string, patch: StarUpdatePatch) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateStar(id, patch);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleUpdateGalaxy = useCallback((id: string, patch: GalaxyUpdatePatch) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.updateGalaxy(id, patch);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleTriggerStarFormation = useCallback((galaxyId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.triggerStarFormation(galaxyId, 24);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleSelectStarFromGalaxy = useCallback((starId: string) => {
    if (engineRef.current) {
      engineRef.current.selectedPlanetId = null;
    }
    setInspectorTab('star');
    controllerRef.current?.selectAndFocusById('star', starId);
  }, []);

  const handleMaterializeVirtualStar = useCallback((galaxyId: string, query: string) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const res = engine.materializeVirtualStarByInput(galaxyId, query);
    if (!res) return;
    setInspectorTab('star');
    ctrl.selectAndFocusById('star', res.star.id);
    ctrl.emitTelemetryNow();
  }, []);

  const handleMaterializeRandomVirtualStar = useCallback((galaxyId: string) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const res = engine.materializeRandomVirtualStar(galaxyId);
    if (!res) return;
    setInspectorTab('star');
    ctrl.selectAndFocusById('star', res.star.id);
    ctrl.emitTelemetryNow();
  }, []);

  const handleAddCompanionStar = useCallback(
    (
      starId: string,
      opts?: {
        companionClass?: SpectralClass;
        companionStage?: EvolutionStage;
        separation?: number;
        eccentricity?: number;
      }
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.addCompanionToStar(starId, opts);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleUpdateBinarySystem = useCallback(
    (
      starId: string,
      patch: { separation?: number; eccentricity?: number; inclination?: number }
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.updateBinarySystem(starId, patch);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleSeparateBinaryStar = useCallback((starId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.separateBinaryStar(starId);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleSelectPlanet = useCallback((planetId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.selectedPlanetId = planetId;
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleAddPlanet = useCallback((starId: string, planetType: PlanetType) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.addPlanet(starId, planetType);
    setInspectorTab('planets');
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleUpdatePlanet = useCallback(
    (starId: string, planetId: string, patch: Partial<PlanetOrbit>) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.updatePlanet(starId, planetId, patch);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleRemovePlanet = useCallback((starId: string, planetId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.removePlanet(starId, planetId);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleRandomizePlanet = useCallback((starId: string, planetId: string) => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    const moonCtx = ctrl.getTrackedMoonContext();
    const wasViewingMoon = Boolean(
      moonCtx && moonCtx.star.id === starId && moonCtx.planet.id === planetId
    );
    const ok = engine.randomizePlanet(starId, planetId);
    if (!ok) return;
    if (wasViewingMoon) {
      ctrl.enterPlanetOrbit(starId, planetId);
    }
    ctrl.emitTelemetryNow();
  }, []);

  const handleAddMoon = useCallback(
    (starId: string, planetId: string, moonType: PlanetType) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.addMoon(starId, planetId, moonType);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleUpdateMoon = useCallback(
    (starId: string, planetId: string, moonId: string, patch: Partial<MoonOrbit>) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.updateMoon(starId, planetId, moonId, patch);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleRemoveMoon = useCallback(
    (starId: string, planetId: string, moonId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.removeMoon(starId, planetId, moonId);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleEnterPlanetOrbit = useCallback((starId: string, planetId: string) => {
    controllerRef.current?.enterPlanetOrbit(starId, planetId);
  }, []);

  const handleEnterPlanetSurface = useCallback((starId: string, planetId: string) => {
    controllerRef.current?.enterPlanetSurface(starId, planetId);
  }, []);

  const handleEnterMoonOrbit = useCallback(
    (starId: string, planetId: string, moonId: string) => {
      controllerRef.current?.enterMoonOrbit(starId, planetId, moonId);
    },
    []
  );

  const handleEnterMoonSurface = useCallback(
    (starId: string, planetId: string, moonId: string) => {
      controllerRef.current?.enterMoonSurface(starId, planetId, moonId);
    },
    []
  );

  const handleExitPlanetView = useCallback(() => {
    controllerRef.current?.exitPlanetView(true);
  }, []);

  const handleAlignEclipse = useCallback(
    (starId: string, planetId: string, mode: 'solar' | 'lunar', moonId?: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.startEclipseSeek(starId, planetId, mode, moonId);
      controllerRef.current?.emitTelemetryNow();
    },
    []
  );

  const handleCancelEclipseSeek = useCallback(() => {
    engineRef.current?.cancelEclipseSeek();
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleResumeEclipsePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.cancelEclipseSeek();
    engine.isPlaying = true;
    engine.direction = 1;
    // Set gentle observation speed so the eclipse glides smoothly across totality
    engine.planetTimeSpeedSecPerSec = Math.min(engine.planetTimeSpeedSecPerSec, 1800);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleSetSurfaceFov = useCallback((deg: number) => {
    controllerRef.current?.setSurfaceFov(deg);
    controllerRef.current?.emitTelemetryNow();
  }, []);

  const handleToggleSurfaceGround = useCallback(() => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl) return;
    ctrl.setShowSurfaceGround(!engine.showSurfaceGround);
  }, []);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (allUiHidden) {
      ctrl.setSurfaceSafeInsets(14, 14);
      return;
    }

    const measure = () => {
      const topEl = document.querySelector<HTMLElement>('[data-safe-top="true"]');
      const botEl = document.querySelector<HTMLElement>('[data-safe-bottom="true"]');
      const topFallback = telemetry.isMobileActive
        ? topBarCollapsed
          ? 44
          : 68
        : topBarCollapsed
        ? 52
        : 92;
      const botFallback = telemetry.isMobileActive
        ? dockCollapsed
          ? 48
          : 152
        : dockCollapsed
        ? 52
        : 146;

      const vh = window.innerHeight || 720;
      let topPx = topFallback;
      if (topEl) {
        const r = topEl.getBoundingClientRect();
        if (r.height > 0) {
          topPx = Math.max(12, Math.ceil(r.bottom + 8));
        }
      }
      let bottomPx = botFallback;
      if (botEl) {
        const r = botEl.getBoundingClientRect();
        if (r.height > 0) {
          bottomPx = Math.max(12, Math.ceil(vh - r.top + 8));
        }
      }
      ctrl.setSurfaceSafeInsets(topPx, bottomPx);
    };

    const rafId = window.requestAnimationFrame(measure);
    const timerId = window.setTimeout(measure, 340);
    window.addEventListener('resize', measure);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    const topEl = document.querySelector<HTMLElement>('[data-safe-top="true"]');
    const botEl = document.querySelector<HTMLElement>('[data-safe-bottom="true"]');
    if (ro && topEl) ro.observe(topEl);
    if (ro && botEl) ro.observe(botEl);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [topBarCollapsed, dockCollapsed, allUiHidden, telemetry.isMobileActive, telemetry.planetViewMode]);

  const handleToggleSpacecraft = useCallback(() => {
    const ctrl = controllerRef.current;
    const engine = engineRef.current;
    if (!ctrl || !engine) return;
    if (engine.spacecraftActive) {
      ctrl.exitSpacecraftMode();
    } else {
      ctrl.enterSpacecraftMode();
    }
  }, []);

  const handleEnterSpacecraft = useCallback(() => {
    controllerRef.current?.enterSpacecraftMode();
  }, []);

  const handleToggleOrbitalAutoTour = useCallback((enabled: boolean) => {
    controllerRef.current?.setOrbitalAutoTour(enabled);
  }, []);

  const handleUpdateOrbitalIllumination = useCallback(
    (auto: boolean, azimuthDeg?: number, elevationDeg?: number) => {
      controllerRef.current?.setOrbitalIllumination(auto, azimuthDeg, elevationDeg);
    },
    []
  );

  const handleToggleMagneticFieldLines = useCallback((enabled: boolean) => {
    controllerRef.current?.setShowMagneticFieldLines(enabled);
  }, []);

  const handleToggleMagnetotail = useCallback((enabled: boolean) => {
    controllerRef.current?.setShowMagnetotail(enabled);
  }, []);

  const handleToggleAurora = useCallback((enabled: boolean) => {
    controllerRef.current?.setShowAurora(enabled);
  }, []);

  const showAdNotice = useCallback((msg: string) => {
    if (adNoticeTimerRef.current !== null) {
      window.clearTimeout(adNoticeTimerRef.current);
    }
    setAdNotice(msg);
    adNoticeTimerRef.current = window.setTimeout(() => {
      setAdNotice(null);
      adNoticeTimerRef.current = null;
    }, 3600);
  }, []);

  const applyAdSceneVisualState = useCallback(
    (scene: AdSceneSpec, sceneIndex: number, localProgress: number, playChime: boolean) => {
      const engine = engineRef.current;
      const ctrl = controllerRef.current;
      if (!engine || !ctrl) return;

      ctrl.setShowDarkMatter(scene.showDarkMatter);
      engine.setExpansionEnabled(scene.expansionEnabled);

      const isMultiWave = scene.cameraMode === 'multi_wavelength';
      const nextFalseColor = isMultiWave ? localProgress < 0.86 : scene.falseColorWavelength;
      adLastFalseColorRef.current = nextFalseColor;
      const nextGraphics: GraphicsConfig = {
        ...(adSnapshotRef.current?.graphicsConfig ?? DEFAULT_GRAPHICS_CONFIG),
        gravitationalLensing: scene.gravitationalLensing,
        bloomEnabled: scene.bloomEnabled,
        falseColorWavelength: nextFalseColor,
      };
      ctrl.setGraphicsConfig(nextGraphics);

      if (isMultiWave) {
        const sub = getWavelengthSubStep(localProgress);
        const key = `${sub.bands.join(',')}`;
        if (adWaveKeyRef.current !== key) {
          adWaveKeyRef.current = key;
          ctrl.setWavelengthBands(sub.bands);
          setAdDynamicNote(sub.labelKo);
        }
      } else {
        adWaveKeyRef.current = scene.defaultWavelengths.join(',');
        ctrl.setWavelengthBands(scene.defaultWavelengths);
        setAdDynamicNote(undefined);
      }

      const hero = findAdHeroSelection(engine);

      if (scene.cameraMode === 'planet_orbit') {
        if (hero.star && hero.orbitPlanet) {
          // Keep ringed gas giant in orbital shot with magnetosphere & polar aurora
          ctrl.enterPlanetOrbit(hero.star.id, hero.orbitPlanet.id);
          ctrl.setShowMagneticFieldLines(true);
          ctrl.setShowMagnetotail(true);
          ctrl.setShowAurora(true);
          ctrl.setOrbitalAutoTour(false);
        }
      } else if (scene.cameraMode === 'planet_atmosphere') {
        if (hero.star && hero.atmospherePlanet) {
          ctrl.enterPlanetOrbit(hero.star.id, hero.atmospherePlanet.id);
          ctrl.setShowMagneticFieldLines(false);
          ctrl.setShowMagnetotail(false);
          ctrl.setShowAurora(false);
          ctrl.setOrbitalAutoTour(false);
        }
      } else if (scene.cameraMode === 'planet_surface') {
        if (hero.star && hero.surfacePlanet) {
          // Switch to crisp terrestrial rocky planet & orient observer toward clear twilight/night spiral galaxy sky
          ctrl.enterPlanetSurface(hero.star.id, hero.surfacePlanet.id);
          adSurfaceAnglesRef.current = ctrl.orientAdSurfaceForGalaxyView(
            getAdGalaxyShowcaseTarget(engine),
            -0.17,
            0.46
          );
        }
      } else if (engine.planetViewMode !== 'none') {
        ctrl.exitPlanetView(false);
      }

      if (playChime) {
        audioRef.current?.triggerSceneTransition(sceneIndex);
      }
    },
    []
  );

  const driveAdFrame = useCallback(
    (fallbackDeltaSec: number) => {
      const engine = engineRef.current;
      const ctrl = controllerRef.current;
      if (!engine || !ctrl || !adActiveRef.current) return;

      const variant = getAdVariantSpec(adVariantIdRef.current);
      const isPortrait = adAspectRef.current === '9:16';

      const frameNowMs = performance.now();
      const rawDeltaSec =
        adLastWallMsRef.current > 0
          ? Math.min(0.25, Math.max(0, (frameNowMs - adLastWallMsRef.current) / 1000))
          : fallbackDeltaSec;
      adLastWallMsRef.current = frameNowMs;

      if (!adPausedRef.current && fallbackDeltaSec > 0) {
        const next = adTimeRef.current + rawDeltaSec;

        if (recorderRef.current?.isRecording()) {
          adRecordingElapsedRef.current += rawDeltaSec;
          if (
            adRecordingStartTimeRef.current !== null &&
            adRecordingElapsedRef.current >= variant.durationSec
          ) {
            adRecordingStartTimeRef.current = null;
            adRecordingElapsedRef.current = 0;
            adLastRecSecShownRef.current = -1;
            recorderRef.current.stop();
            setAdIsRecording(false);
            setAdRecordingElapsedSec(0);
          }
        }

        adTimeRef.current = wrapAdTimeForVariant(next, variant.durationSec);
      }

      const { scene, sceneIndex, localProgress, localTimeSec } = getAdSceneAtTimeForVariant(
        variant,
        adTimeRef.current
      );

      if (sceneIndex !== adSceneIndexRef.current) {
        const isFirstEntry = adSceneIndexRef.current === -1;
        const prevIdx =
          sceneIndex > 0 ? sceneIndex - 1 : variant.scenes.length - 1;
        adPrevCameraModeRef.current = isFirstEntry
          ? null
          : variant.scenes[prevIdx]?.cameraMode ?? null;
        adSceneIndexRef.current = sceneIndex;
        applyAdSceneVisualState(scene, sceneIndex, localProgress, !isFirstEntry);
      } else if (scene.cameraMode === 'multi_wavelength') {
        const sub = getWavelengthSubStep(localProgress);
        const key = `${sub.bands.join(',')}`;
        if (adWaveKeyRef.current !== key) {
          adWaveKeyRef.current = key;
          ctrl.setWavelengthBands(sub.bands);
          const nextFalseColor = localProgress < 0.86;
          if (adLastFalseColorRef.current !== nextFalseColor) {
            adLastFalseColorRef.current = nextFalseColor;
            ctrl.setGraphicsConfig({
              ...(adSnapshotRef.current?.graphicsConfig ?? DEFAULT_GRAPHICS_CONFIG),
              gravitationalLensing: scene.gravitationalLensing,
              bloomEnabled: scene.bloomEnabled,
              falseColorWavelength: nextFalseColor,
            });
          }
          setAdDynamicNote(sub.labelKo);
        }
      }

      applyAdCameraForMode(
        ctrl,
        engine,
        scene.cameraMode,
        localProgress,
        adPrevCameraModeRef.current,
        adSurfaceAnglesRef.current,
        isPortrait
      );

      const now = performance.now();
      const isRec = Boolean(recorderRef.current?.isRecording());
      const uiIntervalMs = isRec ? 120 : 50;
      if (now - adLastUiSyncMsRef.current > uiIntervalMs) {
        adLastUiSyncMsRef.current = now;
        const opacity = getAdCaptionOpacity(variant, scene, localTimeSec, adTimeRef.current);
        setAdSceneIndex((prev) => (prev === sceneIndex ? prev : sceneIndex));
        setAdElapsedSec(adTimeRef.current);
        setAdCaptionOpacity(opacity);
        if (isRec) {
          const wholeSec = Math.floor(adRecordingElapsedRef.current);
          if (wholeSec !== adLastRecSecShownRef.current) {
            adLastRecSecShownRef.current = wholeSec;
            setAdRecordingElapsedSec(wholeSec);
          }
        }
      }
    },
    [applyAdSceneVisualState]
  );

  const handleStopAdMode = useCallback(() => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!adActiveRef.current) return;

    if (adExportAbortRef.current) {
      adExportAbortRef.current.abort();
      adExportAbortRef.current = null;
      setAdExportProgress(null);
      ctrl?.setExternalRenderPaused(false);
    }

    if (recorderRef.current?.isRecording()) {
      recorderRef.current.stop();
      setAdIsRecording(false);
      setAdRecordingElapsedSec(0);
    }

    adActiveRef.current = false;
    adPausedRef.current = false;
    adSceneIndexRef.current = -1;
    adPrevCameraModeRef.current = null;
    adRecordingStartTimeRef.current = null;
    adRecordingElapsedRef.current = 0;
    adLastWallMsRef.current = 0;
    adLastRecSecShownRef.current = -1;
    adLastFalseColorRef.current = null;

    setAdModeActive(false);
    setAdExportMenuOpen(false);
    setAdMusicMenuOpen(false);
    setAdAudioUploadError(null);
    setAdPaused(false);
    setAdDynamicNote(undefined);

    audioRef.current?.stop();

    if (ctrl) {
      ctrl.setOnBeforeFrame(null);
      ctrl.setOnFrameRendered(null);
      ctrl.setAdDirectorMode(false);
      ctrl.clearAdViewportOverride();
    }

    const snap = adSnapshotRef.current;
    adSnapshotRef.current = null;
    if (snap && engine && ctrl) {
      setShowDarkMatter(snap.showDarkMatter);
      ctrl.setShowDarkMatter(snap.showDarkMatter);
      setWavelengthBands(snap.wavelengthBands);
      ctrl.setWavelengthBands(snap.wavelengthBands);
      setGraphicsConfig(snap.graphicsConfig);
      ctrl.setGraphicsConfig(snap.graphicsConfig);
      setExpansionEnabled(snap.expansionEnabled);
      engine.setExpansionEnabled(snap.expansionEnabled);
      setDarkEnergyDensity(snap.darkEnergyDensity);
      engine.setDarkEnergyDensity(snap.darkEnergyDensity);
      engine.isPlaying = snap.isPlaying;
      engine.direction = snap.direction;
      engine.setSpeed(snap.speed);
      ctrl.restoreCameraPoseSnapshot(snap.camera);
    }

    window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 30);
  }, []);

  const handleStartAdMode = useCallback(() => {
    const engine = engineRef.current;
    const ctrl = controllerRef.current;
    if (!engine || !ctrl || adActiveRef.current) return;

    setModalMode(null);
    setSettingsOpen(false);
    setAdExportMenuOpen(false);
    setAdMusicMenuOpen(false);
    setAdAudioUploadError(null);

    // Preload Google Fonts early so both live display & future exports render identically
    void ensureAdFontsLoaded(5000);

    adSnapshotRef.current = {
      showDarkMatter,
      wavelengthBands: [...wavelengthBands],
      graphicsConfig: { ...graphicsConfig },
      expansionEnabled,
      darkEnergyDensity,
      isPlaying: engine.isPlaying,
      direction: engine.direction,
      speed: engine.speed,
      camera: ctrl.getCameraPoseSnapshot(),
    };

    if (engine.galaxies.length === 0 && engine.stars.length === 0) {
      loadUniversePreset(engine, 'spiral_dwarf_merger');
      ctrl.syncCameraFromEngine();
    }

    engine.isPlaying = true;
    engine.direction = 1;

    adActiveRef.current = true;
    adPausedRef.current = false;
    adTimeRef.current = 0;
    adSceneIndexRef.current = -1;
    adPrevCameraModeRef.current = null;
    adWaveKeyRef.current = '';
    adLastUiSyncMsRef.current = 0;
    adLastWallMsRef.current = performance.now();
    adLastRecSecShownRef.current = -1;
    adLastFalseColorRef.current = null;

    setAdModeActive(true);
    setAdPaused(false);
    setAdSceneIndex(0);
    setAdElapsedSec(0);
    setAdCaptionOpacity(0);
    setAdDynamicNote(undefined);

    ctrl.setAdDirectorMode(true);
    ctrl.setOnBeforeFrame((deltaSec) => {
      driveAdFrame(deltaSec);
    });
    ctrl.setOnFrameRendered(() => {
      const rec = recorderRef.current;
      if (!rec || !rec.isRecording() || !adActiveRef.current) return;
      const variant = getAdVariantSpec(adVariantIdRef.current);
      const { scene, sceneIndex, localTimeSec, localProgress } = getAdSceneAtTimeForVariant(
        variant,
        adTimeRef.current
      );
      const dynamicNote =
        scene.cameraMode === 'multi_wavelength' ? getWavelengthSubStep(localProgress).labelKo : undefined;
      rec.captureFrame(ctrl.getCanvasElement(), {
        chapterLabel: scene.chapterLabel,
        sceneNumber: String(sceneIndex + 1).padStart(2, '0'),
        totalScenes: String(variant.scenes.length).padStart(2, '0'),
        titleKo: scene.titleKo,
        subtitleKo: scene.subtitleKo,
        detailKo: scene.detailKo,
        dynamicNote,
        captionOpacity: getAdCaptionOpacity(variant, scene, localTimeSec, adTimeRef.current),
        progress01: adTimeRef.current / variant.durationSec,
        veilAlpha: getAdTransitionVeilAlpha(variant, adTimeRef.current),
        titleCard: getAdTitleCardState(
          variant,
          adTimeRef.current,
          adShowTitleLinkRef.current ? adTitleLinkTextRef.current : undefined
        ),
      });
    });

    if (!audioRef.current) {
      audioRef.current = new CosmicAmbientAudio();
    }
    audioRef.current.setTrack(adMusicTrackIdRef.current, adCustomAudioRef.current?.buffer ?? null);
    audioRef.current.setVolume(adMusicVolumeRef.current);
    audioRef.current.setSceneChimeEnabled(adSceneChimeEnabledRef.current);
    audioRef.current.setMuted(adMuted);
    audioRef.current.setPaused(false);
    audioRef.current.start();
    audioRef.current.triggerSceneTransition(0);

    window.setTimeout(() => {
      window.dispatchEvent(new Event('resize'));
    }, 20);
    driveAdFrame(0);
  }, [
    adMuted,
    darkEnergyDensity,
    driveAdFrame,
    expansionEnabled,
    graphicsConfig,
    showDarkMatter,
    wavelengthBands,
  ]);

  const handleSelectAdVariant = useCallback(
    (nextId: AdVariantId) => {
      adVariantIdRef.current = nextId;
      setAdVariantId(nextId);
      adTimeRef.current = 0;
      adSceneIndexRef.current = -1;
      adPrevCameraModeRef.current = null;
      adWaveKeyRef.current = '';
      setAdSceneIndex(0);
      setAdElapsedSec(0);
      setAdDynamicNote(undefined);
      audioRef.current?.triggerSceneTransition(0);
      driveAdFrame(0);
    },
    [driveAdFrame]
  );

  const handleSelectAdAspect = useCallback(
    (nextAspect: AdAspectRatio) => {
      adAspectRef.current = nextAspect;
      setAdAspect(nextAspect);
      adExportSettingsRef.current = { ...adExportSettingsRef.current, aspect: nextAspect };
      setAdExportSettings((prev) => ({ ...prev, aspect: nextAspect }));
      window.setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        driveAdFrame(0);
      }, 25);
    },
    [driveAdFrame]
  );

  const handleUpdateAdExportSettings = useCallback((patch: Partial<AdExportSettings>) => {
    setAdExportSettings((prev) => {
      const next = { ...prev, ...patch };
      adExportSettingsRef.current = next;
      return next;
    });
  }, []);

  const handleAdTogglePause = useCallback(() => {
    setAdPaused((prev) => {
      const next = !prev;
      adPausedRef.current = next;
      audioRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const handleAdSeekTime = useCallback(
    (timeSec: number) => {
      const variant = getAdVariantSpec(adVariantIdRef.current);
      const wrapped = wrapAdTimeForVariant(timeSec, variant.durationSec);
      adTimeRef.current = wrapped;
      adSceneIndexRef.current = -1;
      setAdElapsedSec(wrapped);
      driveAdFrame(0);
    },
    [driveAdFrame]
  );

  const handleAdPrevScene = useCallback(() => {
    const variant = getAdVariantSpec(adVariantIdRef.current);
    const { sceneIndex } = getAdSceneAtTimeForVariant(variant, adTimeRef.current);
    const prevIdx = (sceneIndex - 1 + variant.scenes.length) % variant.scenes.length;
    handleAdSeekTime(variant.scenes[prevIdx].startSec + 0.01);
  }, [handleAdSeekTime]);

  const handleAdNextScene = useCallback(() => {
    const variant = getAdVariantSpec(adVariantIdRef.current);
    const { sceneIndex } = getAdSceneAtTimeForVariant(variant, adTimeRef.current);
    const nextIdx = (sceneIndex + 1) % variant.scenes.length;
    handleAdSeekTime(variant.scenes[nextIdx].startSec + 0.01);
  }, [handleAdSeekTime]);

  const handleAdToggleMute = useCallback(() => {
    setAdMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleSelectAdMusicTrack = useCallback((trackId: AdMusicTrackId) => {
    if (trackId === 'custom' && !adCustomAudioRef.current) return;
    adMusicTrackIdRef.current = trackId;
    setAdMusicTrackId(trackId);
    setAdAudioUploadError(null);
    audioRef.current?.setTrack(trackId, adCustomAudioRef.current?.buffer ?? null);
  }, []);

  const handleChangeAdMusicVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    adMusicVolumeRef.current = clamped;
    setAdMusicVolume(clamped);
    audioRef.current?.setVolume(clamped);
  }, []);

  const handleToggleAdSceneChime = useCallback(() => {
    setAdSceneChimeEnabled((prev) => {
      const next = !prev;
      adSceneChimeEnabledRef.current = next;
      audioRef.current?.setSceneChimeEnabled(next);
      return next;
    });
  }, []);

  const handleUploadAdCustomAudio = useCallback(async (file: File) => {
    setAdAudioUploadError(null);
    try {
      const decoded = await decodeCustomAudioFile(file);
      adCustomAudioRef.current = decoded;
      setAdCustomAudio(decoded);
      adMusicTrackIdRef.current = 'custom';
      setAdMusicTrackId('custom');
      audioRef.current?.setTrack('custom', decoded.buffer);
      showAdNotice(`배경음악 파일 불러오기 완료: ${decoded.name}`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : '오디오 파일을 불러오지 못했습니다. 다른 파일로 시도해 주세요.';
      setAdAudioUploadError(msg);
    }
  }, [showAdNotice]);

  const handleRemoveAdCustomAudio = useCallback(() => {
    adCustomAudioRef.current = null;
    setAdCustomAudio(null);
    setAdAudioUploadError(null);
    if (adMusicTrackIdRef.current === 'custom') {
      adMusicTrackIdRef.current = 'stellar_piano';
      setAdMusicTrackId('stellar_piano');
      audioRef.current?.setTrack('stellar_piano', null);
    }
  }, []);

  useEffect(() => {
    adShowTitleLinkRef.current = adShowTitleLink;
  }, [adShowTitleLink]);

  useEffect(() => {
    adTitleLinkTextRef.current = adTitleLinkText;
  }, [adTitleLinkText]);

  const handleToggleAdShowTitleLink = useCallback(() => {
    setAdShowTitleLink((prev) => {
      const next = !prev;
      adShowTitleLinkRef.current = next;
      try {
        localStorage.setItem('aetherion_ad_show_link', String(next));
      } catch {
        // Ignore storage quota/privacy restrictions
      }
      return next;
    });
  }, []);

  const handleChangeAdTitleLinkText = useCallback((text: string) => {
    adTitleLinkTextRef.current = text;
    setAdTitleLinkText(text);
    try {
      localStorage.setItem('aetherion_ad_link_url', text);
    } catch {
      // Ignore storage quota/privacy restrictions
    }
  }, []);

  const handleAdToggleRecord = useCallback(() => {
    const rec = recorderRef.current;
    const ctrl = controllerRef.current;
    const engine = engineRef.current;
    if (!ctrl || !engine) return;

    setAdExportMenuOpen(false);
    setAdMusicMenuOpen(false);

    if (adExportAbortRef.current) {
      adExportAbortRef.current.abort();
      adExportAbortRef.current = null;
      setAdExportProgress(null);
      ctrl.clearAdViewportOverride();
      ctrl.setExternalRenderPaused(false);
      audioRef.current?.setPaused(adPausedRef.current);
      showAdNotice('무렉 영상 생성을 취소했습니다.');
      return;
    }

    if (rec?.isRecording()) {
      adRecordingStartTimeRef.current = null;
      adRecordingElapsedRef.current = 0;
      rec.stop();
      setAdIsRecording(false);
      setAdRecordingElapsedSec(0);
      return;
    }

    const variant = getAdVariantSpec(adVariantIdRef.current);
    const settings: AdExportSettings = {
      ...adExportSettingsRef.current,
      aspect: adAspectRef.current,
    };

    if (isOfflineWebCodecsExportSupported()) {
      const abort = new AbortController();
      adExportAbortRef.current = abort;

      adTimeRef.current = 0;
      adSceneIndexRef.current = -1;
      adPrevCameraModeRef.current = null;
      adWaveKeyRef.current = '';
      adLastFalseColorRef.current = null;
      adPausedRef.current = false;
      setAdPaused(false);
      audioRef.current?.setPaused(true);
      ctrl.setExternalRenderPaused(true);

      const srcCanvas = ctrl.getCanvasElement();
      const dims = computeAdOutputDimensions(
        srcCanvas.width || srcCanvas.clientWidth || 1280,
        srcCanvas.height || srcCanvas.clientHeight || 720,
        settings.resolution,
        settings.aspect
      );

      setAdExportProgress({
        phase: 'fonts',
        frameIndex: 0,
        totalFrames: Math.round(variant.durationSec * settings.fps),
        percent: 0,
        etaSec: null,
        outputLabel: `${dims.width}×${dims.height} · ${settings.fps}fps`,
      });

      const isPortrait = settings.aspect === '9:16';

      exportAdVideoOffline({
        sourceCanvas: srcCanvas,
        variantId: variant.id,
        durationSec: variant.durationSec,
        settings,
        audioOptions: {
          trackId: adMusicTrackIdRef.current,
          volume: adMusicVolumeRef.current,
          chimeEnabled: adSceneChimeEnabledRef.current,
          customBuffer: adCustomAudioRef.current?.buffer ?? null,
        },
        sceneStartTimes: variant.scenes.map((s) => s.startSec),
        signal: abort.signal,
        onConfigureViewport: (w, h) => {
          ctrl.setAdViewportOverride(w, h);
        },
        onRestoreViewport: () => {
          ctrl.clearAdViewportOverride();
          window.setTimeout(() => {
            window.dispatchEvent(new Event('resize'));
          }, 20);
        },
        renderFrameAtTime: (timeSec, fixedDeltaSec) => {
          const { scene, sceneIndex, localProgress, localTimeSec } = getAdSceneAtTimeForVariant(
            variant,
            timeSec
          );
          let dynamicNote: string | undefined;

          ctrl.renderDeterministicFrame(fixedDeltaSec, timeSec, () => {
            if (sceneIndex !== adSceneIndexRef.current) {
              const prevIdx =
                sceneIndex > 0 ? sceneIndex - 1 : variant.scenes.length - 1;
              adPrevCameraModeRef.current =
                adSceneIndexRef.current === -1
                  ? null
                  : variant.scenes[prevIdx]?.cameraMode ?? null;
              adSceneIndexRef.current = sceneIndex;
              applyAdSceneVisualState(scene, sceneIndex, localProgress, false);
            } else if (scene.cameraMode === 'multi_wavelength') {
              const sub = getWavelengthSubStep(localProgress);
              const key = `${sub.bands.join(',')}`;
              if (adWaveKeyRef.current !== key) {
                adWaveKeyRef.current = key;
                ctrl.setWavelengthBands(sub.bands);
                const nextFalseColor = localProgress < 0.86;
                if (adLastFalseColorRef.current !== nextFalseColor) {
                  adLastFalseColorRef.current = nextFalseColor;
                  ctrl.setGraphicsConfig({
                    ...(adSnapshotRef.current?.graphicsConfig ?? DEFAULT_GRAPHICS_CONFIG),
                    gravitationalLensing: scene.gravitationalLensing,
                    bloomEnabled: scene.bloomEnabled,
                    falseColorWavelength: nextFalseColor,
                  });
                }
              }
            }

            if (scene.cameraMode === 'multi_wavelength') {
              dynamicNote = getWavelengthSubStep(localProgress).labelKo;
            }

            applyAdCameraForMode(
              ctrl,
              engine,
              scene.cameraMode,
              localProgress,
              adPrevCameraModeRef.current,
              adSurfaceAnglesRef.current,
              isPortrait
            );
          });

          adTimeRef.current = timeSec;
          return {
            chapterLabel: scene.chapterLabel,
            sceneNumber: String(sceneIndex + 1).padStart(2, '0'),
            totalScenes: String(variant.scenes.length).padStart(2, '0'),
            titleKo: scene.titleKo,
            subtitleKo: scene.subtitleKo,
            detailKo: scene.detailKo,
            dynamicNote,
            captionOpacity: getAdCaptionOpacity(variant, scene, localTimeSec, timeSec),
            progress01: timeSec / variant.durationSec,
            veilAlpha: getAdTransitionVeilAlpha(variant, timeSec),
            titleCard: getAdTitleCardState(
              variant,
              timeSec,
              adShowTitleLinkRef.current ? adTitleLinkTextRef.current : undefined
            ),
          };
        },
        onProgress: (prog) => {
          if (abort.signal.aborted) return;
          setAdExportProgress(prog);
          const { sceneIndex } = getAdSceneAtTimeForVariant(variant, adTimeRef.current);
          setAdSceneIndex((prev) => (prev === sceneIndex ? prev : sceneIndex));
          setAdElapsedSec(adTimeRef.current);
        },
      })
        .then((res) => {
          if (res && !abort.signal.aborted) {
            showAdNotice(
              `${variant.labelKo} 저장 완료 (${res.totalFrames.toLocaleString()}프레임): ${res.fileName}`
            );
          }
        })
        .catch(() => {
          if (!abort.signal.aborted) {
            showAdNotice(
              '무렉 영상 내보내기 중 오류가 발생했습니다. 해상도 또는 인코딩 모드를 바꿔 다시 시도해 주세요.'
            );
          }
        })
        .finally(() => {
          if (adExportAbortRef.current === abort) {
            adExportAbortRef.current = null;
          }
          setAdExportProgress(null);
          adLastWallMsRef.current = performance.now();
          ctrl.setExternalRenderPaused(false);
          if (adActiveRef.current) {
            audioRef.current?.setPaused(adPausedRef.current);
          }
        });
      return;
    }

    if (!rec) return;
    adTimeRef.current = 0;
    adSceneIndexRef.current = -1;
    adPrevCameraModeRef.current = null;
    adPausedRef.current = false;
    setAdPaused(false);
    audioRef.current?.setPaused(false);
    driveAdFrame(0);

    const started = rec.start(
      ctrl.getCanvasElement(),
      audioRef.current?.getAudioStream() ?? null,
      {
        onComplete: (fileName) => {
          showAdNotice(`WebM 영상 저장 완료: ${fileName}`);
        },
        onError: (msg) => {
          showAdNotice(msg);
          setAdIsRecording(false);
          setAdRecordingElapsedSec(0);
        },
      }
    );

    if (started) {
      adRecordingStartTimeRef.current = 0;
      adRecordingElapsedRef.current = 0;
      setAdIsRecording(true);
      setAdRecordingElapsedSec(0);
      showAdNotice(`${variant.labelKo} 광고 영상 WebM 녹화를 시작했습니다. 완료 시 자동 저장됩니다.`);
    }
  }, [applyAdSceneVisualState, driveAdFrame, showAdNotice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (adActiveRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          handleStopAdMode();
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          handleAdToggleRecord();
        } else if (adExportAbortRef.current) {
          return;
        } else if (e.code === 'Space') {
          e.preventDefault();
          handleAdTogglePause();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleAdPrevScene();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleAdNextScene();
        } else if (e.key === 'm' || e.key === 'M') {
          e.preventDefault();
          handleAdToggleMute();
        }
        return;
      }

      if (e.key === 'Escape' && engineRef.current?.planetViewMode !== 'none') {
        e.preventDefault();
        controllerRef.current?.exitPlanetView(true);
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'h' || e.key === 'H') {
        setAllUiHidden((prev) => !prev);
      } else if (e.key === '1') {
        handleJumpScale('stellar');
      } else if (e.key === '2') {
        handleJumpScale('galaxy');
      } else if (e.key === '3') {
        handleJumpScale('cosmic_web');
      } else if (e.key === 'o' || e.key === 'O') {
        handleSelectTool('orbit');
      } else if (e.key === 'p' || e.key === 'P') {
        handleSelectTool('paint');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleAdNextScene,
    handleAdPrevScene,
    handleAdToggleMute,
    handleAdTogglePause,
    handleAdToggleRecord,
    handleJumpScale,
    handleSelectTool,
    handleStopAdMode,
    handleTogglePlay,
  ]);

  const trackedPlanetContext =
    !adModeActive && telemetry.planetViewMode !== 'none'
      ? controllerRef.current?.getTrackedPlanetContext() ?? null
      : null;
  const trackedMoonContext =
    !adModeActive && telemetry.planetViewMode !== 'none'
      ? controllerRef.current?.getTrackedMoonContext() ?? null
      : null;
  const activeAdVariant = getAdVariantSpec(adVariantId);
  const activeAdScene = activeAdVariant.scenes[adSceneIndex] ?? activeAdVariant.scenes[0];
  const activeAdVeilAlpha = adModeActive
    ? getAdTransitionVeilAlpha(activeAdVariant, adElapsedSec)
    : 0;
  const activeAdTitleCard = adModeActive
    ? getAdTitleCardState(
        activeAdVariant,
        adElapsedSec,
        adShowTitleLink ? adTitleLinkText : undefined
      )
    : null;
  const exportPreviewDims = computeAdOutputDimensions(
    typeof window !== 'undefined' ? window.innerWidth : 1280,
    typeof window !== 'undefined' ? window.innerHeight : 720,
    adExportSettings.resolution,
    adAspect
  );
  const exportOutputPreview = `${exportPreviewDims.width}×${exportPreviewDims.height} · ${adExportSettings.fps}fps`;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#04060B]">
      {/* Dedicated Isolated 3D WebGL Viewport (auto-framed to centered 9:16 portrait when selected in ad mode) */}
      <div
        ref={canvasHostRef}
        className={
          adModeActive && adAspect === '9:16'
            ? 'fixed inset-y-0 left-1/2 -translate-x-1/2 h-screen aspect-[9/16] max-w-full z-0 border-x border-slate-800/70'
            : 'fixed inset-0 z-0'
        }
      />

      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#04060B]/95 p-6">
          <div className="max-w-md rounded-xl bg-[#0B0F19] border border-slate-800 p-6 text-center">
            <h2 className="font-display text-lg font-bold text-slate-100">
              WebGL 그래픽 컨텍스트가 중단되었습니다
            </h2>
            <p className="text-xs text-slate-400 mt-2">
              브라우저 GPU 리소스가 재설정되었습니다. 페이지를 새로고침하여 우주를 다시 불러오세요.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
            >
              새로고침
            </button>
          </div>
        </div>
      )}

      {/* Promotional Cinema Ad Overlay (replaces all HUDs while active) */}
      {adModeActive && (
        <AdOverlayHud
          variant={activeAdVariant}
          aspect={adAspect}
          scene={activeAdScene}
          sceneIndex={adSceneIndex}
          elapsedSec={adElapsedSec}
          captionOpacity={adCaptionOpacity}
          veilAlpha={activeAdVeilAlpha}
          titleCard={activeAdTitleCard}
          dynamicNote={adDynamicNote}
          isPaused={adPaused}
          isMuted={adMuted}
          musicTrackId={adMusicTrackId}
          musicVolume={adMusicVolume}
          sceneChimeEnabled={adSceneChimeEnabled}
          customAudio={adCustomAudio}
          musicMenuOpen={adMusicMenuOpen}
          audioUploadError={adAudioUploadError}
          isRecording={adIsRecording}
          recordingElapsedSec={adRecordingElapsedSec}
          recordingSupported={adRecordingSupported}
          exportSettings={adExportSettings}
          exportMenuOpen={adExportMenuOpen}
          exportOutputPreview={exportOutputPreview}
          exportProgress={adExportProgress}
          showTitleLink={adShowTitleLink}
          titleLinkText={adTitleLinkText}
          notice={adNotice}
          onSelectVariant={handleSelectAdVariant}
          onSelectAspect={handleSelectAdAspect}
          onTogglePause={handleAdTogglePause}
          onPrevScene={handleAdPrevScene}
          onNextScene={handleAdNextScene}
          onSeekTime={handleAdSeekTime}
          onToggleMute={handleAdToggleMute}
          onToggleMusicMenu={() => {
            setAdMusicMenuOpen((prev) => {
              const next = !prev;
              if (next) setAdExportMenuOpen(false);
              return next;
            });
          }}
          onSelectMusicTrack={handleSelectAdMusicTrack}
          onChangeMusicVolume={handleChangeAdMusicVolume}
          onToggleSceneChime={handleToggleAdSceneChime}
          onUploadCustomAudio={handleUploadAdCustomAudio}
          onRemoveCustomAudio={handleRemoveAdCustomAudio}
          onToggleExportMenu={() => {
            setAdExportMenuOpen((prev) => {
              const next = !prev;
              if (next) setAdMusicMenuOpen(false);
              return next;
            });
          }}
          onUpdateExportSettings={handleUpdateAdExportSettings}
          onToggleShowTitleLink={handleToggleAdShowTitleLink}
          onChangeTitleLinkText={handleChangeAdTitleLinkText}
          onStartOrCancelExport={handleAdToggleRecord}
          onExit={handleStopAdMode}
        />
      )}

      {/* Global UI Restore Button (when Zen / all-hidden mode is active) */}
      {!adModeActive && allUiHidden && (
        <button
          type="button"
          onClick={() => setAllUiHidden(false)}
          title="전체 UI 다시 표시 (H)"
          className="fixed top-3 right-3 z-30 flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg bg-[#080C15]/90 border border-slate-700/80 text-xs font-medium text-slate-100 hover:bg-slate-800/95 hover:border-sky-400/60 transition-colors cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-sky-400" />
          <span>UI 표시</span>
          <span className="hidden sm:inline text-[10px] font-mono text-slate-400">(H)</span>
        </button>
      )}

      {/* Top Observatory Telemetry Header */}
      {!adModeActive && !allUiHidden && (
        <TopTelemetryBar
          telemetry={telemetry}
          expansionEnabled={expansionEnabled}
          wavelengthBands={wavelengthBands}
          falseColorWavelength={graphicsConfig.falseColorWavelength}
          showDarkMatter={showDarkMatter}
          gravitationalLensing={graphicsConfig.gravitationalLensing}
          isMobileActive={telemetry.isMobileActive}
          collapsed={topBarCollapsed}
          onToggleCollapse={() => setTopBarCollapsed((prev) => !prev)}
          onHideAllUi={() => setAllUiHidden(true)}
          onToggleMobileQuick={handleToggleMobileQuick}
          onOpenPresets={() => setModalMode('presets')}
          onStartAdMode={handleStartAdMode}
          onOpenSaveModal={() => {
            setSaveError(null);
            setModalMode('saves');
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleHelp={() => setModalMode('help')}
          onChangeUniverseSeed={handleChangeUniverseSeed}
          onRandomizeUniverseSeed={handleRandomizeUniverseSeed}
          onToggleSpacecraft={handleToggleSpacecraft}
        />
      )}

      {/* Planetary / Moon Close-Orbit & Surface Sky HUD */}
      {!adModeActive && !allUiHidden && trackedPlanetContext && (
        <SurfaceSkyHud
          telemetry={telemetry}
          hostStar={trackedPlanetContext.star}
          planet={
            trackedMoonContext
              ? buildMoonAsVirtualPlanet(trackedMoonContext.planet, trackedMoonContext.moon)
              : trackedPlanetContext.planet
          }
          parentPlanetName={trackedMoonContext ? trackedMoonContext.planet.name ?? '행성' : null}
          onReturnToPlanet={
            trackedMoonContext
              ? () =>
                  handleEnterPlanetOrbit(
                    trackedMoonContext.star.id,
                    trackedMoonContext.planet.id
                  )
              : undefined
          }
          isMobileActive={telemetry.isMobileActive}
          collapsed={surfaceHudCollapsed}
          onToggleCollapse={() => setSurfaceHudCollapsed((prev) => !prev)}
          onSwitchToSurface={() =>
            trackedMoonContext
              ? handleEnterMoonSurface(
                  trackedMoonContext.star.id,
                  trackedMoonContext.planet.id,
                  trackedMoonContext.moon.id
                )
              : handleEnterPlanetSurface(
                  trackedPlanetContext.star.id,
                  trackedPlanetContext.planet.id
                )
          }
          onSwitchToOrbit={() =>
            trackedMoonContext
              ? handleEnterMoonOrbit(
                  trackedMoonContext.star.id,
                  trackedMoonContext.planet.id,
                  trackedMoonContext.moon.id
                )
              : handleEnterPlanetOrbit(
                  trackedPlanetContext.star.id,
                  trackedPlanetContext.planet.id
                )
          }
          onExit={handleExitPlanetView}
          onToggleOrbitalAutoTour={handleToggleOrbitalAutoTour}
          onUpdateOrbitalIllumination={handleUpdateOrbitalIllumination}
          onToggleMagneticFieldLines={handleToggleMagneticFieldLines}
          onToggleMagnetotail={handleToggleMagnetotail}
          onToggleAurora={handleToggleAurora}
          onToggleConstellations={handleToggleConstellations}
          canAlignEclipse={Boolean(
            trackedMoonContext || (trackedPlanetContext.planet.moons?.length ?? 0) > 0
          )}
          onAlignEclipse={(mode) => {
            if (trackedMoonContext) {
              handleAlignEclipse(
                trackedMoonContext.star.id,
                trackedMoonContext.planet.id,
                mode,
                trackedMoonContext.moon.id
              );
            } else {
              handleAlignEclipse(
                trackedPlanetContext.star.id,
                trackedPlanetContext.planet.id,
                mode
              );
            }
          }}
          onSetSurfaceFov={handleSetSurfaceFov}
          onToggleSurfaceGround={handleToggleSurfaceGround}
          onEnterSpacecraft={handleEnterSpacecraft}
        />
      )}

      {/* Selected Star / Galaxy Inspector & Live Editor + Planet Editor */}
      {!adModeActive && !allUiHidden && (
        <InspectorPanel
          inspected={telemetry.inspected}
          selectedPlanetId={telemetry.selectedPlanetId}
          activeTab={inspectorTab}
          isMobileActive={telemetry.isMobileActive}
          collapsed={inspectorCollapsed}
          onToggleCollapse={() => setInspectorCollapsed((prev) => !prev)}
          planetViewMode={telemetry.planetViewMode}
          trackedPlanetId={trackedPlanetContext?.planet.id ?? null}
          trackedMoonId={trackedMoonContext?.moon.id ?? null}
          onChangeTab={setInspectorTab}
          onSelectPlanet={handleSelectPlanet}
          onAddPlanet={handleAddPlanet}
          onUpdatePlanet={handleUpdatePlanet}
          onRandomizePlanet={handleRandomizePlanet}
          onRemovePlanet={handleRemovePlanet}
          onAddMoon={handleAddMoon}
          onUpdateMoon={handleUpdateMoon}
          onRemoveMoon={handleRemoveMoon}
          onEnterPlanetOrbit={handleEnterPlanetOrbit}
          onEnterPlanetSurface={handleEnterPlanetSurface}
          onEnterMoonOrbit={handleEnterMoonOrbit}
          onEnterMoonSurface={handleEnterMoonSurface}
          onAlignEclipse={handleAlignEclipse}
          onExitPlanetView={handleExitPlanetView}
          onUpdateStar={handleUpdateStar}
          onUpdateGalaxy={handleUpdateGalaxy}
          onTriggerStarFormation={handleTriggerStarFormation}
          onSelectStarFromGalaxy={handleSelectStarFromGalaxy}
          onMaterializeVirtualStar={handleMaterializeVirtualStar}
          onMaterializeRandomVirtualStar={handleMaterializeRandomVirtualStar}
          onAddCompanionStar={handleAddCompanionStar}
          onUpdateBinarySystem={handleUpdateBinarySystem}
          onSeparateBinaryStar={handleSeparateBinaryStar}
          onSaveStarSystem={handleSaveStarSystem}
          onFocus={(zoomOverride) => controllerRef.current?.focusOnInspected(zoomOverride)}
          onTriggerSupernova={() => {
            engineRef.current?.triggerSupernovaOnSelected();
            controllerRef.current?.emitTelemetryNow();
          }}
          onDelete={() => {
            engineRef.current?.deleteInspected();
            setInspectorTab('star');
            controllerRef.current?.emitTelemetryNow();
          }}
          onClose={() => {
            if (engineRef.current) {
              engineRef.current.inspectedId = null;
              engineRef.current.inspectedKind = null;
              engineRef.current.selectedPlanetId = null;
              setInspectorTab('star');
              controllerRef.current?.emitTelemetryNow();
            }
          }}
        />
      )}

      {/* Time-Progressing Eclipse Seek Overlay */}
      {!adModeActive && !allUiHidden && (
        <EclipseSeekBar
          seek={telemetry.eclipseSeek}
          onCancel={handleCancelEclipseSeek}
          onResumePlay={handleResumeEclipsePlay}
        />
      )}

      {/* Multi-Scale Spacecraft Flight Console */}
      {!adModeActive && !allUiHidden && telemetry.spacecraftActive && (
        <SpacecraftHud
          telemetry={telemetry}
          isMobileActive={telemetry.isMobileActive}
          onToggleView={() => controllerRef.current?.toggleSpacecraftView()}
          onSetThrottle={(val) => controllerRef.current?.setSpacecraftThrottle(val)}
          onAutopilot={() => controllerRef.current?.triggerSpacecraftAutopilot()}
          onLand={() => controllerRef.current?.landFromSpacecraft()}
          onExit={() => controllerRef.current?.exitSpacecraftMode()}
          onVirtualInput={(patch) => controllerRef.current?.setSpacecraftVirtualInput(patch)}
        />
      )}

      {/* Collapsible Bottom Control Dock */}
      {!adModeActive && !allUiHidden && !telemetry.spacecraftActive && (
        <BottomControlDock
          telemetry={telemetry}
          collapsed={dockCollapsed}
          isMobileActive={telemetry.isMobileActive}
          onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
          activeTool={activeTool}
          pickFilter={pickFilter}
          penConfig={penConfig}
          onSelectTool={handleSelectTool}
          onSelectPickFilter={handleSelectPickFilter}
          onUpdatePenConfig={handleUpdatePenConfig}
          onJumpScale={handleJumpScale}
          onTogglePlay={handleTogglePlay}
          onPlayReverse={handlePlayReverse}
          onStepTime={handleStepTime}
          onSetSpeed={handleSetSpeed}
          onSetPlanetSpeed={handleSetPlanetSpeed}
          onScrubStart={handleScrubStart}
          onScrubSeek={handleScrubSeek}
          onScrubEnd={handleScrubEnd}
          showDarkMatter={showDarkMatter}
          onToggleDarkMatter={handleToggleDarkMatter}
          onToggleConstellations={handleToggleConstellations}
          bloomEnabled={graphicsConfig.bloomEnabled}
          onToggleBloom={handleToggleBloom}
          gravitationalLensing={graphicsConfig.gravitationalLensing}
          onToggleLensing={handleToggleLensing}
          expansionEnabled={expansionEnabled}
          darkEnergyDensity={darkEnergyDensity}
          onToggleExpansion={handleToggleExpansion}
          onChangeDarkEnergy={handleChangeDarkEnergy}
        />
      )}

      {/* Multi-Wavelength & Graphics/Lensing/Mobile Settings Modal */}
      {!adModeActive && (
        <SettingsModal
          open={settingsOpen}
          wavelengthBands={wavelengthBands}
          showDarkMatter={showDarkMatter}
          autoStarFormation={autoStarFormation}
          graphicsConfig={graphicsConfig}
          isMobileActive={telemetry.isMobileActive}
          onToggleWavelength={handleToggleWavelength}
          onToggleDarkMatter={handleToggleDarkMatter}
          onToggleAutoStarFormation={handleToggleAutoStarFormation}
          onUpdateGraphics={handleUpdateGraphics}
          crossValidation={telemetry.crossValidation}
          onRunCrossValidation={() => controllerRef.current?.runFullCrossValidation(true)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Presets / Local Saves / Help Modal */}
      {!adModeActive && (
        <SaveLoadModal
          mode={modalMode}
          saves={saves}
          starSystemSaves={starSystemSaves}
          selectedStarForSave={
            telemetry.inspected?.kind === 'star'
              ? (() => {
                  const eng = engineRef.current;
                  const s = eng?.getStarById(telemetry.inspected.id);
                  const partner = s?.binaryPartnerId
                    ? eng?.getStarById(s.binaryPartnerId)
                    : undefined;
                  const stars = s ? (partner ? [s, partner] : [s]) : [];
                  let planetCount = 0;
                  let moonCount = 0;
                  for (const st of stars) {
                    planetCount += st.planets.length;
                    for (const p of st.planets) {
                      moonCount += p.moons?.length ?? 0;
                    }
                  }
                  if (stars.length === 0) {
                    const ps = telemetry.inspected.planets ?? [];
                    planetCount = ps.length;
                    moonCount = ps.reduce((acc, p) => acc + (p.moons?.length ?? 0), 0);
                  }
                  return {
                    id: telemetry.inspected.id,
                    name: telemetry.inspected.name,
                    isBinary: Boolean(telemetry.inspected.binaryPartnerId && partner),
                    planetCount,
                    moonCount,
                  };
                })()
              : null
          }
          isSaving={isSaving}
          saveError={saveError}
          saveNotice={saveNotice}
          onClose={() => setModalMode(null)}
          onSelectPreset={handleSelectPreset}
          onClearUniverse={handleClearUniverse}
          onSaveSlot={handleSaveSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onSaveStarSystem={handleSaveStarSystem}
          onAddStarSystem={handleAddStarSystem}
          onLoadStarSystemSolo={handleLoadStarSystemSolo}
          onDeleteStarSystem={handleDeleteStarSystem}
          onDownloadUniverseSlot={handleDownloadUniverseSlot}
          onDownloadCurrentUniverse={handleDownloadCurrentUniverse}
          onDownloadStarSystemSlot={handleDownloadStarSystemSlot}
          onDownloadCurrentStarSystem={handleDownloadCurrentStarSystem}
          onImportBackupFile={handleImportBackupFile}
          onClearFeedback={handleClearSaveFeedback}
        />
      )}
    </main>
  );
}
