import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomControlDock } from './components/BottomControlDock';
import { InspectorPanel } from './components/InspectorPanel';
import { SaveLoadModal } from './components/SaveLoadModal';
import { SettingsModal } from './components/SettingsModal';
import { SurfaceSkyHud } from './components/SurfaceSkyHud';
import { TopTelemetryBar } from './components/TopTelemetryBar';
import { UniverseSceneController } from './engine/UniverseSceneController';
import { loadUniversePreset } from './simulation/presets';
import {
  deleteSavedSlot,
  loadSavedSlots,
  saveUniverseSlot,
} from './simulation/universeStorage';
import {
  DEFAULT_GRAPHICS_CONFIG,
  detectMobileViewport,
} from './simulation/universeConstants';
import { DEFAULT_BINARY_CONFIG } from './simulation/binaryPresets';
import { UniverseEngine } from './simulation/UniverseEngine';
import {
  CosmicScale,
  EvolutionStage,
  GalaxyUpdatePatch,
  GraphicsConfig,
  InteractionTool,
  PenConfig,
  PickFilter,
  PlanetOrbit,
  PlanetType,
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

  const [contextLost, setContextLost] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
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
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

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

    loadSavedSlots().then((list) => setSaves(list));

    return () => {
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

  const handleEnterPlanetOrbit = useCallback((starId: string, planetId: string) => {
    controllerRef.current?.enterPlanetOrbit(starId, planetId);
  }, []);

  const handleEnterPlanetSurface = useCallback((starId: string, planetId: string) => {
    controllerRef.current?.enterPlanetSurface(starId, planetId);
  }, []);

  const handleExitPlanetView = useCallback(() => {
    controllerRef.current?.exitPlanetView(true);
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape' && engineRef.current?.planetViewMode !== 'none') {
        e.preventDefault();
        controllerRef.current?.exitPlanetView(true);
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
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
  }, [handleTogglePlay, handleJumpScale, handleSelectTool]);

  const trackedPlanetContext =
    telemetry.planetViewMode !== 'none'
      ? controllerRef.current?.getTrackedPlanetContext() ?? null
      : null;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#04060B]">
      {/* Dedicated Isolated 3D WebGL Viewport */}
      <div ref={canvasHostRef} className="fixed inset-0 z-0" />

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

      {/* Top Observatory Telemetry Header */}
      <TopTelemetryBar
        telemetry={telemetry}
        expansionEnabled={expansionEnabled}
        wavelengthBands={wavelengthBands}
        falseColorWavelength={graphicsConfig.falseColorWavelength}
        showDarkMatter={showDarkMatter}
        gravitationalLensing={graphicsConfig.gravitationalLensing}
        isMobileActive={telemetry.isMobileActive}
        onToggleMobileQuick={handleToggleMobileQuick}
        onOpenPresets={() => setModalMode('presets')}
        onOpenSaveModal={() => {
          setSaveError(null);
          setModalMode('saves');
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleHelp={() => setModalMode('help')}
      />

      {/* Planetary Close-Orbit & Surface Sky HUD */}
      {trackedPlanetContext && (
        <SurfaceSkyHud
          telemetry={telemetry}
          hostStar={trackedPlanetContext.star}
          planet={trackedPlanetContext.planet}
          isMobileActive={telemetry.isMobileActive}
          onSwitchToSurface={() =>
            handleEnterPlanetSurface(trackedPlanetContext.star.id, trackedPlanetContext.planet.id)
          }
          onSwitchToOrbit={() =>
            handleEnterPlanetOrbit(trackedPlanetContext.star.id, trackedPlanetContext.planet.id)
          }
          onExit={handleExitPlanetView}
          onToggleOrbitalAutoTour={handleToggleOrbitalAutoTour}
          onUpdateOrbitalIllumination={handleUpdateOrbitalIllumination}
          onToggleMagneticFieldLines={handleToggleMagneticFieldLines}
          onToggleMagnetotail={handleToggleMagnetotail}
          onToggleAurora={handleToggleAurora}
        />
      )}

      {/* Selected Star / Galaxy Inspector & Live Editor + Planet Editor */}
      <InspectorPanel
        inspected={telemetry.inspected}
        selectedPlanetId={telemetry.selectedPlanetId}
        activeTab={inspectorTab}
        isMobileActive={telemetry.isMobileActive}
        planetViewMode={telemetry.planetViewMode}
        trackedPlanetId={trackedPlanetContext?.planet.id ?? null}
        onChangeTab={setInspectorTab}
        onSelectPlanet={handleSelectPlanet}
        onAddPlanet={handleAddPlanet}
        onUpdatePlanet={handleUpdatePlanet}
        onRemovePlanet={handleRemovePlanet}
        onEnterPlanetOrbit={handleEnterPlanetOrbit}
        onEnterPlanetSurface={handleEnterPlanetSurface}
        onExitPlanetView={handleExitPlanetView}
        onUpdateStar={handleUpdateStar}
        onUpdateGalaxy={handleUpdateGalaxy}
        onTriggerStarFormation={handleTriggerStarFormation}
        onSelectStarFromGalaxy={handleSelectStarFromGalaxy}
        onAddCompanionStar={handleAddCompanionStar}
        onUpdateBinarySystem={handleUpdateBinarySystem}
        onSeparateBinaryStar={handleSeparateBinaryStar}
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

      {/* Collapsible Bottom Control Dock */}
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
        bloomEnabled={graphicsConfig.bloomEnabled}
        onToggleBloom={handleToggleBloom}
        gravitationalLensing={graphicsConfig.gravitationalLensing}
        onToggleLensing={handleToggleLensing}
        expansionEnabled={expansionEnabled}
        darkEnergyDensity={darkEnergyDensity}
        onToggleExpansion={handleToggleExpansion}
        onChangeDarkEnergy={handleChangeDarkEnergy}
      />

      {/* Multi-Wavelength & Graphics/Lensing/Mobile Settings Modal */}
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

      {/* Presets / Local Saves / Help Modal */}
      <SaveLoadModal
        mode={modalMode}
        saves={saves}
        isSaving={isSaving}
        saveError={saveError}
        onClose={() => setModalMode(null)}
        onSelectPreset={handleSelectPreset}
        onClearUniverse={handleClearUniverse}
        onSaveSlot={handleSaveSlot}
        onLoadSlot={handleLoadSlot}
        onDeleteSlot={handleDeleteSlot}
      />
    </main>
  );
}
