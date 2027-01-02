export type CosmicScale = 'stellar' | 'galaxy' | 'cosmic_web';

export type InteractionTool = 'orbit' | 'paint';

export type PickFilter = 'auto' | 'star' | 'galaxy';

export type WavelengthBand =
  | 'optical'
  | 'infrared'
  | 'ultraviolet'
  | 'xray'
  | 'radio'
  | 'gamma';

export type PenToolType =
  | 'single_star'
  | 'binary_star'
  | 'planetary_system'
  | 'black_hole'
  | 'open_cluster'
  | 'globular_cluster'
  | 'spiral_galaxy'
  | 'barred_galaxy'
  | 'elliptical_galaxy'
  | 'dwarf_galaxy'
  | 'ultracompact_dwarf'
  | 'galaxy_group';

export type BinaryArchetypeId =
  | 'custom'
  | 'main_sequence_pair'
  | 'giant_white_dwarf'
  | 'xray_binary'
  | 'brown_dwarf_pair'
  | 'eclipsing_close'
  | 'wide_binary';

export type BinarySeparationTier = 'close' | 'normal' | 'wide';

export interface BinaryConfig {
  archetype: BinaryArchetypeId;
  primaryClass: SpectralClass;
  primaryStage: EvolutionStage;
  companionClass: SpectralClass;
  companionStage: EvolutionStage;
  separationTier: BinarySeparationTier;
  separation: number;
  eccentricity: number;
}

export interface PenConfig {
  penType: PenToolType;
  thickness: number; // 0.3 ~ 2.5 radius multiplier
  density: number; // 0.3 ~ 2.5 star count multiplier
  dispersion: number; // 0.0 ~ 2.0 velocity scatter multiplier
  binaryConfig?: BinaryConfig;
}

export type SpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M' | 'BD' | 'NS' | 'BH';

export type EvolutionStage =
  | 'main_sequence'
  | 'red_giant'
  | 'supergiant'
  | 'supernova'
  | 'white_dwarf'
  | 'neutron_star'
  | 'black_hole';

export type StellarComponent = 'disk' | 'bulge' | 'halo' | 'globular' | 'elliptical';

export type GalaxyMorphology =
  | 'SA_grand'
  | 'SA_flocculent'
  | 'SB_barred'
  | 'S0_lenticular'
  | 'E_giant'
  | 'Irr_starburst'
  | 'dIrr_dwarf'
  | 'dSph_ultracompact';

export type PlanetType = 'rocky' | 'ocean' | 'desert' | 'gas_giant' | 'ice_giant';

export type PlanetRingPreset =
  | 'auto'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'jupiter'
  | 'chariklo';

export type PlanetViewMode = 'none' | 'planet_orbit' | 'planet_surface';

export type PlanetGasCategory =
  | 'primary'
  | 'greenhouse'
  | 'noble'
  | 'sulfur_halogen'
  | 'hydrocarbon'
  | 'hot_exotic';

export interface PlanetGasSpec {
  id: string;
  formula: string;
  nameKo: string;
  category: PlanetGasCategory;
  isPrimary?: boolean;
  molarMass: number;
  greenhouseWeight: number;
  scatterColor: [number, number, number];
  hazeColor: [number, number, number];
  hazeFactor: number;
  cloudFactor: number;
  descKo: string;
}

export interface PlanetAtmosphereTelemetry {
  totalPressureBar: number;
  surfaceTempK: number;
  equilibriumTempK: number;
  greenhouseDeltaK: number;
  iceCoverage: number;
  oceanCoverage: number;
  lavaIntensity: number;
  cloudDensity: number;
  hazeDensity: number;
  skyScatterRgb: [number, number, number];
  skyHorizonRgb: [number, number, number];
  phaseLabel: string;
  stellarLuminositySun: number;
  orbitalDistanceAu: number;
  stellarFluxEarth: number;
  insolationWm2: number;
  orbitalPeriodDays: number;
  bondAlbedo: number;
  waterBoilingTempK: number | null;
  isAboveTriplePoint: boolean;
  isSupercriticalWater: boolean;
  vegetationCoverage: number;
  moistureLevel: number;
  habitabilityScore: number;
  biomeLabel: string;
  axialTiltDeg: number;
  subsolarLatitudeDeg: number;
  seasonNorthKo: string;
  seasonSouthKo: string;
  seasonSummaryKo: string;
  seasonalTempDeltaK: number;
  seasonShiftNorth: number; // -1 (N winter / S summer) .. +1 (N summer / S winter)
}

export interface AuroraGasEmissionSummary {
  id: string;
  formula: string;
  nameKo: string;
  share: number;
  primaryHex: string;
  secondaryHex: string;
}

export interface PlanetMagnetosphereTelemetry {
  isAuto: boolean;
  strengthGauss: number;
  autoStrengthGauss: number;
  tiltDeg: number;
  autoTiltDeg: number;
  hasField: boolean;
  hasAtmosphere: boolean;
  windPressureIndex: number;
  standoffRp: number;
  visualStandoffRp: number;
  visualTailLengthRp: number;
  ovalLatDeg: number;
  auroraIntensity: number;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  dominantGases: AuroraGasEmissionSummary[];
  statusLabel: string;
}

export interface TidalDebrisStream {
  id: string;
  semiMajorAxis: number; // scene units for star streams, multiples of Rp for planet moon streams
  inclination: number; // radians
  baseAngle: number; // radians
  angularSpeed: number; // rad/u matching host coordinate system
  colorHex: string;
  spreadProgress: number; // 0 (tight chunk cluster) -> 1 (full 360 deg belt)
  ringDiffusion: number; // 0 (pure chunks) -> 1 (diffused dust ring)
  chunkCount: number; // 6..18 instanced shards
  seed: number;
  radiusScale: number; // relative shard size
}

export interface MoonOrbit {
  id: string;
  name?: string;
  moonType?: PlanetType;
  semiMajorAxis: number; // multiples of host planet radius (Rp)
  angle: number;
  angularSpeed: number; // rad/yr around host planet
  radius: number; // fraction of host planet radius (Rp)
  color: string;
  inclination: number; // radians
  atmosphereGases?: Record<string, number>;
  surfaceMinerals?: Record<string, number>;
  surfaceColorAuto?: boolean;
  axialSpinAngle?: number;
  axialRotationPeriodHours?: number;
  tidallyLocked?: boolean;
  rocheDisruption?: number; // 0..1 tidal disruption progress inside Roche limit
  ascendingNode?: number; // Ω longitude of ascending node (radians)
  nodalPrecessionRate?: number; // dΩ/dt nodal regression rate (rad/yr)
}

export interface EclipseSeekState {
  active: boolean;
  mode: 'solar' | 'lunar';
  starId: string;
  planetId: string;
  moonId: string;
  moonName: string;
  status: 'seeking' | 'approaching' | 'arrived';
  progress: number; // 0..1 visual seek progress
  phaseErrDeg: number; // angular error from syzygy (0°/180°)
  eclipticLatDeg: number; // moon's angular offset from star-planet ecliptic line
  simDaysElapsed: number;
}

export type SpacecraftScale = 'surface' | 'system' | 'interstellar' | 'intergalactic';

export interface PlanetOrbit {
  id: string;
  name?: string;
  planetType?: PlanetType;
  semiMajorAxis: number;
  angle: number;
  angularSpeed: number;
  radius: number;
  color: string;
  hasRing: boolean;
  ringPreset?: PlanetRingPreset;
  inclination: number;
  atmosphereGases?: Record<string, number>;
  surfaceMinerals?: Record<string, number>;
  surfaceColorAuto?: boolean;
  approachDistanceScale?: number;
  axialSpinAngle?: number;
  axialRotationPeriodHours?: number;
  axialTiltDeg?: number;
  tidallyLocked?: boolean;
  magneticFieldAuto?: boolean;
  magneticFieldStrengthGauss?: number;
  magneticTiltDeg?: number;
  moons?: MoonOrbit[];
  rocheDisruption?: number; // 0..1 tidal disruption progress inside host star Roche limit
  ringOpacityBoost?: number; // 0..1 extra ring density accumulated from disrupted moons
  debrisStreams?: TidalDebrisStream[]; // orbiting shard belts left behind by disrupted moons
}

export interface StarEntity {
  id: string;
  name: string;
  galaxyId: string | null;
  groupName: string | null;
  isGalaxyCore?: boolean;
  isNewlyFormed?: boolean;
  birthTime?: number;
  virtualKey?: string;
  isPersistentEdit?: boolean;
  stellarComponent?: StellarComponent;
  clusterIdx?: number;
  rgbCache?: [number, number, number];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mass: number;
  baseRadius: number;
  radius: number;
  temperature: number;
  spectralClass: SpectralClass;
  age: number;
  lifespan: number;
  stage: EvolutionStage;
  supernovaTimer: number;
  colorHex: string;
  planets: PlanetOrbit[];
  trail: number[];
  binaryPartnerId?: string | null;
  binaryRole?: 'primary' | 'secondary' | null;
  binarySeparation?: number;
  binaryOrbitAngle?: number;
  binaryOrbitSpeed?: number;
  binaryInclination?: number;
  binaryEccentricity?: number;
  debrisRingIntensity?: number; // 0..1 ring formed from tidally disrupted planets
  debrisRingRadius?: number; // scene units
  debrisRingColor?: string;
  debrisStreams?: TidalDebrisStream[]; // orbiting shard belts left behind by disrupted planets
}

export type GalaxyMergerStage = 'none' | 'encounter' | 'inspiraling' | 'coalescing';

export interface GalaxyEntity {
  id: string;
  name: string;
  galaxyType: 'spiral' | 'elliptical' | 'dwarf';
  morphology?: GalaxyMorphology;
  seed?: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mass: number;
  darkMatterMass: number;
  haloRadius: number;
  haloConcentration: number;
  gasReserve: number;
  starFormationRate: number;
  radius: number;
  spinAxis: [number, number, number];
  colorTint: string;
  starCount: number;
  visualStarCount?: number;
  mergedCount: number;
  spiralArms?: number;
  pitchAngle?: number;
  barStrength?: number;
  bulgeFraction?: number;
  spurStrength?: number;
  mergerPartnerId?: string | null;
  mergerStage?: GalaxyMergerStage;
  mergerProgress?: number;
  tidalHeat?: number;
  pericenterCount?: number;
  prevSep?: number;
  prevSepSlope?: number;
  formationAgeGyr?: number; // 0.2 (young starburst) ~ 13.5 (ancient quenched red sequence)
}

export interface CosmologyConfig {
  expansionEnabled: boolean;
  darkEnergyDensity: number; // Omega_Lambda: 0.0 ~ 2.4
  hubbleRate: number;
  scaleFactor: number;
  redshift: number;
}

export type MobileModeSetting = 'auto' | 'on' | 'off';

export type GraphicsQualityPreset = 'performance' | 'balanced' | 'cinematic';

export interface GraphicsConfig {
  mobileMode: MobileModeSetting;
  qualityPreset: GraphicsQualityPreset;
  gravitationalLensing: boolean;
  lensingStrength: number; // 0.3 ~ 2.5
  bloomEnabled: boolean;
  bloomStrength: number; // 0.1 ~ 2.0
  dustLanesEnabled: boolean;
  diffractionSpikes: boolean;
  nebulaBackdrop: boolean;
  chromaticAberration: boolean;
  falseColorWavelength: boolean;
  showFilaments: boolean;
  exposure: number; // 0.35 ~ 2.40 global tone mapping exposure
  dynamicResolution?: boolean; // auto-scale internal render DPR on camera drag or frame drop
}

export interface TimelineState {
  currentTime: number;
  maxTime: number;
  isPlaying: boolean;
  direction: 1 | -1;
  speed: number;
}

export type UniversePresetId =
  | 'spiral_dwarf_merger'
  | 'stellar_nursery'
  | 'cosmic_web_filaments'
  | 'virgo_supercluster';

export interface ConstellationEdge {
  aId: string;
  bId: string;
  constellationId: string;
  nameKo: string;
}

export interface InspectedStarSummary {
  id: string;
  name: string;
  spectralClass: SpectralClass;
  stage: EvolutionStage;
  mass: number;
  temperature: number;
}

export interface InspectedObject {
  kind: 'star' | 'galaxy';
  id: string;
  name: string;
  groupName: string | null;
  subtitle: string;
  position: [number, number, number];
  velocity: [number, number, number];
  mass: number;
  temperature?: number;
  spectralClass?: SpectralClass;
  stage?: EvolutionStage;
  age?: number;
  lifespan?: number;
  planets?: PlanetOrbit[];
  binaryPartnerId?: string | null;
  binaryPartnerName?: string | null;
  binaryPartnerClass?: SpectralClass | null;
  binaryPartnerStage?: EvolutionStage | null;
  binaryRole?: 'primary' | 'secondary' | null;
  binarySeparation?: number;
  binaryEccentricity?: number;
  binaryInclination?: number;
  debrisRingIntensity?: number;
  debrisRingRadius?: number;
  debrisRingColor?: string;
  debrisStreams?: TidalDebrisStream[];
  galaxyType?: GalaxyEntity['galaxyType'];
  morphology?: GalaxyMorphology;
  spiralArms?: number;
  barStrength?: number;
  radius?: number;
  starCount?: number;
  visualStarCount?: number;
  seed?: number;
  mergedCount?: number;
  darkMatterMass?: number;
  haloRadius?: number;
  gasReserve?: number;
  starFormationRate?: number;
  formationAgeGyr?: number;
  memberStars?: InspectedStarSummary[];
}

export interface StarUpdatePatch {
  name?: string;
  mass?: number;
  temperature?: number;
  spectralClass?: SpectralClass;
  stage?: EvolutionStage;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

export interface GalaxyUpdatePatch {
  name?: string;
  syncStarNames?: boolean;
  massScale?: number;
  darkMatterMass?: number;
  darkMatterScale?: number;
  gasReserve?: number;
  formationAgeGyr?: number;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
}

export type AuthorityMode = 'gpu-lead' | 'balanced' | 'audit-focus';

export interface ImfCounts {
  O: number;
  B: number;
  A: number;
  F: number;
  G: number;
  K: number;
  M: number;
  BD: number;
}

export interface CrossValidationReport {
  mode: AuthorityMode;
  totalSlots: number;
  auditedSlots: number;
  progressPct: number;
  nanFixed: number;
  posFixed: number;
  imfFixed: number;
  planetChecked: number;
  planetsDetected: number;
  imfCounts: ImfCounts;
  imfGlobalOk: boolean;
  bToORatio: number;
  largeGalaxiesChecked: number;
  largeGalaxiesOk: number;
  smallOrOldExceptions: number;
  lastSweepMs: number;
  lastCompletedAt: number;
  freeWorldStarCount: number;
}

export interface TelemetrySnapshot {
  scale: CosmicScale;
  cameraDistance: number;
  distanceLabel: string;
  cosmicAgeGyr: number;
  scaleFactor: number;
  redshift: number;
  starCount: number;
  visualStarCount: number;
  renderedGpuStarCount?: number;
  activeNBodyCount: number;
  galaxyCount: number;
  selectedPlanetId: string | null;
  planetViewMode: PlanetViewMode;
  planetTimeSpeedSecPerSec: number;
  surfaceAltitudeKm: number;
  surfaceAzimuthDeg: number;
  surfaceElevationDeg: number;
  surfaceFovDeg: number;
  showSurfaceGround: boolean;
  eclipseSeek: EclipseSeekState | null;
  spacecraftActive: boolean;
  spacecraftView: 'cockpit' | 'chase';
  spacecraftScale: SpacecraftScale;
  spacecraftSpeedLabel: string;
  spacecraftAltLabel: string;
  spacecraftThrottle: number;
  spacecraftCanLand: boolean;
  orbitalAutoTour: boolean;
  orbitalIlluminationAuto: boolean;
  orbitalIlluminationAzimuthDeg: number;
  orbitalIlluminationElevationDeg: number;
  showMagneticFieldLines: boolean;
  showMagnetotail: boolean;
  showAurora: boolean;
  isMobileActive: boolean;
  timeline: TimelineState;
  inspected: InspectedObject | null;
  universeSeed: number;
  activePresetId: UniversePresetId;
  showConstellations: boolean;
  crossValidation?: CrossValidationReport;
}

export interface SavedUniverseSlot {
  id: string;
  name: string;
  savedAt: number;
  presetHint: string;
  starCount: number;
  galaxyCount: number;
  payload: SerializedUniverseState | CompactSerializedUniverseState;
}

export interface SerializedStarSystemPayload {
  version: 1;
  stars: StarEntity[];
}

export interface SavedStarSystemSlot {
  id: string;
  name: string;
  savedAt: number;
  primaryName: string;
  spectralClass: SpectralClass;
  stage: EvolutionStage;
  isBinary: boolean;
  companionName?: string;
  companionClass?: SpectralClass;
  planetCount: number;
  moonCount: number;
  payload: SerializedStarSystemPayload;
}

export interface SerializedUniverseState {
  version: number;
  simTime: number;
  cosmology: CosmologyConfig;
  galaxies: GalaxyEntity[];
  stars: StarEntity[];
  cameraTarget: [number, number, number];
  cameraDistance: number;
  universeSeed?: number;
  activePresetId?: UniversePresetId;
  showConstellations?: boolean;
  constellationEdges?: ConstellationEdge[];
}

export interface VirtualStarOverrideEntry {
  name?: string;
  mass?: number;
  temperature?: number;
  spectralClass?: SpectralClass;
  colorHex?: string;
  freeWorldPos?: [number, number, number];
  orbitOverride?: [number, number, number, number]; // [rLocal, baseAngle, yLocal, omegaScale]
  planets?: PlanetOrbit[];
}

export interface CompactSerializedUniverseState {
  version: 4 | 5 | 6;
  simTime: number;
  cosmology: CosmologyConfig;
  galaxies: GalaxyEntity[];
  // Compact star tuple: [id, name, galaxyId, groupName, flagsBit, x, y, z, vx, vy, vz, mass, baseRadius, radius, temp, spectralIdx, age, lifespan, stageIdx, colorHex, planets, binaryPartnerId?, binaryRole?, binarySeparation?, binaryEccentricity?, binaryInclination?, stellarComponent?]
  compactStars: Array<
    [
      string,
      string,
      string | null,
      string | null,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      string,
      PlanetOrbit[],
      (string | null)?,
      ('primary' | 'secondary' | null)?,
      number?,
      number?,
      number?,
      StellarComponent?
    ]
  >;
  cameraTarget: [number, number, number];
  cameraDistance: number;
  deletedVirtualKeys?: string[];
  galSpinPhases?: number[];
  starOverrides?: Record<string, VirtualStarOverrideEntry>;
  universeSeed?: number;
  activePresetId?: UniversePresetId;
  showConstellations?: boolean;
  constellationEdges?: ConstellationEdge[];
}
