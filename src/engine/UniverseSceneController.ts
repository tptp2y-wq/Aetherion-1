import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { UniverseEngine } from '../simulation/UniverseEngine';
import {
  buildSpacecraftRig,
  createAllSkyFisheyeMaterial,
  createSurfaceFrameMaskMaterial,
  SpacecraftRig,
} from './spacecraftRig';
import {
  computeWavelengthMask,
  DEFAULT_APPROACH_DISTANCE_SCALE,
  DEFAULT_GRAPHICS_CONFIG,
  detectMobileViewport,
  getDefaultGalaxyFormationAgeGyr,
  getQualityDprCap,
  hexToRgbUnit,
  MAX_CAMERA_DISTANCE,
  MAX_GALAXY_TEXTURES,
  MAX_GPU_GALAXY_STARS,
  MAX_MOBILE_GPU_STARS,
  MAX_TOTAL_STARS,
  MIN_CAMERA_DISTANCE,
  pickRandomSpectralClass,
  PLANET_VISIBILITY_MAX_DIST,
  sampleTemperatureInClass,
  SCALE_CAMERA_TARGETS,
  SCENE_UNITS_PER_AU,
  temperatureToRgbBytes,
} from '../simulation/universeConstants';
import {
  computeStellarLuminositySun,
  solvePlanetAtmosphere,
} from '../simulation/planetAtmosphere';
import { solvePlanetMagnetosphere } from '../simulation/planetMagnetosphere';
import {
  buildMoonAsVirtualPlanet,
  computeHostStarApparentRadiusRad,
  computeLunarEclipseFactor,
  computeLunarEclipseTotality,
  computeMoonLocalPosRp,
  computeSolarEclipseFactor,
  computeSolarEclipseObserverRp,
  resolveMoonBaseColorHex,
} from '../simulation/planetMoons';
import {
  computeSpiralLogCoord,
  createGpuStarSampleScratch,
  encodeGalaxyMorphCode,
  fillVirtualStarGpuScratch,
  getMajorGalaxyClusters,
  getMorphologyDefaults,
  GpuStarSampleScratch,
  hashString32,
  isMajorGalaxy,
  LIN_SHU_OMEGA_PATTERN,
  MajorGalaxyClusterDef,
  pickGalaxyVirtualStarByScreen,
  resolveGalaxyMorphology,
} from '../simulation/virtualStarCatalog';
import type {
  WorkerAuditRequest,
  WorkerAuditResponse,
  WorkerAuditSlice,
  WorkerBuildRequest,
  WorkerBuildResponse,
  WorkerGalaxyJob,
} from './gpuStarPoolWorker';
import {
  AuthorityMode,
  CosmicScale,
  CrossValidationReport,
  GalaxyEntity,
  GraphicsConfig,
  ImfCounts,
  InteractionTool,
  MoonOrbit,
  PenConfig,
  PickFilter,
  PlanetOrbit,
  PlanetViewMode,
  StarEntity,
  TelemetrySnapshot,
  VirtualStarOverrideEntry,
  WavelengthBand,
} from '../types/universe';
import {
  createAccretionDiskMaterial,
  createChromaticVignettePassShader,
  createCosmicParticleMaterial,
  createGlowSpriteTexture,
  createGpuGalaxyStarsMaterial,
  createGravitationalLensingPassShader,
  createLensingRingMaterial,
  createMagnetosphereLineMaterial,
  createNebulaBackdropMaterial,
  createNebulaBakeMaterial,
  createPlanetAtmosphereDomeMaterial,
  createPlanetAuroraMaterial,
  createPlanetBeaconMaterial,
  createPlanetCloudMaterial,
  createPlanetRingMaterial,
  createPlanetTerrainMaterial,
  createPolarRingGeometry,
  createSharedGravLensUniformArray,
  createSolarCoronaShaderMaterial,
  createSpiralDustMaterial,
  createStarSurfaceMaterial,
  createSupernovaShellMaterial,
  getPlanetAlbedoTexture,
  getPlanetRingTexture,
  MAX_POST_LENSES,
  MAX_VERTEX_LENSES,
} from './universeShaders';
import { resolvePlanetBaseColorHex } from '../simulation/planetMinerals';
import { getPlanetRingSpec } from '../simulation/planetRings';
import { getDefaultAxialTiltDeg } from '../simulation/universeConstants';

interface StarDetailBundle {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMaterial: THREE.ShaderMaterial | THREE.MeshBasicMaterial;
  coronaSprite: THREE.Sprite;
  coronaMaterial: THREE.SpriteMaterial;
  trailLine: THREE.Line;
  planetsGroup: THREE.Group;
  planetMeshes: THREE.Mesh[];
  planetIds: string[];
  planetOrbitLoops: THREE.LineLoop[];
  planetMoonMeshes: THREE.Mesh[][];
  planetMoonOrbitLoops: THREE.LineLoop[][];
  accretionMesh?: THREE.Mesh;
  accretionMaterial?: THREE.ShaderMaterial;
  lensingMesh?: THREE.Mesh;
  lensingMaterial?: THREE.ShaderMaterial;
  supernovaMesh?: THREE.Mesh;
  supernovaMaterial?: THREE.ShaderMaterial;
  binaryOrbitLoop?: THREE.LineLoop;
  starDebrisRing?: THREE.Mesh;
  starDebrisRingMat?: THREE.MeshBasicMaterial;
  starChunksMesh?: THREE.InstancedMesh;
  starChunksMat?: THREE.MeshStandardMaterial;
  stage: StarEntity['stage'];
}

interface HeroMoonRig {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  terrainMat: THREE.ShaderMaterial;
  cloudMesh: THREE.Mesh;
  cloudMat: THREE.ShaderMaterial;
  atmoLimbMesh: THREE.Mesh;
  atmoLimbMat: THREE.ShaderMaterial;
  orbitGeo: THREE.BufferGeometry;
  orbitMat: THREE.LineBasicMaterial;
  orbitLoop: THREE.LineLoop;
  lastAxis: number;
  lastInc: number;
  lastOmega: number;
}

const MAX_HERO_MOONS = 10;
const _moonPosScratch: [number, number, number] = [0, 0, 0];

const GAL_TEX_SIZE = 64; // 64 * 64 = 4096 galaxies
const MAX_DUST_CLOUDS = 22000;
const MAX_HALO_GALAXIES = 3600;
const MAX_PLANET_BEACONS = 1024;
const RING_SEGMENTS = 16;
const RINGS_PER_GALAXY = 4;

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _basisU = new THREE.Vector3();
const _basisV = new THREE.Vector3();
const _basisN = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _mouseNdc = new THREE.Vector2();
const _paintPlane = new THREE.Plane();
const _planeNormal = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _frustum = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();
const _mat4Inv = new THREE.Matrix4();
const _surfNormal = new THREE.Vector3();
const _surfEast = new THREE.Vector3();
const _surfNorth = new THREE.Vector3();
const _surfLook = new THREE.Vector3();
const _planetPos = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

const PLANET_TYPE_CODE: Record<NonNullable<PlanetOrbit['planetType']>, number> = {
  rocky: 0,
  ocean: 1,
  gas_giant: 2,
  ice_giant: 3,
  desert: 4,
};

function gcdInt(a: number, b: number): number {
  let x = Math.abs(a | 0);
  let y = Math.abs(b | 0);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function modInverse(a: number, m: number): number {
  if (m <= 1) return 1;
  let t = 0;
  let newT = 1;
  let r = m;
  let newR = ((a % m) + m) % m;
  while (newR !== 0) {
    const q = Math.floor(r / newR);
    const tmpT = t - q * newT;
    t = newT;
    newT = tmpT;
    const tmpR = r - q * newR;
    r = newR;
    newR = tmpR;
  }
  return t < 0 ? t + m : t;
}

function mulMod(a: number, b: number, m: number): number {
  if (m <= 1) return 0;
  const prod = a * b;
  if (prod < 9007199254740991) return prod % m;
  return Number((BigInt(a) * BigInt(b)) % BigInt(m));
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class UniverseSceneController {
  private container: HTMLElement;
  private engine: UniverseEngine;
  private onTelemetry: (snapshot: TelemetrySnapshot) => void;
  private onContextLost?: () => void;
  private onPlanetPicked?: (starId: string, planetId: string) => void;
  private onBeforeFrame: ((deltaSec: number) => void) | null = null;
  private onFrameRendered: ((deltaSec: number) => void) | null = null;
  private adDirectorActive = false;
  private externalRenderPaused = false;
  private adViewportOverride: { width: number; height: number } | null = null;

  private isSoftwareGl: boolean;
  private isMobileActive = false;
  private graphicsConfig: GraphicsConfig = { ...DEFAULT_GRAPHICS_CONFIG };

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private composer: EffectComposer | null = null;
  private lensingPass: ShaderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private chromaticPass: ShaderPass | null = null;

  private backgroundGroup = new THREE.Group();
  private starDetailGroup = new THREE.Group();
  private mobileLensGroup = new THREE.Group();

  private glowTexture!: THREE.CanvasTexture;
  private starGeometry!: THREE.SphereGeometry;
  private planetGeometry!: THREE.SphereGeometry;
  private ringGeometry!: THREE.RingGeometry;
  private accretionGeometry!: THREE.RingGeometry;
  private lensingGeometry!: THREE.PlaneGeometry;
  private supernovaGeometry!: THREE.SphereGeometry;

  // Deep Background & Nebula Dome
  private bgStarsMat!: THREE.ShaderMaterial;
  private nebulaMesh!: THREE.Mesh;
  private nebulaMat!: THREE.ShaderMaterial;
  private nebulaBakeTarget: THREE.WebGLRenderTarget | null = null;
  private dynamicResScale = 1.0;
  private emaFrameMs = 16.6;
  private lastDynamicResAdjustMs = 0;
  private appliedDpr = 1.0;
  private lastViewportW = 1;
  private lastViewportH = 1;

  // Unified CPU Star Cloud
  private allStarsPoints!: THREE.Points;
  private allStarsGeo!: THREE.BufferGeometry;
  private allStarsMat!: THREE.ShaderMaterial;

  // Desktop GPU Hybrid Procedural Starfield + DataTextures
  private galTexAData = new Float32Array(MAX_GALAXY_TEXTURES * 4);
  private galTexBData = new Float32Array(MAX_GALAXY_TEXTURES * 4);
  private galTexCData = new Float32Array(MAX_GALAXY_TEXTURES * 4);
  private galTexDData = new Float32Array(MAX_GALAXY_TEXTURES * 4);
  private galTexA!: THREE.DataTexture;
  private galTexB!: THREE.DataTexture;
  private galTexC!: THREE.DataTexture;
  private galTexD!: THREE.DataTexture;
  private gpuGalaxyGeo!: THREE.BufferGeometry;
  private gpuGalaxyMat!: THREE.ShaderMaterial;
  private gpuGalaxyPoints!: THREE.Points;
  private gpuMaxPoolSize = 0;
  private gpuLastAllocTarget = new THREE.Vector3(99999, 99999, 99999);
  private gpuLastAllocCamDir = new THREE.Vector3(0, 0, -1);
  private gpuLastAllocCamDist = 100;
  private gpuLastAllocSignature = '';
  private gpuLastZoomBucket = -999;
  private gpuLastStreamStartMs = 0;
  private gpuLastFrustumReallocMs = 0;
  private gpuActiveStarDrawCount = 0;
  private gpuStreamCursor = 0;
  private gpuStreamDustCursor = 0;
  private gpuStreamJobs: Array<{
    gIdx: number;
    rIdx: number;
    galSeed: number;
    isMajor: boolean;
    clusters: MajorGalaxyClusterDef[];
    desiredTotal: number;
    allocCount: number;
    stride: number;
    invStride: number;
    dustAlloc: number;
  }> = [];
  private gpuStreamJobIndex = 0;
  private gpuStreamJobLocalCursor = 0;
  private gpuStreamDone = true;
  private gpuHeroGalIdx = -1;
  private gpuWorkers: Worker[] = [];
  private gpuWorkersDisabled = false;
  private gpuWorkerBuildGen = 0;
  private gpuWorkerPending = 0;
  private gpuWorkerResults: WorkerBuildResponse['jobResults'] = [];
  private gpuPendingJobs: WorkerGalaxyJob[] = [];
  private gpuPendingAllocMap: Map<
    number,
    { start: number; count: number; stride: number; invStride: number; desiredTotal: number }
  > | null = null;
  private gpuPendingGalIdToIdx: Map<string, number> | null = null;
  private gpuPendingPlannedStars = 0;
  private gpuPendingPlannedDust = 0;
  private gpuPendingMobileMode = false;
  private gpuPendingMobile3dFade: Map<number, number> | null = null;
  private gpuPendingZoomBucket = -999;
  private gpuPendingSignature = '';
  private gpuPendingHeroGalIdx = -1;
  private gpuPoolGalIndices!: Int32Array;
  private gpuPoolSlotIndices!: Int32Array;
  private gpuGalAllocMap = new Map<
    number,
    { start: number; count: number; stride: number; invStride: number; desiredTotal: number }
  >();
  private galIdToIdx = new Map<string, number>();
  private hiddenSlotsByGalIdx = new Map<number, Set<number>>();
  private gpuSampleScratch: GpuStarSampleScratch = createGpuStarSampleScratch();
  private currentlyMaskedGpuVertices: number[] = [];
  private mobile3dGalFade = new Map<number, number>();
  private gravLensPosArr = createSharedGravLensUniformArray();
  private gravLensParamArr = createSharedGravLensUniformArray();
  private gravLens3dScratch: Array<{
    vx: number;
    vy: number;
    vz: number;
    dl: number;
    thetaE: number;
    thetaCore: number;
    radius: number;
    score: number;
  }> = [];
  private detailActiveIdsScratch = new Set<string>();
  private detailCandidatesScratch: Array<{ s: StarEntity; dSq: number }> = [];

  // Desktop GPU Spiral Dust Lanes & HII Regions
  private spiralDustGeo!: THREE.BufferGeometry;
  private spiralDustMat!: THREE.ShaderMaterial;
  private spiralDustPoints!: THREE.Points;

  // Dynamic Authority Router (gpu-lead / balanced / audit-focus) & 100% CPU Cross-Validation state
  private authorityMode: AuthorityMode = 'gpu-lead';
  private auditSweepId = 0;
  private auditPending = 0;
  private auditStartMs = 0;
  private auditAccumAudited = 0;
  private auditAccumNan = 0;
  private auditAccumPos = 0;
  private auditAccumImf = 0;
  private auditAccumPlanetChecked = 0;
  private auditAccumPlanetsDetected = 0;
  private auditAccumFreeWorld = 0;
  private auditAccumCounts: ImfCounts = { O: 0, B: 0, A: 0, F: 0, G: 0, K: 0, M: 0, BD: 0 };
  private auditAccumLargeTotal = 0;
  private auditAccumLargeOk = 0;
  private auditAccumExceptions = 0;
  private auditLastJobs: WorkerGalaxyJob[] = [];
  private auditTimerHandle: number | null = null;
  private auditDispatchQueue: Array<{
    workerIdx: number;
    sweepId: number;
    job: WorkerGalaxyJob;
  }> = [];
  private auditDispatchSweepId = 0;

  // Lossless stutter-elimination state (zero change to visual quality, star count, or dynamic resolution)
  private lastCameraActivityMs = 0;
  private lastObservedCamDir = new THREE.Vector3(0, 0, -1);
  private lastObservedCamDist = -1;
  private lastGalTexSimTime = -1;
  private lastGalTexCount = -1;
  private lastGalTexFirstRef: GalaxyEntity | null = null;
  private lastGalTexLastRef: GalaxyEntity | null = null;
  private galTexStaticDirty = true;
  private lastGalTexFirstSpinPhase = -1;
  private gpuCommitReady = false;

  // Lightweight Gravitational Lensing Einstein Ring Pool for Mobile Mode (NO 2D galaxy impostor sprites!)
  private mobileLensSprites: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial }> = [];

  // Cosmic Web Voronoi filament guides connecting galaxies
  private filamentLines!: THREE.LineSegments;
  private filamentGeo!: THREE.BufferGeometry;
  private filamentMat!: THREE.LineBasicMaterial;

  // NFW Dark Matter Halo Wireframe Rings
  private darkMatterLines!: THREE.LineSegments;
  private darkMatterGeo!: THREE.BufferGeometry;
  private darkMatterMat!: THREE.LineBasicMaterial;

  // Real-universe preset-exclusive 3D constellation lines
  private constellationLines!: THREE.LineSegments;
  private constellationGeo!: THREE.BufferGeometry;
  private constellationMat!: THREE.LineBasicMaterial;

  private detailBundles = new Map<string, StarDetailBundle>();
  private planetPickScratch: THREE.Mesh[] = [];

  private brushReticle!: THREE.Group;
  private selectionRing!: THREE.Mesh;
  private planetSelectionRing!: THREE.Mesh;

  // Distant Planet Beacon Dots (bright reflected starlight dots when zoomed out)
  private planetBeaconPoints!: THREE.Points;
  private planetBeaconGeo!: THREE.BufferGeometry;
  private planetBeaconMat!: THREE.ShaderMaterial;

  // Origin-centered Foreground Hero Planet Pass (eliminates float32 jitter & extreme depth ratio)
  private heroScene = new THREE.Scene();
  private heroCamera!: THREE.PerspectiveCamera;
  private heroSunLight!: THREE.DirectionalLight;
  private heroPlanetGroup = new THREE.Group();
  private heroPlanetTiltPivot = new THREE.Group();
  private heroHostStarGroup = new THREE.Group();
  private heroHostStarMesh!: THREE.Mesh;
  private heroHostStarMat!: THREE.ShaderMaterial;
  private heroHostStarCorona!: THREE.Sprite;
  private heroHostStarCoronaMat!: THREE.SpriteMaterial;
  private heroCompanionStarGroup = new THREE.Group();
  private heroCompanionStarMesh!: THREE.Mesh;
  private heroCompanionStarMat!: THREE.ShaderMaterial;
  private heroCompanionStarCorona!: THREE.Sprite;
  private heroCompanionStarCoronaMat!: THREE.SpriteMaterial;
  private heroSolarCoronaGeo!: THREE.PlaneGeometry;
  private heroSolarCoronaMat!: THREE.ShaderMaterial;
  private heroSolarCoronaMesh!: THREE.Mesh;
  private heroSphereGeo!: THREE.SphereGeometry;
  private heroCloudGeo!: THREE.SphereGeometry;
  private heroRingGeo!: THREE.RingGeometry;
  private heroRingPresetKey = 'saturn';
  private heroTerrainMat!: THREE.ShaderMaterial;
  private heroTerrainMesh!: THREE.Mesh;
  private heroCloudMat!: THREE.ShaderMaterial;
  private heroCloudMesh!: THREE.Mesh;
  private heroAtmoLimbMat!: THREE.ShaderMaterial;
  private heroAtmoLimbMesh!: THREE.Mesh;
  private heroSkyDomeMat!: THREE.ShaderMaterial;
  private heroSkyDomeMesh!: THREE.Mesh;
  private heroRingMat!: THREE.ShaderMaterial;
  private heroRingMesh!: THREE.Mesh;
  private heroHostPlanetGroup = new THREE.Group();
  private heroHostPlanetTiltPivot = new THREE.Group();
  private heroHostPlanetTerrainMat!: THREE.ShaderMaterial;
  private heroHostPlanetTerrainMesh!: THREE.Mesh;
  private heroHostPlanetCloudMat!: THREE.ShaderMaterial;
  private heroHostPlanetCloudMesh!: THREE.Mesh;
  private heroHostPlanetAtmoLimbMat!: THREE.ShaderMaterial;
  private heroHostPlanetAtmoLimbMesh!: THREE.Mesh;
  private heroHostPlanetRingGeo!: THREE.RingGeometry;
  private heroHostPlanetRingMat!: THREE.ShaderMaterial;
  private heroHostPlanetRingMesh!: THREE.Mesh;
  private heroHostPlanetRingPresetKey = 'saturn';
  private heroMoonSphereGeo!: THREE.SphereGeometry;
  private heroMoonCloudGeo!: THREE.SphereGeometry;
  private heroMoonRigs: HeroMoonRig[] = [];
  private heroDebrisGeo!: THREE.BufferGeometry;
  private heroDebrisMat!: THREE.PointsMaterial;
  private heroDebrisPoints!: THREE.Points;
  private heroDebrisPos!: Float32Array;
  private heroDebrisCol!: Float32Array;
  private heroHostStarDebrisGeo!: THREE.RingGeometry;
  private heroHostStarDebrisMat!: THREE.MeshBasicMaterial;
  private heroHostStarDebrisMesh!: THREE.Mesh;
  private chunkGeo!: THREE.BufferGeometry;
  private heroChunkMat!: THREE.MeshStandardMaterial;
  private heroChunksMesh!: THREE.InstancedMesh;
  private chunkDummy = new THREE.Object3D();
  private chunkColor = new THREE.Color();
  private chunkMolten = new THREE.Color(0xff7226);
  private chunkAxisX = new THREE.Vector3(1, 0, 0);
  private chunkHostDir = new THREE.Vector3();

  // Planetary Magnetosphere & Polar Aurora (planet_orbit ONLY)
  private heroMagRoot = new THREE.Group();
  private heroAuroraGroup = new THREE.Group();
  private heroAuroraNorthGeo!: THREE.BufferGeometry;
  private heroAuroraSouthGeo!: THREE.BufferGeometry;
  private heroAuroraNorthMat!: THREE.ShaderMaterial;
  private heroAuroraSouthMat!: THREE.ShaderMaterial;
  private heroAuroraNorthMesh!: THREE.Mesh;
  private heroAuroraSouthMesh!: THREE.Mesh;
  private heroFieldLinesGeo!: THREE.BufferGeometry;
  private heroFieldLinesMat!: THREE.ShaderMaterial;
  private heroFieldLines!: THREE.LineSegments;
  private heroMagnetotailGeo!: THREE.BufferGeometry;
  private heroMagnetotailMat!: THREE.ShaderMaterial;
  private heroMagnetotailLines!: THREE.LineSegments;
  private magLastAuroraLat = -999;
  private magLastStandoff = -999;
  private magLastTail = -999;
  private magLastSunX = 999;
  private magLastSunY = 999;
  private magLastSunZ = 999;
  private magLastDipoleX = 999;
  private magLastDipoleY = 999;
  private magLastDipoleZ = 999;
  private magQuatScratch = new THREE.Quaternion();
  private magDipoleVec = new THREE.Vector3(0, 1, 0);
  private magFieldVertCount = 0;
  private magTailVertCount = 0;
  private magFieldPosBuf!: Float32Array;
  private magFieldColBuf!: Float32Array;
  private magFieldFlowBuf!: Float32Array;
  private magFieldAlphaBuf!: Float32Array;
  private magTailPosBuf!: Float32Array;
  private magTailColBuf!: Float32Array;
  private magTailFlowBuf!: Float32Array;
  private magTailAlphaBuf!: Float32Array;

  private trackedPlanetStarId: string | null = null;
  private trackedPlanetId: string | null = null;
  private trackedMoonId: string | null = null;
  private lastTrackedPlanetPos = new THREE.Vector3();
  private hasLastTrackedPlanetPos = false;
  private surfaceLocalNormal = new THREE.Vector3(0.45, 0.36, 0.82).normalize();
  private surfaceAzimuthRad = 0;
  private surfaceElevationRad = THREE.MathUtils.degToRad(42);
  private surfaceDragActive = false;
  private surfaceDragLast = { x: 0, y: 0 };
  private surfaceFov = 56;
  private isOrbitDragging = false;
  private lastTouchPinchDist: number | null = null;

  // Unified 28°..360° surface HDR pipeline (direct linear RT <=94.5°, camera-space 3x2 atlas >94.5° -> reproject -> bloom -> frame mask -> ACESFilmic OutputPass)
  private fisheyeAtlasRT: THREE.WebGLRenderTarget | null = null;
  private surfaceSceneRT: THREE.WebGLRenderTarget | null = null;
  private surfaceComposer: EffectComposer | null = null;
  private surfaceReprojectPass: ShaderPass | null = null;
  private surfaceBloomPass: UnrealBloomPass | null = null;
  private surfaceFramePass: ShaderPass | null = null;
  private surfaceFrameMat: THREE.ShaderMaterial | null = null;
  private fisheyeFaceRes = 960;
  private fisheyeFaceQuats: THREE.Quaternion[] = [];
  private fisheyeBgFaceCam: THREE.PerspectiveCamera | null = null;
  private fisheyeHeroFaceCam: THREE.PerspectiveCamera | null = null;
  private fisheyeMat: THREE.ShaderMaterial | null = null;
  private fisheyePrevViewport = new THREE.Vector4();
  private fisheyePrevScissor = new THREE.Vector4();
  private fisheyeSavedCoronaQuat = new THREE.Quaternion();
  private surfaceSafeTopPx = 92;
  private surfaceSafeBottomPx = 148;
  private surfaceInvCamQuat = new THREE.Quaternion();
  private surfaceLocalObsUp = new THREE.Vector3(0, 1, 0);
  private surfaceLocalFwdH = new THREE.Vector3(0, 0, -1);
  private surfaceLocalRightH = new THREE.Vector3(1, 0, 0);

  // Multi-scale 3D Spacecraft Flight Rig (surface <-> system <-> interstellar <-> intergalactic)
  private spacecraftRig: SpacecraftRig | null = null;
  private spacecraftPos = new THREE.Vector3();
  private spacecraftVel = new THREE.Vector3();
  private spacecraftYaw = 0;
  private spacecraftPitch = 0;
  private spacecraftRoll = 0;
  private spacecraftThrottle = 0;
  private spacecraftKeys = new Set<string>();
  private spacecraftVirtualInput = { forward: 0, strafe: 0, vertical: 0, boost: false };
  private spacecraftAutopilotTarget: THREE.Vector3 | null = null;
  private spacecraftAutopilotStopDist = 0.01;
  private spacecraftSavedPrevMode: 'none' | 'planet_orbit' | 'planet_surface' = 'none';
  private spacecraftNearestPlanet: { star: StarEntity; planet: PlanetOrbit; dist: number } | null = null;
  private spacecraftDragActive = false;
  private spacecraftDragLast = { x: 0, y: 0 };
  private spacecraftLookQuat = new THREE.Quaternion();
  private spacecraftEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Tool, Pick Filter, Visualization & Pen Configuration
  public activeTool: InteractionTool = 'orbit';
  public pickFilter: PickFilter = 'auto';
  public showDarkMatter = false;
  public wavelengthBands: WavelengthBand[] = ['optical'];
  public wavelengthMask = 1;
  public penConfig: PenConfig = {
    penType: 'open_cluster',
    thickness: 1.0,
    density: 1.0,
    dispersion: 0.6,
  };

  private flyDistanceTarget: number | null = null;
  private flyTargetPos: THREE.Vector3 | null = null;
  private followSelectedId: string | null = null;

  private isPaintingStroke = false;
  private lastPointerButton = 0;
  private lastDetailFadeCamDist = -1;
  private hadDetailFades = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastStrokeWorldPos = new THREE.Vector3();
  private lastStrokeTime = 0;

  private lensCandidateBuffer: Array<{
    u: number;
    v: number;
    rE: number;
    bCrit: number;
    wx: number;
    wy: number;
    wz: number;
    rS: number;
    score: number;
  }> = [];

  private frameId = 0;
  private disposed = false;
  private lastFrameMs = performance.now();
  private lastTelemetryEmitMs = 0;

  constructor(
    container: HTMLElement,
    engine: UniverseEngine,
    onTelemetry: (snapshot: TelemetrySnapshot) => void,
    onContextLost?: () => void,
    onPlanetPicked?: (starId: string, planetId: string) => void
  ) {
    this.container = container;
    this.engine = engine;
    this.onTelemetry = onTelemetry;
    this.onContextLost = onContextLost;
    this.onPlanetPicked = onPlanetPicked;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileActive = this.computeIsMobileEffective();
    this.engine.isMobileActive = this.isMobileActive;

    this.initScene();
    this.bindEvents();
    this.syncCameraFromEngine();
    this.applyGraphicsStateToPipeline();
    this.startLoop();
  }

  private computeIsMobileEffective(): boolean {
    if (this.graphicsConfig.mobileMode === 'on') return true;
    if (this.graphicsConfig.mobileMode === 'off') return false;
    return detectMobileViewport();
  }

  private initScene(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileActive,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const initDpr = this.getTargetBaseDpr();
    this.appliedDpr = initDpr;
    this.lastViewportW = width;
    this.lastViewportH = height;
    this.renderer.setPixelRatio(initDpr);
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0x04060b, 1);

    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060b);
    this.scene.fog = new THREE.FogExp2(0x04060b, 0.000038);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.15, 38000);
    this.camera.position.set(0, 48, 96);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.8;
    this.controls.zoomSpeed = 1.25;
    this.controls.panSpeed = 0.9;
    this.controls.zoomToCursor = true;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.minDistance = MIN_CAMERA_DISTANCE;
    this.controls.maxDistance = MAX_CAMERA_DISTANCE;
    this.controls.addEventListener('start', () => {
      this.isOrbitDragging = true;
      this.lastCameraActivityMs = performance.now();
      this.flyDistanceTarget = null;
      this.flyTargetPos = null;
      if (this.lastPointerButton === 2) {
        this.followSelectedId = null;
      }
    });
    this.controls.addEventListener('end', () => {
      this.isOrbitDragging = false;
      this.lastCameraActivityMs = performance.now();
    });

    const hemi = new THREE.HemisphereLight(0x60a5fa, 0x0f172a, 0.78);
    const key = new THREE.DirectionalLight(0xfff4e0, 1.5);
    key.position.set(18, 28, 22);
    const rim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rim.position.set(-20, -10, -18);
    this.scene.add(hemi, key, rim);

    this.glowTexture = createGlowSpriteTexture();
    this.starGeometry = new THREE.SphereGeometry(1, 24, 24);
    this.planetGeometry = new THREE.SphereGeometry(1, 20, 20);
    this.ringGeometry = new THREE.RingGeometry(0.5, 1.0, 64);
    this.accretionGeometry = new THREE.RingGeometry(1.05, 3.6, 48, 4);
    this.lensingGeometry = new THREE.PlaneGeometry(4.4, 4.4);
    this.supernovaGeometry = new THREE.SphereGeometry(1, 24, 24);

    this.buildDeepBackground();
    this.buildUnifiedStarCloud();
    this.buildGpuGalaxyHybridLayer();
    this.buildMobileImpostorLayer();
    this.buildFilamentGuides();
    this.buildDarkMatterRings();
    this.buildConstellationLines();
    this.buildBrushReticle();
    this.buildSelectionRing();
    this.buildPlanetBeaconLayer();
    this.buildHeroPlanetRig(width / height);

    this.scene.add(
      this.backgroundGroup,
      this.starDetailGroup,
      this.mobileLensGroup,
      this.planetBeaconPoints
    );

    if (!this.isSoftwareGl) {
      this.initPostProcessing(width, height);
    }
  }

  private initPostProcessing(width: number, height: number): void {
    const dpr = this.renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(width * dpr));
    const rtH = Math.max(1, Math.floor(height * dpr));
    const depthTex = new THREE.DepthTexture(rtW, rtH);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;

    const renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
    });

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.lensingPass = new ShaderPass(createGravitationalLensingPassShader());
    const origLensingRender = this.lensingPass.render.bind(this.lensingPass);
    this.lensingPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      const passDepthTex = readBuffer.depthTexture ?? null;
      if (this.lensingPass) {
        this.lensingPass.uniforms.tDepth.value = passDepthTex;
        this.lensingPass.uniforms.uHasDepth.value = passDepthTex ? 1.0 : 0.0;
        this.lensingPass.uniforms.uCameraNear.value = this.camera.near;
        this.lensingPass.uniforms.uCameraFar.value = this.camera.far;
      }
      origLensingRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    };
    this.composer.addPass(this.lensingPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      Math.min(1.45, this.graphicsConfig.bloomStrength * 1.0),
      0.44,
      0.28
    );
    this.composer.addPass(this.bloomPass);

    this.chromaticPass = new ShaderPass(createChromaticVignettePassShader());
    this.composer.addPass(this.chromaticPass);

    this.composer.addPass(new OutputPass());
    this.renderer.compile(this.scene, this.camera);
  }

  private buildPlanetBeaconLayer(): void {
    this.planetBeaconGeo = new THREE.BufferGeometry();
    this.planetBeaconGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(MAX_PLANET_BEACONS * 3), 3)
    );
    this.planetBeaconGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(MAX_PLANET_BEACONS * 3), 3)
    );
    this.planetBeaconGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(new Float32Array(MAX_PLANET_BEACONS), 1)
    );
    this.planetBeaconGeo.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(new Float32Array(MAX_PLANET_BEACONS), 1)
    );
    this.planetBeaconGeo.setDrawRange(0, 0);
    this.planetBeaconMat = createPlanetBeaconMaterial();
    this.planetBeaconMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.planetBeaconPoints = new THREE.Points(this.planetBeaconGeo, this.planetBeaconMat);
    this.planetBeaconPoints.frustumCulled = false;
  }

  private buildDeepBackground(): void {
    // One-shot 2048x1024 equirectangular bake of procedural nebula fBm (eliminates 8x 3D noise/pixel every frame)
    if (!this.nebulaBakeTarget) {
      const rt = new THREE.WebGLRenderTarget(2048, 1024, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
      });
      rt.texture.wrapS = THREE.RepeatWrapping;
      rt.texture.wrapT = THREE.ClampToEdgeWrapping;
      rt.texture.generateMipmaps = false;
      rt.texture.colorSpace = THREE.NoColorSpace;

      const bakeScene = new THREE.Scene();
      const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const bakeGeo = new THREE.PlaneGeometry(2, 2);
      const bakeMat = createNebulaBakeMaterial();
      const bakeQuad = new THREE.Mesh(bakeGeo, bakeMat);
      bakeScene.add(bakeQuad);

      const prevTarget = this.renderer.getRenderTarget();
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.setRenderTarget(rt);
      this.renderer.autoClear = true;
      this.renderer.render(bakeScene, bakeCam);
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.autoClear = prevAutoClear;

      bakeGeo.dispose();
      bakeMat.dispose();
      this.nebulaBakeTarget = rt;
    }

    // Camera-centered procedural deep-space nebula dome (depthTest/depthWrite OFF => zero Z-fighting or clipping!)
    const domeGeo = new THREE.SphereGeometry(500, 32, 20);
    this.nebulaMat = createNebulaBackdropMaterial(this.nebulaBakeTarget?.texture ?? null);
    this.nebulaMat.uniforms.uGravLenses.value = this.gravLensPosArr;
    this.nebulaMat.uniforms.uGravLensParams.value = this.gravLensParamArr;
    this.nebulaMesh = new THREE.Mesh(domeGeo, this.nebulaMat);
    this.nebulaMesh.renderOrder = -1000;
    this.nebulaMesh.frustumCulled = false;
    this.backgroundGroup.add(this.nebulaMesh);

    const bgCount = 2400;
    const positions = new Float32Array(bgCount * 3);
    const colors = new Float32Array(bgCount * 3);
    const sizes = new Float32Array(bgCount);
    const temps = new Float32Array(bgCount);
    const flags = new Float32Array(bgCount * 3);

    for (let i = 0; i < bgCount; i += 1) {
      const r = 280 + Math.random() * 160;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      // Authentic IMF-weighted deep background star colors (crimson -> gold -> white -> sapphire -> violet-blue)
      const cls = pickRandomSpectralClass('balanced');
      const tempK = sampleTemperatureInClass(cls, Math.random());
      const [r8, g8, b8] = temperatureToRgbBytes(tempK);
      colors[i * 3] = r8 / 255;
      colors[i * 3 + 1] = g8 / 255;
      colors[i * 3 + 2] = b8 / 255;
      sizes[i] =
        cls === 'O'
          ? 1.85
          : cls === 'B'
          ? 1.48
          : cls === 'A'
          ? 1.24
          : 0.65 + Math.random() * 0.72;
      temps[i] = tempK;
      flags[i * 3] = 0;
      flags[i * 3 + 1] = 0.1;
      flags[i * 3 + 2] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aTemp', new THREE.BufferAttribute(temps, 1));
    geo.setAttribute('aFlags', new THREE.BufferAttribute(flags, 3));

    const mat = createCosmicParticleMaterial(1.85);
    mat.depthTest = false;
    mat.depthWrite = false;
    mat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    mat.uniforms.uOpacity.value = 0.66;
    mat.uniforms.uBrightness.value = 1.22;
    mat.uniforms.uDiffractionSpikes.value = 0.0;
    mat.uniforms.uIsSkyLayer.value = 1.0;
    mat.uniforms.uGravLenses.value = this.gravLensPosArr;
    mat.uniforms.uGravLensParams.value = this.gravLensParamArr;
    this.bgStarsMat = mat;

    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = -999;
    pts.frustumCulled = false;
    this.backgroundGroup.add(pts);
  }

  private buildUnifiedStarCloud(): void {
    this.allStarsGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_TOTAL_STARS * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(new Float32Array(MAX_TOTAL_STARS * 3), 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    const sizeAttr = new THREE.BufferAttribute(new Float32Array(MAX_TOTAL_STARS), 1);
    sizeAttr.setUsage(THREE.DynamicDrawUsage);
    const tempAttr = new THREE.BufferAttribute(new Float32Array(MAX_TOTAL_STARS), 1);
    tempAttr.setUsage(THREE.DynamicDrawUsage);
    const flagsAttr = new THREE.BufferAttribute(new Float32Array(MAX_TOTAL_STARS * 3), 3);
    flagsAttr.setUsage(THREE.DynamicDrawUsage);

    this.allStarsGeo.setAttribute('position', posAttr);
    this.allStarsGeo.setAttribute('color', colAttr);
    this.allStarsGeo.setAttribute('aSize', sizeAttr);
    this.allStarsGeo.setAttribute('aTemp', tempAttr);
    this.allStarsGeo.setAttribute('aFlags', flagsAttr);
    this.allStarsGeo.setDrawRange(0, 0);

    this.allStarsMat = createCosmicParticleMaterial(1.0);
    this.allStarsMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.allStarsMat.uniforms.uOpacity.value = 0.94;
    this.allStarsMat.uniforms.uBrightness.value = 3.45;
    this.allStarsMat.uniforms.uGravLenses.value = this.gravLensPosArr;
    this.allStarsMat.uniforms.uGravLensParams.value = this.gravLensParamArr;

    this.allStarsPoints = new THREE.Points(this.allStarsGeo, this.allStarsMat);
    this.allStarsPoints.frustumCulled = false;
    this.scene.add(this.allStarsPoints);
  }

  private buildGpuGalaxyHybridLayer(): void {
    // 64x64 RGBA32F DataTextures storing up to 4096 galaxy anchors, spin, tidal vectors, and morphology
    const makeDataTex = (buf: Float32Array) => {
      const tex = new THREE.DataTexture(
        buf,
        GAL_TEX_SIZE,
        GAL_TEX_SIZE,
        THREE.RGBAFormat,
        THREE.FloatType
      );
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      return tex;
    };

    this.galTexA = makeDataTex(this.galTexAData);
    this.galTexB = makeDataTex(this.galTexBData);
    this.galTexC = makeDataTex(this.galTexCData);
    this.galTexD = makeDataTex(this.galTexDData);

    const starPoolSize = this.isSoftwareGl ? 48000 : MAX_GPU_GALAXY_STARS;
    this.gpuMaxPoolSize = starPoolSize;
    this.gpuPoolGalIndices = new Int32Array(starPoolSize).fill(-1);
    this.gpuPoolSlotIndices = new Int32Array(starPoolSize).fill(-1);

    // 35 bytes/vertex packed layout:
    // position (12B Float32x3) + color (3B Uint8x3 norm) + aGalOrbit (16B Float32x4) + aProps (4B Uint8x4 norm)
    this.gpuGalaxyGeo = new THREE.BufferGeometry();
    const posStub = new THREE.BufferAttribute(new Float32Array(starPoolSize * 3), 3);
    const colAttr = new THREE.BufferAttribute(new Uint8Array(starPoolSize * 3), 3, true);
    const orbitAttr = new THREE.BufferAttribute(new Float32Array(starPoolSize * 4), 4);
    const propsAttr = new THREE.BufferAttribute(new Uint8Array(starPoolSize * 4), 4, true);
    propsAttr.setUsage(THREE.DynamicDrawUsage);

    const orbitArr = orbitAttr.array as Float32Array;
    for (let i = 0; i < starPoolSize; i += 1) {
      orbitArr[i * 4] = -1;
    }

    this.gpuGalaxyGeo.setAttribute('position', posStub);
    this.gpuGalaxyGeo.setAttribute('color', colAttr);
    this.gpuGalaxyGeo.setAttribute('aGalOrbit', orbitAttr);
    this.gpuGalaxyGeo.setAttribute('aProps', propsAttr);
    this.gpuGalaxyGeo.setDrawRange(0, 0);

    this.gpuGalaxyMat = createGpuGalaxyStarsMaterial(GAL_TEX_SIZE);
    this.gpuGalaxyMat.uniforms.uGalTexA.value = this.galTexA;
    this.gpuGalaxyMat.uniforms.uGalTexB.value = this.galTexB;
    this.gpuGalaxyMat.uniforms.uGalTexC.value = this.galTexC;
    this.gpuGalaxyMat.uniforms.uGalTexD.value = this.galTexD;
    this.gpuGalaxyMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.gpuGalaxyMat.uniforms.uGravLenses.value = this.gravLensPosArr;
    this.gpuGalaxyMat.uniforms.uGravLensParams.value = this.gravLensParamArr;

    this.gpuGalaxyPoints = new THREE.Points(this.gpuGalaxyGeo, this.gpuGalaxyMat);
    this.gpuGalaxyPoints.frustumCulled = false;
    this.scene.add(this.gpuGalaxyPoints);

    // Spiral Galaxy Dust Lanes & HII Nebula Clouds
    const dustCount = this.isSoftwareGl ? 4000 : MAX_DUST_CLOUDS;
    this.spiralDustGeo = new THREE.BufferGeometry();
    const dPos = new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3);
    const dCol = new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3);
    const dGalIdx = new THREE.BufferAttribute(new Float32Array(dustCount), 1);
    const dOrbit = new THREE.BufferAttribute(new Float32Array(dustCount * 4), 4);
    const dProps = new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3);
    (dGalIdx.array as Float32Array).fill(-1);

    this.spiralDustGeo.setAttribute('position', dPos);
    this.spiralDustGeo.setAttribute('color', dCol);
    this.spiralDustGeo.setAttribute('aGalIdx', dGalIdx);
    this.spiralDustGeo.setAttribute('aLocalOrbit', dOrbit);
    this.spiralDustGeo.setAttribute('aCloudProps', dProps);
    this.spiralDustGeo.setDrawRange(0, 0);

    this.spiralDustMat = createSpiralDustMaterial(GAL_TEX_SIZE);
    this.spiralDustMat.uniforms.uGalTexA.value = this.galTexA;
    this.spiralDustMat.uniforms.uGalTexB.value = this.galTexB;
    this.spiralDustMat.uniforms.uGalTexC.value = this.galTexC;
    this.spiralDustMat.uniforms.uGalTexD.value = this.galTexD;
    this.spiralDustMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    this.spiralDustMat.uniforms.uGravLenses.value = this.gravLensPosArr;
    this.spiralDustMat.uniforms.uGravLensParams.value = this.gravLensParamArr;

    this.spiralDustPoints = new THREE.Points(this.spiralDustGeo, this.spiralDustMat);
    this.spiralDustPoints.frustumCulled = false;
    this.spiralDustPoints.renderOrder = 2;
    this.scene.add(this.spiralDustPoints);
  }

  private buildMobileImpostorLayer(): void {
    // 2D galaxy impostor atlas REMOVED: mobile now renders real individual GPU stars everywhere (<= 360k).
    // Lightweight Gravitational Lensing Einstein Ring Pool for Mobile Mode
    for (let i = 0; i < MAX_POST_LENSES; i += 1) {
      const mat = createLensingRingMaterial();
      const mesh = new THREE.Mesh(this.lensingGeometry, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.mobileLensGroup.add(mesh);
      this.mobileLensSprites.push({ mesh, mat });
    }
    this.mobileLensGroup.visible = false;
  }

  private buildFilamentGuides(): void {
    const maxPairs = 9600;
    this.filamentGeo = new THREE.BufferGeometry();
    const linePos = new THREE.BufferAttribute(new Float32Array(maxPairs * 6), 3);
    linePos.setUsage(THREE.DynamicDrawUsage);
    this.filamentGeo.setAttribute('position', linePos);
    this.filamentGeo.setDrawRange(0, 0);

    this.filamentMat = new THREE.LineBasicMaterial({
      color: 0x4f46e5,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.filamentLines = new THREE.LineSegments(this.filamentGeo, this.filamentMat);
    this.filamentLines.frustumCulled = false;
    this.scene.add(this.filamentLines);
  }

  private buildDarkMatterRings(): void {
    const totalVertices = MAX_HALO_GALAXIES * RINGS_PER_GALAXY * RING_SEGMENTS * 2;
    this.darkMatterGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(totalVertices * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(new Float32Array(totalVertices * 3), 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);

    this.darkMatterGeo.setAttribute('position', posAttr);
    this.darkMatterGeo.setAttribute('color', colAttr);
    this.darkMatterGeo.setDrawRange(0, 0);

    this.darkMatterMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.darkMatterLines = new THREE.LineSegments(this.darkMatterGeo, this.darkMatterMat);
    this.darkMatterLines.frustumCulled = false;
    this.darkMatterLines.visible = false;
    this.scene.add(this.darkMatterLines);
  }

  private buildConstellationLines(): void {
    const maxSegments = 512;
    this.constellationGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(maxSegments * 2 * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    this.constellationGeo.setAttribute('position', posAttr);
    this.constellationGeo.setDrawRange(0, 0);

    this.constellationMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this.constellationLines = new THREE.LineSegments(this.constellationGeo, this.constellationMat);
    this.constellationLines.frustumCulled = false;
    this.constellationLines.renderOrder = 3;
    this.constellationLines.visible = false;
    this.scene.add(this.constellationLines);
  }

  private syncConstellationLines(camDist: number): void {
    const isAllowed =
      this.engine.activePresetId === 'virgo_supercluster' &&
      this.engine.showConstellations &&
      this.engine.constellationEdges.length > 0;
    if (!isAllowed) {
      this.constellationLines.visible = false;
      return;
    }

    const isSurface = this.engine.planetViewMode === 'planet_surface';
    const alpha = isSurface
      ? 0.42
      : 0.36 * (1.0 - THREE.MathUtils.smoothstep(camDist, 16, 48));
    if (alpha <= 0.01) {
      this.constellationLines.visible = false;
      return;
    }

    const posAttr = this.constellationGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const maxPairs = Math.floor(arr.length / 6);
    const edges = this.engine.constellationEdges;
    let written = 0;

    for (let i = 0; i < edges.length && written < maxPairs; i += 1) {
      const e = edges[i];
      const sa = this.engine.getStarById(e.aId);
      const sb = this.engine.getStarById(e.bId);
      if (!sa || !sb) continue;
      const o = written * 6;
      arr[o] = sa.x;
      arr[o + 1] = sa.y;
      arr[o + 2] = sa.z;
      arr[o + 3] = sb.x;
      arr[o + 4] = sb.y;
      arr[o + 5] = sb.z;
      written += 1;
    }

    posAttr.needsUpdate = true;
    this.constellationGeo.setDrawRange(0, written * 2);
    this.constellationMat.opacity = alpha;
    this.constellationLines.visible = written > 0;
    this.engine.constellationsDirty = false;
  }

  private buildBrushReticle(): void {
    this.brushReticle = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const innerGeo = new THREE.RingGeometry(0.18, 0.22, 32);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.brushReticle.add(new THREE.Mesh(outerGeo, outerMat), new THREE.Mesh(innerGeo, innerMat));
    this.brushReticle.visible = false;
    this.scene.add(this.brushReticle);
  }

  private buildSelectionRing(): void {
    const geo = new THREE.RingGeometry(1.06, 1.095, 64);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(geo, mat);
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    const pGeo = new THREE.RingGeometry(1.35, 1.62, 36);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.planetSelectionRing = new THREE.Mesh(pGeo, pMat);
    this.planetSelectionRing.visible = false;
    this.scene.add(this.planetSelectionRing);
  }

  private buildHeroPlanetRig(aspect = 1.77): void {
    this.heroCamera = new THREE.PerspectiveCamera(52, aspect, 0.05, 200);
    const heroHemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.42);
    this.heroSunLight = new THREE.DirectionalLight(0xfff7e6, 2.2);
    this.heroSunLight.position.set(10, 4, 8);
    this.heroScene.add(heroHemi, this.heroSunLight);

    this.heroSphereGeo = new THREE.SphereGeometry(1, 128, 96);
    this.heroCloudGeo = new THREE.SphereGeometry(1, 64, 48);
    this.heroRingGeo = createPolarRingGeometry(1.24, 2.38, 128);
    this.heroRingPresetKey = 'saturn';

    this.heroTerrainMat = createPlanetTerrainMaterial();
    this.heroTerrainMesh = new THREE.Mesh(this.heroSphereGeo, this.heroTerrainMat);
    this.heroTerrainMesh.frustumCulled = false;

    this.heroCloudMat = createPlanetCloudMaterial();
    this.heroCloudMesh = new THREE.Mesh(this.heroCloudGeo, this.heroCloudMat);
    this.heroCloudMesh.renderOrder = 3;
    this.heroCloudMesh.frustumCulled = false;

    this.heroAtmoLimbMat = createPlanetAtmosphereDomeMaterial(false);
    this.heroAtmoLimbMesh = new THREE.Mesh(this.heroCloudGeo, this.heroAtmoLimbMat);
    this.heroAtmoLimbMesh.renderOrder = 4;
    this.heroAtmoLimbMesh.frustumCulled = false;

    this.heroSkyDomeMat = createPlanetAtmosphereDomeMaterial(true);
    this.heroSkyDomeMesh = new THREE.Mesh(this.heroCloudGeo, this.heroSkyDomeMat);
    this.heroSkyDomeMesh.renderOrder = 5;
    this.heroSkyDomeMesh.frustumCulled = false;

    this.heroRingMat = createPlanetRingMaterial();
    this.heroRingMesh = new THREE.Mesh(this.heroRingGeo, this.heroRingMat);
    this.heroRingMesh.rotation.set(Math.PI * 0.42, 0, 0.14);
    this.heroRingMesh.renderOrder = 4;
    this.heroRingMesh.frustumCulled = false;

    this.heroPlanetTiltPivot.add(
      this.heroTerrainMesh,
      this.heroCloudMesh,
      this.heroRingMesh
    );

    this.heroPlanetGroup.add(
      this.heroPlanetTiltPivot,
      this.heroAtmoLimbMesh,
      this.heroSkyDomeMesh
    );

    // Origin-centered host star & binary companion beacons rendered in real orbital direction with crisp corona
    const hostStarGeo = new THREE.SphereGeometry(1, 32, 24);
    this.heroHostStarMat = createStarSurfaceMaterial('#FFF4D6');
    // Prevent the star sphere's front hemisphere from Z-culling the center of its own corona sprite/billboard
    this.heroHostStarMat.depthWrite = false;
    this.heroHostStarMesh = new THREE.Mesh(hostStarGeo, this.heroHostStarMat);
    this.heroHostStarMesh.frustumCulled = false;
    this.heroHostStarMesh.renderOrder = -2;
    this.heroHostStarCoronaMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xfff4d6,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this.heroHostStarCorona = new THREE.Sprite(this.heroHostStarCoronaMat);
    this.heroHostStarCorona.frustumCulled = false;
    this.heroHostStarCorona.renderOrder = -1;
    this.heroHostStarDebrisGeo = new THREE.RingGeometry(1.45, 2.85, 72);
    this.heroHostStarDebrisMat = new THREE.MeshBasicMaterial({
      color: 0xf2a86f,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.heroHostStarDebrisMesh = new THREE.Mesh(
      this.heroHostStarDebrisGeo,
      this.heroHostStarDebrisMat
    );
    this.heroHostStarDebrisMesh.rotation.x = Math.PI * 0.48;
    this.heroHostStarDebrisMesh.frustumCulled = false;
    this.heroHostStarDebrisMesh.visible = false;
    this.heroHostStarDebrisMesh.renderOrder = -1;

    this.heroHostStarGroup.add(
      this.heroHostStarMesh,
      this.heroHostStarCorona,
      this.heroHostStarDebrisMesh
    );
    this.heroHostStarGroup.visible = false;
    this.heroScene.add(this.heroHostStarGroup);

    // Reusable orbital tidal-disruption debris particle stream (moons & planets inside Roche limit)
    const debrisCount = 220;
    this.heroDebrisPos = new Float32Array(debrisCount * 3);
    this.heroDebrisCol = new Float32Array(debrisCount * 3);
    this.heroDebrisGeo = new THREE.BufferGeometry();
    this.heroDebrisGeo.setAttribute('position', new THREE.BufferAttribute(this.heroDebrisPos, 3));
    this.heroDebrisGeo.setAttribute('color', new THREE.BufferAttribute(this.heroDebrisCol, 3));
    this.heroDebrisMat = new THREE.PointsMaterial({
      map: this.glowTexture,
      size: 0.11,
      transparent: true,
      opacity: 0.85,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.heroDebrisPoints = new THREE.Points(this.heroDebrisGeo, this.heroDebrisMat);
    this.heroDebrisPoints.frustumCulled = false;
    this.heroDebrisPoints.visible = false;
    this.heroDebrisPoints.renderOrder = 5;
    this.heroScene.add(this.heroDebrisPoints);

    // Reusable irregular fractured rock/ice chunk geometry for instanced tidal fragments
    const rawChunkGeo = new THREE.IcosahedronGeometry(1, 0);
    const chunkPosAttr = rawChunkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < chunkPosAttr.count; i += 1) {
      const vx = chunkPosAttr.getX(i);
      const vy = chunkPosAttr.getY(i);
      const vz = chunkPosAttr.getZ(i);
      const h = Math.sin(vx * 12.9898 + vy * 78.233 + vz * 37.719) * 43758.5453;
      const jitter = 0.68 + (h - Math.floor(h)) * 0.56;
      chunkPosAttr.setXYZ(i, vx * jitter, vy * jitter * 0.86, vz * jitter);
    }
    rawChunkGeo.computeVertexNormals();
    this.chunkGeo = rawChunkGeo;
    this.heroChunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.14,
      emissive: new THREE.Color(0x220c02),
      emissiveIntensity: 0.35,
    });
    this.heroChunksMesh = new THREE.InstancedMesh(this.chunkGeo, this.heroChunkMat, 80);
    this.heroChunksMesh.count = 0;
    this.heroChunksMesh.frustumCulled = false;
    this.heroChunksMesh.visible = false;
    this.heroChunksMesh.renderOrder = 4;
    this.heroScene.add(this.heroChunksMesh);

    // Surface-mode procedural GLSL organic solar corona & atmospheric glow (billboarded over sky dome, occluded by terrain/moons/host planet)
    this.heroSolarCoronaGeo = new THREE.PlaneGeometry(1, 1);
    this.heroSolarCoronaMat = createSolarCoronaShaderMaterial();
    this.heroSolarCoronaMesh = new THREE.Mesh(this.heroSolarCoronaGeo, this.heroSolarCoronaMat);
    this.heroSolarCoronaMesh.frustumCulled = false;
    this.heroSolarCoronaMesh.renderOrder = 8;
    this.heroSolarCoronaMesh.visible = false;
    this.heroScene.add(this.heroSolarCoronaMesh);

    // Reusable pool of detailed moon rigs for planet_orbit and planet_surface (with atmosphere, clouds & eclipses)
    this.heroMoonSphereGeo = new THREE.SphereGeometry(1, 48, 36);
    this.heroMoonCloudGeo = new THREE.SphereGeometry(1, 32, 24);
    for (let i = 0; i < MAX_HERO_MOONS; i += 1) {
      const group = new THREE.Group();
      group.visible = false;

      const terrainMat = createPlanetTerrainMaterial();
      const terrainMesh = new THREE.Mesh(this.heroMoonSphereGeo, terrainMat);
      terrainMesh.frustumCulled = false;
      terrainMesh.renderOrder = 0;

      const cloudMat = createPlanetCloudMaterial();
      const cloudMesh = new THREE.Mesh(this.heroMoonCloudGeo, cloudMat);
      cloudMesh.frustumCulled = false;
      cloudMesh.renderOrder = 1;

      const atmoLimbMat = createPlanetAtmosphereDomeMaterial(false);
      const atmoLimbMesh = new THREE.Mesh(this.heroMoonCloudGeo, atmoLimbMat);
      atmoLimbMesh.frustumCulled = false;
      atmoLimbMesh.renderOrder = 2;

      group.add(terrainMesh, cloudMesh, atmoLimbMesh);
      this.heroScene.add(group);

      const orbitGeo = new THREE.BufferGeometry();
      orbitGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(65 * 3), 3));
      const orbitMat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      const orbitLoop = new THREE.LineLoop(orbitGeo, orbitMat);
      orbitLoop.frustumCulled = false;
      orbitLoop.visible = false;
      this.heroScene.add(orbitLoop);

      this.heroMoonRigs.push({
        group,
        terrainMesh,
        terrainMat,
        cloudMesh,
        cloudMat,
        atmoLimbMesh,
        atmoLimbMat,
        orbitGeo,
        orbitMat,
        orbitLoop,
        lastAxis: -1,
        lastInc: -99,
        lastOmega: -99,
      });
    }

    // Dedicated host-planet sky rig used exclusively during moon_orbit and moon_surface views
    this.heroHostPlanetRingGeo = createPolarRingGeometry(1.24, 2.38, 128);
    this.heroHostPlanetRingPresetKey = 'saturn';
    this.heroHostPlanetTerrainMat = createPlanetTerrainMaterial();
    this.heroHostPlanetTerrainMesh = new THREE.Mesh(this.heroCloudGeo, this.heroHostPlanetTerrainMat);
    this.heroHostPlanetTerrainMesh.frustumCulled = false;
    this.heroHostPlanetTerrainMesh.renderOrder = 0;

    this.heroHostPlanetCloudMat = createPlanetCloudMaterial();
    this.heroHostPlanetCloudMesh = new THREE.Mesh(this.heroMoonCloudGeo, this.heroHostPlanetCloudMat);
    this.heroHostPlanetCloudMesh.frustumCulled = false;
    this.heroHostPlanetCloudMesh.renderOrder = 1;

    this.heroHostPlanetAtmoLimbMat = createPlanetAtmosphereDomeMaterial(false);
    this.heroHostPlanetAtmoLimbMesh = new THREE.Mesh(this.heroMoonCloudGeo, this.heroHostPlanetAtmoLimbMat);
    this.heroHostPlanetAtmoLimbMesh.frustumCulled = false;
    this.heroHostPlanetAtmoLimbMesh.renderOrder = 2;

    this.heroHostPlanetRingMat = createPlanetRingMaterial();
    this.heroHostPlanetRingMesh = new THREE.Mesh(this.heroHostPlanetRingGeo, this.heroHostPlanetRingMat);
    this.heroHostPlanetRingMesh.rotation.set(Math.PI * 0.5, 0, 0);
    this.heroHostPlanetRingMesh.frustumCulled = false;
    this.heroHostPlanetRingMesh.renderOrder = 2;

    this.heroHostPlanetTiltPivot.add(
      this.heroHostPlanetTerrainMesh,
      this.heroHostPlanetCloudMesh,
      this.heroHostPlanetRingMesh
    );
    this.heroHostPlanetGroup.add(this.heroHostPlanetTiltPivot, this.heroHostPlanetAtmoLimbMesh);
    this.heroHostPlanetGroup.visible = false;
    this.heroScene.add(this.heroHostPlanetGroup);

    this.heroCompanionStarMat = createStarSurfaceMaterial('#FFE1B8');
    // Prevent the companion star sphere from Z-culling the center of its own corona sprite
    this.heroCompanionStarMat.depthWrite = false;
    this.heroCompanionStarMesh = new THREE.Mesh(hostStarGeo, this.heroCompanionStarMat);
    this.heroCompanionStarMesh.frustumCulled = false;
    this.heroCompanionStarMesh.renderOrder = -2;
    this.heroCompanionStarCoronaMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xffe1b8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this.heroCompanionStarCorona = new THREE.Sprite(this.heroCompanionStarCoronaMat);
    this.heroCompanionStarCorona.frustumCulled = false;
    this.heroCompanionStarCorona.renderOrder = -1;
    this.heroCompanionStarGroup.add(this.heroCompanionStarMesh, this.heroCompanionStarCorona);
    this.heroCompanionStarGroup.visible = false;
    this.heroScene.add(this.heroCompanionStarGroup);

    // Initialize Magnetosphere & Dual-Pole Aurora Oval Rig (planet_orbit ONLY)
    this.heroAuroraNorthMat = createPlanetAuroraMaterial();
    this.heroAuroraSouthMat = createPlanetAuroraMaterial();
    this.heroAuroraSouthMat.uniforms.uIsSouth.value = 1.0;

    this.heroAuroraNorthGeo = this.createAuroraOvalGeometry(68, false);
    this.heroAuroraSouthGeo = this.createAuroraOvalGeometry(68, true);
    this.magLastAuroraLat = 68;

    this.heroAuroraNorthMesh = new THREE.Mesh(this.heroAuroraNorthGeo, this.heroAuroraNorthMat);
    this.heroAuroraNorthMesh.renderOrder = 6;
    this.heroAuroraNorthMesh.frustumCulled = false;

    this.heroAuroraSouthMesh = new THREE.Mesh(this.heroAuroraSouthGeo, this.heroAuroraSouthMat);
    this.heroAuroraSouthMesh.renderOrder = 6;
    this.heroAuroraSouthMesh.frustumCulled = false;

    this.heroAuroraGroup.add(this.heroAuroraNorthMesh, this.heroAuroraSouthMesh);
    this.heroAuroraGroup.visible = false;
    this.heroMagRoot.add(this.heroAuroraGroup);

    // Pre-allocate LineSegments buffers: closed dipole shells (16 azimuths * 3 shells * 36 segs * 2 verts = 3456)
    const maxFieldVerts = 4096;
    this.magFieldPosBuf = new Float32Array(maxFieldVerts * 3);
    this.magFieldColBuf = new Float32Array(maxFieldVerts * 3);
    this.magFieldFlowBuf = new Float32Array(maxFieldVerts);
    this.magFieldAlphaBuf = new Float32Array(maxFieldVerts);
    this.heroFieldLinesGeo = new THREE.BufferGeometry();
    this.heroFieldLinesGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.magFieldPosBuf, 3)
    );
    this.heroFieldLinesGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.magFieldColBuf, 3)
    );
    this.heroFieldLinesGeo.setAttribute(
      'aFlow',
      new THREE.BufferAttribute(this.magFieldFlowBuf, 1)
    );
    this.heroFieldLinesGeo.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.magFieldAlphaBuf, 1)
    );
    this.heroFieldLinesGeo.setDrawRange(0, 0);
    this.heroFieldLinesMat = createMagnetosphereLineMaterial();
    this.heroFieldLinesMat.uniforms.uOpacity.value = 0.58;
    this.heroFieldLines = new THREE.LineSegments(this.heroFieldLinesGeo, this.heroFieldLinesMat);
    this.heroFieldLines.renderOrder = 7;
    this.heroFieldLines.frustumCulled = false;
    this.heroFieldLines.visible = false;
    this.heroMagRoot.add(this.heroFieldLines);

    // Pre-allocate Magnetotail & Bow-Shock buffers
    const maxTailVerts = 4096;
    this.magTailPosBuf = new Float32Array(maxTailVerts * 3);
    this.magTailColBuf = new Float32Array(maxTailVerts * 3);
    this.magTailFlowBuf = new Float32Array(maxTailVerts);
    this.magTailAlphaBuf = new Float32Array(maxTailVerts);
    this.heroMagnetotailGeo = new THREE.BufferGeometry();
    this.heroMagnetotailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.magTailPosBuf, 3)
    );
    this.heroMagnetotailGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.magTailColBuf, 3)
    );
    this.heroMagnetotailGeo.setAttribute(
      'aFlow',
      new THREE.BufferAttribute(this.magTailFlowBuf, 1)
    );
    this.heroMagnetotailGeo.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.magTailAlphaBuf, 1)
    );
    this.heroMagnetotailGeo.setDrawRange(0, 0);
    this.heroMagnetotailMat = createMagnetosphereLineMaterial();
    this.heroMagnetotailMat.uniforms.uOpacity.value = 0.54;
    this.heroMagnetotailMat.uniforms.uFlowSpeed.value = 0.55;
    this.heroMagnetotailLines = new THREE.LineSegments(
      this.heroMagnetotailGeo,
      this.heroMagnetotailMat
    );
    this.heroMagnetotailLines.renderOrder = 7;
    this.heroMagnetotailLines.frustumCulled = false;
    this.heroMagnetotailLines.visible = false;
    this.heroMagRoot.add(this.heroMagnetotailLines);

    this.heroMagRoot.visible = false;
    this.heroPlanetGroup.add(this.heroMagRoot);

    this.heroPlanetGroup.visible = false;
    this.heroScene.add(this.heroPlanetGroup);
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('dblclick', this.handleDoubleClick);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    dom.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    dom.addEventListener('touchend', this.handleTouchEnd, { passive: true });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private updateNdcAndPlane(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.camera);

    _planeNormal.copy(this.camera.position).sub(this.controls.target).normalize();
    _paintPlane.setFromNormalAndCoplanarPoint(_planeNormal, this.controls.target);
    return _raycaster.ray.intersectPlane(_paintPlane, _hitPoint) !== null;
  }

  private computeReticleRadius(): number {
    const { penType, thickness } = this.penConfig;
    if (penType === 'single_star' || penType === 'planetary_system' || penType === 'black_hole') {
      return Math.max(0.28, 0.55 * thickness);
    }
    if (penType === 'open_cluster') return 7.8 * thickness;
    if (penType === 'globular_cluster') return 4.8 * thickness;
    if (penType === 'ultracompact_dwarf') return 2.4 * thickness;
    if (penType === 'dwarf_galaxy') return 7.5 * thickness;
    if (
      penType === 'spiral_galaxy' ||
      penType === 'barred_galaxy' ||
      penType === 'elliptical_galaxy'
    ) {
      return 24 * thickness;
    }
    return 58 * thickness;
  }

  private handleWheel = (e: WheelEvent): void => {
    if (this.engine.spacecraftActive) {
      const next = THREE.MathUtils.clamp(this.spacecraftThrottle - e.deltaY * 0.0012, -1, 1);
      this.spacecraftThrottle = next;
      this.engine.spacecraftThrottle = next;
      return;
    }
    if (this.engine.planetViewMode !== 'planet_surface') return;
    this.setSurfaceFov(this.surfaceFov + e.deltaY * (this.surfaceFov > 110 ? 0.14 : 0.06));
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (this.engine.planetViewMode === 'planet_surface' && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.lastTouchPinchDist = Math.hypot(dx, dy);
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (
      this.engine.planetViewMode === 'planet_surface' &&
      e.touches.length === 2 &&
      this.lastTouchPinchDist !== null
    ) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const d = Math.hypot(dx, dy);
      const delta = this.lastTouchPinchDist - d;
      this.lastTouchPinchDist = d;
      this.setSurfaceFov(this.surfaceFov + delta * (this.surfaceFov > 110 ? 0.65 : 0.25));
    }
  };

  private handleTouchEnd = (): void => {
    this.lastTouchPinchDist = null;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!this.engine.spacecraftActive) return;
    const key = e.key.toLowerCase();
    this.spacecraftKeys.add(key);
    if (key === 'v') {
      this.toggleSpacecraftView();
    } else if (key === 'r') {
      this.triggerSpacecraftAutopilot();
    } else if (key === 'escape') {
      this.exitSpacecraftMode();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.spacecraftKeys.delete(e.key.toLowerCase());
  };

  public setSurfaceFov(deg: number): void {
    const clamped = THREE.MathUtils.clamp(deg, 28, 360);
    this.surfaceFov = clamped;
    this.engine.surfaceFovDeg = clamped;
    const perspFov = Math.min(clamped, 95);
    if (Math.abs(this.camera.fov - perspFov) > 0.05) {
      this.camera.fov = perspFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointerButton =
      e.button === 2 || e.shiftKey || (!e.isPrimary && e.pointerType === 'touch') ? 2 : e.button;

    if (this.engine.spacecraftActive) {
      this.spacecraftDragActive = true;
      this.spacecraftDragLast = { x: e.clientX, y: e.clientY };
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.engine.planetViewMode === 'planet_surface') {
      this.surfaceDragActive = true;
      this.surfaceDragLast = { x: e.clientX, y: e.clientY };
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    if (this.activeTool === 'paint' && (e.button === 0 || e.pointerType === 'touch')) {
      if (!this.updateNdcAndPlane(e.clientX, e.clientY)) return;
      this.isPaintingStroke = true;
      this.lastStrokeWorldPos.copy(_hitPoint);
      this.lastStrokeTime = performance.now();
      this.engine.beginPenStroke();

      const vel = this.computeDefaultPlacementVelocity(_hitPoint);
      this.engine.placeWithPen(
        this.penConfig,
        [_hitPoint.x, _hitPoint.y, _hitPoint.z],
        vel,
        false
      );
      this.emitTelemetryNow();
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.engine.spacecraftActive) {
      this.brushReticle.visible = false;
      if (this.spacecraftDragActive) {
        const dx = e.clientX - this.spacecraftDragLast.x;
        const dy = e.clientY - this.spacecraftDragLast.y;
        this.spacecraftDragLast = { x: e.clientX, y: e.clientY };
        this.spacecraftYaw -= dx * 0.0042;
        this.spacecraftPitch = THREE.MathUtils.clamp(
          this.spacecraftPitch - dy * 0.0042,
          -Math.PI * 0.48,
          Math.PI * 0.48
        );
        this.spacecraftAutopilotTarget = null;
      }
      return;
    }

    if (this.engine.planetViewMode === 'planet_surface') {
      this.brushReticle.visible = false;
      if (this.surfaceDragActive) {
        const dx = e.clientX - this.surfaceDragLast.x;
        const dy = e.clientY - this.surfaceDragLast.y;
        this.surfaceDragLast = { x: e.clientX, y: e.clientY };
        const sens = 0.0042 * THREE.MathUtils.clamp(this.surfaceFov / 56, 0.35, 1.55);
        this.surfaceAzimuthRad =
          ((this.surfaceAzimuthRad - dx * sens) % (Math.PI * 2) + Math.PI * 2) %
          (Math.PI * 2);
        this.surfaceElevationRad = THREE.MathUtils.clamp(
          this.surfaceElevationRad + dy * sens,
          THREE.MathUtils.degToRad(-24),
          THREE.MathUtils.degToRad(89)
        );
      }
      return;
    }

    if (this.activeTool !== 'paint') {
      this.brushReticle.visible = false;
      return;
    }

    if (!this.updateNdcAndPlane(e.clientX, e.clientY)) {
      this.brushReticle.visible = false;
      return;
    }

    const reticleRadius = this.computeReticleRadius();
    this.brushReticle.visible = true;
    this.brushReticle.position.copy(_hitPoint);
    this.brushReticle.quaternion.copy(this.camera.quaternion);
    this.brushReticle.scale.setScalar(reticleRadius);

    if (this.isPaintingStroke) {
      const now = performance.now();
      const moveDist = _hitPoint.distanceTo(this.lastStrokeWorldPos);
      const minSpacing = Math.max(2.0, reticleRadius * 0.45);

      if (moveDist >= minSpacing && now - this.lastStrokeTime > 45) {
        const dtSec = Math.max(0.016, (now - this.lastStrokeTime) / 1000);
        _vec3A.copy(_hitPoint).sub(this.lastStrokeWorldPos).divideScalar(dtSec).multiplyScalar(0.25);
        if (_vec3A.length() > 6.5) _vec3A.setLength(6.5);

        this.engine.placeWithPen(
          this.penConfig,
          [_hitPoint.x, _hitPoint.y, _hitPoint.z],
          [_vec3A.x, _vec3A.y, _vec3A.z],
          true
        );

        this.lastStrokeWorldPos.copy(_hitPoint);
        this.lastStrokeTime = now;
        this.emitTelemetryNow();
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.engine.spacecraftActive) {
      this.spacecraftDragActive = false;
      this.lastCameraActivityMs = performance.now();
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }
    if (this.engine.planetViewMode === 'planet_surface') {
      this.surfaceDragActive = false;
      this.lastCameraActivityMs = performance.now();
      this.renderer.domElement.style.cursor = 'grab';
      if (e.button === 0 || e.pointerType === 'touch') {
        const dx = e.clientX - this.pointerDownPos.x;
        const dy = e.clientY - this.pointerDownPos.y;
        const tapThresholdSq = e.pointerType === 'touch' ? 144 : 36;
        if (dx * dx + dy * dy < tapThresholdSq) {
          this.handleObjectPick(e.clientX, e.clientY, e.pointerType === 'touch', true);
        }
      }
      return;
    }

    if (this.isPaintingStroke) {
      this.isPaintingStroke = false;
      return;
    }

    if (this.activeTool === 'orbit' && (e.button === 0 || e.pointerType === 'touch')) {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      const tapThresholdSq = e.pointerType === 'touch' ? 144 : 25;
      if (dx * dx + dy * dy < tapThresholdSq) {
        this.handleObjectPick(e.clientX, e.clientY, e.pointerType === 'touch');
      }
    }
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    if (this.engine.planetViewMode === 'planet_surface') {
      const hit = this.handleObjectPick(e.clientX, e.clientY, false, true);
      if (!hit || !this.engine.inspectedId) return;
      if (
        this.engine.inspectedKind === 'star' &&
        this.engine.selectedPlanetId &&
        !(
          this.engine.inspectedId === this.trackedPlanetStarId &&
          this.engine.selectedPlanetId === this.trackedPlanetId
        )
      ) {
        this.enterPlanetOrbit(this.engine.inspectedId, this.engine.selectedPlanetId);
      } else {
        this.exitPlanetView(false);
        this.focusOnInspected();
      }
      return;
    }

    if (this.activeTool !== 'orbit') return;
    this.handleObjectPick(e.clientX, e.clientY, false);
    if (this.engine.inspectedId) {
      this.focusOnInspected();
    }
  };

  private computeDefaultPlacementVelocity(pos: THREE.Vector3): [number, number, number] {
    const r = Math.hypot(pos.x, pos.z);
    if (r < 0.5) return [0, 0, 0];
    const spd = 1.6;
    return [(-pos.z / r) * spd, 0, (pos.x / r) * spd];
  }

  private handleObjectPick(
    clientX: number,
    clientY: number,
    isTouch = false,
    preserveOnMiss = false
  ): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return false;
    }
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    const inSurface = this.engine.planetViewMode === 'planet_surface';
    const camDist = this.camera.position.distanceTo(this.controls.target);

    // 1. Extreme Close-Range 3D Planet Raycast + Sky Sibling Planet Projection
    if (this.pickFilter !== 'galaxy' && (this.detailBundles.size > 0 || inSurface)) {
      this.planetPickScratch.length = 0;
      for (const bundle of this.detailBundles.values()) {
        if (!bundle.planetsGroup.visible) continue;
        for (let p = 0; p < bundle.planetMeshes.length; p += 1) {
          const pm = bundle.planetMeshes[p];
          const uData = pm.userData as { starId?: string; planetId?: string };
          if (
            inSurface &&
            uData.starId === this.trackedPlanetStarId &&
            uData.planetId === this.trackedPlanetId
          ) {
            continue;
          }
          if (pm.visible) this.planetPickScratch.push(pm);
        }
      }
      if (this.planetPickScratch.length > 0) {
        _raycaster.setFromCamera(_mouseNdc, this.camera);
        const hits = _raycaster.intersectObjects(this.planetPickScratch, false);
        if (hits.length > 0) {
          const hitData = hits[0].object.userData as { starId?: string; planetId?: string };
          if (hitData?.starId && hitData?.planetId) {
            this.engine.inspectedKind = 'star';
            this.engine.inspectedId = hitData.starId;
            this.engine.selectedPlanetId = hitData.planetId;
            this.onPlanetPicked?.(hitData.starId, hitData.planetId);
            this.emitTelemetryNow();
            return true;
          }
        }
      }

      if (inSurface && this.trackedPlanetStarId) {
        const hostStar = this.engine.stars.find((s) => s.id === this.trackedPlanetStarId);
        if (hostStar) {
          let bestPlanetId: string | null = null;
          let bestPlanetScore = (isTouch ? 1.45 : 1.0) * 0.055;
          for (const p of hostStar.planets) {
            if (p.id === this.trackedPlanetId) continue;
            this.computePlanetWorldPos(hostStar, p, _vec3A);
            _vec3A.project(this.camera);
            if (_vec3A.z > 1 || _vec3A.z < -1) continue;
            const d = Math.hypot(_vec3A.x - _mouseNdc.x, _vec3A.y - _mouseNdc.y);
            if (d < bestPlanetScore) {
              bestPlanetScore = d;
              bestPlanetId = p.id;
            }
          }
          if (bestPlanetId) {
            this.engine.inspectedKind = 'star';
            this.engine.inspectedId = hostStar.id;
            this.engine.selectedPlanetId = bestPlanetId;
            this.onPlanetPicked?.(hostStar.id, bestPlanetId);
            this.emitTelemetryNow();
            return true;
          }
        }
      }
    }

    const preferStar =
      inSurface ||
      this.pickFilter === 'star' ||
      (this.pickFilter === 'auto' && camDist < 120);

    let bestId: string | null = null;
    let bestKind: 'star' | 'galaxy' | null = null;
    let bestWinnerDist = Infinity;
    const hitPad = isTouch ? 1.45 : 1.0;

    if (preferStar) {
      let bestScore = (camDist < 4.0 ? 0.1 : 0.075) * hitPad;
      for (const s of this.engine.stars) {
        _vec3A.set(s.x, s.y, s.z);
        const worldDist = _vec3A.distanceTo(this.camera.position);
        if (!inSurface && worldDist > camDist * 2.6 + 80) continue;
        _vec3A.project(this.camera);
        if (_vec3A.z > 1 || _vec3A.z < -1) continue;
        const d = Math.hypot(_vec3A.x - _mouseNdc.x, _vec3A.y - _mouseNdc.y);
        if (d < bestScore) {
          bestScore = d;
          bestWinnerDist = d;
          bestId = s.id;
          bestKind = 'star';
        }
      }

      // O(1)-bucketed screen-ray virtual star picking (works on both Desktop & Mobile 3D Hybrid)
      if (
        this.gpuActiveStarDrawCount > 0 &&
        (inSurface || this.pickFilter === 'star' || camDist < 120)
      ) {
        _raycaster.setFromCamera(_mouseNdc, this.camera);
        const rayOrigin = {
          x: _raycaster.ray.origin.x,
          y: _raycaster.ray.origin.y,
          z: _raycaster.ray.origin.z,
        };
        const rayDir = {
          x: _raycaster.ray.direction.x,
          y: _raycaster.ray.direction.y,
          z: _raycaster.ray.direction.z,
        };
        const projectToNdc = (wx: number, wy: number, wz: number) => {
          _vec3A.set(wx, wy, wz).project(this.camera);
          return { nx: _vec3A.x, ny: _vec3A.y, nz: _vec3A.z };
        };

        let bestGpuGalIdx = -1;
        let bestGpuSlotIdx = -1;

        for (let gi = 0; gi < this.engine.galaxies.length; gi += 1) {
          const g = this.engine.galaxies[gi];
          if (!this.gpuGalAllocMap.has(gi)) continue;
          const distCam = Math.hypot(
            g.x - this.camera.position.x,
            g.y - this.camera.position.y,
            g.z - this.camera.position.z
          );
          if (!inSurface && distCam > Math.max(260, camDist * 2.5 + g.radius * 2.5)) continue;
          _vec3A.set(g.x, g.y, g.z).project(this.camera);
          if (_vec3A.z > 1 || _vec3A.z < -1) continue;
          const ndcRadius = (g.radius * 1.45) / Math.max(4, distCam * 0.65);
          if (
            Math.hypot(_vec3A.x - _mouseNdc.x, _vec3A.y - _mouseNdc.y) >
            ndcRadius + 0.14 * hitPad
          ) {
            continue;
          }

          let tDx = 0;
          let tDy = 0;
          let tDz = 0;
          let tStr = 0;
          const pIdx = this.engine.interactingNeighborIdx[gi];
          if (pIdx >= 0 && this.engine.galaxies[pIdx]) {
            const p = this.engine.galaxies[pIdx];
            const len = Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) || 1;
            tDx = (p.x - g.x) / len;
            tDy = (p.y - g.y) / len;
            tDz = (p.z - g.z) / len;
            tStr = g.tidalHeat ?? 0;
          }

          const picked = pickGalaxyVirtualStarByScreen(
            g,
            this.engine.galSpinPhase[gi] ?? 0,
            rayOrigin,
            rayDir,
            projectToNdc,
            _mouseNdc.x,
            _mouseNdc.y,
            bestScore,
            this.engine.deletedVirtualKeys,
            this.engine.persistentVirtualKeys,
            tDx,
            tDy,
            tDz,
            tStr
          );
          if (picked && picked.score < bestScore) {
            bestScore = picked.score;
            bestWinnerDist = picked.score;
            bestGpuGalIdx = gi;
            bestGpuSlotIdx = picked.slotIdx;
          }
        }

        if (bestGpuGalIdx >= 0 && bestGpuSlotIdx >= 0) {
          const g = this.engine.galaxies[bestGpuGalIdx];
          const promoted = this.engine.promoteVirtualStar(g.id, bestGpuSlotIdx, true);
          if (promoted) {
            bestId = promoted.id;
            bestKind = 'star';
          }
        }
      }
    }

    if ((!bestId || (inSurface && bestWinnerDist > 0.032)) && this.pickFilter !== 'star') {
      let bestScore = Math.min(bestWinnerDist, 0.085 * hitPad);
      for (const g of this.engine.galaxies) {
        _vec3A.set(g.x, g.y, g.z).project(this.camera);
        if (_vec3A.z > 1 || _vec3A.z < -1) continue;
        const d = Math.hypot(_vec3A.x - _mouseNdc.x, _vec3A.y - _mouseNdc.y);
        if (d < bestScore) {
          bestScore = d;
          bestWinnerDist = d;
          bestId = g.id;
          bestKind = 'galaxy';
        }
      }
    }

    if (!bestId && this.pickFilter === 'auto') {
      let bestScore = 0.07 * hitPad;
      for (const s of this.engine.stars) {
        _vec3A.set(s.x, s.y, s.z).project(this.camera);
        if (_vec3A.z > 1 || _vec3A.z < -1) continue;
        const d = Math.hypot(_vec3A.x - _mouseNdc.x, _vec3A.y - _mouseNdc.y);
        if (d < bestScore) {
          bestScore = d;
          bestId = s.id;
          bestKind = 'star';
        }
      }
    }

    if (!bestId && preserveOnMiss) {
      return false;
    }

    this.engine.inspectedId = bestId;
    this.engine.inspectedKind = bestKind;
    if (bestKind !== 'star') {
      this.engine.selectedPlanetId = null;
    } else if (bestId) {
      const obj = this.engine.getInspectedObject();
      this.engine.selectedPlanetId = obj?.planets?.[0]?.id ?? null;
    }
    if (!bestId) this.followSelectedId = null;
    this.emitTelemetryNow();
    return Boolean(bestId);
  }

  public setTool(tool: InteractionTool, penConfig?: PenConfig): void {
    this.activeTool = tool;
    if (penConfig) this.penConfig = { ...penConfig };

    if (tool === 'paint') {
      this.controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
      this.controls.touches = {
        ONE: null as unknown as THREE.TOUCH,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      this.renderer.domElement.style.cursor = 'crosshair';
    } else {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      this.controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      this.brushReticle.visible = false;
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  public setPickFilter(filter: PickFilter): void {
    this.pickFilter = filter;
  }

  public setShowDarkMatter(enabled: boolean): void {
    this.showDarkMatter = enabled;
    this.darkMatterLines.visible = enabled;
  }

  private getTargetBaseDpr(): number {
    if (this.isSoftwareGl || this.isMobileActive) return 1;
    const cap = getQualityDprCap(this.graphicsConfig.qualityPreset);
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  private applyEffectivePixelRatio(dpr: number): void {
    const minDpr = this.engine.planetViewMode === 'planet_surface' ? 1.0 : 0.65;
    const safeDpr = THREE.MathUtils.clamp(dpr, minDpr, 2.0);
    if (Math.abs(safeDpr - this.appliedDpr) < 0.04) return;
    this.appliedDpr = safeDpr;
    this.renderer.setPixelRatio(safeDpr);
    this.renderer.setSize(this.lastViewportW, this.lastViewportH, false);
    if (this.composer) {
      this.composer.setPixelRatio(safeDpr);
    }
    this.allStarsMat.uniforms.uPixelRatio.value = safeDpr;
    this.gpuGalaxyMat.uniforms.uPixelRatio.value = safeDpr;
    this.spiralDustMat.uniforms.uPixelRatio.value = safeDpr;
    if (this.bgStarsMat) {
      this.bgStarsMat.uniforms.uPixelRatio.value = safeDpr;
    }
    if (this.planetBeaconMat) {
      this.planetBeaconMat.uniforms.uPixelRatio.value = safeDpr;
    }
  }

  public setGraphicsConfig(config: GraphicsConfig): void {
    const prevMobile = this.isMobileActive;
    const prevPreset = this.graphicsConfig.qualityPreset;
    const prevDynRes = this.graphicsConfig.dynamicResolution !== false;
    this.graphicsConfig = { ...config };
    this.isMobileActive = this.computeIsMobileEffective();
    this.engine.isMobileActive = this.isMobileActive;

    const nextDynRes = this.graphicsConfig.dynamicResolution !== false;
    if (
      prevMobile !== this.isMobileActive ||
      prevPreset !== this.graphicsConfig.qualityPreset ||
      prevDynRes !== nextDynRes
    ) {
      this.dynamicResScale = 1.0;
      if (!this.adViewportOverride) {
        this.applyEffectivePixelRatio(this.getTargetBaseDpr());
      }
      this.engine.renderDirty = true;
      if (prevMobile !== this.isMobileActive) {
        this.engine.gpuPoolDirty = true;
      }
    }

    this.applyGraphicsStateToPipeline();
    this.emitTelemetryNow();
  }

  private applyGraphicsStateToPipeline(): void {
    const pr = this.renderer.getPixelRatio();
    const exp = THREE.MathUtils.clamp(this.graphicsConfig.exposure ?? 1.1, 0.35, 2.4);
    this.renderer.toneMappingExposure = exp;
    const haloScale = this.graphicsConfig.bloomEnabled ? 1.0 : 0.48;
    this.allStarsMat.uniforms.uPixelRatio.value = pr;
    this.allStarsMat.uniforms.uDiffractionSpikes.value =
      this.graphicsConfig.diffractionSpikes && !this.isMobileActive ? 1.0 : 0.0;
    this.allStarsMat.uniforms.uHaloScale.value = haloScale;
    this.gpuGalaxyMat.uniforms.uPixelRatio.value = pr;
    this.gpuGalaxyMat.uniforms.uDiffractionSpikes.value =
      this.graphicsConfig.diffractionSpikes && !this.isMobileActive ? 1.0 : 0.0;
    this.gpuGalaxyMat.uniforms.uHaloScale.value = haloScale;
    this.spiralDustMat.uniforms.uPixelRatio.value = pr;
    if (this.bgStarsMat) {
      this.bgStarsMat.uniforms.uPixelRatio.value = pr;
    }

    this.nebulaMesh.visible = this.graphicsConfig.nebulaBackdrop;
    const lensEnabledVal = this.graphicsConfig.gravitationalLensing ? 1.0 : 0.0;
    const falseColorVal = this.graphicsConfig.falseColorWavelength ? 1.0 : 0.0;
    this.bgStarsMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.nebulaMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.allStarsMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.gpuGalaxyMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.spiralDustMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.allStarsMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.gpuGalaxyMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.spiralDustMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.bgStarsMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.nebulaMat.uniforms.uFalseColorMode.value = falseColorVal;

    // Unified real individual GPU stars everywhere (NO 2D galaxy impostor sprites!)
    this.gpuGalaxyPoints.visible = true;
    this.spiralDustPoints.visible = !this.isMobileActive && this.graphicsConfig.dustLanesEnabled;
    this.mobileLensGroup.visible =
      this.isMobileActive && this.graphicsConfig.gravitationalLensing;

    if (this.bloomPass) {
      this.bloomPass.enabled = !this.isMobileActive && this.graphicsConfig.bloomEnabled;
      this.bloomPass.strength = Math.min(1.45, this.graphicsConfig.bloomStrength * 1.0);
      this.bloomPass.radius = 0.44;
      this.bloomPass.threshold = 0.28;
    }
    if (this.lensingPass) {
      this.lensingPass.enabled = !this.isMobileActive && this.graphicsConfig.gravitationalLensing;
      this.lensingPass.uniforms.uEnabled.value = lensEnabledVal;
      this.lensingPass.uniforms.uStrength.value = this.graphicsConfig.lensingStrength;
    }
    if (this.chromaticPass) {
      this.chromaticPass.uniforms.uChromatic.value =
        this.graphicsConfig.chromaticAberration && !this.isMobileActive ? 1.0 : 0.0;
    }
  }

  public setWavelengthBands(bands: WavelengthBand[]): void {
    this.wavelengthBands = bands.length > 0 ? [...bands] : ['optical'];
    this.wavelengthMask = computeWavelengthMask(this.wavelengthBands);
    this.allStarsMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.gpuGalaxyMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.spiralDustMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.bgStarsMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.nebulaMat.uniforms.uWavelengthMask.value = this.wavelengthMask;

    const hasRadio = (this.wavelengthMask & 16) !== 0;
    const hasGamma = (this.wavelengthMask & 32) !== 0;
    const hasXray = (this.wavelengthMask & 8) !== 0;
    const hasInfrared = (this.wavelengthMask & 2) !== 0;
    const hasUV = (this.wavelengthMask & 4) !== 0;

    if (hasRadio) {
      this.filamentMat.color.setHex(0x14b8a6);
    } else if (hasGamma) {
      this.filamentMat.color.setHex(0xd946ef);
    } else if (hasXray) {
      this.filamentMat.color.setHex(0x38bdf8);
    } else if (hasInfrared) {
      this.filamentMat.color.setHex(0xf59e0b);
    } else if (hasUV) {
      this.filamentMat.color.setHex(0x8b5cf6);
    } else {
      this.filamentMat.color.setHex(0x4f46e5);
    }
  }

  private computePlanetWorldPos(star: StarEntity, planet: PlanetOrbit, out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      star.x + Math.cos(planet.angle) * planet.semiMajorAxis,
      star.y + Math.sin(planet.angle) * planet.semiMajorAxis * Math.sin(planet.inclination),
      star.z + Math.sin(planet.angle) * planet.semiMajorAxis
    );
  }

  private computeMoonWorldPos(
    star: StarEntity,
    planet: PlanetOrbit,
    moon: MoonOrbit,
    out: THREE.Vector3
  ): THREE.Vector3 {
    this.computePlanetWorldPos(star, planet, out);
    computeMoonLocalPosRp(moon, _moonPosScratch);
    out.x += _moonPosScratch[0] * planet.radius;
    out.y += _moonPosScratch[1] * planet.radius;
    out.z += _moonPosScratch[2] * planet.radius;
    return out;
  }

  private getTrackedPlanet(): { star: StarEntity; planet: PlanetOrbit } | null {
    if (!this.trackedPlanetStarId || !this.trackedPlanetId) return null;
    const star = this.engine.stars.find((s) => s.id === this.trackedPlanetStarId);
    if (!star) return null;
    const planet = star.planets.find((p) => p.id === this.trackedPlanetId);
    if (!planet) return null;
    return { star, planet };
  }

  private getTrackedMoon(): { star: StarEntity; planet: PlanetOrbit; moon: MoonOrbit } | null {
    if (!this.trackedMoonId) return null;
    const base = this.getTrackedPlanet();
    if (!base) return null;
    const moon = (base.planet.moons ?? []).find((m) => m.id === this.trackedMoonId);
    if (!moon) return null;
    return { star: base.star, planet: base.planet, moon };
  }

  public getTrackedPlanetContext(): { star: StarEntity; planet: PlanetOrbit } | null {
    return this.getTrackedPlanet();
  }

  public getTrackedMoonContext(): { star: StarEntity; planet: PlanetOrbit; moon: MoonOrbit } | null {
    return this.getTrackedMoon();
  }

  public setOrbitalAutoTour(enabled: boolean): void {
    this.engine.orbitalAutoTour = enabled;
    this.emitTelemetryNow();
  }

  public setOrbitalIllumination(
    auto: boolean,
    azimuthDeg?: number,
    elevationDeg?: number
  ): void {
    this.engine.orbitalIlluminationAuto = auto;
    if (azimuthDeg !== undefined && Number.isFinite(azimuthDeg)) {
      this.engine.orbitalIlluminationAzimuthDeg = Math.max(-180, Math.min(180, azimuthDeg));
    }
    if (elevationDeg !== undefined && Number.isFinite(elevationDeg)) {
      this.engine.orbitalIlluminationElevationDeg = Math.max(-65, Math.min(65, elevationDeg));
    }
    this.emitTelemetryNow();
  }

  public setShowMagneticFieldLines(show: boolean): void {
    this.engine.showMagneticFieldLines = show;
    this.emitTelemetryNow();
  }

  public setShowMagnetotail(show: boolean): void {
    this.engine.showMagnetotail = show;
    this.emitTelemetryNow();
  }

  public setShowAurora(show: boolean): void {
    this.engine.showAurora = show;
    this.emitTelemetryNow();
  }

  public enterPlanetOrbit(starId: string, planetId: string): void {
    const star = this.engine.stars.find((s) => s.id === starId);
    const planet = star?.planets.find((p) => p.id === planetId);
    if (!star || !planet) return;

    const wasSurface = this.engine.planetViewMode === 'planet_surface';
    this.engine.inspectedKind = 'star';
    this.engine.inspectedId = starId;
    this.engine.selectedPlanetId = planetId;
    this.trackedPlanetStarId = starId;
    this.trackedPlanetId = planetId;
    this.trackedMoonId = null;
    this.heroHostPlanetGroup.visible = false;
    this.engine.planetViewMode = 'planet_orbit';
    this.engine.orbitalAutoTour = true;
    this.surfaceDragActive = false;

    this.computePlanetWorldPos(star, planet, _planetPos);
    this.lastTrackedPlanetPos.copy(_planetPos);
    this.hasLastTrackedPlanetPos = true;

    this.camera.up.set(0, 1, 0);
    if (this.camera.fov !== 52) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
    this.controls.enabled = !this.adDirectorActive;
    const approachScale = planet.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE;
    this.controls.minDistance = planet.radius * approachScale;
    this.followSelectedId = null;

    if (wasSurface) {
      const spin = planet.axialSpinAngle ?? 0;
      _surfNormal.copy(this.surfaceLocalNormal).applyAxisAngle(_upAxis, spin).normalize();
      this.controls.target.copy(_planetPos);
      this.camera.position.copy(_planetPos).addScaledVector(_surfNormal, planet.radius * (approachScale + 0.55));
      this.flyTargetPos = null;
      this.flyDistanceTarget = planet.radius * Math.max(1.38, approachScale + 0.45);
    } else {
      this.flyTargetPos = _planetPos.clone();
      this.flyDistanceTarget = planet.radius * Math.max(1.38, approachScale + 0.45);
    }

    this.renderer.domElement.style.cursor = this.activeTool === 'paint' ? 'crosshair' : 'grab';
    this.emitTelemetryNow();
  }

  public enterPlanetSurface(starId: string, planetId: string): void {
    const star = this.engine.stars.find((s) => s.id === starId);
    const planet = star?.planets.find((p) => p.id === planetId);
    if (!star || !planet) return;

    this.engine.inspectedKind = 'star';
    this.engine.inspectedId = starId;
    this.engine.selectedPlanetId = planetId;
    this.trackedPlanetStarId = starId;
    this.trackedPlanetId = planetId;
    this.trackedMoonId = null;
    this.heroHostPlanetGroup.visible = false;
    this.engine.planetViewMode = 'planet_surface';
    this.engine.orbitalAutoTour = false;

    // Land near golden sunlit twilight-day belt (~24 deg above horizon) so atmosphere, sun, planets & deep sky glow together
    this.computePlanetWorldPos(star, planet, _planetPos);
    _sunDir.set(star.x, star.y, star.z).sub(_planetPos).normalize();
    _surfEast.set(-_sunDir.z, 0, _sunDir.x);
    if (_surfEast.lengthSq() < 1e-4) _surfEast.set(1, 0, 0);
    _surfEast.normalize();
    const worldStartNormal = _vec3B
      .copy(_sunDir)
      .multiplyScalar(0.36)
      .addScaledVector(_upAxis, 0.56)
      .addScaledVector(_surfEast, 0.74)
      .normalize();
    const spin = planet.axialSpinAngle ?? 0;
    this.surfaceLocalNormal.copy(worldStartNormal).applyAxisAngle(_upAxis, -spin).normalize();

    this.surfaceAzimuthRad = 0;
    this.surfaceElevationRad = THREE.MathUtils.degToRad(42);
    this.surfaceFov = 56;
    this.engine.surfaceFovDeg = 56;
    this.camera.fov = this.surfaceFov;
    this.camera.updateProjectionMatrix();

    this.controls.enabled = false;
    this.followSelectedId = null;
    this.flyTargetPos = null;
    this.flyDistanceTarget = null;
    this.surfaceDragActive = false;
    this.lastTrackedPlanetPos.copy(_planetPos);
    this.hasLastTrackedPlanetPos = true;

    this.dynamicResScale = 1.0;
    if (!this.adViewportOverride) {
      this.applyEffectivePixelRatio(this.getTargetBaseDpr());
    }
    this.renderer.domElement.style.cursor = 'grab';
    this.emitTelemetryNow();
  }

  public enterMoonOrbit(starId: string, planetId: string, moonId: string): void {
    const star = this.engine.stars.find((s) => s.id === starId);
    const planet = star?.planets.find((p) => p.id === planetId);
    const moon = planet?.moons?.find((m) => m.id === moonId);
    if (!star || !planet || !moon) return;

    const wasSurface =
      this.engine.planetViewMode === 'planet_surface' && this.trackedMoonId === moonId;
    this.engine.inspectedKind = 'star';
    this.engine.inspectedId = starId;
    this.engine.selectedPlanetId = planetId;
    this.trackedPlanetStarId = starId;
    this.trackedPlanetId = planetId;
    this.trackedMoonId = moonId;
    this.engine.planetViewMode = 'planet_orbit';
    this.engine.orbitalAutoTour = true;
    this.surfaceDragActive = false;

    const moonWorldPos = _vec3D;
    this.computeMoonWorldPos(star, planet, moon, moonWorldPos);
    const moonWorldRadius = Math.max(1e-6, planet.radius * moon.radius);
    this.lastTrackedPlanetPos.copy(moonWorldPos);
    this.hasLastTrackedPlanetPos = true;

    this.camera.up.set(0, 1, 0);
    if (this.camera.fov !== 52) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
    this.controls.enabled = !this.adDirectorActive;
    this.controls.minDistance = moonWorldRadius * 1.45;
    this.followSelectedId = null;

    const mx = _moonPosScratch[0];
    const mz = _moonPosScratch[2];
    const mSpin = moon.tidallyLocked ? Math.atan2(-mz, -mx) : moon.axialSpinAngle ?? 0;

    if (wasSurface) {
      _surfNormal.copy(this.surfaceLocalNormal).applyAxisAngle(_upAxis, mSpin).normalize();
      this.controls.target.copy(moonWorldPos);
      this.camera.position.copy(moonWorldPos).addScaledVector(_surfNormal, moonWorldRadius * 3.1);
      this.flyTargetPos = null;
      this.flyDistanceTarget = moonWorldRadius * 3.1;
    } else {
      // Frame moon with the giant host planet visible behind it
      const awayDir = _vec3A.set(mx, _moonPosScratch[1] * 0.4 + 0.35, mz);
      if (awayDir.lengthSq() < 1e-5) awayDir.set(1, 0.35, 0);
      awayDir.normalize();
      this.controls.target.copy(moonWorldPos);
      this.camera.position.copy(moonWorldPos).addScaledVector(awayDir, moonWorldRadius * 3.3);
      this.flyTargetPos = null;
      this.flyDistanceTarget = moonWorldRadius * 3.1;
    }

    this.renderer.domElement.style.cursor = this.activeTool === 'paint' ? 'crosshair' : 'grab';
    this.emitTelemetryNow();
  }

  public enterMoonSurface(starId: string, planetId: string, moonId: string): void {
    const star = this.engine.stars.find((s) => s.id === starId);
    const planet = star?.planets.find((p) => p.id === planetId);
    const moon = planet?.moons?.find((m) => m.id === moonId);
    if (!star || !planet || !moon) return;

    this.engine.inspectedKind = 'star';
    this.engine.inspectedId = starId;
    this.engine.selectedPlanetId = planetId;
    this.trackedPlanetStarId = starId;
    this.trackedPlanetId = planetId;
    this.trackedMoonId = moonId;
    this.engine.planetViewMode = 'planet_surface';
    this.engine.orbitalAutoTour = false;

    const moonWorldPos = _vec3D;
    this.computePlanetWorldPos(star, planet, _planetPos);
    computeMoonLocalPosRp(moon, _moonPosScratch);
    const mx = _moonPosScratch[0];
    const my = _moonPosScratch[1];
    const mz = _moonPosScratch[2];
    moonWorldPos.set(
      _planetPos.x + mx * planet.radius,
      _planetPos.y + my * planet.radius,
      _planetPos.z + mz * planet.radius
    );

    // Land on the sub-planet hemisphere so the giant host planet & rings loom ~36° above the horizon
    const toPlanet = _vec3A.set(-mx, -my, -mz).normalize();
    _surfEast.crossVectors(_upAxis, toPlanet);
    if (_surfEast.lengthSq() < 1e-4) _surfEast.set(1, 0, 0);
    _surfEast.normalize();

    const worldStartNormal = _vec3B
      .copy(toPlanet)
      .multiplyScalar(0.62)
      .addScaledVector(_upAxis, 0.72)
      .addScaledVector(_surfEast, 0.28)
      .normalize();

    const mSpin = moon.tidallyLocked ? Math.atan2(-mz, -mx) : moon.axialSpinAngle ?? 0;
    this.surfaceLocalNormal.copy(worldStartNormal).applyAxisAngle(_upAxis, -mSpin).normalize();

    // Compute exact azimuth & elevation pointing directly at the giant host planet center
    _surfEast.crossVectors(_upAxis, worldStartNormal);
    if (_surfEast.lengthSq() < 1e-6) _surfEast.set(1, 0, 0);
    _surfEast.normalize();
    _surfNorth.crossVectors(worldStartNormal, _surfEast).normalize();
    const pOnNormal = THREE.MathUtils.clamp(toPlanet.dot(worldStartNormal), -0.95, 0.95);
    const pOnNorth = toPlanet.dot(_surfNorth);
    const pOnEast = toPlanet.dot(_surfEast);
    this.surfaceAzimuthRad = Math.atan2(pOnEast, pOnNorth);
    this.surfaceElevationRad = THREE.MathUtils.clamp(
      Math.asin(pOnNormal),
      THREE.MathUtils.degToRad(12),
      THREE.MathUtils.degToRad(68)
    );

    this.surfaceFov = 58;
    this.engine.surfaceFovDeg = 58;
    this.camera.fov = this.surfaceFov;
    this.camera.updateProjectionMatrix();

    this.controls.enabled = false;
    this.followSelectedId = null;
    this.flyTargetPos = null;
    this.flyDistanceTarget = null;
    this.surfaceDragActive = false;
    this.lastTrackedPlanetPos.copy(moonWorldPos);
    this.hasLastTrackedPlanetPos = true;

    this.dynamicResScale = 1.0;
    if (!this.adViewportOverride) {
      this.applyEffectivePixelRatio(this.getTargetBaseDpr());
    }
    this.renderer.domElement.style.cursor = 'grab';
    this.emitTelemetryNow();
  }

  public exitPlanetView(restoreOrbitDist = true): void {
    const wasSurface = this.engine.planetViewMode === 'planet_surface';
    const prevStarId = this.trackedPlanetStarId;

    this.engine.planetViewMode = 'none';
    this.engine.orbitalAutoTour = false;
    this.trackedPlanetStarId = null;
    this.trackedPlanetId = null;
    this.trackedMoonId = null;
    this.hasLastTrackedPlanetPos = false;
    this.surfaceDragActive = false;
    this.heroPlanetGroup.visible = false;
    this.heroHostPlanetGroup.visible = false;
    this.heroHostStarGroup.visible = false;
    this.heroCompanionStarGroup.visible = false;

    this.camera.up.set(0, 1, 0);
    if (this.camera.fov !== 52) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
    this.controls.enabled = !this.adDirectorActive;
    this.controls.minDistance = MIN_CAMERA_DISTANCE;
    this.renderer.domElement.style.cursor = this.activeTool === 'paint' ? 'crosshair' : 'grab';

    if (restoreOrbitDist) {
      const host = prevStarId ? this.engine.stars.find((s) => s.id === prevStarId) : null;
      if (host) {
        this.controls.target.set(host.x, host.y, host.z);
        if (wasSurface) {
          this.camera.position.set(host.x, host.y + 0.028, host.z + 0.056);
        } else {
          this.flyTargetPos = new THREE.Vector3(host.x, host.y, host.z);
          this.flyDistanceTarget = Math.max(0.055, this.camera.position.distanceTo(this.controls.target));
        }
      }
    }

    this.emitTelemetryNow();
  }

  public flyToScale(scale: CosmicScale): void {
    if (this.engine.planetViewMode !== 'none') {
      this.exitPlanetView(false);
    }
    this.followSelectedId = null;
    this.flyDistanceTarget = SCALE_CAMERA_TARGETS[scale];
    if (scale === 'stellar' && this.engine.stars.length > 0) {
      const targetStar =
        this.engine.stars.find((s) => s.planets.length > 0) ??
        this.engine.stars.find((s) => !s.isGalaxyCore) ??
        this.engine.stars[0];
      this.flyTargetPos = new THREE.Vector3(targetStar.x, targetStar.y, targetStar.z);
    } else if (scale === 'galaxy' && this.engine.galaxies.length > 0) {
      const g = this.engine.galaxies[0];
      this.flyTargetPos = new THREE.Vector3(g.x, g.y, g.z);
    } else {
      this.flyTargetPos = new THREE.Vector3(0, 0, 0);
    }
  }

  public focusOnInspected(zoomDistanceOverride?: number): void {
    const info = this.engine.getInspectedObject();
    if (!info) return;
    if (this.engine.planetViewMode !== 'none') {
      this.exitPlanetView(false);
    }
    this.followSelectedId = info.id;
    this.flyTargetPos = new THREE.Vector3(...info.position);
    if (zoomDistanceOverride !== undefined) {
      this.flyDistanceTarget = zoomDistanceOverride;
    } else if (info.kind === 'star') {
      const maxOrbit = (info.planets ?? []).reduce((m, p) => Math.max(m, p.semiMajorAxis), 0);
      this.flyDistanceTarget =
        info.planets && info.planets.length > 0
          ? Math.min(1.25, Math.max(0.048, maxOrbit * 2.35))
          : 0.095;
    } else {
      this.flyDistanceTarget = Math.max(24, (info.radius ?? 24) * 2.1);
    }
  }

  public selectAndFocusById(kind: 'star' | 'galaxy', id: string, zoomOverride?: number): void {
    if (this.engine.planetViewMode !== 'none') {
      this.exitPlanetView(false);
    }
    this.engine.inspectedKind = kind;
    this.engine.inspectedId = id;
    if (kind === 'star') {
      const info = this.engine.getInspectedObject();
      this.engine.selectedPlanetId = info?.planets?.[0]?.id ?? null;
    } else {
      this.engine.selectedPlanetId = null;
    }
    this.focusOnInspected(zoomOverride);
    this.emitTelemetryNow();
  }

  public syncCameraFromEngine(): void {
    if (this.engine.planetViewMode !== 'none') {
      this.exitPlanetView(false);
    }
    this.followSelectedId = null;
    this.flyTargetPos = null;
    this.flyDistanceTarget = null;
    this.controls.target.set(...this.engine.cameraTarget);
    const dir = _vec3A.set(0, 0.45, 0.89).normalize();
    this.camera.position
      .copy(this.controls.target)
      .addScaledVector(dir, this.engine.cameraDistance);
    this.controls.update();
  }

  public getCanvasElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public setOnBeforeFrame(cb: ((deltaSec: number) => void) | null): void {
    this.onBeforeFrame = cb;
  }

  public setOnFrameRendered(cb: ((deltaSec: number) => void) | null): void {
    this.onFrameRendered = cb;
  }

  public setAdDirectorMode(active: boolean): void {
    this.adDirectorActive = active;
    if (active) {
      this.followSelectedId = null;
      this.flyTargetPos = null;
      this.flyDistanceTarget = null;
      this.controls.enabled = false;
    } else if (this.engine.planetViewMode !== 'planet_surface') {
      this.controls.enabled = true;
    }
  }

  public setExternalRenderPaused(paused: boolean): void {
    this.externalRenderPaused = paused;
    this.lastFrameMs = performance.now();
  }

  /**
   * Advances simulation by an exact fixed deltaSec and renders one complete full-quality frame
   * using deterministic elapsedSec so offline video export is 100% locked to 30fps with zero stutter.
   */
  public renderDeterministicFrame(
    deltaSec: number,
    elapsedSec: number,
    applyCameraForFrame?: () => void
  ): void {
    if (this.disposed) return;

    this.engine.advance(deltaSec);

    if (applyCameraForFrame) {
      applyCameraForFrame();
    }

    if (this.engine.planetViewMode === 'planet_surface') {
      const tracked = this.getTrackedPlanet();
      if (tracked) {
        const { star, planet } = tracked;
        this.computePlanetWorldPos(star, planet, _planetPos);
        const spin = planet.axialSpinAngle ?? 0;
        _surfNormal.copy(this.surfaceLocalNormal).applyAxisAngle(_upAxis, spin).normalize();
        const eyeRadius = planet.radius * 1.008;
        this.camera.position.copy(_planetPos).addScaledVector(_surfNormal, eyeRadius);

        _surfEast.crossVectors(_upAxis, _surfNormal);
        if (_surfEast.lengthSq() < 1e-6) _surfEast.set(1, 0, 0);
        _surfEast.normalize();
        _surfNorth.crossVectors(_surfNormal, _surfEast).normalize();

        const cosEl = Math.cos(this.surfaceElevationRad);
        const sinEl = Math.sin(this.surfaceElevationRad);
        _surfLook
          .set(0, 0, 0)
          .addScaledVector(_surfNorth, cosEl * Math.cos(this.surfaceAzimuthRad))
          .addScaledVector(_surfEast, cosEl * Math.sin(this.surfaceAzimuthRad))
          .addScaledVector(_surfNormal, sinEl)
          .normalize();

        this.camera.up.copy(_surfNormal);
        this.controls.target
          .copy(this.camera.position)
          .addScaledVector(_surfLook, Math.max(0.002, planet.radius * 1.5));
        this.camera.lookAt(this.controls.target);

        this.engine.surfaceAltitudeKm = Math.round((eyeRadius / planet.radius - 1) * 6371);
        this.engine.surfaceAzimuthDeg = THREE.MathUtils.radToDeg(this.surfaceAzimuthRad);
        this.engine.surfaceElevationDeg = THREE.MathUtils.radToDeg(this.surfaceElevationRad);
      }
    }

    const camDist = this.camera.position.distanceTo(this.controls.target);
    this.engine.cameraDistance = camDist;
    this.engine.cameraTarget = [
      this.controls.target.x,
      this.controls.target.y,
      this.controls.target.z,
    ];

    this.syncSceneFromEngine(camDist, elapsedSec);

    if (this.engine.planetViewMode === 'planet_surface') {
      this.renderSurfaceFisheye();
    } else {
      if (this.composer && !this.isSoftwareGl && !this.isMobileActive) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.heroPlanetGroup.visible) {
        const prevAutoClear = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.clearDepth();
        this.renderer.render(this.heroScene, this.heroCamera);
        this.renderer.autoClear = prevAutoClear;
      }
    }
  }

  public setAdCameraPose(pose: {
    target: [number, number, number];
    distance: number;
    azimuthRad: number;
    elevationRad: number;
    fov?: number;
  }): void {
    const cosEl = Math.cos(pose.elevationRad);
    const sinEl = Math.sin(pose.elevationRad);
    this.controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(
      pose.target[0] + pose.distance * cosEl * Math.cos(pose.azimuthRad),
      pose.target[1] + pose.distance * sinEl,
      pose.target[2] + pose.distance * cosEl * Math.sin(pose.azimuthRad)
    );
    this.camera.lookAt(this.controls.target);
    if (pose.fov !== undefined && Math.abs(this.camera.fov - pose.fov) > 0.05) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    this.followSelectedId = null;
    this.flyTargetPos = null;
    this.flyDistanceTarget = null;
  }

  public setAdPlanetOrbitPose(
    distanceScale: number,
    azimuthRad: number,
    elevationRad: number,
    fov?: number
  ): void {
    const tracked = this.getTrackedPlanet();
    if (!tracked) return;
    const { star, planet } = tracked;
    this.computePlanetWorldPos(star, planet, _planetPos);
    const dist = Math.max(planet.radius * 1.12, planet.radius * distanceScale);
    const cosEl = Math.cos(elevationRad);
    const sinEl = Math.sin(elevationRad);
    this.controls.target.copy(_planetPos);
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(
      _planetPos.x + dist * cosEl * Math.cos(azimuthRad),
      _planetPos.y + dist * sinEl,
      _planetPos.z + dist * cosEl * Math.sin(azimuthRad)
    );
    this.camera.lookAt(_planetPos);
    if (fov !== undefined && Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.lastTrackedPlanetPos.copy(_planetPos);
    this.hasLastTrackedPlanetPos = true;
    this.flyTargetPos = null;
    this.flyDistanceTarget = null;
  }

  public setAdSurfaceLook(azimuthRad: number, elevationRad: number, fov?: number): void {
    this.surfaceAzimuthRad = azimuthRad;
    this.surfaceElevationRad = THREE.MathUtils.clamp(
      elevationRad,
      THREE.MathUtils.degToRad(-8),
      THREE.MathUtils.degToRad(84)
    );
    if (fov !== undefined && Math.abs(this.camera.fov - fov) > 0.05) {
      this.surfaceFov = fov;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Positions the surface observer on the planet's clear night/twilight belt
   * so atmospheric haze stays minimal while the target galaxy arcs cleanly above the horizon.
   * Returns the local azimuth/elevation angles pointing directly toward the galaxy.
   */
  public orientAdSurfaceForGalaxyView(
    targetWorldPos: [number, number, number],
    targetSunElev = -0.17,
    targetGalaxySinEl = 0.46
  ): { azimuthRad: number; elevationRad: number } {
    const tracked = this.getTrackedPlanet();
    if (!tracked) return { azimuthRad: 0, elevationRad: THREE.MathUtils.degToRad(28) };

    const { star, planet } = tracked;
    this.computePlanetWorldPos(star, planet, _planetPos);

    _sunDir.set(star.x - _planetPos.x, star.y - _planetPos.y, star.z - _planetPos.z).normalize();
    _surfLook
      .set(
        targetWorldPos[0] - _planetPos.x,
        targetWorldPos[1] - _planetPos.y,
        targetWorldPos[2] - _planetPos.z
      )
      .normalize();

    const gDotS = _surfLook.dot(_sunDir);
    _surfEast.copy(_sunDir).addScaledVector(_surfLook, -gDotS);
    if (_surfEast.lengthSq() < 1e-4) {
      _surfEast.crossVectors(_upAxis, _surfLook);
      if (_surfEast.lengthSq() < 1e-4) _surfEast.set(1, 0, 0);
    }
    _surfEast.normalize();

    // Orthogonal complement completing right-handed basis (G, S_perp, B)
    _surfNorth.crossVectors(_surfLook, _surfEast).normalize();

    const a = THREE.MathUtils.clamp(targetGalaxySinEl, 0.25, 0.68);
    const sProj = Math.max(0.15, _surfEast.dot(_sunDir));
    let b = (targetSunElev - a * gDotS) / sProj;
    const maxB = Math.sqrt(Math.max(0.05, 0.94 - a * a));
    b = THREE.MathUtils.clamp(b, -maxB, maxB);
    const c = Math.sqrt(Math.max(0.02, 1 - a * a - b * b));

    // Pick sign of c that keeps observer off extreme poles for a flattering horizon line
    const nPosY = a * _surfLook.y + b * _surfEast.y + c * _surfNorth.y;
    const nNegY = a * _surfLook.y + b * _surfEast.y - c * _surfNorth.y;
    const signC = Math.abs(nPosY) <= Math.abs(nNegY) ? c : -c;

    _surfNormal
      .set(0, 0, 0)
      .addScaledVector(_surfLook, a)
      .addScaledVector(_surfEast, b)
      .addScaledVector(_surfNorth, signC)
      .normalize();

    const spin = planet.axialSpinAngle ?? 0;
    this.surfaceLocalNormal.copy(_surfNormal).applyAxisAngle(_upAxis, -spin).normalize();

    _surfEast.crossVectors(_upAxis, _surfNormal);
    if (_surfEast.lengthSq() < 1e-6) _surfEast.set(1, 0, 0);
    _surfEast.normalize();
    _surfNorth.crossVectors(_surfNormal, _surfEast).normalize();

    const gN = _surfLook.dot(_surfNorth);
    const gE = _surfLook.dot(_surfEast);
    const gUp = THREE.MathUtils.clamp(_surfLook.dot(_surfNormal), -1, 1);

    const azimuthRad = Math.atan2(gE, gN);
    const elevationRad = Math.asin(gUp);
    this.surfaceAzimuthRad = azimuthRad;
    this.surfaceElevationRad = elevationRad;
    return { azimuthRad, elevationRad };
  }

  public setAdViewportOverride(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width / 2) * 2);
    const h = Math.max(2, Math.floor(height / 2) * 2);
    this.adViewportOverride = { width: w, height: h };
    this.applyViewportDimensions(w, h, 1);
  }

  public clearAdViewportOverride(): void {
    if (!this.adViewportOverride) return;
    this.adViewportOverride = null;
    this.handleResize();
  }

  private applyViewportDimensions(width: number, height: number, dprOverride?: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.lastViewportW = safeW;
    this.lastViewportH = safeH;
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    if (this.heroCamera) {
      this.heroCamera.aspect = safeW / safeH;
      this.heroCamera.updateProjectionMatrix();
    }
    const baseDpr = this.getTargetBaseDpr();
    const dpr =
      dprOverride !== undefined
        ? dprOverride
        : THREE.MathUtils.clamp(baseDpr * this.dynamicResScale, 0.65, 2.0);
    this.appliedDpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(safeW, safeH, !this.adViewportOverride);
    if (this.composer) {
      this.composer.setSize(safeW, safeH);
      this.composer.setPixelRatio(dpr);
    }
    if (this.surfaceSceneRT) {
      const rtW = Math.max(1, Math.floor(safeW * dpr));
      const rtH = Math.max(1, Math.floor(safeH * dpr));
      this.surfaceSceneRT.setSize(rtW, rtH);
      const desiredFaceRes = this.isSoftwareGl
        ? 384
        : THREE.MathUtils.clamp(Math.ceil(Math.max(rtW, rtH) * 0.7), 640, 1024);
      if (this.fisheyeAtlasRT && desiredFaceRes !== this.fisheyeFaceRes) {
        this.fisheyeFaceRes = desiredFaceRes;
        this.fisheyeAtlasRT.setSize(desiredFaceRes * 3, desiredFaceRes * 2);
      }
    }
    if (this.surfaceComposer) {
      this.surfaceComposer.setSize(safeW, safeH);
      this.surfaceComposer.setPixelRatio(dpr);
    }
    if (this.surfaceBloomPass) {
      this.surfaceBloomPass.resolution.set(safeW, safeH);
    }
    if (this.bloomPass) this.bloomPass.resolution.set(safeW, safeH);
    if (this.lensingPass) {
      this.lensingPass.uniforms.uAspect.value = safeW / safeH;
    }
    if (this.planetBeaconMat) {
      this.planetBeaconMat.uniforms.uPixelRatio.value = dpr;
    }
    this.applyGraphicsStateToPipeline();
  }

  public getCameraPoseSnapshot(): {
    target: [number, number, number];
    position: [number, number, number];
    fov: number;
    planetViewMode: PlanetViewMode;
    trackedStarId: string | null;
    trackedPlanetId: string | null;
    trackedMoonId?: string | null;
    orbitalAutoTour: boolean;
    showMagneticFieldLines: boolean;
    showMagnetotail: boolean;
    showAurora: boolean;
  } {
    return {
      target: [this.controls.target.x, this.controls.target.y, this.controls.target.z],
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      fov: this.camera.fov,
      planetViewMode: this.engine.planetViewMode,
      trackedStarId: this.trackedPlanetStarId,
      trackedPlanetId: this.trackedPlanetId,
      trackedMoonId: this.trackedMoonId,
      orbitalAutoTour: this.engine.orbitalAutoTour,
      showMagneticFieldLines: this.engine.showMagneticFieldLines,
      showMagnetotail: this.engine.showMagnetotail,
      showAurora: this.engine.showAurora,
    };
  }

  public restoreCameraPoseSnapshot(snap: {
    target: [number, number, number];
    position: [number, number, number];
    fov: number;
    planetViewMode: PlanetViewMode;
    trackedStarId: string | null;
    trackedPlanetId: string | null;
    trackedMoonId?: string | null;
    orbitalAutoTour: boolean;
    showMagneticFieldLines: boolean;
    showMagnetotail: boolean;
    showAurora: boolean;
  }): void {
    this.engine.showMagneticFieldLines = snap.showMagneticFieldLines;
    this.engine.showMagnetotail = snap.showMagnetotail;
    this.engine.showAurora = snap.showAurora;

    if (snap.planetViewMode === 'planet_orbit' && snap.trackedStarId && snap.trackedPlanetId) {
      if (snap.trackedMoonId) {
        this.enterMoonOrbit(snap.trackedStarId, snap.trackedPlanetId, snap.trackedMoonId);
      } else {
        this.enterPlanetOrbit(snap.trackedStarId, snap.trackedPlanetId);
      }
      this.engine.orbitalAutoTour = snap.orbitalAutoTour;
    } else if (snap.planetViewMode === 'planet_surface' && snap.trackedStarId && snap.trackedPlanetId) {
      if (snap.trackedMoonId) {
        this.enterMoonSurface(snap.trackedStarId, snap.trackedPlanetId, snap.trackedMoonId);
      } else {
        this.enterPlanetSurface(snap.trackedStarId, snap.trackedPlanetId);
      }
    } else {
      if (this.engine.planetViewMode !== 'none') {
        this.exitPlanetView(false);
      }
      this.controls.target.set(snap.target[0], snap.target[1], snap.target[2]);
      this.camera.position.set(snap.position[0], snap.position[1], snap.position[2]);
      this.camera.up.set(0, 1, 0);
      this.camera.fov = snap.fov;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = true;
      this.controls.update();
    }
    this.emitTelemetryNow();
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    if (this.adViewportOverride) {
      this.applyViewportDimensions(
        this.adViewportOverride.width,
        this.adViewportOverride.height,
        1
      );
      return;
    }
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    const nextMobile = this.computeIsMobileEffective();
    if (nextMobile !== this.isMobileActive) {
      this.isMobileActive = nextMobile;
      this.engine.isMobileActive = nextMobile;
      this.applyGraphicsStateToPipeline();
      this.engine.renderDirty = true;
      this.engine.gpuPoolDirty = true;
    }

    this.applyViewportDimensions(width, height);
  };

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      if (this.externalRenderPaused) {
        this.lastFrameMs = performance.now();
        this.frameId = window.setTimeout(tick, 40);
        return;
      }
      const now = performance.now();
      const rawMs = now - this.lastFrameMs;
      const delta = Math.min(0.05, rawMs / 1000);
      this.lastFrameMs = now;
      if (rawMs > 0 && rawMs < 250) {
        this.emaFrameMs = this.emaFrameMs * 0.9 + rawMs * 0.1;
      }

      if (
        !this.isSoftwareGl &&
        !this.isMobileActive &&
        !this.adViewportOverride &&
        this.graphicsConfig.dynamicResolution !== false &&
        now - this.lastDynamicResAdjustMs > 400
      ) {
        let nextScale = this.dynamicResScale;
        if (this.engine.planetViewMode === 'planet_surface') {
          // Keep full resolution in surface mode so pinpoint night-sky stars never drop sub-pixel stability
          nextScale = 1.0;
        } else if (this.isOrbitDragging || this.surfaceDragActive) {
          const dragCap = this.emaFrameMs > 22 ? 0.68 : 0.78;
          nextScale = Math.min(this.dynamicResScale, dragCap);
        } else if (this.emaFrameMs > 25) {
          nextScale = Math.max(0.65, this.dynamicResScale - 0.12);
        } else if (this.emaFrameMs < 17.5) {
          nextScale = Math.min(1.0, this.dynamicResScale + 0.1);
        }
        if (Math.abs(nextScale - this.dynamicResScale) >= 0.04) {
          this.dynamicResScale = nextScale;
          this.lastDynamicResAdjustMs = now;
          this.applyEffectivePixelRatio(this.getTargetBaseDpr() * this.dynamicResScale);
        }
      }

      this.engine.advance(delta);

      // Consume pending surface observer relocation after time-progressing eclipse seek arrives
      if (this.engine.pendingEclipseObserverMove) {
        const move = this.engine.pendingEclipseObserverMove;
        this.engine.pendingEclipseObserverMove = null;
        if (this.engine.planetViewMode === 'planet_surface') {
          this.relocateSurfaceObserverForEclipse(move.starId, move.planetId, move.moonId, move.mode);
        }
      }

      if (this.engine.spacecraftActive) {
        this.stepSpacecraftFlight(delta);
      } else if (this.engine.planetViewMode !== 'none') {
        const tracked = this.getTrackedPlanet();
        if (!tracked) {
          this.exitPlanetView(false);
        } else {
          const { star, planet } = tracked;
          let activeMoon: MoonOrbit | null = null;
          if (this.trackedMoonId) {
            activeMoon = (planet.moons ?? []).find((m) => m.id === this.trackedMoonId) ?? null;
            if (!activeMoon) {
              // If the moon we were viewing got deleted, safely return to host planet orbit
              this.enterPlanetOrbit(star.id, planet.id);
            }
          }

          let bodyRadius = planet.radius;
          let bodySpin = planet.axialSpinAngle ?? 0;
          let approachScale = planet.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE;
          if (activeMoon) {
            this.computeMoonWorldPos(star, planet, activeMoon, _planetPos);
            bodyRadius = Math.max(1e-6, planet.radius * activeMoon.radius);
            bodySpin = activeMoon.tidallyLocked
              ? Math.atan2(-_moonPosScratch[2], -_moonPosScratch[0])
              : activeMoon.axialSpinAngle ?? 0;
            approachScale = 1.45;
          } else {
            this.computePlanetWorldPos(star, planet, _planetPos);
          }

          if (this.engine.planetViewMode === 'planet_surface') {
            _surfNormal.copy(this.surfaceLocalNormal).applyAxisAngle(_upAxis, bodySpin).normalize();
            const eyeRadius = bodyRadius * 1.008;
            this.camera.position.copy(_planetPos).addScaledVector(_surfNormal, eyeRadius);

            _surfEast.crossVectors(_upAxis, _surfNormal);
            if (_surfEast.lengthSq() < 1e-6) _surfEast.set(1, 0, 0);
            _surfEast.normalize();
            _surfNorth.crossVectors(_surfNormal, _surfEast).normalize();

            const cosEl = Math.cos(this.surfaceElevationRad);
            const sinEl = Math.sin(this.surfaceElevationRad);
            _surfLook
              .set(0, 0, 0)
              .addScaledVector(_surfNorth, cosEl * Math.cos(this.surfaceAzimuthRad))
              .addScaledVector(_surfEast, cosEl * Math.sin(this.surfaceAzimuthRad))
              .addScaledVector(_surfNormal, sinEl)
              .normalize();

            this.camera.up.copy(_surfNormal);
            this.controls.target
              .copy(this.camera.position)
              .addScaledVector(_surfLook, Math.max(0.002, bodyRadius * 1.5));
            this.camera.lookAt(this.controls.target);

            this.engine.surfaceAltitudeKm = Math.round(
              (eyeRadius / bodyRadius - 1) * (activeMoon ? 1737 : 6371)
            );
            this.engine.surfaceAzimuthDeg = THREE.MathUtils.radToDeg(this.surfaceAzimuthRad);
            this.engine.surfaceElevationDeg = THREE.MathUtils.radToDeg(this.surfaceElevationRad);
          } else {
            // planet_orbit / moon_orbit: follow body smoothly and clamp minDistance
            this.controls.minDistance = bodyRadius * approachScale;

            if (this.flyTargetPos) {
              this.flyTargetPos.copy(_planetPos);
              const prevTarget = _vec3C.copy(this.controls.target);
              this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _planetPos.x, 7.5, delta);
              this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _planetPos.y, 7.5, delta);
              this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _planetPos.z, 7.5, delta);
              this.camera.position.add(_vec3A.copy(this.controls.target).sub(prevTarget));
              if (this.controls.target.distanceTo(_planetPos) < bodyRadius * 0.25) {
                this.flyTargetPos = null;
              }
            } else {
              if (this.hasLastTrackedPlanetPos) {
                _vec3A.copy(_planetPos).sub(this.lastTrackedPlanetPos);
                this.camera.position.add(_vec3A);
              }
              this.controls.target.copy(_planetPos);
            }
            this.lastTrackedPlanetPos.copy(_planetPos);
            this.hasLastTrackedPlanetPos = true;

            if (this.flyDistanceTarget !== null) {
              _vec3A.copy(this.camera.position).sub(this.controls.target);
              const curDist = _vec3A.length();
              const desiredDist = Math.max(this.controls.minDistance, this.flyDistanceTarget);
              const nextDist = THREE.MathUtils.damp(curDist, desiredDist, 6.2, delta);
              _vec3A.normalize().multiplyScalar(nextDist);
              this.camera.position.copy(this.controls.target).add(_vec3A);
              if (Math.abs(nextDist - desiredDist) / Math.max(0.0005, desiredDist) < 0.015) {
                this.flyDistanceTarget = null;
              }
            } else if (
              this.engine.orbitalAutoTour &&
              !this.isOrbitDragging &&
              !this.flyTargetPos
            ) {
              _vec3A
                .copy(this.camera.position)
                .sub(this.controls.target)
                .applyAxisAngle(_upAxis, delta * 0.16);
              this.camera.position.copy(this.controls.target).add(_vec3A);
            }
            if (!this.adDirectorActive) {
              this.controls.update();
            }
          }
        }
      } else if (!this.adDirectorActive) {
        if (this.followSelectedId) {
          const info = this.engine.getInspectedObject();
          if (info && info.id === this.followSelectedId) {
            _vec3B.set(...info.position);
            const prevTarget = _vec3C.copy(this.controls.target);
            this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _vec3B.x, 7.5, delta);
            this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _vec3B.y, 7.5, delta);
            this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _vec3B.z, 7.5, delta);
            this.camera.position.add(_vec3A.copy(this.controls.target).sub(prevTarget));
          }
        } else if (this.flyTargetPos) {
          const prevTarget = _vec3C.copy(this.controls.target);
          this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.flyTargetPos.x, 6.5, delta);
          this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.flyTargetPos.y, 6.5, delta);
          this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.flyTargetPos.z, 6.5, delta);
          this.camera.position.add(_vec3A.copy(this.controls.target).sub(prevTarget));
          if (this.controls.target.distanceTo(this.flyTargetPos) < 0.15) {
            this.flyTargetPos = null;
          }
        }

        if (this.flyDistanceTarget !== null) {
          _vec3A.copy(this.camera.position).sub(this.controls.target);
          const curDist = _vec3A.length();
          const nextDist = THREE.MathUtils.damp(curDist, this.flyDistanceTarget, 6.0, delta);
          _vec3A.normalize().multiplyScalar(nextDist);
          this.camera.position.copy(this.controls.target).add(_vec3A);
          if (Math.abs(nextDist - this.flyDistanceTarget) / Math.max(1, this.flyDistanceTarget) < 0.01) {
            this.flyDistanceTarget = null;
          }
        }

        this.controls.update();
      }

      if (this.onBeforeFrame) {
        this.onBeforeFrame(delta);
      }

      const camDist = this.camera.position.distanceTo(this.controls.target);
      this.engine.cameraDistance = camDist;
      this.engine.cameraTarget = [
        this.controls.target.x,
        this.controls.target.y,
        this.controls.target.z,
      ];

      this.camera.getWorldDirection(_vec3B);
      if (
        this.isOrbitDragging ||
        this.surfaceDragActive ||
        this.flyTargetPos !== null ||
        this.flyDistanceTarget !== null ||
        this.lastObservedCamDir.dot(_vec3B) < 0.9997 ||
        Math.abs(this.lastObservedCamDist - camDist) > Math.max(0.15, camDist * 0.004)
      ) {
        this.lastCameraActivityMs = now;
        this.lastObservedCamDir.copy(_vec3B);
        this.lastObservedCamDist = camDist;
      }

      // Defer finished worker GPU buffer commit until active dragging finishes (prevents mid-drag 140MB upload spikes)
      if (this.gpuCommitReady && !this.isOrbitDragging && !this.surfaceDragActive) {
        this.gpuCommitReady = false;
        this.commitGpuWorkerResults();
      }

      // Incrementally drain background cross-validation slices without main-thread 156MB copy freezes
      if (this.auditDispatchQueue.length > 0 && !this.isOrbitDragging && !this.surfaceDragActive) {
        this.drainAuditDispatchQueue(2.5);
      }

      this.syncSceneFromEngine(camDist, now / 1000);

      if (this.engine.planetViewMode === 'planet_surface') {
        this.renderSurfaceFisheye();
      } else {
        if (this.composer && !this.isSoftwareGl && !this.isMobileActive) {
          this.composer.render();
        } else {
          this.renderer.render(this.scene, this.camera);
        }

        if (this.heroPlanetGroup.visible) {
          const prevAutoClear = this.renderer.autoClear;
          this.renderer.autoClear = false;
          this.renderer.clearDepth();
          this.renderer.render(this.heroScene, this.heroCamera);
          this.renderer.autoClear = prevAutoClear;
        }
      }

      if (this.onFrameRendered) {
        this.onFrameRendered(delta);
      }

      const telemetryIntervalMs = this.isOrbitDragging || this.surfaceDragActive ? 150 : 60;
      if (!this.adDirectorActive && now - this.lastTelemetryEmitMs > telemetryIntervalMs) {
        this.lastTelemetryEmitMs = now;
        this.onTelemetry(this.engine.getTelemetry());
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private syncGpuGalaxyDataTextures(): void {
    const galaxies = this.engine.galaxies;
    const gCount = Math.min(galaxies.length, MAX_GALAXY_TEXTURES);
    const firstRef = gCount > 0 ? galaxies[0] : null;
    const lastRef = gCount > 0 ? galaxies[gCount - 1] : null;
    const simTime = this.engine.currentTime;
    const firstSpin = gCount > 0 ? (this.engine.galSpinPhase[0] ?? 0) : 0;

    const structureChanged =
      this.galTexStaticDirty ||
      this.engine.renderDirty ||
      this.engine.gpuPoolDirty ||
      gCount !== this.lastGalTexCount ||
      firstRef !== this.lastGalTexFirstRef ||
      lastRef !== this.lastGalTexLastRef;

    const dynamicChanged =
      structureChanged ||
      this.engine.renderDirty ||
      simTime !== this.lastGalTexSimTime ||
      firstSpin !== this.lastGalTexFirstSpinPhase;

    if (!dynamicChanged) {
      return;
    }

    for (let i = 0; i < gCount; i += 1) {
      const g = galaxies[i];
      const o = i * 4;
      this.galTexAData[o] = g.x;
      this.galTexAData[o + 1] = g.y;
      this.galTexAData[o + 2] = g.z;
      this.galTexAData[o + 3] = g.radius;

      this.galTexBData[o] = g.spinAxis[0];
      this.galTexBData[o + 1] = g.spinAxis[1];
      this.galTexBData[o + 2] = g.spinAxis[2];
      this.galTexBData[o + 3] = this.engine.galSpinPhase[i] ?? 0;

      const partnerIdx = this.engine.interactingNeighborIdx[i] ?? -1;
      if (partnerIdx >= 0 && galaxies[partnerIdx]) {
        const p = galaxies[partnerIdx];
        const dx = p.x - g.x;
        const dy = p.y - g.y;
        const dz = p.z - g.z;
        const len = Math.hypot(dx, dy, dz) || 1;
        this.galTexCData[o] = dx / len;
        this.galTexCData[o + 1] = dy / len;
        this.galTexCData[o + 2] = dz / len;
      } else {
        this.galTexCData[o] = 1;
        this.galTexCData[o + 1] = 0;
        this.galTexCData[o + 2] = 0;
      }
      this.galTexCData[o + 3] = g.tidalHeat ?? 0;

      if (structureChanged) {
        const morphResolved = resolveGalaxyMorphology(g);
        const seed = g.seed ?? hashString32(g.id);
        const morphDef = getMorphologyDefaults(morphResolved, seed);
        const ageGyr =
          g.formationAgeGyr ?? getDefaultGalaxyFormationAgeGyr(morphResolved, seed);
        const ageNorm = Math.max(0, Math.min(1, ageGyr / 13.5));
        const mergerProg = Math.max(0, Math.min(0.999, g.mergerProgress ?? 0));
        this.galTexDData[o] = encodeGalaxyMorphCode(morphResolved);
        this.galTexDData[o + 1] = g.spiralArms ?? morphDef.spiralArms;
        this.galTexDData[o + 2] = g.pitchAngle ?? morphDef.pitchAngle;
        this.galTexDData[o + 3] = Math.round(ageNorm * 255) * 2.0 + mergerProg;
      }
    }

    this.galTexA.needsUpdate = true;
    this.galTexB.needsUpdate = true;
    this.galTexC.needsUpdate = true;
    if (structureChanged) {
      this.galTexD.needsUpdate = true;
      this.galTexStaticDirty = false;
      this.lastGalTexCount = gCount;
      this.lastGalTexFirstRef = firstRef;
      this.lastGalTexLastRef = lastRef;
    }
    this.lastGalTexSimTime = simTime;
    this.lastGalTexFirstSpinPhase = firstSpin;
  }

  private syncVirtualGpuMask(): void {
    if (!this.gpuGalaxyGeo || !this.engine.virtualMaskDirty) return;
    const propsAttr = this.gpuGalaxyGeo.getAttribute('aProps') as THREE.BufferAttribute;
    const propsArr = propsAttr.array as Uint8Array;

    let minDirtyV = this.gpuMaxPoolSize;
    let maxDirtyV = -1;

    for (let i = 0; i < this.currentlyMaskedGpuVertices.length; i += 1) {
      const v = this.currentlyMaskedGpuVertices[i];
      if (v >= 0 && v < this.gpuMaxPoolSize) {
        propsArr[v * 4 + 3] = 0;
        if (v < minDirtyV) minDirtyV = v;
        if (v > maxDirtyV) maxDirtyV = v;
      }
    }
    this.currentlyMaskedGpuVertices.length = 0;

    const markHidden = (vKey: string) => {
      const colonIdx = vKey.lastIndexOf(':');
      if (colonIdx <= 0) return;
      const gIdx = this.galIdToIdx.get(vKey.slice(0, colonIdx));
      if (gIdx === undefined) return;
      const alloc = this.gpuGalAllocMap.get(gIdx);
      if (!alloc) return;
      const slotIdx = Number(vKey.slice(colonIdx + 1));
      if (!Number.isFinite(slotIdx) || slotIdx < 0 || slotIdx >= alloc.desiredTotal) return;

      const k = alloc.stride === 1 ? slotIdx : mulMod(slotIdx, alloc.invStride, alloc.desiredTotal);
      if (k >= alloc.count) return;
      const v = alloc.start + k;
      if (v >= 0 && v < this.gpuMaxPoolSize) {
        propsArr[v * 4 + 3] = 255;
        this.currentlyMaskedGpuVertices.push(v);
        if (v < minDirtyV) minDirtyV = v;
        if (v > maxDirtyV) maxDirtyV = v;
      }
    };

    for (const vKey of this.engine.activeVirtualStarByKey.keys()) markHidden(vKey);
    for (const vKey of this.engine.persistentVirtualKeys) markHidden(vKey);
    for (const vKey of this.engine.deletedVirtualKeys) markHidden(vKey);

    propsAttr.clearUpdateRanges();
    if (maxDirtyV >= minDirtyV) {
      propsAttr.addUpdateRange(minDirtyV * 4, (maxDirtyV - minDirtyV + 1) * 4);
      propsAttr.needsUpdate = true;
    }
    this.engine.virtualMaskDirty = false;
  }

  private ensureGpuWorkers(): Worker[] {
    if (this.gpuWorkersDisabled || typeof Worker === 'undefined') {
      return [];
    }
    if (this.gpuWorkers.length > 0) {
      return this.gpuWorkers;
    }
    try {
      const workerCount = Math.min(
        4,
        Math.max(2, (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4) - 1)
      );
      for (let i = 0; i < workerCount; i += 1) {
        const w = new Worker(new URL('./gpuStarPoolWorker.ts', import.meta.url), {
          type: 'module',
        });
        w.onmessage = (ev: MessageEvent<WorkerBuildResponse | WorkerAuditResponse>) => {
          const msg = ev.data;
          if (msg && msg.type === 'audit') {
            this.handleGpuAuditMessage(msg);
          } else {
            this.handleGpuWorkerMessage(msg as WorkerBuildResponse);
          }
        };
        w.onerror = () => {
          this.disableGpuWorkersAndFallback();
        };
        this.gpuWorkers.push(w);
      }
      return this.gpuWorkers;
    } catch {
      this.gpuWorkersDisabled = true;
      return [];
    }
  }

  private disableGpuWorkersAndFallback(): void {
    this.gpuWorkersDisabled = true;
    for (const w of this.gpuWorkers) {
      w.terminate();
    }
    this.gpuWorkers.length = 0;
    this.gpuWorkerPending = 0;
    this.gpuWorkerResults.length = 0;

    if (!this.gpuStreamDone && this.gpuPendingJobs.length > 0) {
      const jobs = this.gpuPendingJobs;
      const allocMap = this.gpuPendingAllocMap ?? new Map();
      const galIdToIdx = this.gpuPendingGalIdToIdx ?? new Map();
      const mobile3dFade = this.gpuPendingMobile3dFade ?? new Map();
      this.runSyncSinglePassBuild(
        jobs,
        allocMap,
        galIdToIdx,
        mobile3dFade,
        this.gpuPendingPlannedStars,
        this.gpuPendingPlannedDust,
        this.gpuPendingMobileMode,
        this.gpuPendingZoomBucket,
        this.gpuPendingSignature,
        this.gpuPendingHeroGalIdx
      );
    }
  }

  private handleGpuWorkerMessage(data: WorkerBuildResponse): void {
    if (this.disposed) return;
    if (!data || data.gen !== this.gpuWorkerBuildGen) {
      return;
    }
    if (!data.ok) {
      this.disableGpuWorkersAndFallback();
      return;
    }
    for (let i = 0; i < data.jobResults.length; i += 1) {
      this.gpuWorkerResults.push(data.jobResults[i]);
    }
    this.gpuWorkerPending -= 1;
    if (this.gpuWorkerPending <= 0) {
      if (
        this.gpuActiveStarDrawCount > 0 &&
        (this.isOrbitDragging || this.surfaceDragActive)
      ) {
        this.gpuCommitReady = true;
      } else {
        this.gpuCommitReady = false;
        this.commitGpuWorkerResults();
      }
    }
  }

  /**
   * Public trigger for a 100% full-catalog CPU cross-validation sweep & partial auto-repair.
   */
  public runFullCrossValidation(manual = false): void {
    if (this.disposed || this.auditLastJobs.length === 0 || this.gpuActiveStarDrawCount === 0) {
      return;
    }
    this.authorityMode = manual
      ? 'audit-focus'
      : this.engine.starOverrides.size > 0
      ? 'balanced'
      : 'gpu-lead';

    this.auditSweepId += 1;
    const sweepId = this.auditSweepId;
    this.auditStartMs = performance.now();
    this.auditAccumAudited = 0;
    this.auditAccumNan = 0;
    this.auditAccumPos = 0;
    this.auditAccumImf = 0;
    this.auditAccumPlanetChecked = 0;
    this.auditAccumPlanetsDetected = 0;
    this.auditAccumFreeWorld = 0;
    this.auditAccumCounts = { O: 0, B: 0, A: 0, F: 0, G: 0, K: 0, M: 0, BD: 0 };
    this.auditAccumLargeTotal = 0;
    this.auditAccumLargeOk = 0;
    this.auditAccumExceptions = 0;

    const posAttr = this.gpuGalaxyGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.gpuGalaxyGeo.getAttribute('color') as THREE.BufferAttribute;
    const orbitAttr = this.gpuGalaxyGeo.getAttribute('aGalOrbit') as THREE.BufferAttribute;
    const propsAttr = this.gpuGalaxyGeo.getAttribute('aProps') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Uint8Array;
    const orbitArr = orbitAttr.array as Float32Array;
    const propsArr = propsAttr.array as Uint8Array;

    const workers = this.isSoftwareGl ? [] : this.ensureGpuWorkers();
    const totalSlots = this.gpuActiveStarDrawCount;

    if (workers.length === 0) {
      // Synchronous fallback audit when Web Workers are unavailable
      const counts: ImfCounts = { O: 0, B: 0, A: 0, F: 0, G: 0, K: 0, M: 0, BD: 0 };
      let nanF = 0;
      let posF = 0;
      let freeC = 0;
      for (let i = 0; i < totalSlots; i += 1) {
        const v3 = i * 3;
        const v4 = i * 4;
        if (!Number.isFinite(posArr[v3]) || !Number.isFinite(orbitArr[v4 + 2])) nanF += 1;
        if (orbitArr[v4] < -1.5) freeC += 1;
        else if (orbitArr[v4] < -0.5) posF += 1;
        const t = orbitArr[v4 + 2];
        if (t >= 30000) counts.O += 1;
        else if (t >= 10000) counts.B += 1;
        else if (t >= 7500) counts.A += 1;
        else if (t >= 6000) counts.F += 1;
        else if (t >= 5200) counts.G += 1;
        else if (t >= 3700) counts.K += 1;
        else if (t >= 2300) counts.M += 1;
        else counts.BD += 1;
      }
      const bToO = counts.O > 0 ? counts.B / counts.O : counts.B;
      const imfGlobalOk =
        counts.B >= counts.O * 15 &&
        counts.B < counts.A &&
        counts.A < counts.F &&
        counts.F < counts.G &&
        counts.G < counts.K &&
        counts.K < counts.M;
      this.engine.crossValidationReport = {
        mode: this.authorityMode,
        totalSlots,
        auditedSlots: totalSlots,
        progressPct: 100,
        nanFixed: nanF,
        posFixed: posF,
        imfFixed: 0,
        planetChecked: 0,
        planetsDetected: 0,
        imfCounts: counts,
        imfGlobalOk,
        bToORatio: Number(bToO.toFixed(1)),
        largeGalaxiesChecked: 0,
        largeGalaxiesOk: 0,
        smallOrOldExceptions: 0,
        lastSweepMs: Math.round(performance.now() - this.auditStartMs),
        lastCompletedAt: Date.now(),
        freeWorldStarCount: freeC,
      };
      this.emitTelemetryNow();
      return;
    }

    // Queue slices and dispatch incrementally within a ~2.5ms/frame main-thread budget (never clone 156MB in one frame!)
    this.auditDispatchQueue.length = 0;
    this.auditDispatchSweepId = sweepId;
    const bucketLoads = new Float64Array(workers.length);
    const queuedByWorker = new Int32Array(workers.length);
    for (let j = 0; j < this.auditLastJobs.length; j += 1) {
      const job = this.auditLastJobs[j];
      const start = job.starOffset;
      const count = job.allocCount;
      if (count <= 0 || start + count > this.gpuMaxPoolSize) continue;

      let bestW = 0;
      for (let w = 1; w < workers.length; w += 1) {
        if (bucketLoads[w] < bucketLoads[bestW]) bestW = w;
      }
      this.auditDispatchQueue.push({ workerIdx: bestW, sweepId, job });
      queuedByWorker[bestW] += 1;
      bucketLoads[bestW] += count;
    }

    this.auditPending = this.auditDispatchQueue.length;
    if (manual) {
      this.drainAuditDispatchQueue(4.5);
    }
  }

  private drainAuditDispatchQueue(budgetMs: number): void {
    if (this.disposed || this.auditDispatchQueue.length === 0) return;
    if (this.auditDispatchSweepId !== this.auditSweepId) {
      this.auditDispatchQueue.length = 0;
      return;
    }
    const workers = this.gpuWorkers;
    if (workers.length === 0) {
      this.auditDispatchQueue.length = 0;
      return;
    }

    const posAttr = this.gpuGalaxyGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.gpuGalaxyGeo.getAttribute('color') as THREE.BufferAttribute;
    const orbitAttr = this.gpuGalaxyGeo.getAttribute('aGalOrbit') as THREE.BufferAttribute;
    const propsAttr = this.gpuGalaxyGeo.getAttribute('aProps') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Uint8Array;
    const orbitArr = orbitAttr.array as Float32Array;
    const propsArr = propsAttr.array as Uint8Array;

    const startMs = performance.now();
    while (this.auditDispatchQueue.length > 0) {
      const item = this.auditDispatchQueue.shift()!;
      const { workerIdx, sweepId, job } = item;
      const w = workers[workerIdx];
      if (!w) {
        this.auditPending = Math.max(0, this.auditPending - 1);
        continue;
      }
      const start = job.starOffset;
      const count = job.allocCount;
      const slice: WorkerAuditSlice = {
        gIdx: job.gIdx,
        galSeed: job.galSeed,
        isMajor: job.isMajor,
        clusters: job.clusters,
        starOffset: start,
        galaxy: job.galaxy,
        pos: posArr.slice(start * 3, (start + count) * 3),
        col: colArr.slice(start * 3, (start + count) * 3),
        orbit: orbitArr.slice(start * 4, (start + count) * 4),
        props: propsArr.slice(start * 4, (start + count) * 4),
        slotIndices: this.gpuPoolSlotIndices.slice(start, start + count),
        overrides: job.overrides,
      };
      const transfers: Transferable[] = [
        slice.pos.buffer,
        slice.col.buffer,
        slice.orbit.buffer,
        slice.props.buffer,
        slice.slotIndices.buffer,
      ];
      const req: WorkerAuditRequest = { type: 'audit', sweepId, slices: [slice] };
      w.postMessage(req, transfers);

      if (performance.now() - startMs >= budgetMs) {
        break;
      }
    }
  }

  private handleGpuAuditMessage(data: WorkerAuditResponse): void {
    if (this.disposed || data.sweepId !== this.auditSweepId) return;

    this.auditAccumAudited += data.auditedSlots;
    this.auditAccumNan += data.nanFixed;
    this.auditAccumPos += data.posFixed;
    this.auditAccumImf += data.imfFixed;
    this.auditAccumPlanetChecked += data.planetChecked;
    this.auditAccumPlanetsDetected += data.planetsDetected;
    this.auditAccumFreeWorld += data.freeWorldCount;

    this.auditAccumCounts.O += data.imfCounts.O;
    this.auditAccumCounts.B += data.imfCounts.B;
    this.auditAccumCounts.A += data.imfCounts.A;
    this.auditAccumCounts.F += data.imfCounts.F;
    this.auditAccumCounts.G += data.imfCounts.G;
    this.auditAccumCounts.K += data.imfCounts.K;
    this.auditAccumCounts.M += data.imfCounts.M;
    this.auditAccumCounts.BD += data.imfCounts.BD;

    // Tiered IMF verification: strict on large non-ancient galaxies; small/quenched logged as exceptions
    for (let i = 0; i < data.galaxyStats.length; i += 1) {
      const gs = data.galaxyStats[i];
      if (gs.total < 10000 || gs.ageGyr >= 8.5) {
        this.auditAccumExceptions += 1;
      } else {
        this.auditAccumLargeTotal += 1;
        const c = gs.counts;
        const bRatioOk = c.O === 0 ? c.B > 0 : c.B / c.O >= 15;
        if (bRatioOk && c.B < c.A && c.A < c.F && c.F < c.G && c.G < c.K && c.K < c.M) {
          this.auditAccumLargeOk += 1;
        }
      }
    }

    // Partial addUpdateRange auto-repair upload for ONLY mismatched slots (zero drawRange reset!)
    if (data.repairs.length > 0) {
      const posAttr = this.gpuGalaxyGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = this.gpuGalaxyGeo.getAttribute('color') as THREE.BufferAttribute;
      const orbitAttr = this.gpuGalaxyGeo.getAttribute('aGalOrbit') as THREE.BufferAttribute;
      const propsAttr = this.gpuGalaxyGeo.getAttribute('aProps') as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const colArr = colAttr.array as Uint8Array;
      const orbitArr = orbitAttr.array as Float32Array;
      const propsArr = propsAttr.array as Uint8Array;
      posAttr.clearUpdateRanges();
      colAttr.clearUpdateRanges();
      orbitAttr.clearUpdateRanges();
      propsAttr.clearUpdateRanges();

      for (let i = 0; i < data.repairs.length; i += 1) {
        const rep = data.repairs[i];
        const v = rep.vertIndex;
        if (v < 0 || v >= this.gpuMaxPoolSize) continue;
        const v3 = v * 3;
        const v4 = v * 4;
        posArr[v3] = rep.pos[0];
        posArr[v3 + 1] = rep.pos[1];
        posArr[v3 + 2] = rep.pos[2];
        colArr[v3] = rep.col[0];
        colArr[v3 + 1] = rep.col[1];
        colArr[v3 + 2] = rep.col[2];
        orbitArr[v4] = rep.orbit[0];
        orbitArr[v4 + 1] = rep.orbit[1];
        orbitArr[v4 + 2] = rep.orbit[2];
        orbitArr[v4 + 3] = rep.orbit[3];
        propsArr[v4] = rep.props[0];
        propsArr[v4 + 1] = rep.props[1];
        propsArr[v4 + 2] = rep.props[2];
        propsArr[v4 + 3] = rep.props[3];
        posAttr.addUpdateRange(v3, 3);
        colAttr.addUpdateRange(v3, 3);
        orbitAttr.addUpdateRange(v4, 4);
        propsAttr.addUpdateRange(v4, 4);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      orbitAttr.needsUpdate = true;
      propsAttr.needsUpdate = true;
    }

    this.auditPending -= 1;
    const totalSlots = Math.max(1, this.gpuActiveStarDrawCount);
    const c = this.auditAccumCounts;
    const bToORatio = c.O > 0 ? c.B / c.O : c.B;
    const imfGlobalOk =
      c.B >= c.O * 15 &&
      c.B < c.A &&
      c.A < c.F &&
      c.F < c.G &&
      c.G < c.K &&
      c.K < c.M;

    const totalFixed = this.auditAccumNan + this.auditAccumPos + this.auditAccumImf;
    const errorRate = totalFixed / Math.max(1, this.auditAccumAudited);
    if (errorRate > 0.001) {
      this.authorityMode = 'audit-focus';
    } else if (this.engine.starOverrides.size > 0) {
      this.authorityMode = 'balanced';
    } else if (this.auditPending <= 0) {
      this.authorityMode = 'gpu-lead';
    }

    const report: CrossValidationReport = {
      mode: this.authorityMode,
      totalSlots: this.gpuActiveStarDrawCount,
      auditedSlots: this.auditAccumAudited,
      progressPct: Math.min(100, Math.round((this.auditAccumAudited / totalSlots) * 100)),
      nanFixed: this.auditAccumNan,
      posFixed: this.auditAccumPos,
      imfFixed: this.auditAccumImf,
      planetChecked: this.auditAccumPlanetChecked,
      planetsDetected: this.auditAccumPlanetsDetected,
      imfCounts: { ...c },
      imfGlobalOk,
      bToORatio: Number(bToORatio.toFixed(1)),
      largeGalaxiesChecked: this.auditAccumLargeTotal,
      largeGalaxiesOk: this.auditAccumLargeOk,
      smallOrOldExceptions: this.auditAccumExceptions,
      lastSweepMs: Math.round(performance.now() - this.auditStartMs),
      lastCompletedAt: this.auditPending <= 0 ? Date.now() : 0,
      freeWorldStarCount: this.auditAccumFreeWorld,
    };
    this.engine.crossValidationReport = report;
    if (this.auditPending <= 0) {
      this.emitTelemetryNow();
    }
  }

  private commitGpuWorkerResults(): void {
    const results = this.gpuWorkerResults;
    const posAttr = this.gpuGalaxyGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.gpuGalaxyGeo.getAttribute('color') as THREE.BufferAttribute;
    const orbitAttr = this.gpuGalaxyGeo.getAttribute('aGalOrbit') as THREE.BufferAttribute;
    const propsAttr = this.gpuGalaxyGeo.getAttribute('aProps') as THREE.BufferAttribute;

    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Uint8Array;
    const orbitArr = orbitAttr.array as Float32Array;
    const propsArr = propsAttr.array as Uint8Array;

    const dColAttr = this.spiralDustGeo.getAttribute('color') as THREE.BufferAttribute;
    const dGalIdxAttr = this.spiralDustGeo.getAttribute('aGalIdx') as THREE.BufferAttribute;
    const dOrbitAttr = this.spiralDustGeo.getAttribute('aLocalOrbit') as THREE.BufferAttribute;
    const dPropsAttr = this.spiralDustGeo.getAttribute('aCloudProps') as THREE.BufferAttribute;

    const dColArr = dColAttr.array as Float32Array;
    const dGalIdxArr = dGalIdxAttr.array as Float32Array;
    const dOrbitArr = dOrbitAttr.array as Float32Array;
    const dPropsArr = dPropsAttr.array as Float32Array;
    const maxDust = dGalIdxArr.length;

    const nextAllocMap = this.gpuPendingAllocMap ?? new Map();
    const prevAllocMap = this.gpuGalAllocMap;
    const isInitialCommit = this.gpuActiveStarDrawCount === 0;
    const canReuseSlots =
      !isInitialCommit &&
      !this.engine.gpuPoolDirty &&
      this.gpuPendingMobileMode === this.isMobileActive;

    const nextMasked: number[] = [];
    let maxStarWritten = 0;
    let maxDustWritten = 0;
    let minStarDirty = this.gpuMaxPoolSize;
    let maxStarDirty = -1;
    let minDustDirty = maxDust;
    let maxDustDirty = -1;

    for (let r = 0; r < results.length; r += 1) {
      const res = results[r];
      const starStart = res.starOffset;
      const starCount = res.starCount;
      if (starCount > 0 && starStart >= 0 && starStart + starCount <= this.gpuMaxPoolSize) {
        const endStar = starStart + starCount;
        if (endStar > maxStarWritten) {
          maxStarWritten = endStar;
        }
        const gIdx = res.galIndices.length > 0 ? res.galIndices[0] : -1;
        const prevAlloc = canReuseSlots && gIdx >= 0 ? prevAllocMap.get(gIdx) : undefined;
        const nextAlloc = canReuseSlots && gIdx >= 0 ? nextAllocMap.get(gIdx) : undefined;
        const unchanged =
          prevAlloc !== undefined &&
          nextAlloc !== undefined &&
          prevAlloc.start === starStart &&
          prevAlloc.count === starCount &&
          prevAlloc.stride === nextAlloc.stride &&
          prevAlloc.desiredTotal === nextAlloc.desiredTotal;

        if (!unchanged) {
          posArr.set(res.pos, starStart * 3);
          colArr.set(res.col, starStart * 3);
          orbitArr.set(res.orbit, starStart * 4);
          propsArr.set(res.props, starStart * 4);
          this.gpuPoolGalIndices.set(res.galIndices, starStart);
          this.gpuPoolSlotIndices.set(res.slotIndices, starStart);
          if (starStart < minStarDirty) minStarDirty = starStart;
          if (endStar > maxStarDirty) maxStarDirty = endStar;
        }
        for (let m = 0; m < res.maskedVerts.length; m += 1) {
          nextMasked.push(res.maskedVerts[m]);
        }
      }

      const dustStart = res.dustOffset;
      const dustCount = res.dustCount;
      if (dustCount > 0 && dustStart >= 0 && dustStart + dustCount <= maxDust) {
        const endDust = dustStart + dustCount;
        dColArr.set(res.dCol, dustStart * 3);
        dGalIdxArr.set(res.dGalIdx, dustStart);
        dOrbitArr.set(res.dOrbit, dustStart * 4);
        dPropsArr.set(res.dProps, dustStart * 3);
        if (endDust > maxDustWritten) {
          maxDustWritten = endDust;
        }
        if (dustStart < minDustDirty) minDustDirty = dustStart;
        if (endDust > maxDustDirty) maxDustDirty = endDust;
      }
    }

    const totalStars = Math.min(this.gpuPendingPlannedStars, maxStarWritten, this.gpuMaxPoolSize);
    const totalDust = Math.min(this.gpuPendingPlannedDust, maxDustWritten, maxDust);

    if (totalStars > 0 && maxStarDirty > minStarDirty) {
      const clampedStart = Math.max(0, minStarDirty);
      const clampedCount = Math.min(totalStars, maxStarDirty) - clampedStart;
      if (clampedCount > 0) {
        posAttr.clearUpdateRanges();
        posAttr.addUpdateRange(clampedStart * 3, clampedCount * 3);
        posAttr.needsUpdate = true;

        colAttr.clearUpdateRanges();
        colAttr.addUpdateRange(clampedStart * 3, clampedCount * 3);
        colAttr.needsUpdate = true;

        orbitAttr.clearUpdateRanges();
        orbitAttr.addUpdateRange(clampedStart * 4, clampedCount * 4);
        orbitAttr.needsUpdate = true;

        propsAttr.clearUpdateRanges();
        propsAttr.addUpdateRange(clampedStart * 4, clampedCount * 4);
        propsAttr.needsUpdate = true;
      }
    }

    if (totalDust > 0 && maxDustDirty > minDustDirty) {
      const clampedDustStart = Math.max(0, minDustDirty);
      const clampedDustCount = Math.min(totalDust, maxDustDirty) - clampedDustStart;
      if (clampedDustCount > 0) {
        dColAttr.clearUpdateRanges();
        dColAttr.addUpdateRange(clampedDustStart * 3, clampedDustCount * 3);
        dColAttr.needsUpdate = true;

        dGalIdxAttr.clearUpdateRanges();
        dGalIdxAttr.addUpdateRange(clampedDustStart, clampedDustCount);
        dGalIdxAttr.needsUpdate = true;

        dOrbitAttr.clearUpdateRanges();
        dOrbitAttr.addUpdateRange(clampedDustStart * 4, clampedDustCount * 4);
        dOrbitAttr.needsUpdate = true;

        dPropsAttr.clearUpdateRanges();
        dPropsAttr.addUpdateRange(clampedDustStart * 3, clampedDustCount * 3);
        dPropsAttr.needsUpdate = true;
      }
    }

    // Atomic single-frame draw range swap: never drop stars or turn galaxies off mid-load
    this.gpuGalaxyGeo.setDrawRange(0, totalStars);
    this.spiralDustGeo.setDrawRange(0, totalDust);
    this.gpuActiveStarDrawCount = totalStars;
    this.engine.renderedGpuStarCount = totalStars;
    this.gpuStreamCursor = totalStars;
    this.gpuStreamDustCursor = totalDust;

    this.gpuGalAllocMap = this.gpuPendingAllocMap ?? new Map();
    this.galIdToIdx = this.gpuPendingGalIdToIdx ?? new Map();
    this.mobile3dGalFade = this.gpuPendingMobile3dFade ?? new Map();
    this.currentlyMaskedGpuVertices = nextMasked;
    this.gpuHeroGalIdx = this.gpuPendingHeroGalIdx;
    this.gpuLastZoomBucket = this.gpuPendingZoomBucket;
    this.gpuLastAllocSignature = this.gpuPendingSignature;

    this.auditLastJobs = this.gpuPendingJobs;
    this.gpuPendingJobs = [];
    this.gpuPendingAllocMap = null;
    this.gpuPendingGalIdToIdx = null;
    this.gpuPendingMobile3dFade = null;
    this.gpuWorkerResults = [];
    this.gpuWorkerPending = 0;
    this.gpuStreamDone = true;
    this.gpuGalaxyPoints.visible = true;

    if (this.engine.virtualMaskDirty) {
      this.syncVirtualGpuMask();
    }

    // Automatically schedule async 100% CPU cross-validation sweep ONLY after camera settles (>=1.2s idle)
    this.scheduleIdleCrossValidation(1200);
  }

  private scheduleIdleCrossValidation(delayMs: number): void {
    if (this.auditTimerHandle !== null) {
      window.clearTimeout(this.auditTimerHandle);
    }
    this.auditTimerHandle = window.setTimeout(() => {
      this.auditTimerHandle = null;
      if (this.disposed) return;
      const idleMs = performance.now() - this.lastCameraActivityMs;
      if (
        this.isOrbitDragging ||
        this.surfaceDragActive ||
        this.flyTargetPos !== null ||
        this.flyDistanceTarget !== null ||
        idleMs < 1100
      ) {
        this.scheduleIdleCrossValidation(650);
        return;
      }
      this.runFullCrossValidation(false);
    }, delayMs);
  }

  private runSyncSinglePassBuild(
    jobs: WorkerGalaxyJob[],
    allocMap: Map<
      number,
      { start: number; count: number; stride: number; invStride: number; desiredTotal: number }
    >,
    galIdToIdx: Map<string, number>,
    mobile3dFade: Map<number, number>,
    plannedStars: number,
    plannedDust: number,
    mobileMode: boolean,
    zoomBucket: number,
    allocSignature: string,
    heroGalIdx: number
  ): void {
    const posAttr = this.gpuGalaxyGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.gpuGalaxyGeo.getAttribute('color') as THREE.BufferAttribute;
    const orbitAttr = this.gpuGalaxyGeo.getAttribute('aGalOrbit') as THREE.BufferAttribute;
    const propsAttr = this.gpuGalaxyGeo.getAttribute('aProps') as THREE.BufferAttribute;

    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Uint8Array;
    const orbitArr = orbitAttr.array as Float32Array;
    const propsArr = propsAttr.array as Uint8Array;

    const dColAttr = this.spiralDustGeo.getAttribute('color') as THREE.BufferAttribute;
    const dGalIdxAttr = this.spiralDustGeo.getAttribute('aGalIdx') as THREE.BufferAttribute;
    const dOrbitAttr = this.spiralDustGeo.getAttribute('aLocalOrbit') as THREE.BufferAttribute;
    const dPropsAttr = this.spiralDustGeo.getAttribute('aCloudProps') as THREE.BufferAttribute;

    const dColArr = dColAttr.array as Float32Array;
    const dGalIdxArr = dGalIdxAttr.array as Float32Array;
    const dOrbitArr = dOrbitAttr.array as Float32Array;
    const dPropsArr = dPropsAttr.array as Float32Array;
    const maxDust = dGalIdxArr.length;

    const scratch = this.gpuSampleScratch;
    const nextMasked: number[] = [];
    let starCursor = 0;
    let dustCursor = 0;

    for (let j = 0; j < jobs.length; j += 1) {
      const job = jobs[j];
      const g = job.galaxy;
      const dCount = Math.min(job.dustAlloc, maxDust - dustCursor);

      if (dCount > 0) {
        let seed = (918273 + job.dustOffset) >>> 0;
        const rand = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        const gRadius = Math.max(0.9, g.radius);
        const morph = resolveGalaxyMorphology(g);
        const morphDef = getMorphologyDefaults(morph, g.seed ?? hashString32(g.id));
        const isBarred = morph === 'SB_barred';
        const numArms = Math.max(2, g.spiralArms ?? morphDef.spiralArms);
        const pitch = g.pitchAngle ?? morphDef.pitchAngle;
        const ageNorm = Math.max(0, Math.min(1, (g.formationAgeGyr ?? 6.2) / 13.5));

        for (let d = 0; d < dCount; d += 1) {
          const rNorm = 0.14 + Math.pow(rand(), 0.88) * 0.86;
          let rLocal = Math.max(0.4, gRadius * rNorm);
          let angle: number;
          let dustStrength = 0.58 + rand() * 0.36;

          if (morph === 'S0_lenticular') {
            rLocal = gRadius * (0.24 + rand() * 0.32);
            angle = rand() * Math.PI * 2;
            dustStrength = 0.45 + rand() * 0.28;
          } else if (isBarred && rNorm < 0.34) {
            const barSide = d % 2 === 0 ? 0 : Math.PI;
            const barBend = Math.max(0, Math.min(1, (rNorm - 0.1) / 0.24));
            angle = barSide - 0.16 * barBend + (rand() - 0.5) * 0.07;
          } else if (rNorm > 0.32 && rand() < 0.26) {
            const spurFreq = numArms * 2 + 1;
            const spurIdx = d % spurFreq;
            const uLog = computeSpiralLogCoord(rNorm, isBarred);
            const spurPhase = -pitch * 1.24 * uLog - (Math.sin(rNorm * 5.2) * 0.28) / spurFreq;
            angle =
              (spurIdx / spurFreq) * Math.PI * 2 +
              spurPhase -
              0.12 / spurFreq +
              (rand() - 0.5) * 0.08;
            dustStrength *= 0.72;
          } else {
            const armIdx = d % numArms;
            const uLog = computeSpiralLogCoord(rNorm, isBarred);
            angle =
              (armIdx / numArms) * Math.PI * 2 -
              pitch * uLog -
              0.16 / numArms +
              (rand() - 0.5) * (0.14 / numArms);
          }

          const yLocal = (rand() - 0.5) * gRadius * 0.016;
          const dIdx = job.dustOffset + d;
          if (dIdx < maxDust) {
            const cOff = dIdx * 3;
            dColArr[cOff] = 0.024 + ageNorm * 0.036;
            dColArr[cOff + 1] = 0.016 + (1 - Math.abs(ageNorm - 0.5) * 2) * 0.008;
            dColArr[cOff + 2] = 0.048 - ageNorm * 0.028;

            dGalIdxArr[dIdx] = job.gIdx;

            const oOff = dIdx * 4;
            dOrbitArr[oOff] = rLocal;
            dOrbitArr[oOff + 1] = angle;
            dOrbitArr[oOff + 2] = yLocal;
            dOrbitArr[oOff + 3] = LIN_SHU_OMEGA_PATTERN;

            dPropsArr[cOff] = (1.6 + rand() * 1.35) * (gRadius / 24);
            dPropsArr[cOff + 1] = dustStrength;
            dPropsArr[cOff + 2] = rand();
            if (dIdx + 1 > dustCursor) dustCursor = dIdx + 1;
          }
        }
      }

      const hiddenSet = job.hiddenSlots.length > 0 ? new Set<number>(job.hiddenSlots) : null;
      const overrideMap =
        job.overrides && job.overrides.length > 0
          ? new Map<number, VirtualStarOverrideEntry>(job.overrides)
          : null;
      const count = Math.min(job.allocCount, this.gpuMaxPoolSize - job.starOffset);
      for (let i = 0; i < count; i += 1) {
        const slotIdx = job.stride === 1 ? i : mulMod(i, job.stride, job.desiredTotal);
        fillVirtualStarGpuScratch(g, job.galSeed, job.isMajor, job.clusters, slotIdx, scratch);
        const v = job.starOffset + i;

        let px = scratch.rLocal;
        let py = scratch.baseAngle;
        let pz = scratch.yLocal;
        let r8 = scratch.r8;
        let g8 = scratch.g8;
        let b8 = scratch.b8;
        let gIdxVal = job.gIdx;
        let omegaScale = scratch.omegaScale;
        let tempK = scratch.temperature;

        const ov = overrideMap ? overrideMap.get(slotIdx) : undefined;
        if (ov) {
          if (ov.temperature !== undefined && Number.isFinite(ov.temperature)) {
            tempK = ov.temperature;
          }
          if (ov.colorHex) {
            const [ur, ug, ub] = hexToRgbUnit(ov.colorHex);
            r8 = Math.round(ur * 255);
            g8 = Math.round(ug * 255);
            b8 = Math.round(ub * 255);
          }
          if (ov.freeWorldPos) {
            px = ov.freeWorldPos[0];
            py = ov.freeWorldPos[1];
            pz = ov.freeWorldPos[2];
            gIdxVal = -2;
          } else if (ov.orbitOverride) {
            px = ov.orbitOverride[0];
            py = ov.orbitOverride[1];
            pz = ov.orbitOverride[2];
            omegaScale = ov.orbitOverride[3];
          }
        }

        const v3 = v * 3;
        posArr[v3] = px;
        posArr[v3 + 1] = py;
        posArr[v3 + 2] = pz;

        colArr[v3] = r8;
        colArr[v3 + 1] = g8;
        colArr[v3 + 2] = b8;

        const v4 = v * 4;
        orbitArr[v4] = gIdxVal;
        orbitArr[v4 + 1] = omegaScale;
        orbitArr[v4 + 2] = tempK;
        orbitArr[v4 + 3] = scratch.size;

        const isHidden = hiddenSet !== null && hiddenSet.has(slotIdx);
        propsArr[v4] = Math.round(scratch.gasWeight * 255);
        propsArr[v4 + 1] = Math.round((scratch.kindFlag / 10.0) * 255);
        propsArr[v4 + 2] =
          scratch.isDisk > 0.5
            ? 255
            : scratch.stellarComponent === 'globular'
            ? 170
            : scratch.stellarComponent === 'halo'
            ? 85
            : 0;
        propsArr[v4 + 3] = isHidden ? 255 : 0;

        this.gpuPoolGalIndices[v] = job.gIdx;
        this.gpuPoolSlotIndices[v] = slotIdx;
        if (isHidden) nextMasked.push(v);
        if (v + 1 > starCursor) starCursor = v + 1;
      }
    }

    const totalStars = Math.min(plannedStars, starCursor, this.gpuMaxPoolSize);
    const totalDust = Math.min(plannedDust, dustCursor, maxDust);

    if (totalStars > 0) {
      posAttr.clearUpdateRanges();
      posAttr.addUpdateRange(0, totalStars * 3);
      posAttr.needsUpdate = true;

      colAttr.clearUpdateRanges();
      colAttr.addUpdateRange(0, totalStars * 3);
      colAttr.needsUpdate = true;

      orbitAttr.clearUpdateRanges();
      orbitAttr.addUpdateRange(0, totalStars * 4);
      orbitAttr.needsUpdate = true;

      propsAttr.clearUpdateRanges();
      propsAttr.addUpdateRange(0, totalStars * 4);
      propsAttr.needsUpdate = true;
    }

    if (totalDust > 0) {
      dColAttr.clearUpdateRanges();
      dColAttr.addUpdateRange(0, totalDust * 3);
      dColAttr.needsUpdate = true;

      dGalIdxAttr.clearUpdateRanges();
      dGalIdxAttr.addUpdateRange(0, totalDust);
      dGalIdxAttr.needsUpdate = true;

      dOrbitAttr.clearUpdateRanges();
      dOrbitAttr.addUpdateRange(0, totalDust * 4);
      dOrbitAttr.needsUpdate = true;

      dPropsAttr.clearUpdateRanges();
      dPropsAttr.addUpdateRange(0, totalDust * 3);
      dPropsAttr.needsUpdate = true;
    }

    this.gpuGalaxyGeo.setDrawRange(0, totalStars);
    this.spiralDustGeo.setDrawRange(0, totalDust);
    this.gpuActiveStarDrawCount = totalStars;
    this.engine.renderedGpuStarCount = totalStars;
    this.gpuStreamCursor = totalStars;
    this.gpuStreamDustCursor = totalDust;

    this.gpuGalAllocMap = allocMap;
    this.galIdToIdx = galIdToIdx;
    this.mobile3dGalFade = mobile3dFade;
    this.currentlyMaskedGpuVertices = nextMasked;
    this.gpuHeroGalIdx = heroGalIdx;
    this.gpuLastZoomBucket = zoomBucket;
    this.gpuLastAllocSignature = allocSignature;
    this.auditLastJobs = jobs;
    this.gpuPendingJobs = [];
    this.gpuPendingAllocMap = null;
    this.gpuPendingGalIdToIdx = null;
    this.gpuPendingMobile3dFade = null;
    this.gpuWorkerPending = 0;
    this.gpuWorkerResults = [];
    this.gpuStreamDone = true;
    this.gpuGalaxyPoints.visible = true;

    if (this.engine.virtualMaskDirty) {
      this.syncVirtualGpuMask();
    }
    this.runFullCrossValidation(false);
  }

  private rebuildGpuGalaxyStarPool(camDist: number, mobileMode: boolean): void {
    const galaxies = this.engine.galaxies;
    const gCount = Math.min(galaxies.length, MAX_GALAXY_TEXTURES);
    const zoomBucket = Math.round(Math.log2(Math.max(1, camDist)) * 2);

    if (gCount === 0) {
      this.gpuWorkerBuildGen += 1;
      this.gpuWorkerPending = 0;
      this.gpuWorkerResults = [];
      this.gpuPendingJobs = [];
      this.gpuGalAllocMap.clear();
      this.galIdToIdx.clear();
      this.hiddenSlotsByGalIdx.clear();
      this.currentlyMaskedGpuVertices.length = 0;
      this.mobile3dGalFade.clear();
      this.gpuStreamJobs.length = 0;
      this.gpuStreamJobIndex = 0;
      this.gpuStreamJobLocalCursor = 0;
      this.gpuStreamCursor = 0;
      this.gpuStreamDustCursor = 0;
      this.gpuStreamDone = true;
      this.gpuHeroGalIdx = -1;
      this.gpuPendingHeroGalIdx = -1;
      this.gpuGalaxyGeo.setDrawRange(0, 0);
      this.spiralDustGeo.setDrawRange(0, 0);
      this.gpuActiveStarDrawCount = 0;
      this.engine.renderedGpuStarCount = 0;
      this.gpuLastAllocSignature = '';
      this.gpuLastZoomBucket = zoomBucket;
      this.gpuGalaxyPoints.visible = !mobileMode;
      this.engine.gpuPoolDirty = false;
      this.engine.virtualMaskDirty = false;
      return;
    }

    this.camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    const tx = this.controls.target.x;
    const ty = this.controls.target.y;
    const tz = this.controls.target.z;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;

    let heroGalIdx = -1;
    let bestHeroDist = Infinity;
    const ranked: Array<{ idx: number; distCam: number; priority: number }> = [];
    for (let i = 0; i < gCount; i += 1) {
      const g = galaxies[i];
      const dx = g.x - tx;
      const dy = g.y - ty;
      const dz = g.z - tz;
      const distTargetSq = dx * dx + dy * dy + dz * dz;
      const distCam = Math.hypot(g.x - cx, g.y - cy, g.z - cz);
      const isInspected = g.id === this.engine.inspectedId;
      const inFrustum =
        distCam < g.radius * 3.2 || _frustum.containsPoint(_vec3A.set(g.x, g.y, g.z));
      const isMajor = (g.visualStarCount ?? g.starCount) >= 95000;
      if (isMajor) {
        const distTarget = Math.sqrt(distTargetSq);
        if (distTarget < g.radius * 2.2 && distTarget < bestHeroDist) {
          bestHeroDist = distTarget;
          heroGalIdx = i;
        }
      }
      const priority =
        (isInspected ? 0 : inFrustum ? 0.14 : 4.5) *
        (isMajor ? 0.34 : 1.0) *
        (distTargetSq + 160);
      ranked.push({ idx: i, distCam, priority });
    }
    ranked.sort((a, b) => a.priority - b.priority);

    this.camera.getWorldDirection(_vec3A);
    const lookDirKey = `${Math.round(_vec3A.x * 4)},${Math.round(_vec3A.y * 4)},${Math.round(_vec3A.z * 4)}`;
    let frustumHash = 2166136261 >>> 0;
    const sigLimit = Math.min(36, ranked.length);
    for (let i = 0; i < sigLimit; i += 1) {
      frustumHash = Math.imul(frustumHash ^ ranked[i].idx, 16777619) >>> 0;
    }
    const sigParts: string[] = [
      mobileMode ? 'M' : 'D',
      String(gCount),
      String(heroGalIdx),
      this.engine.inspectedId ?? '',
      lookDirKey,
      frustumHash.toString(36),
    ];
    const topLimit = Math.min(18, ranked.length);
    for (let i = 0; i < topLimit; i += 1) sigParts.push(String(ranked[i].idx));
    const allocSignature = sigParts.join('|');

    this.gpuLastAllocCamDir.copy(_vec3A);
    this.gpuLastFrustumReallocMs = performance.now();

    if (
      !this.engine.gpuPoolDirty &&
      this.gpuActiveStarDrawCount > 0 &&
      allocSignature === this.gpuLastAllocSignature
    ) {
      this.gpuLastAllocTarget.copy(this.controls.target);
      this.gpuLastAllocCamDist = camDist;
      this.gpuLastZoomBucket = zoomBucket;
      this.gpuLastStreamStartMs = performance.now();
      return;
    }

    // Build staging metadata WITHOUT clearing the currently rendered GPU buffer or drawRange!
    const nextAllocMap = new Map<
      number,
      { start: number; count: number; stride: number; invStride: number; desiredTotal: number }
    >();
    const nextGalIdToIdx = new Map<string, number>();
    const nextHiddenSlotsByGalIdx = new Map<number, Set<number>>();
    const nextMobile3dFade = new Map<number, number>();
    const jobs: WorkerGalaxyJob[] = [];

    for (let i = 0; i < gCount; i += 1) {
      nextGalIdToIdx.set(galaxies[i].id, i);
    }

    const registerHiddenKey = (vKey: string) => {
      const colonIdx = vKey.lastIndexOf(':');
      if (colonIdx <= 0) return;
      const gi = nextGalIdToIdx.get(vKey.slice(0, colonIdx));
      if (gi === undefined) return;
      const slot = Number(vKey.slice(colonIdx + 1));
      if (!Number.isFinite(slot)) return;
      let set = nextHiddenSlotsByGalIdx.get(gi);
      if (!set) {
        set = new Set<number>();
        nextHiddenSlotsByGalIdx.set(gi, set);
      }
      set.add(slot);
    };
    for (const vKey of this.engine.deletedVirtualKeys) registerHiddenKey(vKey);
    for (const vKey of this.engine.persistentVirtualKeys) registerHiddenKey(vKey);
    for (const vKey of this.engine.activeVirtualStarByKey.keys()) registerHiddenKey(vKey);

    const maxPool = mobileMode
      ? this.isSoftwareGl
        ? 24000
        : Math.min(this.gpuMaxPoolSize, MAX_MOBILE_GPU_STARS)
      : this.gpuMaxPoolSize;
    const maxDust = (this.spiralDustGeo.getAttribute('aGalIdx') as THREE.BufferAttribute).array
      .length;

    let plannedStars = 0;
    let plannedDust = 0;
    for (let rIdx = 0; rIdx < ranked.length && plannedStars < maxPool; rIdx += 1) {
      const { idx: gIdx, distCam } = ranked[rIdx];
      const g = galaxies[gIdx];
      const desiredTotal = Math.max(
        100,
        g.visualStarCount ?? (g.galaxyType === 'spiral' ? 55000 : 25000)
      );

      let allocCount = 0;
      if (mobileMode) {
        // Real individual full-precision GPU stars for ALL galaxies (600k mobile pool)
        if (rIdx === 0) allocCount = Math.min(desiredTotal, 85000);
        else if (rIdx === 1) allocCount = Math.min(desiredTotal, 50000);
        else if (rIdx < 8) allocCount = Math.min(desiredTotal, 18000);
        else if (rIdx < 32) allocCount = Math.min(desiredTotal, 4500);
        else if (rIdx < 160) allocCount = Math.min(desiredTotal, 900);
        else if (rIdx < 1100) allocCount = Math.min(desiredTotal, 260);
        else allocCount = Math.min(desiredTotal, 120);
      } else if (this.isSoftwareGl) {
        if (rIdx === 0) allocCount = Math.min(desiredTotal, 16000);
        else if (rIdx === 1) allocCount = Math.min(desiredTotal, 9000);
        else if (rIdx < 8) allocCount = Math.min(desiredTotal, 1800);
        else if (rIdx < 48) allocCount = Math.min(desiredTotal, 250);
        else if (rIdx < 160) allocCount = Math.min(desiredTotal, 64);
        else break;
      } else {
        // Full-precision 35B/vertex desktop pool (4M stars, generous outer-galaxy floors)
        if (rIdx === 0) allocCount = Math.min(desiredTotal, 420000);
        else if (rIdx === 1) allocCount = Math.min(desiredTotal, 260000);
        else if (rIdx < 8) allocCount = Math.min(desiredTotal, 80000);
        else if (rIdx < 32) allocCount = Math.min(desiredTotal, 20000);
        else if (rIdx < 160) allocCount = Math.min(desiredTotal, 4500);
        else if (rIdx < 1100) allocCount = Math.min(desiredTotal, 900);
        else allocCount = Math.min(desiredTotal, 320);
      }

      allocCount = Math.min(allocCount, maxPool - plannedStars);
      if (allocCount <= 0) break;

      let stride = 1;
      let invStride = 1;
      if (allocCount < desiredTotal) {
        stride = Math.max(1, Math.floor(desiredTotal / Math.max(1, allocCount)));
        if (stride % 2 === 0 && desiredTotal % 2 === 0) stride += 1;
        while (gcdInt(stride, desiredTotal) !== 1) {
          stride += 1;
        }
        stride = stride % desiredTotal || 1;
        invStride = modInverse(stride, desiredTotal);
      }

      const morph = resolveGalaxyMorphology(g);
      const hasDust =
        morph === 'SA_grand' ||
        morph === 'SA_flocculent' ||
        morph === 'SB_barred' ||
        morph === 'S0_lenticular';
      const rawDustAlloc =
        !mobileMode && hasDust && rIdx < 64
          ? rIdx < 2
            ? 4200
            : rIdx < 8
            ? 1200
            : rIdx < 24
            ? 360
            : 120
          : 0;
      const dustAlloc = Math.min(rawDustAlloc, Math.max(0, maxDust - plannedDust));

      const galSeed = g.seed ?? hashString32(g.id);
      const isMajor = isMajorGalaxy(g);
      const clusters = isMajor ? getMajorGalaxyClusters(g) : [];
      const hiddenSet = nextHiddenSlotsByGalIdx.get(gIdx);

      nextAllocMap.set(gIdx, {
        start: plannedStars,
        count: allocCount,
        stride,
        invStride,
        desiredTotal,
      });

      const galOverrides: Array<[number, VirtualStarOverrideEntry]> = [];
      if (this.engine.starOverrides.size > 0) {
        const prefix = `${g.id}:`;
        this.engine.starOverrides.forEach((val, key) => {
          if (key.startsWith(prefix)) {
            const slotNum = Number(key.slice(prefix.length));
            if (Number.isInteger(slotNum) && slotNum >= 0) {
              galOverrides.push([slotNum, val]);
            }
          }
        });
      }

      jobs.push({
        gIdx,
        rIdx,
        galSeed,
        isMajor,
        clusters,
        desiredTotal,
        allocCount,
        stride,
        invStride,
        dustAlloc,
        starOffset: plannedStars,
        dustOffset: plannedDust,
        hiddenSlots: hiddenSet ? Array.from(hiddenSet) : [],
        overrides: galOverrides.length > 0 ? galOverrides : undefined,
        galaxy: { ...g },
      });

      plannedStars += allocCount;
      plannedDust += dustAlloc;
    }

    this.gpuLastAllocTarget.copy(this.controls.target);
    this.gpuLastAllocCamDist = camDist;
    this.gpuLastStreamStartMs = performance.now();
    this.engine.gpuPoolDirty = false;
    this.gpuStreamJobs.length = 0;

    if (jobs.length === 0) {
      this.gpuWorkerBuildGen += 1;
      this.gpuWorkerPending = 0;
      this.gpuWorkerResults = [];
      this.gpuStreamDone = true;
      this.engine.virtualMaskDirty = false;
      return;
    }

    const useWorkers = !this.isSoftwareGl && plannedStars >= 60000;
    const workers = useWorkers ? this.ensureGpuWorkers() : [];

    if (workers.length === 0) {
      this.gpuWorkerBuildGen += 1;
      this.runSyncSinglePassBuild(
        jobs,
        nextAllocMap,
        nextGalIdToIdx,
        nextMobile3dFade,
        plannedStars,
        plannedDust,
        mobileMode,
        zoomBucket,
        allocSignature,
        heroGalIdx
      );
      return;
    }

    // Dispatch parallel worker build across 2-4 CPU threads while keeping existing GPU scene visible
    this.gpuWorkerBuildGen += 1;
    const gen = this.gpuWorkerBuildGen;
    this.gpuWorkerResults = [];
    this.gpuPendingJobs = jobs;
    this.gpuPendingAllocMap = nextAllocMap;
    this.gpuPendingGalIdToIdx = nextGalIdToIdx;
    this.gpuPendingMobile3dFade = nextMobile3dFade;
    this.gpuPendingPlannedStars = plannedStars;
    this.gpuPendingPlannedDust = plannedDust;
    this.gpuPendingMobileMode = mobileMode;
    this.gpuPendingZoomBucket = zoomBucket;
    this.gpuPendingSignature = allocSignature;
    this.gpuPendingHeroGalIdx = heroGalIdx;
    this.gpuStreamDone = false;

    const bucketJobs: WorkerGalaxyJob[][] = Array.from({ length: workers.length }, () => []);
    const bucketLoads = new Float64Array(workers.length);
    const sortedJobs = [...jobs].sort((a, b) => b.allocCount - a.allocCount);
    for (let i = 0; i < sortedJobs.length; i += 1) {
      const job = sortedJobs[i];
      let bestW = 0;
      for (let w = 1; w < workers.length; w += 1) {
        if (bucketLoads[w] < bucketLoads[bestW]) bestW = w;
      }
      bucketJobs[bestW].push(job);
      bucketLoads[bestW] += job.allocCount + job.dustAlloc * 2;
    }

    const activeBuckets = bucketJobs.filter((b) => b.length > 0);
    this.gpuWorkerPending = activeBuckets.length;
    for (let i = 0; i < activeBuckets.length; i += 1) {
      const req: WorkerBuildRequest = {
        gen,
        jobs: activeBuckets[i],
        totalStars: plannedStars,
        totalDust: plannedDust,
      };
      workers[i].postMessage(req);
    }
  }

  private syncSceneFromEngine(camDist: number, elapsedSec: number): void {
    // Keep camera-centered sky dome pinned to observer so background NEVER clips or Z-fights
    this.backgroundGroup.position.copy(this.camera.position);

    // Smoothly bound near/far clip planes so far/near ratio stays strictly safe across all zoom scales
    if (!this.engine.spacecraftActive) {
      let targetNear: number;
      let targetFar: number;
      if (this.engine.planetViewMode === 'planet_surface' || this.engine.planetViewMode === 'planet_orbit') {
        targetNear = 0.04;
        targetFar = 28000;
      } else {
        targetNear = THREE.MathUtils.clamp(camDist * 0.045, 0.0008, 1.5);
        // Keep stellar zooms tight (~18,000x ratio) for rock-solid 24-bit depth precision while keeping 38000 far at cosmic scale
        targetFar = camDist < 4.0
          ? Math.min(38000, Math.max(900, targetNear * 18000))
          : 38000;
      }
      const nearDelta = Math.abs(this.camera.near - targetNear) / Math.max(1e-5, this.camera.near);
      const farDelta = Math.abs(this.camera.far - targetFar) / Math.max(1, this.camera.far);
      if (nearDelta > 0.04 || farDelta > 0.04) {
        this.camera.near = THREE.MathUtils.lerp(this.camera.near, targetNear, 0.45);
        this.camera.far = THREE.MathUtils.lerp(this.camera.far, targetFar, 0.45);
        this.camera.updateProjectionMatrix();
      }
    }

    if (this.engine.planetViewMode === 'none') {
      this.backgroundGroup.rotation.y = elapsedSec * 0.0014;
    }
    const falseColorVal = this.graphicsConfig.falseColorWavelength ? 1.0 : 0.0;
    const surfaceSkyVal = this.engine.planetViewMode === 'planet_surface' ? 1.0 : 0.0;
    this.allStarsMat.uniforms.uRedshift.value = this.engine.cosmology.redshift;
    this.allStarsMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.allStarsMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.allStarsMat.uniforms.uSurfaceSkyMode.value = surfaceSkyVal;
    this.gpuGalaxyMat.uniforms.uRedshift.value = this.engine.cosmology.redshift;
    this.gpuGalaxyMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.gpuGalaxyMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.gpuGalaxyMat.uniforms.uSurfaceSkyMode.value = surfaceSkyVal;
    let hostGalIdx = -1.0;
    if (surfaceSkyVal > 0.5 && this.trackedPlanetStarId) {
      const hostStar = this.engine.stars.find((s) => s.id === this.trackedPlanetStarId);
      if (hostStar?.galaxyId) {
        const mapped = this.galIdToIdx.get(hostStar.galaxyId);
        if (mapped !== undefined) {
          hostGalIdx = mapped;
        }
      }
    }
    if (this.gpuGalaxyMat.uniforms.uHostGalIdx) {
      this.gpuGalaxyMat.uniforms.uHostGalIdx.value = hostGalIdx;
    }
    this.spiralDustMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.spiralDustMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.bgStarsMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.bgStarsMat.uniforms.uFalseColorMode.value = falseColorVal;
    this.bgStarsMat.uniforms.uSurfaceSkyMode.value = surfaceSkyVal;
    this.nebulaMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    this.nebulaMat.uniforms.uFalseColorMode.value = falseColorVal;

    // 0. Camera-Vicinity 3D Auto-Materialization (every virtual galaxy star becomes a live editable 3D star!)
    this.engine.syncCameraVicinityMaterialization();

    // 1. Star Cloud Sync (Desktop 2M Hybrid vs Mobile 2D/3D Hybrid)
    if (this.isMobileActive) {
      this.syncMobileImpostorAndStars(camDist);
    } else {
      this.syncDesktopAllStarsAndGpuPool(camDist);
    }

    // 2. Cosmic Web Filament Guides (hidden by default; visible only in Radio mode or explicit Settings toggle)
    const isRadioActive = (this.wavelengthMask & 16) !== 0;
    const allowFilaments = this.graphicsConfig.showFilaments || isRadioActive;
    const radioGain = isRadioActive ? 0.16 : 0.09;
    const filamentAlpha = allowFilaments
      ? THREE.MathUtils.smoothstep(camDist, 140, 480) * radioGain
      : 0;
    this.filamentLines.visible = filamentAlpha > 0.005;
    this.filamentMat.opacity = filamentAlpha;

    if (this.engine.filamentsDirty) {
      const lineAttr = this.filamentGeo.getAttribute('position') as THREE.BufferAttribute;
      const lineArr = lineAttr.array as Float32Array;
      const maxPairs = Math.floor(lineArr.length / 6);
      const count = Math.min(this.engine.filamentPairs.length, maxPairs);
      for (let i = 0; i < count; i += 1) {
        const [ia, ib] = this.engine.filamentPairs[i];
        const ga = this.engine.galaxies[ia];
        const gb = this.engine.galaxies[ib];
        if (!ga || !gb) continue;
        const o = i * 6;
        lineArr[o] = ga.x;
        lineArr[o + 1] = ga.y;
        lineArr[o + 2] = ga.z;
        lineArr[o + 3] = gb.x;
        lineArr[o + 4] = gb.y;
        lineArr[o + 5] = gb.z;
      }
      lineAttr.needsUpdate = true;
      this.filamentGeo.setDrawRange(0, count * 2);
      this.engine.filamentsDirty = false;
    }

    // 3. NFW Dark Matter Halo Wireframe Rings
    if (this.showDarkMatter) {
      this.syncDarkMatterRings();
    } else {
      this.darkMatterLines.visible = false;
    }

    // 3b. Real-universe preset-exclusive 3D constellation lines
    this.syncConstellationLines(camDist);

    // 4. Close-Range 3D Detail Meshes, Hero Planet & Planet Edit Highlight
    this.syncCloseRangeStarDetails(camDist, elapsedSec);

    // 5. Real-Time Gravitational Lensing Uniforms / Mobile Lens Sprites
    this.syncGravitationalLenses(camDist);

    // 6. Selection Reticles
    const inspected = this.engine.getInspectedObject();
    const suppressHostStarBracket =
      this.engine.planetViewMode === 'planet_surface' &&
      inspected?.id === this.trackedPlanetStarId &&
      (!this.engine.selectedPlanetId || this.engine.selectedPlanetId === this.trackedPlanetId);

    if (inspected && !suppressHostStarBracket) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(...inspected.position);
      this.selectionRing.quaternion.copy(this.camera.quaternion);
      const rawRing =
        inspected.kind === 'galaxy'
          ? Math.max(6, (inspected.radius ?? 22) * 0.72)
          : Math.max(0.0022, (inspected.radius ?? 0.0012) * 2.4, camDist * 0.02);
      // Cap projected size so the selection ring never blocks the viewport on close approach
      const distToObj = this.camera.position.distanceTo(this.selectionRing.position);
      const maxSafeRing = Math.max(0.0025, distToObj * 0.24);
      this.selectionRing.scale.setScalar(Math.min(rawRing, maxSafeRing));
    } else {
      this.selectionRing.visible = false;
    }
  }

  private syncDesktopAllStarsAndGpuPool(camDist: number): void {
    this.syncGpuGalaxyDataTextures();

    // Only rebuild when the galaxy catalog changed, initial load is empty, or user flies
    // deep inside a different major hero galaxy. Never reload or blank stars on pan/zoom.
    let activeHeroIdx = -1;
    let bestHeroDist = Infinity;
    const galaxies = this.engine.galaxies;
    const tx = this.controls.target.x;
    const ty = this.controls.target.y;
    const tz = this.controls.target.z;
    for (let i = 0; i < galaxies.length && i < MAX_GALAXY_TEXTURES; i += 1) {
      const g = galaxies[i];
      if ((g.visualStarCount ?? g.starCount) < 95000) continue;
      const d = Math.hypot(g.x - tx, g.y - ty, g.z - tz);
      if (d < g.radius * 2.2 && d < bestHeroDist) {
        bestHeroDist = d;
        activeHeroIdx = i;
      }
    }
    const switchedHeroGalaxy =
      activeHeroIdx >= 0 &&
      activeHeroIdx !== this.gpuHeroGalIdx &&
      activeHeroIdx !== this.gpuPendingHeroGalIdx;

    this.camera.getWorldDirection(_vec3A);
    const nowMs = performance.now();
    const cameraIdle =
      !this.isOrbitDragging &&
      !this.surfaceDragActive &&
      this.flyTargetPos === null &&
      this.flyDistanceTarget === null &&
      nowMs - this.lastCameraActivityMs > 550;
    const turnedFar =
      cameraIdle &&
      this.gpuLastAllocCamDir.dot(_vec3A) < 0.84 &&
      nowMs - this.gpuLastFrustumReallocMs > 1800;

    if (
      this.engine.gpuPoolDirty ||
      (this.gpuActiveStarDrawCount === 0 && this.gpuStreamDone) ||
      (this.gpuStreamDone && (switchedHeroGalaxy || turnedFar))
    ) {
      this.rebuildGpuGalaxyStarPool(camDist, false);
    } else if (this.engine.virtualMaskDirty && this.gpuStreamDone) {
      this.syncVirtualGpuMask();
    }

    const stars = this.engine.stars;
    const sCount = Math.min(stars.length, MAX_TOTAL_STARS);
    const shouldRefreshDetailFadeOnly =
      !this.engine.renderDirty &&
      ((camDist < 65 &&
        this.detailBundles.size > 0 &&
        Math.abs(camDist - this.lastDetailFadeCamDist) > 0.12) ||
        (camDist >= 65 && this.hadDetailFades));

    if (this.engine.renderDirty) {
      const posAttr = this.allStarsGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = this.allStarsGeo.getAttribute('color') as THREE.BufferAttribute;
      const sizeAttr = this.allStarsGeo.getAttribute('aSize') as THREE.BufferAttribute;
      const tempAttr = this.allStarsGeo.getAttribute('aTemp') as THREE.BufferAttribute;
      const flagsAttr = this.allStarsGeo.getAttribute('aFlags') as THREE.BufferAttribute;

      const posArr = posAttr.array as Float32Array;
      const colArr = colAttr.array as Float32Array;
      const sizeArr = sizeAttr.array as Float32Array;
      const tempArr = tempAttr.array as Float32Array;
      const flagsArr = flagsAttr.array as Float32Array;
      let anyDetailFade = false;

      for (let i = 0; i < sCount; i += 1) {
        const s = stars[i];
        posArr[i * 3] = s.x;
        posArr[i * 3 + 1] = s.y;
        posArr[i * 3 + 2] = s.z;
        const rgb = s.rgbCache ?? (s.rgbCache = hexToRgbUnit(s.colorHex));
        colArr[i * 3] = rgb[0];
        colArr[i * 3 + 1] = rgb[1];
        colArr[i * 3 + 2] = rgb[2];
        sizeArr[i] = this.computeStarParitySize(s);
        tempArr[i] = s.temperature;

        let kindFlag = 0;
        if (s.stage === 'black_hole') kindFlag = s.isGalaxyCore ? 5 : 4;
        else if (s.stage === 'neutron_star') kindFlag = 3;
        else if (s.stage === 'supernova') kindFlag = 2;
        else if (s.isNewlyFormed) kindFlag = 1;

        let detailFade = 0;
        if (camDist < 65 && this.detailBundles.has(s.id)) {
          detailFade =
            s.stage === 'supernova'
              ? 1.0 - THREE.MathUtils.smoothstep(camDist, 32, 65)
              : s.isGalaxyCore
              ? 1.0 - THREE.MathUtils.smoothstep(camDist, 14, 32)
              : s.id === this.engine.inspectedId
              ? 1.0 - THREE.MathUtils.smoothstep(camDist, 10, 24)
              : 1.0 - THREE.MathUtils.smoothstep(camDist, 5.5, 14);
          anyDetailFade = true;
        }

        flagsArr[i * 3] = kindFlag;
        flagsArr[i * 3 + 1] = s.isGalaxyCore ? 1.0 : s.galaxyId ? 0.55 : 0.25;
        flagsArr[i * 3 + 2] = detailFade;
      }

      this.hadDetailFades = anyDetailFade;
      this.lastDetailFadeCamDist = camDist;
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      tempAttr.needsUpdate = true;
      flagsAttr.needsUpdate = true;
      this.allStarsGeo.setDrawRange(0, sCount);
      this.engine.renderDirty = false;
    } else if (shouldRefreshDetailFadeOnly) {
      const flagsAttr = this.allStarsGeo.getAttribute('aFlags') as THREE.BufferAttribute;
      const flagsArr = flagsAttr.array as Float32Array;
      let anyDetailFade = false;
      for (let i = 0; i < sCount; i += 1) {
        const s = stars[i];
        let detailFade = 0;
        if (camDist < 65 && this.detailBundles.has(s.id)) {
          detailFade =
            s.stage === 'supernova'
              ? 1.0 - THREE.MathUtils.smoothstep(camDist, 32, 65)
              : s.isGalaxyCore
              ? 1.0 - THREE.MathUtils.smoothstep(camDist, 14, 32)
              : s.id === this.engine.inspectedId
              ? 1.0 - THREE.MathUtils.smoothstep(camDist, 10, 24)
              : 1.0 - THREE.MathUtils.smoothstep(camDist, 5.5, 14);
          anyDetailFade = true;
        }
        flagsArr[i * 3 + 2] = detailFade;
      }
      this.hadDetailFades = anyDetailFade;
      this.lastDetailFadeCamDist = camDist;
      flagsAttr.needsUpdate = true;
    }
  }

  private computeStarParitySize(s: StarEntity): number {
    if (s.isGalaxyCore) return 1.55;
    if (s.stage === 'black_hole') return 0.55;
    if (s.stage === 'supernova') return 2.1;
    if (s.stellarComponent === 'halo') {
      switch (s.spectralClass) {
        case 'O':
          return 1.1;
        case 'B':
          return 0.95;
        case 'A':
          return 0.82;
        case 'F':
          return 0.7;
        case 'G':
          return 0.63;
        case 'K':
          return 0.55;
        case 'M':
          return 0.45;
        default:
          return 0.33;
      }
    }
    switch (s.spectralClass) {
      case 'O':
        return 1.74;
      case 'B':
        return 1.48;
      case 'A':
        return 1.26;
      case 'F':
        return 1.08;
      case 'G':
        return 0.96;
      case 'K':
        return 0.78;
      case 'M':
        return 0.62;
      case 'BD':
        return 0.48;
      default:
        return 0.82;
    }
  }

  private syncMobileImpostorAndStars(camDist: number): void {
    // Unified individual GPU star rendering on mobile too (2D galaxy impostor atlas completely removed!)
    this.syncGpuGalaxyDataTextures();

    this.camera.getWorldDirection(_vec3A);
    const nowMobileMs = performance.now();
    const mobileCameraIdle =
      !this.isOrbitDragging &&
      !this.surfaceDragActive &&
      this.flyTargetPos === null &&
      this.flyDistanceTarget === null &&
      nowMobileMs - this.lastCameraActivityMs > 600;
    const mobileTurnedFar =
      mobileCameraIdle &&
      this.gpuLastAllocCamDir.dot(_vec3A) < 0.84 &&
      nowMobileMs - this.gpuLastFrustumReallocMs > 2200;

    if (
      this.engine.gpuPoolDirty ||
      (this.gpuActiveStarDrawCount === 0 && this.gpuStreamDone) ||
      (this.gpuStreamDone && mobileTurnedFar)
    ) {
      this.rebuildGpuGalaxyStarPool(camDist, true);
    } else if (this.engine.virtualMaskDirty && this.gpuStreamDone) {
      this.syncVirtualGpuMask();
    }

    this.gpuGalaxyPoints.visible = true;

    // 3. Strict Frustum + Distance Budgeted Foreground Stars (max ~6,500)
    _projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    const posAttr = this.allStarsGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.allStarsGeo.getAttribute('color') as THREE.BufferAttribute;
    const sizeAttr = this.allStarsGeo.getAttribute('aSize') as THREE.BufferAttribute;
    const tempAttr = this.allStarsGeo.getAttribute('aTemp') as THREE.BufferAttribute;
    const flagsAttr = this.allStarsGeo.getAttribute('aFlags') as THREE.BufferAttribute;

    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;
    const sizeArr = sizeAttr.array as Float32Array;
    const tempArr = tempAttr.array as Float32Array;
    const flagsArr = flagsAttr.array as Float32Array;

    const stars = this.engine.stars;
    const maxMobileStars = 6500;
    const maxDistSq = Math.max(160, camDist * 2.25) ** 2;
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;

    let out = 0;
    for (let i = 0; i < stars.length && out < maxMobileStars; i += 1) {
      const s = stars[i];
      if (
        camDist > 260 &&
        s.galaxyId &&
        !s.isGalaxyCore &&
        !s.isPersistentEdit &&
        s.stage !== 'supernova'
      ) {
        continue;
      }
      const dx = s.x - cx;
      const dy = s.y - cy;
      const dz = s.z - cz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (!s.isGalaxyCore && dSq > maxDistSq) continue;

      _vec3A.set(s.x, s.y, s.z);
      if (dSq > 1600 && !_frustum.containsPoint(_vec3A)) continue;

      posArr[out * 3] = s.x;
      posArr[out * 3 + 1] = s.y;
      posArr[out * 3 + 2] = s.z;
      const rgb = s.rgbCache ?? (s.rgbCache = hexToRgbUnit(s.colorHex));
      colArr[out * 3] = rgb[0];
      colArr[out * 3 + 1] = rgb[1];
      colArr[out * 3 + 2] = rgb[2];
      sizeArr[out] = this.computeStarParitySize(s);
      tempArr[out] = s.temperature;

      let kindFlag = 0;
      if (s.stage === 'black_hole') kindFlag = s.isGalaxyCore ? 5 : 4;
      else if (s.stage === 'neutron_star') kindFlag = 3;
      else if (s.stage === 'supernova') kindFlag = 2;
      else if (s.isNewlyFormed) kindFlag = 1;

      let detailFade = 0;
      if (camDist < 65 && this.detailBundles.has(s.id)) {
        detailFade =
          s.stage === 'supernova'
            ? 1.0 - THREE.MathUtils.smoothstep(camDist, 32, 65)
            : s.isGalaxyCore
            ? 1.0 - THREE.MathUtils.smoothstep(camDist, 14, 32)
            : s.id === this.engine.inspectedId
            ? 1.0 - THREE.MathUtils.smoothstep(camDist, 10, 24)
            : 1.0 - THREE.MathUtils.smoothstep(camDist, 5.5, 14);
      }

      flagsArr[out * 3] = kindFlag;
      flagsArr[out * 3 + 1] = s.isGalaxyCore ? 1.0 : s.galaxyId ? 0.55 : 0.25;
      flagsArr[out * 3 + 2] = detailFade;
      out += 1;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    tempAttr.needsUpdate = true;
    flagsAttr.needsUpdate = true;
    this.allStarsGeo.setDrawRange(0, out);
    this.engine.renderDirty = false;
  }

  private syncGravitationalLenses(camDist: number): void {
    const enabled = this.graphicsConfig.gravitationalLensing;
    const lensEnabledVal = enabled ? 1.0 : 0.0;
    this.bgStarsMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.nebulaMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.allStarsMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.gpuGalaxyMat.uniforms.uGravLensEnabled.value = lensEnabledVal;
    this.spiralDustMat.uniforms.uGravLensEnabled.value = lensEnabledVal;

    if (!enabled) {
      this.bgStarsMat.uniforms.uGravLensCount.value = 0;
      this.nebulaMat.uniforms.uGravLensCount.value = 0;
      this.allStarsMat.uniforms.uGravLensCount.value = 0;
      this.gpuGalaxyMat.uniforms.uGravLensCount.value = 0;
      this.spiralDustMat.uniforms.uGravLensCount.value = 0;
      if (this.lensingPass) {
        this.lensingPass.uniforms.uLensCount.value = 0;
        this.lensingPass.enabled = false;
      }
      this.mobileLensGroup.visible = false;
      return;
    }

    this.camera.updateMatrixWorld();
    this.nebulaMesh.updateMatrixWorld();
    _mat4Inv
      .multiplyMatrices(this.camera.matrixWorldInverse, this.nebulaMesh.matrixWorld)
      .invert();
    this.nebulaMat.uniforms.uNebulaInvMV.value.copy(_mat4Inv);

    const strength = this.graphicsConfig.lensingStrength;

    // 1. 3D General Relativity Foreground Galaxy Lenses (strictly bends light with D_S > D_L)
    const lenses3d = this.gravLens3dScratch;
    lenses3d.length = 0;
    const galaxies = this.engine.galaxies;
    for (let i = 0; i < galaxies.length; i += 1) {
      const g = galaxies[i];
      _vec3A.set(g.x, g.y, g.z).applyMatrix4(this.camera.matrixWorldInverse);
      const dl = -_vec3A.z;
      if (dl <= g.radius * 1.45 || dl > Math.max(900, camDist * 2.8)) continue;

      const angX = Math.abs(_vec3A.x) / dl;
      const angY = Math.abs(_vec3A.y) / dl;
      if (angX > 1.65 && angY > 1.35) continue;

      const mEff = g.mass + g.darkMatterMass;
      const thetaE = THREE.MathUtils.clamp(
        ((Math.sqrt(mEff) * 0.0042) / Math.sqrt(Math.max(8.0, dl))) * strength,
        0.0,
        0.14
      );
      if (thetaE <= 0.0005) continue;

      const thetaCore = Math.max(thetaE * 0.28, (g.radius * 0.06) / Math.max(1.0, dl));
      const centBias = 1.0 / (1.0 + angX * angX + angY * angY);
      const score = thetaE * (0.4 + 0.6 * centBias) * (g.id === this.engine.inspectedId ? 1.4 : 1.0);
      lenses3d.push({
        vx: _vec3A.x,
        vy: _vec3A.y,
        vz: _vec3A.z,
        dl,
        thetaE,
        thetaCore,
        radius: g.radius,
        score,
      });
    }

    if (lenses3d.length > MAX_VERTEX_LENSES) {
      lenses3d.sort((a, b) => b.score - a.score);
      lenses3d.length = MAX_VERTEX_LENSES;
    }

    for (let i = 0; i < lenses3d.length; i += 1) {
      const l = lenses3d[i];
      this.gravLensPosArr[i].set(l.vx, l.vy, l.vz, l.thetaE);
      this.gravLensParamArr[i].set(l.dl, l.thetaCore, l.radius, 0);
    }

    const lens3dCount = lenses3d.length;
    this.bgStarsMat.uniforms.uGravLensCount.value = lens3dCount;
    this.nebulaMat.uniforms.uGravLensCount.value = lens3dCount;
    this.allStarsMat.uniforms.uGravLensCount.value = lens3dCount;
    this.gpuGalaxyMat.uniforms.uGravLensCount.value = lens3dCount;
    this.spiralDustMat.uniforms.uGravLensCount.value = lens3dCount;

    // 2. Schwarzschild Black-Hole-Only Post-Processing & Mobile Photon Ring Sprites
    const candidates = this.lensCandidateBuffer;
    candidates.length = 0;

    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const uvScale = 1.0 / (2.0 * Math.tan(fovRad * 0.5));

    for (let i = 0; i < this.engine.stars.length; i += 1) {
      const s = this.engine.stars[i];
      if (s.stage !== 'black_hole') continue;
      const d = Math.hypot(s.x - cx, s.y - cy, s.z - cz);
      if (d < 0.05) continue;

      if (s.isGalaxyCore) {
        const gIdx = s.galaxyId ? this.galIdToIdx.get(s.galaxyId) : undefined;
        const hostRadius = gIdx !== undefined && galaxies[gIdx] ? galaxies[gIdx].radius : 24;
        if (d > Math.max(48, hostRadius * 2.2)) continue;
      } else if (d > 75) {
        continue;
      }

      _vec3A.set(s.x, s.y, s.z).project(this.camera);
      if (_vec3A.z > 1 || _vec3A.z < -1) continue;
      const u = _vec3A.x * 0.5 + 0.5;
      const v = _vec3A.y * 0.5 + 0.5;
      if (u < -0.2 || u > 1.2 || v < -0.2 || v > 1.2) continue;

      const rS = Math.max(0.012, s.radius * 0.85);
      const bCritUv = ((2.598 * rS) / d) * uvScale;
      if (bCritUv <= 0.0004) continue;

      const rEUv = THREE.MathUtils.clamp(
        ((Math.sqrt(s.mass) * 0.018) / Math.sqrt(d)) * strength * uvScale,
        bCritUv * 1.45,
        0.22
      );
      candidates.push({
        u,
        v,
        rE: rEUv,
        bCrit: bCritUv,
        wx: s.x,
        wy: s.y,
        wz: s.z,
        rS,
        score: bCritUv + rEUv,
      });
    }

    if (candidates.length > MAX_POST_LENSES) {
      candidates.sort((a, b) => b.score - a.score);
      candidates.length = MAX_POST_LENSES;
    }

    if (this.isMobileActive) {
      this.mobileLensGroup.visible = candidates.length > 0;
      for (let i = 0; i < candidates.length; i += 1) {
        const c = candidates[i];
        const slot = this.mobileLensSprites[i];
        slot.mesh.visible = true;
        slot.mesh.position.set(c.wx, c.wy, c.wz);
        slot.mesh.quaternion.copy(this.camera.quaternion);
        // Photon ring at UV=0.39 on 4.4-unit quad matches b_c = 2.598 * rS
        slot.mesh.scale.setScalar((2.598 * c.rS) / 0.858);
        slot.mat.uniforms.uOpacity.value = 0.65 * Math.min(1.5, strength);
      }
      for (let i = candidates.length; i < MAX_POST_LENSES; i += 1) {
        this.mobileLensSprites[i].mesh.visible = false;
      }
    } else if (this.lensingPass) {
      this.mobileLensGroup.visible = false;
      const lensUniforms = this.lensingPass.uniforms.uLenses.value as THREE.Vector4[];
      const lensDepthUniforms = this.lensingPass.uniforms.uLensDepths.value as THREE.Vector4[];
      for (let i = 0; i < candidates.length; i += 1) {
        const c = candidates[i];
        lensUniforms[i].set(c.u, c.v, c.rE, c.bCrit);
        _vec3B.set(c.wx, c.wy, c.wz).applyMatrix4(this.camera.matrixWorldInverse);
        const linearDist = Math.max(0.01, -_vec3B.z);
        lensDepthUniforms[i].set(linearDist, c.rS, 0, 0);
      }
      this.lensingPass.uniforms.uLensCount.value = candidates.length;
      // Exact zero-visual-change bypass: when 0 black-hole lenses are visible, shader is a pure identity pass-through
      this.lensingPass.enabled =
        candidates.length > 0 && !this.isMobileActive && this.graphicsConfig.gravitationalLensing;
    }
  }

  private syncDarkMatterRings(): void {
    const galaxies = this.engine.galaxies;
    const limit = this.isMobileActive ? 900 : MAX_HALO_GALAXIES;
    const gCount = Math.min(galaxies.length, limit);
    this.darkMatterLines.visible = gCount > 0;
    if (gCount === 0) {
      this.darkMatterGeo.setDrawRange(0, 0);
      return;
    }

    const posAttr = this.darkMatterGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.darkMatterGeo.getAttribute('color') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    let vCursor = 0;
    const segStep = this.isMobileActive ? 2 : 1;

    const emitRing = (
      cx: number,
      cy: number,
      cz: number,
      ux: number,
      uy: number,
      uz: number,
      vx: number,
      vy: number,
      vz: number,
      radius: number,
      rCol: number,
      gCol: number,
      bCol: number
    ) => {
      for (let s = 0; s < RING_SEGMENTS; s += segStep) {
        const nextS = Math.min(RING_SEGMENTS, s + segStep);
        const a0 = (s / RING_SEGMENTS) * Math.PI * 2;
        const a1 = (nextS / RING_SEGMENTS) * Math.PI * 2;
        const c0 = Math.cos(a0) * radius;
        const s0 = Math.sin(a0) * radius;
        const c1 = Math.cos(a1) * radius;
        const s1 = Math.sin(a1) * radius;

        const p0 = vCursor * 3;
        posArr[p0] = cx + ux * c0 + vx * s0;
        posArr[p0 + 1] = cy + uy * c0 + vy * s0;
        posArr[p0 + 2] = cz + uz * c0 + vz * s0;
        colArr[p0] = rCol;
        colArr[p0 + 1] = gCol;
        colArr[p0 + 2] = bCol;
        vCursor += 1;

        const p1 = vCursor * 3;
        posArr[p1] = cx + ux * c1 + vx * s1;
        posArr[p1 + 1] = cy + uy * c1 + vy * s1;
        posArr[p1 + 2] = cz + uz * c1 + vz * s1;
        colArr[p1] = rCol;
        colArr[p1 + 1] = gCol;
        colArr[p1 + 2] = bCol;
        vCursor += 1;
      }
    };

    for (let i = 0; i < gCount; i += 1) {
      const g = galaxies[i];
      _basisN.set(g.spinAxis[0], g.spinAxis[1], g.spinAxis[2]).normalize();
      if (Math.abs(_basisN.x) < 0.8) _basisU.set(1, 0, 0);
      else _basisU.set(0, 1, 0);
      _basisU.crossVectors(_basisU, _basisN).normalize();
      _basisV.crossVectors(_basisN, _basisU).normalize();

      const r200 = g.haloRadius;
      const rs = Math.max(4, r200 / Math.max(2, g.haloConcentration));
      const isSelected = g.id === this.engine.inspectedId;
      const boost = isSelected ? 1.4 : 1.0;

      emitRing(g.x, g.y, g.z, _basisU.x, _basisU.y, _basisU.z, _basisV.x, _basisV.y, _basisV.z, r200, 0.5 * boost, 0.55 * boost, 0.98 * boost);
      emitRing(g.x, g.y, g.z, _basisU.x, _basisU.y, _basisU.z, _basisN.x, _basisN.y, _basisN.z, r200, 0.34 * boost, 0.38 * boost, 0.85 * boost);
      emitRing(g.x, g.y, g.z, _basisV.x, _basisV.y, _basisV.z, _basisN.x, _basisN.y, _basisN.z, r200, 0.34 * boost, 0.38 * boost, 0.85 * boost);
      emitRing(g.x, g.y, g.z, _basisU.x, _basisU.y, _basisU.z, _basisV.x, _basisV.y, _basisV.z, rs, 0.38 * boost, 0.72 * boost, 0.96 * boost);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.darkMatterGeo.setDrawRange(0, vCursor);
  }

  private syncHeroPlanet(elapsedSec: number): void {
    const tracked = this.engine.planetViewMode !== 'none' ? this.getTrackedPlanet() : null;
    if (!tracked) {
      this.heroPlanetGroup.visible = false;
      this.heroHostPlanetGroup.visible = false;
      this.heroHostStarGroup.visible = false;
      this.heroCompanionStarGroup.visible = false;
      return;
    }

    const { star, planet: hostPlanet } = tracked;
    const trackedMoon = this.trackedMoonId
      ? (hostPlanet.moons ?? []).find((m) => m.id === this.trackedMoonId) ?? null
      : null;
    const inSurface = this.engine.planetViewMode === 'planet_surface';
    const planet = trackedMoon ? buildMoonAsVirtualPlanet(hostPlanet, trackedMoon) : hostPlanet;
    const bodyRadiusWorld = trackedMoon
      ? Math.max(1e-6, hostPlanet.radius * trackedMoon.radius)
      : hostPlanet.radius;
    const atmo = solvePlanetAtmosphere(planet, star);
    const seedVal = trackedMoon
      ? ((hashString32(trackedMoon.id) % 997) + 1) * 0.17
      : (hashString32(hostPlanet.id) % 10000) / 1000.0;

    let activeMoonLocalX = 0;
    let activeMoonLocalY = 0;
    let activeMoonLocalZ = 0;
    if (trackedMoon) {
      computeMoonLocalPosRp(trackedMoon, _moonPosScratch);
      activeMoonLocalX = _moonPosScratch[0];
      activeMoonLocalY = _moonPosScratch[1];
      activeMoonLocalZ = _moonPosScratch[2];
      this.computePlanetWorldPos(star, hostPlanet, _planetPos);
      _planetPos.x += activeMoonLocalX * hostPlanet.radius;
      _planetPos.y += activeMoonLocalY * hostPlanet.radius;
      _planetPos.z += activeMoonLocalZ * hostPlanet.radius;
    } else {
      this.computePlanetWorldPos(star, hostPlanet, _planetPos);
    }

    const spin = trackedMoon
      ? trackedMoon.tidallyLocked
        ? Math.atan2(-activeMoonLocalZ, -activeMoonLocalX)
        : trackedMoon.axialSpinAngle ?? 0
      : hostPlanet.axialSpinAngle ?? 0;

    if (!inSurface && !this.engine.orbitalIlluminationAuto) {
      const az = THREE.MathUtils.degToRad(this.engine.orbitalIlluminationAzimuthDeg);
      const el = THREE.MathUtils.degToRad(this.engine.orbitalIlluminationElevationDeg);
      const cosEl = Math.cos(el);
      _sunDir.set(cosEl * Math.cos(az), Math.sin(el), cosEl * Math.sin(az)).normalize();
    } else {
      _sunDir.set(star.x, star.y, star.z).sub(_planetPos).normalize();
    }

    // Optional secondary binary sun illumination
    const partnerStar = star.binaryPartnerId
      ? this.engine.stars.find((st) => st.id === star.binaryPartnerId)
      : undefined;
    const hasSun2 = Boolean(partnerStar && partnerStar.stage !== 'black_hole');
    let sunWeight2 = 0;
    if (partnerStar && hasSun2) {
      _vec3C.set(partnerStar.x, partnerStar.y, partnerStar.z).sub(_planetPos);
      const d2 = Math.max(0.0005, _vec3C.length());
      _vec3C.divideScalar(d2);
      const d1 = Math.max(0.0005, Math.hypot(star.x - _planetPos.x, star.y - _planetPos.y, star.z - _planetPos.z));
      const l1 = Math.max(1e-6, computeStellarLuminositySun(star));
      const l2 = Math.max(1e-6, computeStellarLuminositySun(partnerStar));
      sunWeight2 = THREE.MathUtils.clamp((l2 / (d2 * d2)) / Math.max(1e-9, l1 / (d1 * d1)), 0.05, 1.35);
    } else {
      _vec3C.set(-_sunDir.x, _sunDir.y, -_sunDir.z);
    }

    // Compute origin-centered local camera position in JS float64 (zero world-space precision collapse!)
    const safeRadius = Math.max(1e-7, bodyRadiusWorld);
    const localCamX = (this.camera.position.x - _planetPos.x) / safeRadius;
    const localCamY = (this.camera.position.y - _planetPos.y) / safeRadius;
    const localCamZ = (this.camera.position.z - _planetPos.z) / safeRadius;

    this.heroCamera.fov = this.camera.fov;
    this.heroCamera.aspect = this.camera.aspect;
    this.heroCamera.near = inSurface ? 0.002 : 0.05;
    this.heroCamera.far = 200;
    this.heroCamera.position.set(localCamX, localCamY, localCamZ);
    this.heroCamera.quaternion.copy(this.camera.quaternion);
    this.heroCamera.updateProjectionMatrix();

    // Safe readable illumination for compact remnants (accretion glow for black hole, pulsar tint for neutron star)
    const effectiveSunHex =
      star.stage === 'black_hole'
        ? '#f2b974'
        : star.stage === 'neutron_star'
        ? '#b8e4ff'
        : star.colorHex;
    const effectiveBaseColor = resolvePlanetBaseColorHex(planet);

    this.heroSunLight.position.copy(_sunDir).multiplyScalar(12);
    // Keep hero planetary directional light neutral white so planet albedo stays true
    this.heroSunLight.color.setHex(0xffffff);

    // Position crisp origin-centered host star beacon + corona in the real orbital light direction
    const beaconDist = 95;
    const lum1 = Math.max(1e-6, computeStellarLuminositySun(star));
    const starVisAng1 = computeHostStarApparentRadiusRad(
      star.x,
      star.y,
      star.z,
      lum1,
      star.temperature || 5778,
      star.stage === 'black_hole',
      _planetPos.x,
      _planetPos.y,
      _planetPos.z,
      SCENE_UNITS_PER_AU,
      inSurface
    );
    const starDiskRadius1 = beaconDist * Math.tan(starVisAng1);

    // Unified high-pressure extinction (>= 8-10 bar begins dimming; strong attenuation at 20-30+ bar)
    const hpTrans = inSurface
      ? Math.exp(-Math.max(0, atmo.totalPressureBar - 8.0) * 0.042)
      : 1.0;

    this.heroHostStarGroup.visible = true;
    // In surface mode, anchor the star beacon relative to localCam (observer eye) so there is zero parallax error vs eclipsing moons!
    if (inSurface) {
      this.heroHostStarGroup.position.set(
        localCamX + _sunDir.x * beaconDist,
        localCamY + _sunDir.y * beaconDist,
        localCamZ + _sunDir.z * beaconDist
      );
    } else {
      this.heroHostStarGroup.position.copy(_sunDir).multiplyScalar(beaconDist);
    }
    this.heroHostStarMesh.scale.setScalar(starDiskRadius1);
    // Keep depthWrite on only for solid black hole event horizons; luminous stars must not Z-cull their own corona center
    this.heroHostStarMat.depthWrite = star.stage === 'black_hole';
    this.heroHostStarMat.uniforms.uTime.value = elapsedSec;
    this.heroHostStarMat.uniforms.uColor.value.set(effectiveSunHex);
    this.heroHostStarMat.uniforms.uOpacity.value = 1.0;
    this.heroHostStarMat.uniforms.uIntensity.value =
      (star.stage === 'supernova'
        ? inSurface ? 3.8 : 2.6
        : inSurface ? 3.2 : 1.85) *
      (inSurface ? 0.28 + 0.72 * hpTrans : 1.0);
    this.heroHostStarMat.uniforms.uTemp.value = star.temperature || 5778;
    this.heroHostStarMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
    if (this.heroHostStarMat.uniforms.uIsGiant) {
      this.heroHostStarMat.uniforms.uIsGiant.value =
        star.stage === 'red_giant' || star.stage === 'supergiant' ? 1.0 : 0.0;
    }
    if (this.heroHostStarMat.uniforms.uIsWhiteDwarf) {
      this.heroHostStarMat.uniforms.uIsWhiteDwarf.value = star.stage === 'white_dwarf' ? 1.0 : 0.0;
    }
    if (this.heroHostStarMat.uniforms.uFalseColorMode) {
      this.heroHostStarMat.uniforms.uFalseColorMode.value = this.graphicsConfig.falseColorWavelength ? 1.0 : 0.0;
    }
    if (this.heroHostStarMat.uniforms.uSolarCoreBoost) {
      this.heroHostStarMat.uniforms.uSolarCoreBoost.value =
        inSurface && star.stage !== 'black_hole' ? hpTrans : 0.0;
    }
    this.heroHostStarCoronaMat.color.set(effectiveSunHex);
    this.heroHostStarCoronaMat.opacity =
      (star.stage === 'black_hole'
        ? inSurface ? 0.88 : 0.72
        : inSurface ? 1.0 : 0.94) *
      (inSurface ? 0.18 + 0.82 * hpTrans : 1.0);
    this.heroHostStarCorona.scale.setScalar(
      starDiskRadius1 *
        (this.graphicsConfig.bloomEnabled ? (inSurface ? 7.4 : 5.8) : inSurface ? 5.6 : 4.2)
    );
    const starDebrisInt = star.debrisRingIntensity ?? 0;
    this.heroHostStarDebrisMesh.visible = starDebrisInt > 0.01;
    if (starDebrisInt > 0.01) {
      this.heroHostStarDebrisMesh.scale.setScalar(starDiskRadius1 * (1.25 + starDebrisInt * 0.45));
      this.heroHostStarDebrisMesh.rotation.z = elapsedSec * 0.03;
      this.heroHostStarDebrisMat.color.set(star.debrisRingColor || '#e2a36e');
      this.heroHostStarDebrisMat.opacity = Math.min(0.68, 0.2 + starDebrisInt * 0.48) * (inSurface ? 0.55 + 0.45 * hpTrans : 1.0);
    }

    this.heroSolarCoronaMesh.visible = inSurface && star.stage !== 'black_hole';
    this.heroSolarCoronaMesh.position.copy(this.heroHostStarGroup.position);
    this.heroSolarCoronaMesh.quaternion.copy(this.heroCamera.quaternion);
    const coronaScaleMul = (this.graphicsConfig.bloomEnabled ? 17.0 : 13.5) * (1.0 + (1.0 - hpTrans) * 0.35);
    this.heroSolarCoronaMesh.scale.setScalar(starDiskRadius1 * coronaScaleMul);
    this.heroSolarCoronaMat.uniforms.uTime.value = elapsedSec;
    this.heroSolarCoronaMat.uniforms.uColor.value.set(effectiveSunHex);
    this.heroSolarCoronaMat.uniforms.uPressureBar.value = atmo.totalPressureBar;
    this.heroSolarCoronaMat.uniforms.uIntensity.value = star.stage === 'supernova' ? 1.45 : 1.18;

    if (partnerStar && hasSun2) {
      const d2Scene = Math.max(
        0.0005,
        Math.hypot(partnerStar.x - _planetPos.x, partnerStar.y - _planetPos.y, partnerStar.z - _planetPos.z)
      );
      const dist2Au = Math.max(0.05, d2Scene / SCENE_UNITS_PER_AU);
      const lum2 = Math.max(1e-6, computeStellarLuminositySun(partnerStar));
      const rSolar2 =
        Math.sqrt(lum2) * Math.pow(5778 / Math.max(700, partnerStar.temperature || 5778), 2);
      const physAng2 = Math.asin(Math.min(0.42, (rSolar2 * 0.00465047) / dist2Au));
      const starVisAng2 = THREE.MathUtils.clamp(
        physAng2 * (inSurface ? 1.60 : 1.15),
        inSurface ? 0.022 : 0.018,
        inSurface ? 0.22 : 0.16
      );
      const starDiskRadius2 = beaconDist * Math.tan(starVisAng2);

      this.heroCompanionStarGroup.visible = true;
      this.heroCompanionStarGroup.position.copy(_vec3C).multiplyScalar(beaconDist);
      this.heroCompanionStarMesh.scale.setScalar(starDiskRadius2);
      this.heroCompanionStarMat.depthWrite = partnerStar.stage === 'black_hole';
      this.heroCompanionStarMat.uniforms.uTime.value = elapsedSec;
      this.heroCompanionStarMat.uniforms.uColor.value.set(partnerStar.colorHex);
      this.heroCompanionStarMat.uniforms.uOpacity.value = 1.0;
      this.heroCompanionStarMat.uniforms.uIntensity.value =
        (inSurface ? 2.6 : 1.75) * (inSurface ? 0.28 + 0.72 * hpTrans : 1.0);
      this.heroCompanionStarMat.uniforms.uTemp.value = partnerStar.temperature || 5778;
      this.heroCompanionStarMat.uniforms.uWavelengthMask.value = this.wavelengthMask;
      if (this.heroCompanionStarMat.uniforms.uSolarCoreBoost) {
        this.heroCompanionStarMat.uniforms.uSolarCoreBoost.value = inSurface ? 0.85 * hpTrans : 0.0;
      }
      this.heroCompanionStarCoronaMat.color.set(partnerStar.colorHex);
      this.heroCompanionStarCoronaMat.opacity =
        (inSurface ? 0.96 : 0.86) * (inSurface ? 0.18 + 0.82 * hpTrans : 1.0);
      this.heroCompanionStarCorona.scale.setScalar(
        starDiskRadius2 *
          (this.graphicsConfig.bloomEnabled ? (inSurface ? 6.4 : 5.2) : inSurface ? 4.8 : 3.8)
      );
    } else {
      this.heroCompanionStarGroup.visible = false;
    }

    const axialTiltDeg = THREE.MathUtils.clamp(
      planet.axialTiltDeg ?? getDefaultAxialTiltDeg(planet.planetType),
      0,
      180
    );
    const axialTiltRad = THREE.MathUtils.degToRad(axialTiltDeg);
    const cloudRotY = spin * 1.08 + elapsedSec * 0.008;

    this.heroPlanetGroup.visible = true;
    this.heroPlanetGroup.position.set(0, 0, 0);
    // Align planet, clouds, and equatorial rings cleanly onto the tilted rotational axis
    this.heroPlanetTiltPivot.rotation.set(0, 0, -axialTiltRad);

    const activeRocheRd = THREE.MathUtils.clamp(
      trackedMoon ? trackedMoon.rocheDisruption ?? 0 : hostPlanet.rocheDisruption ?? 0,
      0,
      1
    );
    // Multi-stage tidal prolate stretching (0 -> 0.45 elongates dramatically; 0.45 -> 1.0 necks & shrinks core as chunks peel off)
    const activeStretch = Math.min(1, activeRocheRd / 0.55);
    const activeCoreFade = THREE.MathUtils.smoothstep(activeRocheRd, 0.42, 1.0);
    const activeCoreShrink = 1.0 - activeCoreFade * 0.72;
    this.heroTerrainMesh.visible = !inSurface || this.engine.showSurfaceGround;
    this.heroTerrainMesh.scale.set(
      activeCoreShrink * (1.0 + activeStretch * 0.88),
      activeCoreShrink * (1.0 - activeStretch * 0.28),
      activeCoreShrink * (1.0 - activeStretch * 0.28)
    );
    if (activeRocheRd > 0.01) {
      if (trackedMoon) {
        this.chunkHostDir.set(-activeMoonLocalX, -activeMoonLocalY, -activeMoonLocalZ).normalize();
      } else {
        this.chunkHostDir.copy(_sunDir).normalize();
      }
      this.heroTerrainMesh.quaternion.setFromUnitVectors(this.chunkAxisX, this.chunkHostDir);
    } else {
      this.heroTerrainMesh.rotation.set(0, spin, 0);
    }
    const activeRdScale = activeCoreShrink;
    const tUni = this.heroTerrainMat.uniforms;
    tUni.uTime.value = elapsedSec;
    tUni.uSeed.value = seedVal;
    tUni.uPlanetType.value = PLANET_TYPE_CODE[planet.planetType ?? 'rocky'];
    tUni.uBaseColor.value.set(effectiveBaseColor);
    tUni.uCamLocalPos.value.set(localCamX, localCamY, localCamZ);
    tUni.uSunDir.value.copy(_sunDir);
    tUni.uSunColor.value.set(effectiveSunHex);
    tUni.uSunDir2.value.copy(_vec3C);
    if (partnerStar) tUni.uSunColor2.value.set(partnerStar.colorHex);
    tUni.uSunWeight2.value = sunWeight2;
    tUni.uScatterColor.value.setRGB(
      atmo.skyScatterRgb[0],
      atmo.skyScatterRgb[1],
      atmo.skyScatterRgb[2]
    );
    tUni.uHorizonColor.value.setRGB(
      atmo.skyHorizonRgb[0],
      atmo.skyHorizonRgb[1],
      atmo.skyHorizonRgb[2]
    );
    tUni.uTotalPressure.value = atmo.totalPressureBar;
    tUni.uIceCoverage.value = atmo.iceCoverage;
    tUni.uOceanCoverage.value = atmo.oceanCoverage;
    tUni.uLavaIntensity.value = atmo.lavaIntensity;
    tUni.uHazeDensity.value = atmo.hazeDensity;
    tUni.uVegetationCoverage.value = atmo.vegetationCoverage;
    tUni.uMoistureLevel.value = atmo.moistureLevel;
    tUni.uCloudDensity.value = atmo.cloudDensity;
    tUni.uCloudRotY.value = cloudRotY;
    tUni.uCloudShadowEnabled.value = inSurface ? 0.65 : 1.0;
    tUni.uSeasonShiftNorth.value = atmo.seasonShiftNorth;
    tUni.uSeasonalTempDelta.value = atmo.seasonalTempDeltaK;
    if (tUni.uRocheDisruption) {
      tUni.uRocheDisruption.value = activeRocheRd;
    }

    if (tUni.uInsolation) {
      tUni.uInsolation.value = atmo.stellarFluxEarth;
    }

    this.heroCloudMesh.visible =
      (!inSurface || this.engine.showSurfaceGround) &&
      atmo.cloudDensity > 0.015 &&
      atmo.totalPressureBar > 0.002;
    this.heroCloudMesh.scale.setScalar((inSurface ? 1.032 : 1.012) * activeRdScale);
    this.heroCloudMesh.rotation.y = cloudRotY;
    const cUni = this.heroCloudMat.uniforms;
    cUni.uTime.value = elapsedSec;
    cUni.uSeed.value = seedVal;
    cUni.uCloudDensity.value = atmo.cloudDensity;
    cUni.uTotalPressure.value = atmo.totalPressureBar;
    cUni.uSunDir.value.copy(_sunDir);
    cUni.uSunColor.value.set(effectiveSunHex);
    cUni.uSunDir2.value.copy(_vec3C);
    if (partnerStar) cUni.uSunColor2.value.set(partnerStar.colorHex);
    cUni.uSunWeight2.value = sunWeight2;
    cUni.uCloudColor.value.setRGB(
      0.72 + atmo.skyHorizonRgb[0] * 0.28,
      0.74 + atmo.skyHorizonRgb[1] * 0.26,
      0.76 + atmo.skyHorizonRgb[2] * 0.24
    );
    cUni.uHorizonColor.value.setRGB(
      atmo.skyHorizonRgb[0],
      atmo.skyHorizonRgb[1],
      atmo.skyHorizonRgb[2]
    );
    cUni.uInsideSurface.value = inSurface ? 1.0 : 0.0;

    this.heroAtmoLimbMesh.visible = !inSurface && atmo.totalPressureBar > 0.002;
    this.heroAtmoLimbMesh.scale.setScalar(1.052);
    const lUni = this.heroAtmoLimbMat.uniforms;
    lUni.uCamLocalPos.value.set(localCamX, localCamY, localCamZ);
    lUni.uSunDir.value.copy(_sunDir);
    lUni.uSunColor.value.set(effectiveSunHex);
    lUni.uSunDir2.value.copy(_vec3C);
    if (partnerStar) lUni.uSunColor2.value.set(partnerStar.colorHex);
    lUni.uSunWeight2.value = sunWeight2;
    lUni.uScatterColor.value.setRGB(
      atmo.skyScatterRgb[0],
      atmo.skyScatterRgb[1],
      atmo.skyScatterRgb[2]
    );
    lUni.uHorizonColor.value.setRGB(
      atmo.skyHorizonRgb[0],
      atmo.skyHorizonRgb[1],
      atmo.skyHorizonRgb[2]
    );
    lUni.uTotalPressure.value = atmo.totalPressureBar;
    lUni.uHazeDensity.value = atmo.hazeDensity;

    this.heroSkyDomeMesh.visible = inSurface && atmo.totalPressureBar > 0.002;
    this.heroSkyDomeMesh.scale.setScalar(1.18);
    const sUni = this.heroSkyDomeMat.uniforms;
    sUni.uCamLocalPos.value.set(localCamX, localCamY, localCamZ);
    sUni.uSunDir.value.copy(_sunDir);
    sUni.uSunColor.value.set(effectiveSunHex);
    sUni.uSunDir2.value.copy(_vec3C);
    if (partnerStar) sUni.uSunColor2.value.set(partnerStar.colorHex);
    sUni.uSunWeight2.value = sunWeight2;
    sUni.uScatterColor.value.setRGB(
      atmo.skyScatterRgb[0],
      atmo.skyScatterRgb[1],
      atmo.skyScatterRgb[2]
    );
    sUni.uHorizonColor.value.setRGB(
      atmo.skyHorizonRgb[0],
      atmo.skyHorizonRgb[1],
      atmo.skyHorizonRgb[2]
    );
    sUni.uTotalPressure.value = atmo.totalPressureBar;
    sUni.uHazeDensity.value = atmo.hazeDensity;
    if (sUni.uShowGround) {
      sUni.uShowGround.value = this.engine.showSurfaceGround ? 1.0 : 0.0;
    }
    if (sUni.uInsolation) {
      sUni.uInsolation.value = atmo.stellarFluxEarth;
    }

    this.heroRingMesh.visible = Boolean(planet.hasRing);
    if (planet.hasRing) {
      const rSpec = getPlanetRingSpec(planet);
      if (this.heroRingPresetKey !== rSpec.id) {
        this.heroRingGeo.dispose();
        this.heroRingGeo = createPolarRingGeometry(rSpec.innerRadius, rSpec.outerRadius, 128);
        this.heroRingMesh.geometry = this.heroRingGeo;
        this.heroRingPresetKey = rSpec.id;
      }
      this.heroRingMesh.scale.setScalar(1.0);
      // Keep ring aligned to the planet's equatorial plane inside heroPlanetTiltPivot
      this.heroRingMesh.rotation.set(Math.PI * 0.5, 0, 0);
      const rUni = this.heroRingMat.uniforms;
      rUni.uPreset.value = rSpec.code;
      rUni.uColorInner.value.set(rSpec.colorInner);
      rUni.uColorOuter.value.set(rSpec.colorOuter);
      const hasFormedStream = Boolean(planet.debrisStreams && planet.debrisStreams.length > 0);
      const boostFactor = THREE.MathUtils.clamp(planet.ringOpacityBoost ?? 0, 0, 1);
      rUni.uOpacity.value = hasFormedStream
        ? Math.min(0.98, Math.max(0.02, rSpec.opacity * (0.05 + boostFactor * 1.15)))
        : Math.min(0.98, rSpec.opacity + boostFactor * 0.34);
      rUni.uScatterGain.value = rSpec.scatterGain;
      rUni.uSunDir.value.copy(_sunDir);
      rUni.uSunColor.value.set(effectiveSunHex);
      rUni.uSunDir2.value.copy(_vec3C);
      if (partnerStar) rUni.uSunColor2.value.set(partnerStar.colorHex);
      rUni.uSunWeight2.value = sunWeight2;
      rUni.uCamLocalPos.value.set(localCamX, localCamY, localCamZ);
    }

    // Sync moons / giant host planet sky depending on whether we are viewing a planet or standing on/orbiting a moon
    const moons = hostPlanet.moons ?? [];
    let maxSolarEclipse = 0;
    let selfLunarEclipse = 0;
    let selfLunarTotality = 0;

    if (trackedMoon) {
      // 1. Compute moon's own lunar eclipse inside the host planet's shadow cone
      selfLunarEclipse = computeLunarEclipseFactor(
        _sunDir.x,
        _sunDir.y,
        _sunDir.z,
        activeMoonLocalX,
        activeMoonLocalY,
        activeMoonLocalZ,
        1.0
      );
      selfLunarTotality = computeLunarEclipseTotality(
        _sunDir.x,
        _sunDir.y,
        _sunDir.z,
        activeMoonLocalX,
        activeMoonLocalY,
        activeMoonLocalZ,
        trackedMoon.radius,
        1.0
      );

      // 2. Render giant host planet (with atmosphere, clouds, and rings!) looming in the moon's sky/background
      const hostDxRp = -activeMoonLocalX - localCamX * trackedMoon.radius;
      const hostDyRp = -activeMoonLocalY - localCamY * trackedMoon.radius;
      const hostDzRp = -activeMoonLocalZ - localCamZ * trackedMoon.radius;
      const hostDistRp = Math.max(1.25, Math.hypot(hostDxRp, hostDyRp, hostDzRp));
      const hostDirX = hostDxRp / hostDistRp;
      const hostDirY = hostDyRp / hostDistRp;
      const hostDirZ = hostDzRp / hostDistRp;
      const hostAngRad = Math.asin(Math.min(0.8, 1.0 / hostDistRp));

      if (inSurface) {
        const hostEclipseFrac = computeSolarEclipseFactor(
          _sunDir.x,
          _sunDir.y,
          _sunDir.z,
          hostDirX,
          hostDirY,
          hostDirZ,
          starVisAng1,
          hostAngRad
        );
        if (hostEclipseFrac > maxSolarEclipse) maxSolarEclipse = hostEclipseFrac;
      }

      // Host planet sits at distance 58 (< star beaconDist=95) so it physically occludes the Sun during eclipses
      const hostSkyDist = inSurface ? 58 : 66;
      const hostDrawX = localCamX + hostDirX * hostSkyDist;
      const hostDrawY = localCamY + hostDirY * hostSkyDist;
      const hostDrawZ = localCamZ + hostDirZ * hostSkyDist;
      const hostDrawScale = THREE.MathUtils.clamp(hostSkyDist * Math.tan(hostAngRad), 2.5, 42);

      const hAtmo = solvePlanetAtmosphere(hostPlanet, star);
      const hSeed = (hashString32(hostPlanet.id) % 10000) / 1000.0;
      const hSpin = hostPlanet.axialSpinAngle ?? 0;
      const hTiltRad = THREE.MathUtils.degToRad(
        THREE.MathUtils.clamp(
          hostPlanet.axialTiltDeg ?? getDefaultAxialTiltDeg(hostPlanet.planetType),
          0,
          180
        )
      );
      const hBaseColor = resolvePlanetBaseColorHex(hostPlanet);

      this.heroHostPlanetGroup.visible = true;
      this.heroHostPlanetGroup.position.set(hostDrawX, hostDrawY, hostDrawZ);
      this.heroHostPlanetGroup.scale.setScalar(hostDrawScale);
      this.heroHostPlanetTiltPivot.rotation.set(0, 0, -hTiltRad);
      this.heroHostPlanetTerrainMesh.rotation.y = hSpin;

      const hpCamX = (localCamX - hostDrawX) / Math.max(1e-5, hostDrawScale);
      const hpCamY = (localCamY - hostDrawY) / Math.max(1e-5, hostDrawScale);
      const hpCamZ = (localCamZ - hostDrawZ) / Math.max(1e-5, hostDrawScale);

      const hptU = this.heroHostPlanetTerrainMat.uniforms;
      hptU.uTime.value = elapsedSec;
      hptU.uSeed.value = hSeed;
      hptU.uPlanetType.value = PLANET_TYPE_CODE[hostPlanet.planetType ?? 'rocky'];
      hptU.uBaseColor.value.set(hBaseColor);
      hptU.uCamLocalPos.value.set(hpCamX, hpCamY, hpCamZ);
      hptU.uSunDir.value.copy(_sunDir);
      hptU.uSunColor.value.set(effectiveSunHex);
      hptU.uSunDir2.value.copy(_vec3C);
      if (partnerStar) hptU.uSunColor2.value.set(partnerStar.colorHex);
      hptU.uSunWeight2.value = sunWeight2;
      hptU.uScatterColor.value.setRGB(
        hAtmo.skyScatterRgb[0],
        hAtmo.skyScatterRgb[1],
        hAtmo.skyScatterRgb[2]
      );
      hptU.uHorizonColor.value.setRGB(
        hAtmo.skyHorizonRgb[0],
        hAtmo.skyHorizonRgb[1],
        hAtmo.skyHorizonRgb[2]
      );
      hptU.uTotalPressure.value = hAtmo.totalPressureBar;
      hptU.uIceCoverage.value = hAtmo.iceCoverage;
      hptU.uOceanCoverage.value = hAtmo.oceanCoverage;
      hptU.uLavaIntensity.value = hAtmo.lavaIntensity;
      hptU.uHazeDensity.value = hAtmo.hazeDensity;
      hptU.uVegetationCoverage.value = hAtmo.vegetationCoverage;
      hptU.uMoistureLevel.value = hAtmo.moistureLevel;
      hptU.uCloudDensity.value = hAtmo.cloudDensity;
      hptU.uCloudRotY.value = hSpin * 1.08 + elapsedSec * 0.008;
      hptU.uCloudShadowEnabled.value = 0.85;
      hptU.uSeasonShiftNorth.value = hAtmo.seasonShiftNorth;
      hptU.uSeasonalTempDelta.value = hAtmo.seasonalTempDeltaK;
      hptU.uEclipseDim.value = 1.0;
      hptU.uLunarEclipse.value = 0.0;
      hptU.uLunarShadowActive.value = 0.0;
      hptU.uLunarTotality.value = 0.0;

      const hasHostClouds = hAtmo.cloudDensity > 0.015 && hAtmo.totalPressureBar > 0.002;
      this.heroHostPlanetCloudMesh.visible = hasHostClouds;
      if (hasHostClouds) {
        this.heroHostPlanetCloudMesh.scale.setScalar(1.016);
        this.heroHostPlanetCloudMesh.rotation.y = hSpin * 1.08 + elapsedSec * 0.008;
        const hpcU = this.heroHostPlanetCloudMat.uniforms;
        hpcU.uTime.value = elapsedSec;
        hpcU.uSeed.value = hSeed;
        hpcU.uCloudDensity.value = hAtmo.cloudDensity;
        hpcU.uTotalPressure.value = hAtmo.totalPressureBar;
        hpcU.uSunDir.value.copy(_sunDir);
        hpcU.uSunColor.value.set(effectiveSunHex);
        hpcU.uSunDir2.value.copy(_vec3C);
        if (partnerStar) hpcU.uSunColor2.value.set(partnerStar.colorHex);
        hpcU.uSunWeight2.value = sunWeight2;
        hpcU.uCloudColor.value.setRGB(
          0.74 + hAtmo.skyHorizonRgb[0] * 0.26,
          0.76 + hAtmo.skyHorizonRgb[1] * 0.24,
          0.78 + hAtmo.skyHorizonRgb[2] * 0.22
        );
        hpcU.uHorizonColor.value.setRGB(
          hAtmo.skyHorizonRgb[0],
          hAtmo.skyHorizonRgb[1],
          hAtmo.skyHorizonRgb[2]
        );
        hpcU.uInsideSurface.value = 0.0;
        hpcU.uEclipseDim.value = 1.0;
        hpcU.uLunarEclipse.value = 0.0;
        hpcU.uLunarShadowActive.value = 0.0;
        hpcU.uLunarTotality.value = 0.0;
      }

      const hasHostAtmo = hAtmo.totalPressureBar > 0.002;
      this.heroHostPlanetAtmoLimbMesh.visible = hasHostAtmo;
      if (hasHostAtmo) {
        this.heroHostPlanetAtmoLimbMesh.scale.setScalar(1.055);
        const hplU = this.heroHostPlanetAtmoLimbMat.uniforms;
        hplU.uCamLocalPos.value.set(hpCamX, hpCamY, hpCamZ);
        hplU.uSunDir.value.copy(_sunDir);
        hplU.uSunColor.value.set(effectiveSunHex);
        hplU.uSunDir2.value.copy(_vec3C);
        if (partnerStar) hplU.uSunColor2.value.set(partnerStar.colorHex);
        hplU.uSunWeight2.value = sunWeight2;
        hplU.uScatterColor.value.setRGB(
          hAtmo.skyScatterRgb[0],
          hAtmo.skyScatterRgb[1],
          hAtmo.skyScatterRgb[2]
        );
        hplU.uHorizonColor.value.setRGB(
          hAtmo.skyHorizonRgb[0],
          hAtmo.skyHorizonRgb[1],
          hAtmo.skyHorizonRgb[2]
        );
        hplU.uTotalPressure.value = hAtmo.totalPressureBar;
        hplU.uHazeDensity.value = hAtmo.hazeDensity;
        hplU.uEclipseDim.value = 1.0;
      }

      this.heroHostPlanetRingMesh.visible = Boolean(hostPlanet.hasRing);
      if (hostPlanet.hasRing) {
        const rSpec = getPlanetRingSpec(hostPlanet);
        if (this.heroHostPlanetRingPresetKey !== rSpec.id) {
          this.heroHostPlanetRingGeo.dispose();
          this.heroHostPlanetRingGeo = createPolarRingGeometry(rSpec.innerRadius, rSpec.outerRadius, 128);
          this.heroHostPlanetRingMesh.geometry = this.heroHostPlanetRingGeo;
          this.heroHostPlanetRingPresetKey = rSpec.id;
        }
        const hprU = this.heroHostPlanetRingMat.uniforms;
        hprU.uPreset.value = rSpec.code;
        hprU.uColorInner.value.set(rSpec.colorInner);
        hprU.uColorOuter.value.set(rSpec.colorOuter);
        const hasHostFormedStream = Boolean(hostPlanet.debrisStreams && hostPlanet.debrisStreams.length > 0);
        const hostBoostFactor = THREE.MathUtils.clamp(hostPlanet.ringOpacityBoost ?? 0, 0, 1);
        hprU.uOpacity.value = hasHostFormedStream
          ? Math.min(0.98, Math.max(0.02, rSpec.opacity * (0.05 + hostBoostFactor * 1.15)))
          : Math.min(0.98, rSpec.opacity + hostBoostFactor * 0.34);
        hprU.uScatterGain.value = rSpec.scatterGain;
        hprU.uSunDir.value.copy(_sunDir);
        hprU.uSunColor.value.set(effectiveSunHex);
        hprU.uSunDir2.value.copy(_vec3C);
        if (partnerStar) hprU.uSunColor2.value.set(partnerStar.colorHex);
        hprU.uSunWeight2.value = sunWeight2;
        hprU.uCamLocalPos.value.set(hpCamX, hpCamY, hpCamZ);
      }

      // 3. Render sibling moons relative to our tracked moon (transiting in front/behind host planet!)
      let rigCursor = 0;
      for (let mIdx = 0; mIdx < moons.length && rigCursor < this.heroMoonRigs.length; mIdx += 1) {
        const sib = moons[mIdx];
        if (sib.id === trackedMoon.id) continue;
        const rig = this.heroMoonRigs[rigCursor];
        rigCursor += 1;

        computeMoonLocalPosRp(sib, _moonPosScratch);
        const smx = _moonPosScratch[0];
        const smy = _moonPosScratch[1];
        const smz = _moonPosScratch[2];

        const lunarEclipse = computeLunarEclipseFactor(
          _sunDir.x,
          _sunDir.y,
          _sunDir.z,
          smx,
          smy,
          smz,
          1.0
        );
        const lunarTotality = computeLunarEclipseTotality(
          _sunDir.x,
          _sunDir.y,
          _sunDir.z,
          smx,
          smy,
          smz,
          sib.radius,
          1.0
        );

        const dxRp = smx - activeMoonLocalX - localCamX * trackedMoon.radius;
        const dyRp = smy - activeMoonLocalY - localCamY * trackedMoon.radius;
        const dzRp = smz - activeMoonLocalZ - localCamZ * trackedMoon.radius;
        const distRp = Math.max(0.35, Math.hypot(dxRp, dyRp, dzRp));
        const dirX = dxRp / distRp;
        const dirY = dyRp / distRp;
        const dirZ = dzRp / distRp;
        const sibAngRad = Math.asin(Math.min(0.45, sib.radius / distRp));

        if (inSurface) {
          const sibEclipseFrac = computeSolarEclipseFactor(
            _sunDir.x,
            _sunDir.y,
            _sunDir.z,
            dirX,
            dirY,
            dirZ,
            starVisAng1,
            sibAngRad
          );
          if (sibEclipseFrac > maxSolarEclipse) maxSolarEclipse = sibEclipseFrac;
        }

        // Depth-sort sibling moons in front of or behind host planet (58/66) while staying closer than star (95)
        const sibSkyDist = distRp < hostDistRp ? 44 - rigCursor * 0.9 : 80 - rigCursor * 0.9;
        const drawX = localCamX + dirX * sibSkyDist;
        const drawY = localCamY + dirY * sibSkyDist;
        const drawZ = localCamZ + dirZ * sibSkyDist;
        const drawScale = Math.max(0.16, sibSkyDist * Math.tan(sibAngRad));
        rig.orbitLoop.visible = false;

        const vSib = buildMoonAsVirtualPlanet(hostPlanet, sib);
        const mAtmo = solvePlanetAtmosphere(vSib, star);
        const mBaseColor = resolveMoonBaseColorHex(sib);
        const mSeed = ((hashString32(sib.id) % 997) + 1) * 0.17;
        const mSpin = sib.tidallyLocked ? Math.atan2(-smz, -smx) : sib.axialSpinAngle ?? 0;

        const sibRd = THREE.MathUtils.clamp(sib.rocheDisruption ?? 0, 0, 1);
        const sibDrawScale = drawScale * (1.0 - sibRd * 0.54);
        rig.group.visible = true;
        rig.group.position.set(drawX, drawY, drawZ);
        rig.group.scale.set(
          sibDrawScale * (1.0 + sibRd * 0.16),
          sibDrawScale * (1.0 - sibRd * 0.08),
          sibDrawScale * (1.0 - sibRd * 0.06)
        );
        rig.terrainMesh.rotation.y = mSpin;

        const mCamX = (localCamX - drawX) / Math.max(1e-5, sibDrawScale);
        const mCamY = (localCamY - drawY) / Math.max(1e-5, sibDrawScale);
        const mCamZ = (localCamZ - drawZ) / Math.max(1e-5, sibDrawScale);

        const mtU = rig.terrainMat.uniforms;
        mtU.uTime.value = elapsedSec;
        mtU.uSeed.value = mSeed;
        mtU.uPlanetType.value = PLANET_TYPE_CODE[sib.moonType ?? 'rocky'];
        mtU.uBaseColor.value.set(mBaseColor);
        mtU.uCamLocalPos.value.set(mCamX, mCamY, mCamZ);
        mtU.uSunDir.value.copy(_sunDir);
        mtU.uSunColor.value.set(effectiveSunHex);
        mtU.uSunDir2.value.copy(_vec3C);
        if (partnerStar) mtU.uSunColor2.value.set(partnerStar.colorHex);
        mtU.uSunWeight2.value = sunWeight2;
        mtU.uScatterColor.value.setRGB(
          mAtmo.skyScatterRgb[0],
          mAtmo.skyScatterRgb[1],
          mAtmo.skyScatterRgb[2]
        );
        mtU.uHorizonColor.value.setRGB(
          mAtmo.skyHorizonRgb[0],
          mAtmo.skyHorizonRgb[1],
          mAtmo.skyHorizonRgb[2]
        );
        mtU.uTotalPressure.value = mAtmo.totalPressureBar;
        mtU.uIceCoverage.value = mAtmo.iceCoverage;
        mtU.uOceanCoverage.value = mAtmo.oceanCoverage;
        mtU.uLavaIntensity.value = mAtmo.lavaIntensity;
        mtU.uHazeDensity.value = mAtmo.hazeDensity;
        mtU.uVegetationCoverage.value = mAtmo.vegetationCoverage;
        mtU.uMoistureLevel.value = mAtmo.moistureLevel;
        mtU.uCloudDensity.value = mAtmo.cloudDensity;
        mtU.uCloudRotY.value = mSpin * 1.05 + elapsedSec * 0.008;
        mtU.uCloudShadowEnabled.value = 0.4;
        mtU.uSeasonShiftNorth.value = 0.0;
        mtU.uSeasonalTempDelta.value = 0.0;
        mtU.uEclipseDim.value = 1.0;
        mtU.uLunarEclipse.value = lunarEclipse;
        mtU.uLunarShadowActive.value = 1.0;
        mtU.uLunarMoonCenterRp.value.set(smx, smy, smz);
        mtU.uLunarMoonRadiusRp.value = sib.radius;
        mtU.uLunarTotality.value = lunarTotality;
        if (mtU.uRocheDisruption) {
          mtU.uRocheDisruption.value = sibRd;
        }

        const hasMoonClouds = mAtmo.cloudDensity > 0.015 && mAtmo.totalPressureBar > 0.002;
        rig.cloudMesh.visible = hasMoonClouds;
        if (hasMoonClouds) {
          rig.cloudMesh.scale.setScalar(1.018);
          rig.cloudMesh.rotation.y = mSpin * 1.05 + elapsedSec * 0.008;
          const mcU = rig.cloudMat.uniforms;
          mcU.uTime.value = elapsedSec;
          mcU.uSeed.value = mSeed;
          mcU.uCloudDensity.value = mAtmo.cloudDensity;
          mcU.uTotalPressure.value = mAtmo.totalPressureBar;
          mcU.uSunDir.value.copy(_sunDir);
          mcU.uSunColor.value.set(effectiveSunHex);
          mcU.uSunDir2.value.copy(_vec3C);
          if (partnerStar) mcU.uSunColor2.value.set(partnerStar.colorHex);
          mcU.uSunWeight2.value = sunWeight2;
          mcU.uCloudColor.value.setRGB(
            0.74 + mAtmo.skyHorizonRgb[0] * 0.26,
            0.76 + mAtmo.skyHorizonRgb[1] * 0.24,
            0.78 + mAtmo.skyHorizonRgb[2] * 0.22
          );
          mcU.uHorizonColor.value.setRGB(
            mAtmo.skyHorizonRgb[0],
            mAtmo.skyHorizonRgb[1],
            mAtmo.skyHorizonRgb[2]
          );
          mcU.uInsideSurface.value = 0.0;
          mcU.uEclipseDim.value = 1.0;
          mcU.uLunarEclipse.value = lunarEclipse;
          mcU.uLunarShadowActive.value = 1.0;
          mcU.uLunarMoonCenterRp.value.set(smx, smy, smz);
          mcU.uLunarMoonRadiusRp.value = sib.radius;
          mcU.uLunarTotality.value = lunarTotality;
        }

        const hasMoonAtmo = mAtmo.totalPressureBar > 0.002;
        rig.atmoLimbMesh.visible = hasMoonAtmo;
        if (hasMoonAtmo) {
          rig.atmoLimbMesh.scale.setScalar(1.058);
          const mlU = rig.atmoLimbMat.uniforms;
          mlU.uCamLocalPos.value.set(mCamX, mCamY, mCamZ);
          mlU.uSunDir.value.copy(_sunDir);
          mlU.uSunColor.value.set(effectiveSunHex);
          mlU.uSunDir2.value.copy(_vec3C);
          if (partnerStar) mlU.uSunColor2.value.set(partnerStar.colorHex);
          mlU.uSunWeight2.value = sunWeight2;
          mlU.uScatterColor.value.setRGB(
            mAtmo.skyScatterRgb[0],
            mAtmo.skyScatterRgb[1],
            mAtmo.skyScatterRgb[2]
          );
          mlU.uHorizonColor.value.setRGB(
            mAtmo.skyHorizonRgb[0],
            mAtmo.skyHorizonRgb[1],
            mAtmo.skyHorizonRgb[2]
          );
          mlU.uTotalPressure.value = mAtmo.totalPressureBar;
          mlU.uHazeDensity.value = mAtmo.hazeDensity;
          mlU.uEclipseDim.value = 1.0 - lunarTotality * 0.85;
        }
      }
      for (let i = rigCursor; i < this.heroMoonRigs.length; i += 1) {
        this.heroMoonRigs[i].group.visible = false;
        this.heroMoonRigs[i].orbitLoop.visible = false;
      }
    } else {
      this.heroHostPlanetGroup.visible = false;
      for (let mIdx = 0; mIdx < this.heroMoonRigs.length; mIdx += 1) {
        const rig = this.heroMoonRigs[mIdx];
        const moon = mIdx < moons.length ? moons[mIdx] : null;
        if (!moon) {
          rig.group.visible = false;
          rig.orbitLoop.visible = false;
          continue;
        }

        computeMoonLocalPosRp(moon, _moonPosScratch);
        const mx = _moonPosScratch[0];
        const my = _moonPosScratch[1];
        const mz = _moonPosScratch[2];

        // Host planet shadow umbra/penumbra check for real lunar eclipse shadow cone
        const lunarEclipse = computeLunarEclipseFactor(
          _sunDir.x,
          _sunDir.y,
          _sunDir.z,
          mx,
          my,
          mz,
          1.0
        );
        const lunarTotality = computeLunarEclipseTotality(
          _sunDir.x,
          _sunDir.y,
          _sunDir.z,
          mx,
          my,
          mz,
          moon.radius,
          1.0
        );

        let drawX = mx;
        let drawY = my;
        let drawZ = mz;
        let drawScale = moon.radius;

        if (inSurface) {
          const dx = mx - localCamX;
          const dy = my - localCamY;
          const dz = mz - localCamZ;
          const distFromEye = Math.max(0.35, Math.hypot(dx, dy, dz));
          const dirX = dx / distFromEye;
          const dirY = dy / distFromEye;
          const dirZ = dz / distFromEye;
          const moonAngRad = Math.asin(Math.min(0.45, moon.radius / distFromEye));
          const eclipseFrac = computeSolarEclipseFactor(
            _sunDir.x,
            _sunDir.y,
            _sunDir.z,
            dirX,
            dirY,
            dirZ,
            starVisAng1,
            moonAngRad
          );
          if (eclipseFrac > maxSolarEclipse) maxSolarEclipse = eclipseFrac;

          // Place closer than host star (beaconDist=95) so moon physically occludes solar disk
          const moonSkyDist = 78 - mIdx * 1.1;
          drawX = localCamX + dirX * moonSkyDist;
          drawY = localCamY + dirY * moonSkyDist;
          drawZ = localCamZ + dirZ * moonSkyDist;
          drawScale = Math.max(0.18, moonSkyDist * Math.tan(moonAngRad));
          rig.orbitLoop.visible = false;
        } else {
          const moonOmega = moon.ascendingNode ?? 0;
          if (
            Math.abs(moon.semiMajorAxis - rig.lastAxis) > 0.005 ||
            Math.abs(moon.inclination - rig.lastInc) > 0.002 ||
            Math.abs(moonOmega - rig.lastOmega) > 0.002
          ) {
            const posAttr = rig.orbitGeo.getAttribute('position') as THREE.BufferAttribute;
            const arr = posAttr.array as Float32Array;
            for (let k = 0; k <= 64; k += 1) {
              const a = (k / 64) * Math.PI * 2;
              computeMoonLocalPosRp(
                {
                  angle: a,
                  semiMajorAxis: moon.semiMajorAxis,
                  inclination: moon.inclination,
                  ascendingNode: moonOmega,
                },
                _moonPosScratch
              );
              arr[k * 3] = _moonPosScratch[0];
              arr[k * 3 + 1] = _moonPosScratch[1];
              arr[k * 3 + 2] = _moonPosScratch[2];
            }
            posAttr.needsUpdate = true;
            rig.lastAxis = moon.semiMajorAxis;
            rig.lastInc = moon.inclination;
            rig.lastOmega = moonOmega;
          }
          rig.orbitLoop.visible = true;
        }

        const vMoon = buildMoonAsVirtualPlanet(hostPlanet, moon);
        const mAtmo = solvePlanetAtmosphere(vMoon, star);
        const mBaseColor = resolveMoonBaseColorHex(moon);
        const mSeed = ((hashString32(moon.id) % 997) + 1) * 0.17;
        const mSpin = moon.tidallyLocked
          ? Math.atan2(-mz, -mx)
          : moon.axialSpinAngle ?? 0;

        const moonRd = THREE.MathUtils.clamp(moon.rocheDisruption ?? 0, 0, 1);
        const mStretch = Math.min(1, moonRd / 0.55);
        const mCoreFade = THREE.MathUtils.smoothstep(moonRd, 0.42, 1.0);
        const moonDrawScale = drawScale * (1.0 - mCoreFade * 0.72);
        rig.group.visible = true;
        rig.group.position.set(drawX, drawY, drawZ);
        rig.group.scale.set(
          moonDrawScale * (1.0 + mStretch * 1.32),
          moonDrawScale * (1.0 - mStretch * 0.40),
          moonDrawScale * (1.0 - mStretch * 0.40)
        );
        if (moonRd > 0.01) {
          this.chunkHostDir.set(-mx, -my, -mz).normalize();
          rig.group.quaternion.setFromUnitVectors(this.chunkAxisX, this.chunkHostDir);
        } else {
          rig.group.quaternion.identity();
        }
        rig.terrainMesh.rotation.y = mSpin;

        const mCamX = (localCamX - drawX) / Math.max(1e-5, moonDrawScale);
        const mCamY = (localCamY - drawY) / Math.max(1e-5, moonDrawScale);
        const mCamZ = (localCamZ - drawZ) / Math.max(1e-5, moonDrawScale);

        const mtU = rig.terrainMat.uniforms;
        mtU.uTime.value = elapsedSec;
        mtU.uSeed.value = mSeed;
        mtU.uPlanetType.value = PLANET_TYPE_CODE[moon.moonType ?? 'rocky'];
        mtU.uBaseColor.value.set(mBaseColor);
        mtU.uCamLocalPos.value.set(mCamX, mCamY, mCamZ);
        mtU.uSunDir.value.copy(_sunDir);
        mtU.uSunColor.value.set(effectiveSunHex);
        mtU.uSunDir2.value.copy(_vec3C);
        if (partnerStar) mtU.uSunColor2.value.set(partnerStar.colorHex);
        mtU.uSunWeight2.value = sunWeight2;
        mtU.uScatterColor.value.setRGB(
          mAtmo.skyScatterRgb[0],
          mAtmo.skyScatterRgb[1],
          mAtmo.skyScatterRgb[2]
        );
        mtU.uHorizonColor.value.setRGB(
          mAtmo.skyHorizonRgb[0],
          mAtmo.skyHorizonRgb[1],
          mAtmo.skyHorizonRgb[2]
        );
        mtU.uTotalPressure.value = mAtmo.totalPressureBar;
        mtU.uIceCoverage.value = mAtmo.iceCoverage;
        mtU.uOceanCoverage.value = mAtmo.oceanCoverage;
        mtU.uLavaIntensity.value = mAtmo.lavaIntensity;
        mtU.uHazeDensity.value = mAtmo.hazeDensity;
        mtU.uVegetationCoverage.value = mAtmo.vegetationCoverage;
        mtU.uMoistureLevel.value = mAtmo.moistureLevel;
        mtU.uCloudDensity.value = mAtmo.cloudDensity;
        mtU.uCloudRotY.value = mSpin * 1.05 + elapsedSec * 0.008;
        mtU.uCloudShadowEnabled.value = inSurface ? 0.4 : 0.85;
        mtU.uSeasonShiftNorth.value = 0.0;
        mtU.uSeasonalTempDelta.value = 0.0;
        mtU.uEclipseDim.value = 1.0;
        mtU.uLunarEclipse.value = lunarEclipse;
        mtU.uLunarShadowActive.value = 1.0;
        mtU.uLunarMoonCenterRp.value.set(mx, my, mz);
        mtU.uLunarMoonRadiusRp.value = moon.radius;
        mtU.uLunarTotality.value = lunarTotality;
        if (mtU.uRocheDisruption) {
          mtU.uRocheDisruption.value = moonRd;
        }

        const hasMoonClouds = mAtmo.cloudDensity > 0.015 && mAtmo.totalPressureBar > 0.002;
        rig.cloudMesh.visible = hasMoonClouds;
        if (hasMoonClouds) {
          rig.cloudMesh.scale.setScalar(1.018);
          rig.cloudMesh.rotation.y = mSpin * 1.05 + elapsedSec * 0.008;
          const mcU = rig.cloudMat.uniforms;
          mcU.uTime.value = elapsedSec;
          mcU.uSeed.value = mSeed;
          mcU.uCloudDensity.value = mAtmo.cloudDensity;
          mcU.uTotalPressure.value = mAtmo.totalPressureBar;
          mcU.uSunDir.value.copy(_sunDir);
          mcU.uSunColor.value.set(effectiveSunHex);
          mcU.uSunDir2.value.copy(_vec3C);
          if (partnerStar) mcU.uSunColor2.value.set(partnerStar.colorHex);
          mcU.uSunWeight2.value = sunWeight2;
          mcU.uCloudColor.value.setRGB(
            0.74 + mAtmo.skyHorizonRgb[0] * 0.26,
            0.76 + mAtmo.skyHorizonRgb[1] * 0.24,
            0.78 + mAtmo.skyHorizonRgb[2] * 0.22
          );
          mcU.uHorizonColor.value.setRGB(
            mAtmo.skyHorizonRgb[0],
            mAtmo.skyHorizonRgb[1],
            mAtmo.skyHorizonRgb[2]
          );
          mcU.uInsideSurface.value = 0.0;
          mcU.uEclipseDim.value = 1.0;
          mcU.uLunarEclipse.value = lunarEclipse;
          mcU.uLunarShadowActive.value = 1.0;
          mcU.uLunarMoonCenterRp.value.set(mx, my, mz);
          mcU.uLunarMoonRadiusRp.value = moon.radius;
          mcU.uLunarTotality.value = lunarTotality;
        }

        const hasMoonAtmo = mAtmo.totalPressureBar > 0.002;
        rig.atmoLimbMesh.visible = hasMoonAtmo;
        if (hasMoonAtmo) {
          rig.atmoLimbMesh.scale.setScalar(1.058);
          const mlU = rig.atmoLimbMat.uniforms;
          mlU.uCamLocalPos.value.set(mCamX, mCamY, mCamZ);
          mlU.uSunDir.value.copy(_sunDir);
          mlU.uSunColor.value.set(effectiveSunHex);
          mlU.uSunDir2.value.copy(_vec3C);
          if (partnerStar) mlU.uSunColor2.value.set(partnerStar.colorHex);
          mlU.uSunWeight2.value = sunWeight2;
          mlU.uScatterColor.value.setRGB(
            mAtmo.skyScatterRgb[0],
            mAtmo.skyScatterRgb[1],
            mAtmo.skyScatterRgb[2]
          );
          mlU.uHorizonColor.value.setRGB(
            mAtmo.skyHorizonRgb[0],
            mAtmo.skyHorizonRgb[1],
            mAtmo.skyHorizonRgb[2]
          );
          mlU.uTotalPressure.value = mAtmo.totalPressureBar;
          mlU.uHazeDensity.value = mAtmo.hazeDensity;
          mlU.uEclipseDim.value = 1.0 - lunarTotality * 0.85;
        }
      }
    }

    // Apply solar eclipse dimming & blood-moon lunar eclipse shadow cone to hero body, clouds, sky dome, and sunlight
    const solarEclipseDim = inSurface ? 1.0 - maxSolarEclipse * 0.94 : 1.0;
    const effectiveSkyEclipse = Math.min(solarEclipseDim, 1.0 - selfLunarTotality * 0.86);
    tUni.uEclipseDim.value = solarEclipseDim;
    tUni.uLunarEclipse.value = selfLunarEclipse;
    cUni.uEclipseDim.value = solarEclipseDim;
    cUni.uLunarEclipse.value = selfLunarEclipse;
    if (trackedMoon) {
      tUni.uLunarShadowActive.value = 1.0;
      tUni.uLunarMoonCenterRp.value.set(activeMoonLocalX, activeMoonLocalY, activeMoonLocalZ);
      tUni.uLunarMoonRadiusRp.value = trackedMoon.radius;
      tUni.uLunarTotality.value = selfLunarTotality;
      cUni.uLunarShadowActive.value = 1.0;
      cUni.uLunarMoonCenterRp.value.set(activeMoonLocalX, activeMoonLocalY, activeMoonLocalZ);
      cUni.uLunarMoonRadiusRp.value = trackedMoon.radius;
      cUni.uLunarTotality.value = selfLunarTotality;
    } else {
      tUni.uLunarShadowActive.value = 0.0;
      tUni.uLunarTotality.value = 0.0;
      cUni.uLunarShadowActive.value = 0.0;
      cUni.uLunarTotality.value = 0.0;
    }
    lUni.uEclipseDim.value = effectiveSkyEclipse;
    sUni.uEclipseDim.value = effectiveSkyEclipse;
    this.heroSunLight.intensity =
      2.2 * (0.06 + 0.94 * effectiveSkyEclipse) * (inSurface ? 0.10 + 0.90 * hpTrans : 1.0);
    // Keep inner additive glare suppressed during solar totality so the black moon disk stays razor-sharp!
    const innerSpriteTotalityCut = inSurface ? 0.14 + 0.86 * Math.pow(solarEclipseDim, 1.35) : 1.0;
    this.heroHostStarCoronaMat.opacity =
      (star.stage === 'black_hole' ? (inSurface ? 0.88 : 0.72) : inSurface ? 1.0 : 0.94) *
      innerSpriteTotalityCut *
      (0.45 + 0.55 * (1.0 - selfLunarEclipse * 0.86)) *
      (inSurface ? 0.18 + 0.82 * hpTrans : 1.0);

    // Also lower photosphere intensity slightly during eclipse so totality reads as a true dark disk + pearly ring
    this.heroHostStarMat.uniforms.uIntensity.value =
      (star.stage === 'supernova'
        ? inSurface ? 3.8 : 2.6
        : inSurface ? 3.2 : 1.85) *
      (inSurface ? (0.28 + 0.72 * hpTrans) * (0.22 + 0.78 * solarEclipseDim) : 1.0);

    // Drive organic GLSL solar corona billboard (respects horizon, eclipses, and 10-30+ bar extinction)
    if (inSurface && star.stage !== 'black_hole') {
      _vec3A.set(localCamX, localCamY, localCamZ).normalize();
      const sunHorizonElev = _sunDir.dot(_vec3A);
      const horizonFade = THREE.MathUtils.smoothstep(sunHorizonElev, -0.05, 0.07);
      // During deep totality, preserve a sleek diamond-ring / pearly outer corona halo while avoiding whiteout
      const coronaEclipseCurve =
        maxSolarEclipse > 0.65
          ? THREE.MathUtils.lerp(0.32, 0.56, (maxSolarEclipse - 0.65) / 0.35)
          : 0.32 + 0.68 * Math.pow(Math.max(0.0, effectiveSkyEclipse), 1.15);
      const coronaAlpha = horizonFade * coronaEclipseCurve;
      this.heroSolarCoronaMesh.visible = coronaAlpha > 0.008;
      this.heroSolarCoronaMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(coronaAlpha, 0, 1);
    } else {
      this.heroSolarCoronaMesh.visible = false;
    }

    // Update instanced 3D shard chunks & orbital dust stream (multi-stage breakup -> arc -> full ring diffusion)
    {
      let chunkIdx = 0;
      const maxChunks = 80;
      const dummy = this.chunkDummy;
      const col = this.chunkColor;
      const molten = this.chunkMolten;

      const pushChunk = (
        px: number,
        py: number,
        pz: number,
        sx: number,
        sy: number,
        sz: number,
        rx: number,
        ry: number,
        rz: number,
        baseColor: THREE.Color,
        heat: number
      ) => {
        if (chunkIdx >= maxChunks) return;
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rx, ry, rz);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        this.heroChunksMesh.setMatrixAt(chunkIdx, dummy.matrix);
        col.copy(baseColor).lerp(molten, Math.max(0, Math.min(1, heat)));
        this.heroChunksMesh.setColorAt(chunkIdx, col);
        chunkIdx += 1;
      };

      let dustStreamSource: {
        rd: number;
        spread: number;
        axis: number;
        angle: number;
        inc: number;
        isSelf: boolean;
        colorHex: string;
        opacity: number;
      } | null = null;

      if (!inSurface) {
        // A. Active moons peeling shards off their Lagrange tips (rd > 0.30)
        if (!trackedMoon) {
          for (let mIdx = 0; mIdx < moons.length; mIdx += 1) {
            const m = moons[mIdx];
            const mRd = THREE.MathUtils.clamp(m.rocheDisruption ?? 0, 0, 1);
            if (mRd > 0.02 && (!dustStreamSource || mRd > dustStreamSource.rd)) {
              dustStreamSource = {
                rd: mRd,
                spread: mRd * 0.28,
                axis: m.semiMajorAxis,
                angle: m.angle,
                inc: m.inclination,
                isSelf: false,
                colorHex: resolveMoonBaseColorHex(m),
                opacity: Math.min(0.85, 0.2 + mRd * 0.65),
              };
            }
            if (mRd > 0.28) {
              const peel = THREE.MathUtils.smoothstep(mRd, 0.28, 0.95);
              const nShards = Math.max(2, Math.floor(peel * 12));
              const mCol = new THREE.Color(resolveMoonBaseColorHex(m));
              const sinInc = Math.sin(m.inclination);
              for (let k = 0; k < nShards; k += 1) {
                const side = k % 2 === 0 ? 1 : -1;
                const h1 = (((k + 17) * 2654435761) >>> 0) / 4294967296;
                const h2 = (((k + 73) * 1597334677) >>> 0) / 4294967296;
                const shearLag = side * (0.04 + peel * 0.34) * (0.35 + h1 * 0.95);
                const a = m.angle + shearLag;
                const rOff = -side * (0.06 + peel * 0.14) * (0.3 + h2 * 0.7);
                const r = Math.max(1.1, m.semiMajorAxis + rOff);
                const sBase = Math.max(0.03, m.radius * (0.14 + (1 - h1) * 0.26) * (0.4 + peel * 0.65));
                pushChunk(
                  Math.cos(a) * r,
                  Math.sin(a) * r * sinInc + (h2 - 0.5) * 0.08 * peel,
                  Math.sin(a) * r,
                  sBase * 1.35,
                  sBase * 0.72,
                  sBase * 0.85,
                  elapsedSec * (0.4 + h1) + k,
                  elapsedSec * (0.3 + h2) + k * 0.7,
                  k * 0.5,
                  mCol,
                  0.25 + (1 - peel) * 0.45
                );
              }
            }
          }
        }

        // B. Persistent moon-fragment debris streams spreading into full 360° planetary rings
        const pStreams = !trackedMoon ? hostPlanet.debrisStreams ?? [] : [];
        for (let stIdx = 0; stIdx < pStreams.length; stIdx += 1) {
          const st = pStreams[stIdx];
          const baseC = new THREE.Color(st.colorHex);
          const sinInc = Math.sin(st.inclination);
          const arcSpan = 0.4 + st.spreadProgress * (Math.PI * 2 - 0.4);
          // Chunks gradually shrink as collisions grind them into ring dust
          const chunkKeep = Math.max(0.18, 1.0 - st.ringDiffusion * 0.78);
          for (let k = 0; k < st.chunkCount; k += 1) {
            const h1 = (((k + st.seed * 7) * 2654435761) >>> 0) / 4294967296;
            const h2 = (((k + st.seed * 13 + 31) * 1597334677) >>> 0) / 4294967296;
            const h3 = (((k + st.seed * 19 + 97) * 2246822519) >>> 0) / 4294967296;
            // Differential Keplerian shear: inner chunks pull ahead, outer lag behind
            const rSpread = (h2 - 0.5) * (0.14 + st.spreadProgress * 0.65);
            const r = Math.max(1.12, st.semiMajorAxis + rSpread);
            const shearOffset = (h1 - 0.5) * arcSpan + (-rSpread) * elapsedSec * 0.14;
            const a = st.baseAngle + shearOffset;
            const ySpread = (h3 - 0.5) * (0.09 * (1.0 - st.ringDiffusion * 0.65));
            const sBase = (0.032 + (1 - h1) * 0.055) * st.radiusScale * chunkKeep;
            pushChunk(
              Math.cos(a) * r,
              Math.sin(a) * r * sinInc + ySpread,
              Math.sin(a) * r,
              sBase * (1.1 + h2 * 0.6),
              sBase * (0.55 + h3 * 0.4),
              sBase * (0.7 + h1 * 0.4),
              elapsedSec * (0.25 + h1 * 0.6) + k,
              elapsedSec * (0.2 + h2 * 0.5),
              h3 * 6.28,
              baseC,
              Math.max(0, (1 - st.ringDiffusion) * 0.35 * (1 - Math.abs(h1 - 0.5) * 1.8))
            );
          }
          if (!dustStreamSource || st.spreadProgress > dustStreamSource.spread) {
            dustStreamSource = {
              rd: Math.max(0.35, st.spreadProgress),
              spread: st.spreadProgress,
              axis: st.semiMajorAxis,
              angle: st.baseAngle,
              inc: st.inclination,
              isSelf: false,
              colorHex: st.colorHex,
              opacity: Math.min(0.92, 0.32 + st.ringDiffusion * 0.55),
            };
          }
        }

        // C. Active hero planet/moon itself peeling chunks when inside Roche limit
        if (activeRocheRd > 0.28) {
          const peel = THREE.MathUtils.smoothstep(activeRocheRd, 0.28, 1.0);
          const nShards = Math.max(3, Math.floor(peel * 14));
          const selfCol = new THREE.Color(effectiveBaseColor);
          const axisDir = this.chunkHostDir;
          for (let k = 0; k < nShards; k += 1) {
            const side = k % 2 === 0 ? 1 : -1;
            const h1 = (((k + 41) * 2654435761) >>> 0) / 4294967296;
            const h2 = (((k + 89) * 1597334677) >>> 0) / 4294967296;
            const dist = side * (1.28 + peel * (0.45 + h1 * 1.6));
            const px = axisDir.x * dist + (h2 - 0.5) * 0.42 * peel;
            const py = axisDir.y * dist + (h1 - 0.5) * 0.32 * peel;
            const pz = axisDir.z * dist + (h2 - 0.5) * 0.42 * peel;
            const sBase = 0.045 + (1 - h2) * 0.085 * peel;
            pushChunk(
              px,
              py,
              pz,
              sBase * 1.4,
              sBase * 0.72,
              sBase * 0.85,
              elapsedSec * 0.6 + k,
              elapsedSec * 0.45,
              h1 * 6.28,
              selfCol,
              0.35 + (1 - peel) * 0.4
            );
          }
          if (!dustStreamSource) {
            dustStreamSource = {
              rd: activeRocheRd,
              spread: activeRocheRd * 0.35,
              axis: 1.55 + activeRocheRd * 0.55,
              angle: elapsedSec * 0.3,
              inc: 0.06,
              isSelf: true,
              colorHex: effectiveBaseColor,
              opacity: Math.min(0.82, 0.22 + activeRocheRd * 0.55),
            };
          }
        }
      }

      if (chunkIdx > 0) {
        this.heroChunksMesh.count = chunkIdx;
        this.heroChunksMesh.visible = true;
        this.heroChunksMesh.instanceMatrix.needsUpdate = true;
        if (this.heroChunksMesh.instanceColor) {
          this.heroChunksMesh.instanceColor.needsUpdate = true;
        }
      } else {
        this.heroChunksMesh.count = 0;
        this.heroChunksMesh.visible = false;
      }

      if (dustStreamSource && !inSurface) {
        this.heroDebrisPoints.visible = true;
        const posArr = this.heroDebrisPos;
        const colArr = this.heroDebrisCol;
        const count = posArr.length / 3;
        const baseC = new THREE.Color(dustStreamSource.colorHex);
        const moltenC = new THREE.Color(0xff7a2f);
        const sp = THREE.MathUtils.clamp(dustStreamSource.spread, 0, 1);
        const arcSpan = 0.38 + sp * (Math.PI * 2 - 0.38);
        const sinInc = Math.sin(dustStreamSource.inc);
        const rCenter = dustStreamSource.axis;

        for (let i = 0; i < count; i += 1) {
          const h1 = ((i * 2654435761) >>> 0) / 4294967296;
          const h2 = (((i + 7919) * 1597334677) >>> 0) / 4294967296;
          const h3 = (((i + 104729) * 2246822519) >>> 0) / 4294967296;
          const offset = (h1 - 0.5) * arcSpan + Math.sin(elapsedSec * 0.35 + h2 * 6.28) * 0.02;
          const a = dustStreamSource.angle + offset;
          const rSpread = (h2 - 0.5) * (0.12 + sp * 0.62);
          const r = Math.max(1.12, rCenter + rSpread);
          const ySpread = (h3 - 0.5) * (0.04 + (1.0 - sp) * 0.07);
          posArr[i * 3] = Math.cos(a) * r;
          posArr[i * 3 + 1] = Math.sin(a) * r * sinInc + ySpread;
          posArr[i * 3 + 2] = Math.sin(a) * r;

          const heat = Math.max(0, 1.0 - Math.abs(h1 - 0.5) * 3.0) * (1.0 - sp * 0.72) * 0.65;
          colArr[i * 3] = THREE.MathUtils.lerp(baseC.r, moltenC.r, heat);
          colArr[i * 3 + 1] = THREE.MathUtils.lerp(baseC.g, moltenC.g, heat);
          colArr[i * 3 + 2] = THREE.MathUtils.lerp(baseC.b, moltenC.b, heat);
        }
        (this.heroDebrisGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (this.heroDebrisGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
        this.heroDebrisMat.opacity = dustStreamSource.opacity;
        this.heroDebrisMat.size = dustStreamSource.isSelf ? 0.068 : 0.078 + sp * 0.04;
      } else {
        this.heroDebrisPoints.visible = false;
      }
    }

    // Update Magnetosphere & Composition-Driven Polar Aurora (STRICTLY planet_orbit of a planet ONLY)
    const showOrbitMag =
      !inSurface && !trackedMoon && this.engine.planetViewMode === 'planet_orbit';
    if (!showOrbitMag) {
      this.heroMagRoot.visible = false;
      this.heroAuroraGroup.visible = false;
      this.heroFieldLines.visible = false;
      this.heroMagnetotailLines.visible = false;
      return;
    }

    const mag = solvePlanetMagnetosphere(planet, star, atmo);
    this.heroMagRoot.visible = mag.hasField;
    if (!mag.hasField) {
      this.heroAuroraGroup.visible = false;
      this.heroFieldLines.visible = false;
      this.heroMagnetotailLines.visible = false;
      return;
    }

    // Compute dipole axis in hero space (tilted from rotational axis by magneticTiltDeg and rotating with spin)
    const tiltRad = THREE.MathUtils.degToRad(mag.tiltDeg);
    const spinMag = spin * 0.96 + 0.35;
    this.magDipoleVec
      .set(Math.sin(tiltRad) * Math.cos(spinMag), Math.cos(tiltRad), Math.sin(tiltRad) * Math.sin(spinMag))
      .applyAxisAngle(_vec3A.set(0, 0, 1), -axialTiltRad)
      .normalize();

    const upY = _basisN.set(0, 1, 0);
    this.magQuatScratch.setFromUnitVectors(upY, this.magDipoleVec);
    this.heroAuroraGroup.quaternion.copy(this.magQuatScratch);

    // Polar Aurora Ovals
    const auroraVis =
      this.engine.showAurora && mag.hasAtmosphere && mag.auroraIntensity > 0.01;
    this.heroAuroraGroup.visible = auroraVis;
    if (auroraVis) {
      if (Math.abs(mag.ovalLatDeg - this.magLastAuroraLat) > 0.55) {
        this.heroAuroraNorthGeo.dispose();
        this.heroAuroraSouthGeo.dispose();
        this.heroAuroraNorthGeo = this.createAuroraOvalGeometry(mag.ovalLatDeg, false);
        this.heroAuroraSouthGeo = this.createAuroraOvalGeometry(mag.ovalLatDeg, true);
        this.heroAuroraNorthMesh.geometry = this.heroAuroraNorthGeo;
        this.heroAuroraSouthMesh.geometry = this.heroAuroraSouthGeo;
        this.magLastAuroraLat = mag.ovalLatDeg;
      }

      const nU = this.heroAuroraNorthMat.uniforms;
      const sU = this.heroAuroraSouthMat.uniforms;
      nU.uTime.value = elapsedSec;
      sU.uTime.value = elapsedSec;
      nU.uIntensity.value = mag.auroraIntensity;
      sU.uIntensity.value = mag.auroraIntensity;
      nU.uWindIndex.value = mag.windPressureIndex;
      sU.uWindIndex.value = mag.windPressureIndex;
      nU.uSunDir.value.copy(_sunDir);
      sU.uSunDir.value.copy(_sunDir);
      nU.uPrimaryColor.value.setRGB(mag.primaryRgb[0], mag.primaryRgb[1], mag.primaryRgb[2]);
      sU.uPrimaryColor.value.setRGB(mag.primaryRgb[0], mag.primaryRgb[1], mag.primaryRgb[2]);
      nU.uSecondaryColor.value.setRGB(mag.secondaryRgb[0], mag.secondaryRgb[1], mag.secondaryRgb[2]);
      sU.uSecondaryColor.value.setRGB(mag.secondaryRgb[0], mag.secondaryRgb[1], mag.secondaryRgb[2]);
    }

    // Rebuild closed dipole field lines & magnetotail/bow-shock buffers only when parameters shift
    const showLines = this.engine.showMagneticFieldLines;
    const showTail = this.engine.showMagnetotail;
    this.heroFieldLines.visible = showLines;
    this.heroMagnetotailLines.visible = showTail;

    if (showLines || showTail) {
      const sunMoved =
        Math.abs(_sunDir.x - this.magLastSunX) +
        Math.abs(_sunDir.y - this.magLastSunY) +
        Math.abs(_sunDir.z - this.magLastSunZ);
      const dipoleMoved =
        Math.abs(this.magDipoleVec.x - this.magLastDipoleX) +
        Math.abs(this.magDipoleVec.y - this.magLastDipoleY) +
        Math.abs(this.magDipoleVec.z - this.magLastDipoleZ);
      const sizeMoved =
        Math.abs(mag.visualStandoffRp - this.magLastStandoff) +
        Math.abs(mag.visualTailLengthRp - this.magLastTail);

      if (sunMoved > 0.015 || dipoleMoved > 0.015 || sizeMoved > 0.03) {
        this.rebuildMagnetosphereBuffers(
          this.magDipoleVec,
          _sunDir,
          mag.visualStandoffRp,
          mag.visualTailLengthRp,
          mag.primaryRgb
        );
        this.magLastSunX = _sunDir.x;
        this.magLastSunY = _sunDir.y;
        this.magLastSunZ = _sunDir.z;
        this.magLastDipoleX = this.magDipoleVec.x;
        this.magLastDipoleY = this.magDipoleVec.y;
        this.magLastDipoleZ = this.magDipoleVec.z;
        this.magLastStandoff = mag.visualStandoffRp;
        this.magLastTail = mag.visualTailLengthRp;
      }

      const flowSpeed = 0.28 + 0.22 * Math.min(3, Math.log1p(mag.windPressureIndex));
      this.heroFieldLinesMat.uniforms.uTime.value = elapsedSec;
      this.heroFieldLinesMat.uniforms.uFlowSpeed.value = flowSpeed * 0.72;
      this.heroMagnetotailMat.uniforms.uTime.value = elapsedSec;
      this.heroMagnetotailMat.uniforms.uFlowSpeed.value = flowSpeed * 1.25;
    }
  }

  private createAuroraOvalGeometry(ovalLatDeg: number, isSouth: boolean): THREE.BufferGeometry {
    const lonSegs = 96;
    const heightSegs = 10;
    const vertCount = (lonSegs + 1) * (heightSegs + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    const latBaseRad = THREE.MathUtils.degToRad(Math.max(46, Math.min(80, ovalLatDeg)));
    const signY = isSouth ? -1 : 1;
    const rBase = 1.028;
    const rTop = 1.132;

    let vi = 0;
    for (let j = 0; j <= heightSegs; j += 1) {
      const h = j / heightSegs; // 0 = bright lower edge, 1 = upper diffuse fade
      const r = rBase + (rTop - rBase) * Math.pow(h, 0.9);
      // Slight gentle poleward/equatorward ribbon curve
      const lat = latBaseRad - h * 0.045;
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat);

      for (let i = 0; i <= lonSegs; i += 1) {
        const u = i / lonSegs;
        const theta = u * Math.PI * 2;
        const wobble = Math.sin(theta * 3 + (isSouth ? 1.9 : 0.4)) * 0.015;
        const cosL = Math.max(0.08, cosLat + wobble);
        const sinL = Math.sqrt(Math.max(0.0, 1 - cosL * cosL));

        positions[vi * 3] = Math.cos(theta) * cosL * r;
        positions[vi * 3 + 1] = signY * sinL * r;
        positions[vi * 3 + 2] = Math.sin(theta) * cosL * r;

        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = h;
        vi += 1;
      }
    }

    const rowStride = lonSegs + 1;
    for (let j = 0; j < heightSegs; j += 1) {
      for (let i = 0; i < lonSegs; i += 1) {
        const a = j * rowStride + i;
        const b = a + 1;
        const c = (j + 1) * rowStride + i;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private rebuildMagnetosphereBuffers(
    dipoleAxis: THREE.Vector3,
    sunDir: THREE.Vector3,
    visualStandoffRp: number,
    visualTailLengthRp: number,
    auroraPrimaryRgb: [number, number, number]
  ): void {
    // Orthogonal basis around magnetic dipole axis
    if (Math.abs(dipoleAxis.x) < 0.85) {
      _basisU.set(1, 0, 0).cross(dipoleAxis).normalize();
    } else {
      _basisU.set(0, 0, 1).cross(dipoleAxis).normalize();
    }
    _basisV.crossVectors(dipoleAxis, _basisU).normalize();

    const sunX = sunDir.x;
    const sunY = sunDir.y;
    const sunZ = sunDir.z;

    // 1. Closed Dipole Shells with Dayside Solar-Wind Compression
    let fCursor = 0;
    const fMax = this.magFieldFlowBuf.length - 2;
    const shells = [1.85, Math.max(2.3, visualStandoffRp * 0.78), Math.max(2.8, visualStandoffRp * 1.05)];
    const azCount = 12;
    const segs = 28;

    const pushFieldSeg = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      r: number,
      g: number,
      b: number,
      flow0: number,
      flow1: number,
      a0: number,
      a1: number
    ) => {
      if (fCursor >= fMax) return;
      const i0 = fCursor * 3;
      this.magFieldPosBuf[i0] = x0;
      this.magFieldPosBuf[i0 + 1] = y0;
      this.magFieldPosBuf[i0 + 2] = z0;
      this.magFieldColBuf[i0] = r;
      this.magFieldColBuf[i0 + 1] = g;
      this.magFieldColBuf[i0 + 2] = b;
      this.magFieldFlowBuf[fCursor] = flow0;
      this.magFieldAlphaBuf[fCursor] = a0;

      const i1 = (fCursor + 1) * 3;
      this.magFieldPosBuf[i1] = x1;
      this.magFieldPosBuf[i1 + 1] = y1;
      this.magFieldPosBuf[i1 + 2] = z1;
      this.magFieldColBuf[i1] = r;
      this.magFieldColBuf[i1 + 1] = g;
      this.magFieldColBuf[i1 + 2] = b;
      this.magFieldFlowBuf[fCursor + 1] = flow1;
      this.magFieldAlphaBuf[fCursor + 1] = a1;
      fCursor += 2;
    };

    const compressPoint = (px: number, py: number, pz: number, shellIdx: number): [number, number, number] => {
      const dist = Math.hypot(px, py, pz);
      if (dist <= 1.02) return [px, py, pz];
      const dotSun = (px * sunX + py * sunY + pz * sunZ) / dist;
      const extRatio = THREE.MathUtils.clamp((dist - 1.0) / Math.max(0.5, visualStandoffRp), 0, 1.8);
      if (dotSun > 0) {
        // Compress dayside toward magnetopause standoff distance
        const squeeze = 1.0 - Math.min(0.48, dotSun * dotSun * extRatio * (0.28 + shellIdx * 0.12));
        return [px * squeeze, py * squeeze, pz * squeeze];
      }
      // Gently stretch nightside lobe backward along anti-solar direction
      const stretch = -dotSun * extRatio * (0.34 + shellIdx * 0.36) * (visualTailLengthRp / 6.5);
      return [
        px - sunX * stretch * 0.72,
        py - sunY * stretch * 0.72,
        pz - sunZ * stretch * 0.72,
      ];
    };

    for (let sIdx = 0; sIdx < shells.length; sIdx += 1) {
      const L = shells[sIdx];
      const latMax = Math.acos(Math.sqrt(Math.min(0.99, 1.0 / L)));
      const shellAlphaBase = sIdx === 0 ? 0.54 : sIdx === 1 ? 0.42 : 0.28;
      // Blend sky-blue dipole lines gently with faint aurora primary tint near inner footprints
      const colR = THREE.MathUtils.lerp(0.22, auroraPrimaryRgb[0], 0.14);
      const colG = THREE.MathUtils.lerp(0.74, auroraPrimaryRgb[1], 0.14);
      const colB = THREE.MathUtils.lerp(0.98, auroraPrimaryRgb[2], 0.12);

      for (let aIdx = 0; aIdx < azCount; aIdx += 1) {
        const phi = (aIdx / azCount) * Math.PI * 2;
        const cPhi = Math.cos(phi);
        const sPhi = Math.sin(phi);
        let prevX = 0;
        let prevY = 0;
        let prevZ = 0;
        let prevT = 0;

        for (let k = 0; k <= segs; k += 1) {
          const t = k / segs;
          const lat = THREE.MathUtils.lerp(-latMax, latMax, t);
          const cosL = Math.cos(lat);
          const sinL = Math.sin(lat);
          const rDip = Math.max(1.01, L * cosL * cosL);
          const eq = rDip * cosL;
          const polar = rDip * sinL;
          const rx =
            dipoleAxis.x * polar + (_basisU.x * cPhi + _basisV.x * sPhi) * eq;
          const ry =
            dipoleAxis.y * polar + (_basisU.y * cPhi + _basisV.y * sPhi) * eq;
          const rz =
            dipoleAxis.z * polar + (_basisU.z * cPhi + _basisV.z * sPhi) * eq;
          const [cx, cy, cz] = compressPoint(rx, ry, rz, sIdx);

          if (k > 0) {
            const footFade = Math.sin(Math.min(Math.PI, Math.max(0, t * Math.PI)));
            const a0 = shellAlphaBase * (0.28 + 0.72 * Math.pow(footFade, 0.45));
            const a1 = a0;
            pushFieldSeg(prevX, prevY, prevZ, cx, cy, cz, colR, colG, colB, prevT, t, a0, a1);
          }
          prevX = cx;
          prevY = cy;
          prevZ = cz;
          prevT = t;
        }
      }
    }

    this.magFieldVertCount = fCursor;
    (this.heroFieldLinesGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.heroFieldLinesGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.heroFieldLinesGeo.attributes.aFlow as THREE.BufferAttribute).needsUpdate = true;
    (this.heroFieldLinesGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    this.heroFieldLinesGeo.setDrawRange(0, this.magFieldVertCount);

    // 2. Bow Shock Arcs & Anti-Solar Magnetotail Streamers
    // Anti-sunward axis = -sunDir
    const tailAx = -sunX;
    const tailAy = -sunY;
    const tailAz = -sunZ;
    if (Math.abs(tailAx) < 0.85) {
      _basisU.set(1, 0, 0).cross(_vec3A.set(tailAx, tailAy, tailAz)).normalize();
    } else {
      _basisU.set(0, 1, 0).cross(_vec3A.set(tailAx, tailAy, tailAz)).normalize();
    }
    _basisV.crossVectors(_vec3A, _basisU).normalize();

    let tCursor = 0;
    const tMax = this.magTailFlowBuf.length - 2;
    const pushTailSeg = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      r: number,
      g: number,
      b: number,
      flow0: number,
      flow1: number,
      a0: number,
      a1: number
    ) => {
      if (tCursor >= tMax) return;
      const i0 = tCursor * 3;
      this.magTailPosBuf[i0] = x0;
      this.magTailPosBuf[i0 + 1] = y0;
      this.magTailPosBuf[i0 + 2] = z0;
      this.magTailColBuf[i0] = r;
      this.magTailColBuf[i0 + 1] = g;
      this.magTailColBuf[i0 + 2] = b;
      this.magTailFlowBuf[tCursor] = flow0;
      this.magTailAlphaBuf[tCursor] = a0;

      const i1 = (tCursor + 1) * 3;
      this.magTailPosBuf[i1] = x1;
      this.magTailPosBuf[i1 + 1] = y1;
      this.magTailPosBuf[i1 + 2] = z1;
      this.magTailColBuf[i1] = r;
      this.magTailColBuf[i1 + 1] = g;
      this.magTailColBuf[i1 + 2] = b;
      this.magTailFlowBuf[tCursor + 1] = flow1;
      this.magTailAlphaBuf[tCursor + 1] = a1;
      tCursor += 2;
    };

    const bowStand = visualStandoffRp * 1.18;
    const tailLen = visualTailLengthRp;
    const ribCount = 12;
    const tailSegs = 26;

    // Swept magnetopause / bow-shock paraboloid ribs streaming anti-sunward
    for (let rIdx = 0; rIdx < ribCount; rIdx += 1) {
      const phi = (rIdx / ribCount) * Math.PI * 2;
      const radX = _basisU.x * Math.cos(phi) + _basisV.x * Math.sin(phi);
      const radY = _basisU.y * Math.cos(phi) + _basisV.y * Math.sin(phi);
      const radZ = _basisU.z * Math.cos(phi) + _basisV.z * Math.sin(phi);

      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;
      let prevT = 0;
      for (let k = 0; k <= tailSegs; k += 1) {
        const t = k / tailSegs;
        // Parabolic curve: starts at dayside nose (-bowStand along tailAxis) and sweeps past planet into tail
        const axial = -bowStand + t * (bowStand + tailLen);
        const flare = Math.sqrt(Math.max(0, t)) * bowStand * 1.65;
        const cx = tailAx * axial + radX * flare;
        const cy = tailAy * axial + radY * flare;
        const cz = tailAz * axial + radZ * flare;

        if (k > 0) {
          const fadeIn = Math.min(1, t / 0.14);
          const fadeOut = Math.pow(1 - t, 0.72);
          const alpha = 0.44 * fadeIn * fadeOut;
          // Shift smoothly from sky-cyan bow shock nose -> blue-indigo magnetotail
          const cr = THREE.MathUtils.lerp(0.26, 0.4, t);
          const cg = THREE.MathUtils.lerp(0.8, 0.42, t);
          const cb = THREE.MathUtils.lerp(1.0, 0.96, t);
          pushTailSeg(prevX, prevY, prevZ, cx, cy, cz, cr, cg, cb, prevT, t, alpha, alpha * 0.92);
        }
        prevX = cx;
        prevY = cy;
        prevZ = cz;
        prevT = t;
      }
    }

    // Bow-shock cross-sectional rings (front nose & mid-flank)
    const ringTs = [0.06, 0.18, 0.36];
    const ringSegs = 28;
    for (const rt of ringTs) {
      const axial = -bowStand + rt * (bowStand + tailLen);
      const flare = Math.sqrt(Math.max(0, rt)) * bowStand * 1.65;
      const ringAlpha = rt < 0.12 ? 0.34 : 0.22;
      const cr = THREE.MathUtils.lerp(0.32, 0.42, rt);
      const cg = THREE.MathUtils.lerp(0.84, 0.46, rt);
      const cb = 1.0;

      for (let k = 0; k < ringSegs; k += 1) {
        const a0 = (k / ringSegs) * Math.PI * 2;
        const a1 = ((k + 1) / ringSegs) * Math.PI * 2;
        const x0 = tailAx * axial + (_basisU.x * Math.cos(a0) + _basisV.x * Math.sin(a0)) * flare;
        const y0 = tailAy * axial + (_basisU.y * Math.cos(a0) + _basisV.y * Math.sin(a0)) * flare;
        const z0 = tailAz * axial + (_basisU.z * Math.cos(a0) + _basisV.z * Math.sin(a0)) * flare;
        const x1 = tailAx * axial + (_basisU.x * Math.cos(a1) + _basisV.x * Math.sin(a1)) * flare;
        const y1 = tailAy * axial + (_basisU.y * Math.cos(a1) + _basisV.y * Math.sin(a1)) * flare;
        const z1 = tailAz * axial + (_basisU.z * Math.cos(a1) + _basisV.z * Math.sin(a1)) * flare;
        pushTailSeg(x0, y0, z0, x1, y1, z1, cr, cg, cb, rt, rt, ringAlpha, ringAlpha);
      }
    }

    // Open polar cusp lines streaming backward from N & S magnetic poles
    const cuspCount = 6;
    for (const poleSign of [-1, 1]) {
      for (let cIdx = 0; cIdx < cuspCount; cIdx += 1) {
        const phi = (cIdx / cuspCount) * Math.PI * 2;
        const px0 =
          dipoleAxis.x * (poleSign * 0.96) +
          (_basisU.x * Math.cos(phi) + _basisV.x * Math.sin(phi)) * 0.28;
        const py0 =
          dipoleAxis.y * (poleSign * 0.96) +
          (_basisU.y * Math.cos(phi) + _basisV.y * Math.sin(phi)) * 0.28;
        const pz0 =
          dipoleAxis.z * (poleSign * 0.96) +
          (_basisU.z * Math.cos(phi) + _basisV.z * Math.sin(phi)) * 0.28;

        let prevX = px0;
        let prevY = py0;
        let prevZ = pz0;
        for (let k = 1; k <= 18; k += 1) {
          const t = k / 18;
          const driftTail = Math.pow(t, 1.35) * tailLen * 0.92;
          const liftPole = (1 - Math.pow(t, 0.72)) * poleSign * 1.45 * t;
          const cx =
            px0 +
            dipoleAxis.x * (liftPole + poleSign * t * 0.6) +
            tailAx * driftTail;
          const cy =
            py0 +
            dipoleAxis.y * (liftPole + poleSign * t * 0.6) +
            tailAy * driftTail;
          const cz =
            pz0 +
            dipoleAxis.z * (liftPole + poleSign * t * 0.6) +
            tailAz * driftTail;
          const alpha = 0.36 * (1 - t * 0.85);
          const cr = THREE.MathUtils.lerp(auroraPrimaryRgb[0], 0.44, t);
          const cg = THREE.MathUtils.lerp(auroraPrimaryRgb[1], 0.46, t);
          const cb = THREE.MathUtils.lerp(auroraPrimaryRgb[2], 0.98, t);
          pushTailSeg(prevX, prevY, prevZ, cx, cy, cz, cr, cg, cb, t - 1 / 18, t, alpha, alpha * 0.9);
          prevX = cx;
          prevY = cy;
          prevZ = cz;
        }
      }
    }

    this.magTailVertCount = tCursor;
    (this.heroMagnetotailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.heroMagnetotailGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.heroMagnetotailGeo.attributes.aFlow as THREE.BufferAttribute).needsUpdate = true;
    (this.heroMagnetotailGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    this.heroMagnetotailGeo.setDrawRange(0, this.magTailVertCount);
  }

  private syncCloseRangeStarDetails(camDist: number, elapsedSec: number): void {
    const detailRadius = Math.max(0.45, camDist * 1.45);
    const detailRadiusSq = detailRadius * detailRadius;
    const maxDetailCount = this.isMobileActive ? 32 : 72;
    const haloScale = this.graphicsConfig.bloomEnabled ? 1.0 : 0.45;
    const falseColorVal = this.graphicsConfig.falseColorWavelength ? 1.0 : 0.0;
    const inPlanetView = this.engine.planetViewMode !== 'none';
    const inSurface = this.engine.planetViewMode === 'planet_surface';
    const trackedCtx = inPlanetView ? this.getTrackedPlanet() : null;
    let planetHighlightPlaced = false;

    const activeIds = this.detailActiveIdsScratch;
    activeIds.clear();
    if (camDist < 16 || inPlanetView) {
      const candidates = this.detailCandidatesScratch;
      candidates.length = 0;
      const tx = this.controls.target.x;
      const ty = this.controls.target.y;
      const tz = this.controls.target.z;

      for (let i = 0; i < this.engine.stars.length; i += 1) {
        const s = this.engine.stars[i];
        const isTrackedHost = s.id === this.trackedPlanetStarId;
        const isTrackedPartner = Boolean(
          trackedCtx?.star.binaryPartnerId && s.id === trackedCtx.star.binaryPartnerId
        );
        // In planet_orbit / planet_surface mode, the crisp origin-centered heroScene star beacon renders the host star & partner
        if (inPlanetView && (isTrackedHost || isTrackedPartner)) continue;
        // In planet_surface mode, hide all other 3D star meshes
        if (inSurface) continue;

        const dx = s.x - tx;
        const dy = s.y - ty;
        const dz = s.z - tz;
        const dSq = dx * dx + dy * dy + dz * dz;
        const isInspected = s.id === this.engine.inspectedId;
        const maxOrbitAxis = s.planets.reduce((m, p) => Math.max(m, p.semiMajorAxis), 0);
        const inspectedMaxCam = Math.max(2.6, maxOrbitAxis * 5.0);
        const inRange =
          isTrackedHost ||
          isTrackedPartner ||
          (s.stage === 'supernova'
            ? camDist < 16
            : s.isGalaxyCore
            ? camDist < 14 && dSq < detailRadiusSq * 4.0
            : isInspected
            ? camDist < inspectedMaxCam
            : camDist < 2.4 && dSq < detailRadiusSq);

        if (inRange) {
          candidates.push({ s, dSq: isTrackedHost || isTrackedPartner ? 0 : dSq });
        }
      }

      if (candidates.length > maxDetailCount) {
        candidates.sort((a, b) => a.dSq - b.dSq);
        candidates.length = maxDetailCount;
      }

      for (const { s } of candidates) {
        activeIds.add(s.id);
        const isTrackedHost = s.id === this.trackedPlanetStarId;
        let bundle = this.detailBundles.get(s.id);
        const needsRebuild =
          bundle &&
          (this.engine.planetDirtyStarIds.has(s.id) ||
            (bundle.stage !== s.stage &&
              (s.stage === 'black_hole' || bundle.stage === 'black_hole')));

        if (needsRebuild && bundle) {
          this.disposeDetailBundle(bundle);
          this.detailBundles.delete(s.id);
          this.engine.planetDirtyStarIds.delete(s.id);
          bundle = undefined;
        }

        if (!bundle) {
          bundle = this.createDetailBundle(s);
          this.detailBundles.set(s.id, bundle);
          this.starDetailGroup.add(bundle.group);
          this.engine.planetDirtyStarIds.delete(s.id);
        }

        const detailAlpha = isTrackedHost
          ? 1.0
          : s.stage === 'supernova'
          ? 1.0 - THREE.MathUtils.smoothstep(camDist, 32, 65)
          : s.isGalaxyCore
          ? 1.0 - THREE.MathUtils.smoothstep(camDist, 14, 32)
          : s.id === this.engine.inspectedId
          ? 1.0 - THREE.MathUtils.smoothstep(camDist, 10, 24)
          : 1.0 - THREE.MathUtils.smoothstep(camDist, 5.5, 14);

        bundle.stage = s.stage;
        bundle.group.position.set(s.x, s.y, s.z);

        const hasHighEnergy = (this.wavelengthMask & (8 | 32)) !== 0;

        // Clamp visual star photosphere when ultra-close planets orbit inside 0.01–0.05 AU
        const minPlanetDist =
          s.planets.length > 0
            ? s.planets.reduce((mn, p) => Math.min(mn, p.semiMajorAxis), Infinity)
            : Infinity;
        const displayRadius =
          s.stage !== 'black_hole' && Number.isFinite(minPlanetDist)
            ? Math.min(s.radius, Math.max(0.000032, minPlanetDist * 0.44))
            : s.radius;

        if (s.stage === 'black_hole') {
          if (s.isGalaxyCore) {
            bundle.coreMesh.scale.setScalar(Math.max(0.008, displayRadius * 0.85));
            if (bundle.accretionMesh && bundle.accretionMaterial) {
              bundle.accretionMesh.scale.setScalar(Math.max(0.015, displayRadius * 2.1));
              bundle.accretionMaterial.uniforms.uTime.value = elapsedSec;
              bundle.accretionMaterial.uniforms.uOpacity.value = detailAlpha;
              bundle.accretionMaterial.uniforms.uWavelengthMask.value = this.wavelengthMask;
              bundle.accretionMaterial.uniforms.uFalseColorMode.value = falseColorVal;
            }
            if (bundle.lensingMesh && bundle.lensingMaterial) {
              bundle.lensingMesh.visible =
                this.isMobileActive && this.graphicsConfig.gravitationalLensing;
              bundle.lensingMesh.scale.setScalar(Math.max(0.02, displayRadius * 2.5));
              bundle.lensingMesh.quaternion.copy(this.camera.quaternion);
              bundle.lensingMaterial.uniforms.uOpacity.value = detailAlpha;
            }
            bundle.coronaSprite.scale.setScalar(displayRadius * 2.6 * haloScale);
            bundle.coronaMaterial.opacity = detailAlpha * (hasHighEnergy ? 0.72 : 0.3);
          } else {
            bundle.coreMesh.scale.setScalar(Math.max(0.0004, displayRadius));
            if (bundle.lensingMesh && bundle.lensingMaterial) {
              bundle.lensingMesh.visible =
                this.isMobileActive && this.graphicsConfig.gravitationalLensing;
              bundle.lensingMesh.scale.setScalar(Math.max(0.002, displayRadius * 2.2));
              bundle.lensingMesh.quaternion.copy(this.camera.quaternion);
              bundle.lensingMaterial.uniforms.uOpacity.value =
                detailAlpha * (hasHighEnergy ? 0.82 : 0.32);
            }
            bundle.coronaSprite.scale.setScalar(Math.max(0.002, displayRadius * 2.4 * haloScale));
            bundle.coronaMaterial.opacity = hasHighEnergy ? detailAlpha * 0.38 : 0.0;
          }
        } else {
          bundle.coreMesh.scale.setScalar(displayRadius);
          const mat = bundle.coreMaterial as THREE.ShaderMaterial;
          if (mat.uniforms) {
            mat.uniforms.uTime.value = elapsedSec;
            mat.uniforms.uOpacity.value = detailAlpha;
            mat.uniforms.uColor.value.set(s.colorHex);
            mat.uniforms.uIntensity.value = s.stage === 'supernova' ? 2.4 : 1.48;
            mat.uniforms.uTemp.value = s.temperature;
            mat.uniforms.uWavelengthMask.value = this.wavelengthMask;
            if (mat.uniforms.uIsGiant) {
              mat.uniforms.uIsGiant.value =
                s.stage === 'red_giant' || s.stage === 'supergiant' ? 1.0 : 0.0;
            }
            if (mat.uniforms.uIsWhiteDwarf) {
              mat.uniforms.uIsWhiteDwarf.value = s.stage === 'white_dwarf' ? 1.0 : 0.0;
            }
            if (mat.uniforms.uFalseColorMode) {
              mat.uniforms.uFalseColorMode.value = falseColorVal;
            }
          }
          const isBD = s.temperature > 10 && s.temperature < 2300;
          const hasIR = (this.wavelengthMask & 2) !== 0;
          const hasOnlyOptical = this.wavelengthMask === 1;
          const dimCool = isBD && hasOnlyOptical ? 0.16 : isBD && hasIR ? 1.15 : 1.0;
          bundle.coronaSprite.scale.setScalar(
            displayRadius *
              haloScale *
              (s.stage === 'supernova' ? 4.4 : isBD && hasOnlyOptical ? 1.35 : 2.55)
          );
          const useFalse = this.graphicsConfig.falseColorWavelength;
          bundle.coronaMaterial.color.set(
            isBD && hasIR && useFalse ? '#F59E0B' : hasIR && !useFalse ? '#E2E8F0' : s.colorHex
          );
          bundle.coronaMaterial.opacity =
            detailAlpha *
            dimCool *
            (s.stage === 'supernova'
              ? 0.92
              : (this.wavelengthMask & (8 | 32)) === this.wavelengthMask
              ? 0.12
              : 0.52);
        }

        if (s.stage === 'supernova') {
          if (!bundle.supernovaMesh) {
            const snMat = createSupernovaShellMaterial();
            const snMesh = new THREE.Mesh(this.supernovaGeometry, snMat);
            bundle.group.add(snMesh);
            bundle.supernovaMesh = snMesh;
            bundle.supernovaMaterial = snMat;
          }
          const progress = Math.min(1, s.supernovaTimer / 2.8);
          bundle.supernovaMesh.visible = true;
          bundle.supernovaMesh.scale.setScalar(displayRadius * 3.2 + progress * 0.22);
          bundle.supernovaMaterial!.uniforms.uProgress.value = progress;
          bundle.supernovaMaterial!.uniforms.uTime.value = elapsedSec;
        } else if (bundle.supernovaMesh) {
          bundle.supernovaMesh.visible = false;
        }

        const starDebrisInt = s.debrisRingIntensity ?? 0;
        if (starDebrisInt > 0.01 && !bundle.starDebrisRing) {
          const dRad = Math.max(displayRadius * 1.9, s.debrisRingRadius ?? displayRadius * 3.0);
          const dMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(s.debrisRingColor || '#e2a36e'),
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const dMesh = new THREE.Mesh(this.ringGeometry, dMat);
          dMesh.scale.setScalar(dRad);
          dMesh.rotation.x = Math.PI * 0.5;
          bundle.group.add(dMesh);
          bundle.starDebrisRing = dMesh;
          bundle.starDebrisRingMat = dMat;
        }
        if (bundle.starDebrisRing && bundle.starDebrisRingMat) {
          bundle.starDebrisRing.visible = starDebrisInt > 0.01;
          if (starDebrisInt > 0.01) {
            const dRad = Math.max(displayRadius * 1.9, s.debrisRingRadius ?? displayRadius * 3.0);
            bundle.starDebrisRing.scale.setScalar(dRad);
            bundle.starDebrisRing.rotation.z = elapsedSec * 0.035;
            bundle.starDebrisRingMat.color.set(s.debrisRingColor || '#e2a36e');
            bundle.starDebrisRingMat.opacity =
              Math.min(0.75, starDebrisInt * 0.72) * Math.max(0.25, detailAlpha);
          }
        }

        // Update instanced 3D planet-fragment debris chunks orbiting this star
        {
          const hasStarStreams = Boolean(s.debrisStreams && s.debrisStreams.length > 0);
          const hasDisruptingPlanet = s.planets.some((pl) => (pl.rocheDisruption ?? 0) > 0.28);
          if ((hasStarStreams || hasDisruptingPlanet) && !bundle.starChunksMesh) {
            const sMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
            const sMesh = new THREE.InstancedMesh(this.chunkGeo, sMat, 64);
            sMesh.count = 0;
            sMesh.frustumCulled = false;
            bundle.group.add(sMesh);
            bundle.starChunksMesh = sMesh;
            bundle.starChunksMat = sMat as unknown as THREE.MeshStandardMaterial;
          }
          if (bundle.starChunksMesh) {
            let cIdx = 0;
            const dummy = this.chunkDummy;
            const col = this.chunkColor;
            const molten = this.chunkMolten;

            for (let pIdx = 0; pIdx < s.planets.length; pIdx += 1) {
              const p = s.planets[pIdx];
              const pRd = THREE.MathUtils.clamp(p.rocheDisruption ?? 0, 0, 1);
              if (pRd <= 0.28) continue;
              const peel = THREE.MathUtils.smoothstep(pRd, 0.28, 1.0);
              const nShards = Math.max(2, Math.floor(peel * 12));
              const pCol = new THREE.Color(resolvePlanetBaseColorHex(p));
              const sinInc = Math.sin(p.inclination);
              for (let k = 0; k < nShards && cIdx < 64; k += 1) {
                const side = k % 2 === 0 ? 1 : -1;
                const h1 = (((k + 23) * 2654435761) >>> 0) / 4294967296;
                const h2 = (((k + 61) * 1597334677) >>> 0) / 4294967296;
                const a = p.angle + side * (0.06 + peel * 0.38) * (0.35 + h1);
                const r = Math.max(displayRadius * 1.15, p.semiMajorAxis - side * 0.00008 * peel * h2);
                const sz = Math.max(0.000018, p.radius * (0.28 + (1 - h1) * 0.42));
                dummy.position.set(Math.cos(a) * r, Math.sin(a) * r * sinInc, Math.sin(a) * r);
                dummy.rotation.set(elapsedSec + k, elapsedSec * 0.7, h2 * 6.28);
                dummy.scale.set(sz * 1.4, sz * 0.75, sz * 0.85);
                dummy.updateMatrix();
                bundle.starChunksMesh.setMatrixAt(cIdx, dummy.matrix);
                col.copy(pCol).lerp(molten, 0.35);
                bundle.starChunksMesh.setColorAt(cIdx, col);
                cIdx += 1;
              }
            }

            const sStreams = s.debrisStreams ?? [];
            for (let stIdx = 0; stIdx < sStreams.length; stIdx += 1) {
              const st = sStreams[stIdx];
              const bCol = new THREE.Color(st.colorHex);
              const sinInc = Math.sin(st.inclination);
              const arcSpan = 0.38 + st.spreadProgress * (Math.PI * 2 - 0.38);
              const keep = Math.max(0.2, 1.0 - st.ringDiffusion * 0.75);
              for (let k = 0; k < st.chunkCount && cIdx < 64; k += 1) {
                const h1 = (((k + st.seed * 7) * 2654435761) >>> 0) / 4294967296;
                const h2 = (((k + st.seed * 13 + 31) * 1597334677) >>> 0) / 4294967296;
                const rSpread = (h2 - 0.5) * st.semiMajorAxis * (0.08 + st.spreadProgress * 0.25);
                const r = Math.max(displayRadius * 1.15, st.semiMajorAxis + rSpread);
                const a = st.baseAngle + (h1 - 0.5) * arcSpan;
                const sz = Math.max(0.000018, 0.000065 * st.radiusScale * keep * (0.6 + h1 * 0.8));
                dummy.position.set(
                  Math.cos(a) * r,
                  Math.sin(a) * r * sinInc + (h2 - 0.5) * st.semiMajorAxis * 0.02,
                  Math.sin(a) * r
                );
                dummy.rotation.set(elapsedSec * 0.4 + k, elapsedSec * 0.3, h1 * 6.28);
                dummy.scale.set(sz * 1.3, sz * 0.7, sz * 0.85);
                dummy.updateMatrix();
                bundle.starChunksMesh.setMatrixAt(cIdx, dummy.matrix);
                col.copy(bCol).lerp(molten, Math.max(0, (1 - st.ringDiffusion) * 0.3));
                bundle.starChunksMesh.setColorAt(cIdx, col);
                cIdx += 1;
              }
            }

            bundle.starChunksMesh.count = cIdx;
            bundle.starChunksMesh.visible = cIdx > 0;
            if (cIdx > 0) {
              bundle.starChunksMesh.instanceMatrix.needsUpdate = true;
              if (bundle.starChunksMesh.instanceColor) {
                bundle.starChunksMesh.instanceColor.needsUpdate = true;
              }
            }
          }
        }

        const maxOrbitAxis = s.planets.reduce((m, p) => Math.max(m, p.semiMajorAxis), 0);
        const starPlanetVisMax = Math.max(PLANET_VISIBILITY_MAX_DIST, maxOrbitAxis * 2.6);
        const showPlanets = isTrackedHost || camDist < starPlanetVisMax;
        const planetFade = isTrackedHost
          ? 1.0
          : showPlanets
          ? Math.min(1, (starPlanetVisMax - camDist) / Math.max(0.12, starPlanetVisMax * 0.22))
          : 0;
        bundle.planetsGroup.visible = showPlanets;
        for (let pIdx = 0; pIdx < s.planets.length; pIdx += 1) {
          const p = s.planets[pIdx];
          const pMesh = bundle.planetMeshes[pIdx];
          if (!pMesh) continue;
          const px = Math.cos(p.angle) * p.semiMajorAxis;
          const py = Math.sin(p.angle) * p.semiMajorAxis * Math.sin(p.inclination);
          const pz = Math.sin(p.angle) * p.semiMajorAxis;
          const isTrackedPlanet = isTrackedHost && p.id === this.trackedPlanetId;
          const pRd = THREE.MathUtils.clamp(p.rocheDisruption ?? 0, 0, 1);
          const pStretch = Math.min(1, pRd / 0.55);
          const pCoreFade = THREE.MathUtils.smoothstep(pRd, 0.42, 1.0);
          const pBaseS = p.radius * (0.4 + 0.6 * planetFade) * (1.0 - pCoreFade * 0.72);
          pMesh.position.set(px, py, pz);
          pMesh.scale.set(
            pBaseS * (1.0 + pStretch * 1.25),
            pBaseS * (1.0 - pStretch * 0.36),
            pBaseS * (1.0 - pStretch * 0.36)
          );
          if (pRd > 0.01) {
            this.chunkHostDir.set(-px, -py, -pz).normalize();
            pMesh.quaternion.setFromUnitVectors(this.chunkAxisX, this.chunkHostDir);
          } else {
            pMesh.quaternion.identity();
            pMesh.rotation.y = p.axialSpinAngle ?? pMesh.rotation.y + 0.008;
          }
          pMesh.visible = showPlanets && !isTrackedPlanet;

          const isSelectedPlanet =
            s.id === this.engine.inspectedId && p.id === this.engine.selectedPlanetId;
          const loop = bundle.planetOrbitLoops[pIdx];
          if (loop) {
            const lMat = loop.material as THREE.LineBasicMaterial;
            lMat.color.setHex(isSelectedPlanet ? 0x38bdf8 : 0x94a3b8);
            lMat.opacity = inSurface
              ? isTrackedPlanet
                ? 0.0
                : 0.08
              : (isSelectedPlanet ? 0.68 : 0.16) * planetFade;
          }

          if (showPlanets && isSelectedPlanet && !(inSurface && isTrackedPlanet)) {
            planetHighlightPlaced = true;
            this.planetSelectionRing.visible = true;
            this.planetSelectionRing.position.set(s.x + px, s.y + py, s.z + pz);
            this.planetSelectionRing.quaternion.copy(this.camera.quaternion);
            this.planetSelectionRing.scale.setScalar(Math.max(0.0006, p.radius * 1.85));
          }

          const mList = p.moons ?? [];
          const mMeshes = bundle.planetMoonMeshes[pIdx] ?? [];
          const mLoops = bundle.planetMoonOrbitLoops[pIdx] ?? [];
          const pScale = p.radius * (0.4 + 0.6 * planetFade);
          for (let mIdx = 0; mIdx < mList.length; mIdx += 1) {
            const m = mList[mIdx];
            const mMesh = mMeshes[mIdx];
            const mLoop = mLoops[mIdx];
            if (mMesh) {
              computeMoonLocalPosRp(m, _moonPosScratch);
              mMesh.position.set(
                px + _moonPosScratch[0] * pScale,
                py + _moonPosScratch[1] * pScale,
                pz + _moonPosScratch[2] * pScale
              );
              mMesh.scale.setScalar(Math.max(1e-6, pScale * m.radius));
              mMesh.rotation.y = m.tidallyLocked
                ? Math.atan2(-_moonPosScratch[2], -_moonPosScratch[0])
                : m.axialSpinAngle ?? 0;
              mMesh.visible = showPlanets && !isTrackedPlanet;
            }
            if (mLoop) {
              mLoop.position.set(px, py, pz);
              mLoop.scale.setScalar(Math.max(1e-6, pScale));
              mLoop.visible = showPlanets && !isTrackedPlanet && !inSurface;
            }
          }
        }

        if (bundle.binaryOrbitLoop) {
          bundle.binaryOrbitLoop.visible = !inSurface;
        }
        if (s.trail.length >= 6) {
          const trailPos = bundle.trailLine.geometry.getAttribute('position') as THREE.BufferAttribute;
          const arr = trailPos.array as Float32Array;
          const pts = Math.min(26, Math.floor(s.trail.length / 3));
          for (let k = 0; k < pts; k += 1) {
            arr[k * 3] = s.trail[k * 3] - s.x;
            arr[k * 3 + 1] = s.trail[k * 3 + 1] - s.y;
            arr[k * 3 + 2] = s.trail[k * 3 + 2] - s.z;
          }
          trailPos.needsUpdate = true;
          bundle.trailLine.geometry.setDrawRange(0, pts);
          (bundle.trailLine.material as THREE.LineBasicMaterial).color.set(s.colorHex);
          (bundle.trailLine.material as THREE.LineBasicMaterial).opacity = detailAlpha * 0.3;
        }
      }
    }

    this.syncPlanetBeacons(camDist);
    this.syncHeroPlanet(elapsedSec);

    if (!planetHighlightPlaced) {
      this.planetSelectionRing.visible = false;
    }

    for (const [id, bundle] of this.detailBundles.entries()) {
      if (!activeIds.has(id)) {
        this.disposeDetailBundle(bundle);
        this.detailBundles.delete(id);
      }
    }
  }

  private syncPlanetBeacons(camDist: number): void {
    const posAttr = this.planetBeaconGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.planetBeaconGeo.getAttribute('color') as THREE.BufferAttribute;
    const sizeAttr = this.planetBeaconGeo.getAttribute('aSize') as THREE.BufferAttribute;
    const alphaAttr = this.planetBeaconGeo.getAttribute('aAlpha') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;
    const sizeArr = sizeAttr.array as Float32Array;
    const alphaArr = alphaAttr.array as Float32Array;

    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const cz = this.camera.position.z;
    const maxStarDist = Math.max(4.5, camDist * 2.5);
    const maxStarDistSq = maxStarDist * maxStarDist;
    const pColor = new THREE.Color();
    const sColor = new THREE.Color();

    let count = 0;
    for (let i = 0; i < this.engine.stars.length && count < MAX_PLANET_BEACONS; i += 1) {
      const s = this.engine.stars[i];
      if (s.planets.length === 0) continue;
      const isTrackedHost = s.id === this.trackedPlanetStarId;
      const isInspected = s.id === this.engine.inspectedId;
      const dx = s.x - cx;
      const dy = s.y - cy;
      const dz = s.z - cz;
      if (!isTrackedHost && !isInspected && dx * dx + dy * dy + dz * dz > maxStarDistSq) continue;

      sColor.set(s.colorHex);
      for (let pIdx = 0; pIdx < s.planets.length && count < MAX_PLANET_BEACONS; pIdx += 1) {
        const p = s.planets[pIdx];
        if (isTrackedHost && p.id === this.trackedPlanetId && this.engine.planetViewMode !== 'none') {
          continue;
        }
        const px = s.x + Math.cos(p.angle) * p.semiMajorAxis;
        const py = s.y + Math.sin(p.angle) * p.semiMajorAxis * Math.sin(p.inclination);
        const pz = s.z + Math.sin(p.angle) * p.semiMajorAxis;
        const pDist = Math.max(0.0001, Math.hypot(px - cx, py - cy, pz - cz));
        const angRad = p.radius / pDist;
        // Fade beacon smoothly out once 3D sphere spans enough screen pixels
        const beaconAlpha = 1.0 - THREE.MathUtils.smoothstep(angRad, 0.005, 0.018);
        if (beaconAlpha <= 0.02) continue;

        pColor.set(resolvePlanetBaseColorHex(p)).lerp(sColor, 0.28);
        const o = count * 3;
        posArr[o] = px;
        posArr[o + 1] = py;
        posArr[o + 2] = pz;
        colArr[o] = pColor.r;
        colArr[o + 1] = pColor.g;
        colArr[o + 2] = pColor.b;
        if (this.engine.planetViewMode === 'planet_surface') {
          const angBoost = THREE.MathUtils.clamp(Math.pow(angRad / 0.00018, 0.42), 0.52, 2.35);
          sizeArr[count] = THREE.MathUtils.clamp(2.25 * angBoost, 1.05, 6.2);
          alphaArr[count] = beaconAlpha * THREE.MathUtils.clamp(0.42 + 0.58 * angBoost, 0.34, 1.0);
        } else {
          sizeArr[count] = 1.5 + Math.log10(1 + p.radius / 0.00004) * 1.4;
          alphaArr[count] = beaconAlpha;
        }
        count += 1;
      }
    }

    if (count > 0) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }
    this.planetBeaconGeo.setDrawRange(0, count);
    this.planetBeaconPoints.visible = count > 0;
  }

  private createDetailBundle(s: StarEntity): StarDetailBundle {
    const group = new THREE.Group();
    let coreMesh: THREE.Mesh;
    let coreMaterial: THREE.ShaderMaterial | THREE.MeshBasicMaterial;
    let accretionMesh: THREE.Mesh | undefined;
    let accretionMaterial: THREE.ShaderMaterial | undefined;
    let lensingMesh: THREE.Mesh | undefined;
    let lensingMaterial: THREE.ShaderMaterial | undefined;

    if (s.stage === 'black_hole') {
      coreMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
      coreMesh = new THREE.Mesh(this.starGeometry, coreMaterial);

      if (s.isGalaxyCore) {
        accretionMaterial = createAccretionDiskMaterial();
        accretionMesh = new THREE.Mesh(this.accretionGeometry, accretionMaterial);
        accretionMesh.rotation.x = Math.PI * 0.42;
        accretionMesh.rotation.y = 0.25;
        group.add(accretionMesh);
      }

      lensingMaterial = createLensingRingMaterial();
      lensingMesh = new THREE.Mesh(this.lensingGeometry, lensingMaterial);
      if (!s.isGalaxyCore) {
        lensingMesh.scale.setScalar(0.13);
      }
      group.add(lensingMesh);
    } else {
      coreMaterial = createStarSurfaceMaterial(s.colorHex);
      coreMesh = new THREE.Mesh(this.starGeometry, coreMaterial);
    }
    group.add(coreMesh);

    const coronaMaterial = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: s.colorHex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coronaSprite = new THREE.Sprite(coronaMaterial);
    group.add(coronaSprite);

    const planetsGroup = new THREE.Group();
    const planetMeshes: THREE.Mesh[] = [];
    const planetIds: string[] = [];
    const planetOrbitLoops: THREE.LineLoop[] = [];
    const planetMoonMeshes: THREE.Mesh[][] = [];
    const planetMoonOrbitLoops: THREE.LineLoop[][] = [];

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    for (const p of s.planets) {
      const pType = p.planetType ?? 'rocky';
      const baseHex = resolvePlanetBaseColorHex(p);
      const albedo = getPlanetAlbedoTexture(pType, baseHex, maxAniso);
      const pMat = new THREE.MeshStandardMaterial({
        map: albedo,
        color: 0xffffff,
        roughness: pType === 'ocean' ? 0.28 : pType === 'ice_giant' ? 0.38 : 0.65,
        metalness: pType === 'rocky' ? 0.14 : 0.06,
      });
      const pMesh = new THREE.Mesh(this.planetGeometry, pMat);
      pMesh.scale.setScalar(p.radius);
      pMesh.userData = { starId: s.id, planetId: p.id };

      if (p.hasRing) {
        const rSpec = getPlanetRingSpec(p);
        const ringMat = new THREE.MeshStandardMaterial({
          map: getPlanetRingTexture(rSpec.id),
          color: 0xf8fafc,
          roughness: 0.58,
          metalness: 0.06,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: rSpec.opacity,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(this.ringGeometry, ringMat);
        ringMesh.scale.setScalar(rSpec.outerRadius);
        ringMesh.rotation.set(rSpec.tiltXRad, 0, rSpec.tiltZRad);
        pMesh.add(ringMesh);
      }
      planetsGroup.add(pMesh);
      planetMeshes.push(pMesh);
      planetIds.push(p.id);

      const orbitPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 48; k += 1) {
        const a = (k / 48) * Math.PI * 2;
        orbitPts.push(
          new THREE.Vector3(
            Math.cos(a) * p.semiMajorAxis,
            Math.sin(a) * p.semiMajorAxis * Math.sin(p.inclination),
            Math.sin(a) * p.semiMajorAxis
          )
        );
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.18,
      });
      const orbitLoop = new THREE.LineLoop(orbitGeo, orbitMat);
      planetsGroup.add(orbitLoop);
      planetOrbitLoops.push(orbitLoop);

      const mMeshes: THREE.Mesh[] = [];
      const mLoops: THREE.LineLoop[] = [];
      for (const m of p.moons ?? []) {
        const mType = m.moonType ?? 'rocky';
        const mHex = resolveMoonBaseColorHex(m);
        const mAlbedo = getPlanetAlbedoTexture(mType, mHex, maxAniso);
        const mMat = new THREE.MeshStandardMaterial({
          map: mAlbedo,
          color: 0xffffff,
          roughness: mType === 'ocean' ? 0.3 : mType === 'ice_giant' ? 0.36 : 0.72,
          metalness: mType === 'rocky' ? 0.1 : 0.05,
        });
        const mMesh = new THREE.Mesh(this.planetGeometry, mMat);
        mMesh.scale.setScalar(Math.max(1e-6, p.radius * m.radius));
        planetsGroup.add(mMesh);
        mMeshes.push(mMesh);

        const mPts: THREE.Vector3[] = [];
        const sinInc = Math.sin(m.inclination);
        for (let k = 0; k <= 32; k += 1) {
          const a = (k / 32) * Math.PI * 2;
          mPts.push(
            new THREE.Vector3(
              Math.cos(a) * m.semiMajorAxis,
              Math.sin(a) * m.semiMajorAxis * sinInc,
              Math.sin(a) * m.semiMajorAxis
            )
          );
        }
        const mOrbitGeo = new THREE.BufferGeometry().setFromPoints(mPts);
        const mOrbitMat = new THREE.LineBasicMaterial({
          color: 0x64748b,
          transparent: true,
          opacity: 0.22,
        });
        const mOrbitLoop = new THREE.LineLoop(mOrbitGeo, mOrbitMat);
        planetsGroup.add(mOrbitLoop);
        mLoops.push(mOrbitLoop);
      }
      planetMoonMeshes.push(mMeshes);
      planetMoonOrbitLoops.push(mLoops);
    }
    group.add(planetsGroup);

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3));
    const trailMat = new THREE.LineBasicMaterial({
      color: s.colorHex,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    group.add(trailLine);

    let binaryOrbitLoop: THREE.LineLoop | undefined;
    if (s.binaryPartnerId && s.binarySeparation && s.binarySeparation > 0) {
      const bPts: THREE.Vector3[] = [];
      const bRad = s.binarySeparation * 0.5;
      const bInc = s.binaryInclination ?? 0;
      for (let k = 0; k <= 48; k += 1) {
        const a = (k / 48) * Math.PI * 2;
        bPts.push(new THREE.Vector3(Math.cos(a) * bRad, Math.sin(a) * bRad * Math.sin(bInc), Math.sin(a) * bRad));
      }
      const bGeo = new THREE.BufferGeometry().setFromPoints(bPts);
      const bMat = new THREE.LineBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.24,
      });
      binaryOrbitLoop = new THREE.LineLoop(bGeo, bMat);
      group.add(binaryOrbitLoop);
    }

    let starDebrisRing: THREE.Mesh | undefined;
    let starDebrisRingMat: THREE.MeshBasicMaterial | undefined;
    if ((s.debrisRingIntensity ?? 0) > 0.01) {
      const dRad = Math.max(s.radius * 2.1, s.debrisRingRadius ?? s.radius * 3.0);
      starDebrisRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(s.debrisRingColor || '#e2a36e'),
        transparent: true,
        opacity: Math.min(0.75, (s.debrisRingIntensity ?? 0) * 0.72),
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      starDebrisRing = new THREE.Mesh(this.ringGeometry, starDebrisRingMat);
      starDebrisRing.scale.setScalar(dRad);
      starDebrisRing.rotation.x = Math.PI * 0.5;
      group.add(starDebrisRing);
    }

    return {
      group,
      coreMesh,
      coreMaterial,
      coronaSprite,
      coronaMaterial,
      trailLine,
      planetsGroup,
      planetMeshes,
      planetIds,
      planetOrbitLoops,
      planetMoonMeshes,
      planetMoonOrbitLoops,
      accretionMesh,
      accretionMaterial,
      lensingMesh,
      lensingMaterial,
      binaryOrbitLoop,
      starDebrisRing,
      starDebrisRingMat,
      stage: s.stage,
    };
  }

  private disposeDetailBundle(bundle: StarDetailBundle): void {
    this.starDetailGroup.remove(bundle.group);
    bundle.coreMaterial.dispose();
    bundle.coronaMaterial.dispose();
    bundle.trailLine.geometry.dispose();
    (bundle.trailLine.material as THREE.Material).dispose();
    bundle.accretionMaterial?.dispose();
    bundle.lensingMaterial?.dispose();
    bundle.supernovaMaterial?.dispose();
    if (bundle.binaryOrbitLoop) {
      bundle.binaryOrbitLoop.geometry.dispose();
      (bundle.binaryOrbitLoop.material as THREE.Material).dispose();
    }
    bundle.starDebrisRingMat?.dispose();
    if (bundle.starChunksMesh) {
      bundle.starChunksMat?.dispose();
    }
    bundle.planetsGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
        const m = obj as THREE.Mesh;
        if (m.geometry && m.geometry !== this.planetGeometry && m.geometry !== this.ringGeometry) {
          m.geometry.dispose();
        }
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else if (m.material) m.material.dispose();
      }
    });
  }

  private relocateSurfaceObserverForEclipse(
    starId: string,
    planetId: string,
    moonId: string,
    mode: 'solar' | 'lunar'
  ): void {
    const star = this.engine.stars.find((s) => s.id === starId);
    const planet = star?.planets.find((p) => p.id === planetId);
    if (!star || !planet) return;
    const moon = (planet.moons ?? []).find((m) => m.id === moonId) ?? null;

    this.computePlanetWorldPos(star, planet, _planetPos);
    _sunDir.set(star.x, star.y, star.z).sub(_planetPos).normalize();

    // Target world direction in the sky (sun for solar eclipse, moon for lunar eclipse)
    if (mode === 'solar' || !moon) {
      _vec3A.copy(_sunDir);
    } else {
      computeMoonLocalPosRp(moon, _moonPosScratch);
      _vec3A.set(_moonPosScratch[0], _moonPosScratch[1], _moonPosScratch[2]).normalize();
    }

    // Place observer directly on the exact shadow axis for solar eclipses (zero parallax miss!),
    // or ~42° elevation facing the moon on the night hemisphere for lunar eclipses.
    const worldObsNormal = _vec3B;
    if (mode === 'solar' && moon && !this.trackedMoonId) {
      computeMoonLocalPosRp(moon, _moonPosScratch);
      const obsOut: [number, number, number] = [0, 0, 0];
      computeSolarEclipseObserverRp(
        _sunDir.x,
        _sunDir.y,
        _sunDir.z,
        _moonPosScratch[0],
        _moonPosScratch[1],
        _moonPosScratch[2],
        obsOut,
        1.008
      );
      worldObsNormal.set(obsOut[0], obsOut[1], obsOut[2]).normalize();
    } else {
      _surfEast.set(-_vec3A.z, 0, _vec3A.x);
      if (_surfEast.lengthSq() < 1e-4) _surfEast.set(1, 0, 0);
      _surfEast.normalize();
      _surfNorth.crossVectors(_vec3A, _surfEast).normalize();
      worldObsNormal
        .copy(_vec3A)
        .multiplyScalar(0.67)
        .addScaledVector(_surfNorth, 0.74)
        .normalize();
    }

    const bodySpin = this.trackedMoonId && moon
      ? moon.tidallyLocked
        ? Math.atan2(-_vec3A.z, -_vec3A.x)
        : moon.axialSpinAngle ?? 0
      : planet.axialSpinAngle ?? 0;

    this.surfaceLocalNormal.copy(worldObsNormal).applyAxisAngle(_upAxis, -bodySpin).normalize();

    // Aim local horizon look angles straight at the eclipsing body
    _surfEast.crossVectors(_upAxis, worldObsNormal);
    if (_surfEast.lengthSq() < 1e-6) _surfEast.set(1, 0, 0);
    _surfEast.normalize();
    _surfNorth.crossVectors(worldObsNormal, _surfEast).normalize();

    const dotN = THREE.MathUtils.clamp(_vec3A.dot(worldObsNormal), -0.9998, 0.9998);
    const lookNorth = _vec3A.dot(_surfNorth);
    const lookEast = _vec3A.dot(_surfEast);
    this.surfaceElevationRad = THREE.MathUtils.clamp(
      Math.asin(dotN),
      THREE.MathUtils.degToRad(6),
      THREE.MathUtils.degToRad(89)
    );
    this.surfaceAzimuthRad = ((Math.atan2(lookEast, lookNorth) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    this.emitTelemetryNow();
  }

  public setSurfaceSafeInsets(topPx: number, bottomPx: number): void {
    this.surfaceSafeTopPx = Math.max(0, topPx);
    this.surfaceSafeBottomPx = Math.max(0, bottomPx);
  }

  public setShowSurfaceGround(show: boolean): void {
    this.engine.showSurfaceGround = show;
    this.emitTelemetryNow();
  }

  private ensureFisheyePipeline(): void {
    if (this.surfaceComposer && this.fisheyeAtlasRT && this.surfaceSceneRT) return;
    const useHalfFloat =
      !this.isSoftwareGl &&
      this.renderer.capabilities.isWebGL2 &&
      (this.renderer.extensions.has('EXT_color_buffer_float') ||
        this.renderer.extensions.has('EXT_color_buffer_half_float'));
    const rtType = useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(1, this.lastViewportW || this.container.clientWidth || 1280);
    const h = Math.max(1, this.lastViewportH || this.container.clientHeight || 720);
    const rtW = Math.max(1, Math.floor(w * dpr));
    const rtH = Math.max(1, Math.floor(h * dpr));
    const faceRes = this.isSoftwareGl
      ? 384
      : THREE.MathUtils.clamp(Math.ceil(Math.max(rtW, rtH) * 0.7), 640, 1024);
    this.fisheyeFaceRes = faceRes;

    this.fisheyeAtlasRT = new THREE.WebGLRenderTarget(faceRes * 3, faceRes * 2, {
      type: rtType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.surfaceSceneRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: rtType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });

    // Explicit camera-space orthonormal face bases matching sampleCameraAtlas() in spacecraftRig.ts
    // Camera local axes: +X = right, +Y = up, +Z = -forward
    const basisDefs: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
      // Face 0: Forward (-Z), col=0, row=0
      [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
      // Face 1: Back (+Z), col=1, row=0
      [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)],
      // Face 2: Right (+X), col=2, row=0
      [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)],
      // Face 3: Left (-X), col=0, row=1
      [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)],
      // Face 4: Up (+Y), col=1, row=1
      [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)],
      // Face 5: Down (-Y), col=2, row=1
      [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)],
    ];
    const basisMat = new THREE.Matrix4();
    this.fisheyeFaceQuats = basisDefs.map(([right, up, back]) => {
      basisMat.makeBasis(right, up, back);
      return new THREE.Quaternion().setFromRotationMatrix(basisMat);
    });

    this.fisheyeBgFaceCam = new THREE.PerspectiveCamera(90, 1, this.camera.near, this.camera.far);
    this.fisheyeHeroFaceCam = new THREE.PerspectiveCamera(90, 1, 0.002, 200);

    const composerRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: rtType,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.surfaceComposer = new EffectComposer(this.renderer, composerRT);
    this.fisheyeMat = createAllSkyFisheyeMaterial();
    this.fisheyeMat.uniforms.uAtlas.value = this.fisheyeAtlasRT.texture;
    this.fisheyeMat.uniforms.uDirectTex.value = this.surfaceSceneRT.texture;
    this.fisheyeMat.uniforms.uFaceRes.value = faceRes;

    this.surfaceReprojectPass = new ShaderPass(this.fisheyeMat);
    this.surfaceComposer.addPass(this.surfaceReprojectPass);

    // High threshold keeps snow/ice ground from blooming white while letting bright stars & sun glow gently
    this.surfaceBloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.16,
      0.28,
      0.96
    );
    this.surfaceComposer.addPass(this.surfaceBloomPass);

    // Apply circular dome mask AFTER bloom so outer dark corners stay crisp pure space dark
    this.surfaceFrameMat = createSurfaceFrameMaskMaterial();
    this.surfaceFramePass = new ShaderPass(this.surfaceFrameMat);
    this.surfaceComposer.addPass(this.surfaceFramePass);

    this.surfaceComposer.addPass(new OutputPass());
  }

  private renderSurfaceFisheye(): void {
    this.ensureFisheyePipeline();
    const surfaceRT = this.surfaceSceneRT!;
    const atlasRT = this.fisheyeAtlasRT!;
    const faceRes = this.fisheyeFaceRes;
    const bgCam = this.fisheyeBgFaceCam!;
    const heroCam = this.fisheyeHeroFaceCam!;
    const useAtlas = this.surfaceFov > 94.5;

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    const prevScissorTest = this.renderer.getScissorTest();
    this.renderer.getViewport(this.fisheyePrevViewport);
    this.renderer.getScissor(this.fisheyePrevScissor);
    this.fisheyeSavedCoronaQuat.copy(this.heroSolarCoronaMesh.quaternion);

    this.renderer.autoClear = false;

    if (!useAtlas) {
      // Exact full-res linear HDR render (<= 94.5°) into the SAME bloom + ACES OutputPass as wide/360°
      this.renderer.setScissorTest(false);
      this.renderer.setRenderTarget(surfaceRT);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.camera);
      if (this.heroPlanetGroup.visible) {
        this.renderer.clearDepth();
        this.renderer.render(this.heroScene, this.heroCamera);
      }
    } else {
      bgCam.near = this.camera.near;
      bgCam.far = this.camera.far;
      bgCam.fov = 90;
      bgCam.aspect = 1;
      bgCam.updateProjectionMatrix();

      heroCam.near = this.heroCamera.near;
      heroCam.far = this.heroCamera.far;
      heroCam.fov = 90;
      heroCam.aspect = 1;
      heroCam.updateProjectionMatrix();

      // Match star angular pixel size between full-res surfaceSceneRT and 90° atlas faces
      const rtH = Math.max(1, surfaceRT.height);
      const atlasDpr = Math.max(0.55, this.appliedDpr * (faceRes / rtH));
      const prevAllDpr = this.allStarsMat.uniforms.uPixelRatio.value;
      const prevGalDpr = this.gpuGalaxyMat.uniforms.uPixelRatio.value;
      const prevBgDpr = this.bgStarsMat.uniforms.uPixelRatio.value;
      this.allStarsMat.uniforms.uPixelRatio.value = atlasDpr;
      this.gpuGalaxyMat.uniforms.uPixelRatio.value = atlasDpr;
      this.bgStarsMat.uniforms.uPixelRatio.value = atlasDpr;

      // Always draw all 6 faces so widescreen/ultrawide edges never sample empty tiles
      this.renderer.setRenderTarget(atlasRT);
      this.renderer.setScissorTest(true);

      for (let face = 0; face < 6; face += 1) {
        const col = face % 3;
        const row = Math.floor(face / 3);
        const vx = col * faceRes;
        const vy = row * faceRes;

        bgCam.position.copy(this.camera.position);
        bgCam.quaternion.copy(this.camera.quaternion).multiply(this.fisheyeFaceQuats[face]);
        bgCam.updateMatrixWorld(true);

        heroCam.position.copy(this.heroCamera.position);
        heroCam.quaternion.copy(bgCam.quaternion);
        heroCam.updateMatrixWorld(true);
        this.heroSolarCoronaMesh.quaternion.copy(heroCam.quaternion);

        this.renderer.setViewport(vx, vy, faceRes, faceRes);
        this.renderer.setScissor(vx, vy, faceRes, faceRes);
        this.renderer.clear(true, true, true);
        this.renderer.render(this.scene, bgCam);
        if (this.heroPlanetGroup.visible) {
          this.renderer.clearDepth();
          this.renderer.render(this.heroScene, heroCam);
        }
      }

      this.allStarsMat.uniforms.uPixelRatio.value = prevAllDpr;
      this.gpuGalaxyMat.uniforms.uPixelRatio.value = prevGalDpr;
      this.bgStarsMat.uniforms.uPixelRatio.value = prevBgDpr;
    }

    this.heroSolarCoronaMesh.quaternion.copy(this.fisheyeSavedCoronaQuat);
    this.renderer.setScissorTest(prevScissorTest);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setViewport(this.fisheyePrevViewport);
    this.renderer.setScissor(this.fisheyePrevScissor);

    // Express true local orthonormal horizon basis (_surfNorth/_surfEast/_surfNormal + azimuth)
    // in camera space so projection math has zero singularity even at elevation = 89°
    this.surfaceInvCamQuat.copy(this.camera.quaternion).invert();
    this.surfaceLocalObsUp.copy(_surfNormal).applyQuaternion(this.surfaceInvCamQuat).normalize();
    _vec3A
      .set(0, 0, 0)
      .addScaledVector(_surfNorth, Math.cos(this.surfaceAzimuthRad))
      .addScaledVector(_surfEast, Math.sin(this.surfaceAzimuthRad))
      .normalize();
    this.surfaceLocalFwdH.copy(_vec3A).applyQuaternion(this.surfaceInvCamQuat).normalize();
    _vec3B.crossVectors(_vec3A, _surfNormal).normalize();
    this.surfaceLocalRightH.copy(_vec3B).applyQuaternion(this.surfaceInvCamQuat).normalize();

    const safeH = Math.max(1, this.lastViewportH || this.container.clientHeight || 720);
    const aspect = this.camera.aspect || 1;
    const fovRad = THREE.MathUtils.degToRad(this.surfaceFov);
    const safeTop = THREE.MathUtils.clamp(this.surfaceSafeTopPx / safeH, 0.0, 0.30);
    const safeBottom = THREE.MathUtils.clamp(this.surfaceSafeBottomPx / safeH, 0.0, 0.36);

    const u = this.fisheyeMat!.uniforms;
    u.uUseAtlas.value = useAtlas ? 1.0 : 0.0;
    u.uDirectTex.value = surfaceRT.texture;
    u.uAtlas.value = atlasRT.texture;
    u.uFaceRes.value = faceRes;
    u.uAspect.value = aspect;
    u.uFovRad.value = fovRad;
    u.uObsUp.value.copy(this.surfaceLocalObsUp);
    u.uFwdH.value.copy(this.surfaceLocalFwdH);
    u.uRightH.value.copy(this.surfaceLocalRightH);
    u.uLookEl.value = this.surfaceElevationRad;
    u.uSafeTop.value = safeTop;
    u.uSafeBottom.value = safeBottom;
    u.uShowGround.value = this.engine.showSurfaceGround ? 1.0 : 0.0;

    if (this.surfaceFrameMat) {
      this.surfaceFrameMat.uniforms.uAspect.value = aspect;
      this.surfaceFrameMat.uniforms.uFovRad.value = fovRad;
      this.surfaceFrameMat.uniforms.uSafeTop.value = safeTop;
      this.surfaceFrameMat.uniforms.uSafeBottom.value = safeBottom;
    }

    if (this.surfaceBloomPass) {
      this.surfaceBloomPass.enabled =
        !this.isMobileActive && !this.isSoftwareGl && this.graphicsConfig.bloomEnabled;
      this.surfaceBloomPass.strength = THREE.MathUtils.clamp(
        this.graphicsConfig.bloomStrength * 0.16,
        0.0,
        0.24
      );
      this.surfaceBloomPass.radius = 0.28;
      this.surfaceBloomPass.threshold = 0.96;
    }

    this.renderer.autoClear = true;
    this.surfaceComposer!.render();
    this.renderer.autoClear = prevAutoClear;
  }

  public enterSpacecraftMode(): void {
    if (this.engine.spacecraftActive) return;
    if (!this.spacecraftRig) {
      this.spacecraftRig = buildSpacecraftRig();
      this.spacecraftRig.group.visible = false;
      this.scene.add(this.spacecraftRig.group);
    }

    this.spacecraftSavedPrevMode = this.engine.planetViewMode;
    this.spacecraftPos.copy(this.camera.position);
    this.spacecraftVel.set(0, 0, 0);
    this.spacecraftThrottle = 0;
    this.spacecraftRoll = 0;
    this.spacecraftAutopilotTarget = null;
    this.spacecraftKeys.clear();
    this.spacecraftVirtualInput = { forward: 0, strafe: 0, vertical: 0, boost: false };

    // Extract current camera look orientation into yaw/pitch
    this.camera.getWorldDirection(_vec3A);
    this.spacecraftYaw = Math.atan2(-_vec3A.x, -_vec3A.z);
    this.spacecraftPitch = Math.asin(THREE.MathUtils.clamp(_vec3A.y, -0.95, 0.95));

    // If launching from planet surface, lift gently into low atmospheric hover
    if (this.engine.planetViewMode === 'planet_surface') {
      const tracked = this.getTrackedPlanet();
      if (tracked) {
        this.computePlanetWorldPos(tracked.star, tracked.planet, _planetPos);
        _vec3B.copy(this.camera.position).sub(_planetPos).normalize();
        this.spacecraftPos.copy(_planetPos).addScaledVector(_vec3B, tracked.planet.radius * 1.18);
      }
      this.engine.planetViewMode = 'none';
      this.heroPlanetGroup.visible = false;
    } else if (this.engine.planetViewMode === 'planet_orbit') {
      this.engine.planetViewMode = 'none';
      this.heroPlanetGroup.visible = false;
    }

    this.controls.enabled = false;
    this.flyTargetPos = null;
    this.flyDistanceTarget = null;
    this.engine.spacecraftActive = true;
    this.engine.spacecraftThrottle = 0;
    this.renderer.domElement.style.cursor = 'grab';
    this.emitTelemetryNow();
  }

  public exitSpacecraftMode(): void {
    if (!this.engine.spacecraftActive) return;
    this.engine.spacecraftActive = false;
    this.spacecraftKeys.clear();
    this.spacecraftVirtualInput = { forward: 0, strafe: 0, vertical: 0, boost: false };
    this.spacecraftAutopilotTarget = null;
    if (this.spacecraftRig) {
      this.spacecraftRig.group.visible = false;
    }

    // Place OrbitControls target gracefully ahead of the ship so user stays exactly where they flew
    this.camera.getWorldDirection(_vec3A);
    const settleDist = Math.max(0.05, Math.min(80, this.spacecraftNearestPlanet?.dist ?? 12));
    this.controls.target.copy(this.spacecraftPos).addScaledVector(_vec3A, settleDist);
    this.camera.position.copy(this.spacecraftPos);
    this.camera.fov = 52;
    this.camera.up.set(0, 1, 0);
    this.camera.updateProjectionMatrix();
    this.controls.enabled = true;
    this.controls.update();

    if (this.spacecraftSavedPrevMode === 'planet_surface' && this.trackedPlanetStarId && this.trackedPlanetId && !this.spacecraftNearestPlanet) {
      this.spacecraftSavedPrevMode = 'none';
    }
    this.emitTelemetryNow();
  }

  public toggleSpacecraftView(): void {
    this.engine.spacecraftView = this.engine.spacecraftView === 'cockpit' ? 'chase' : 'cockpit';
    this.emitTelemetryNow();
  }

  public setSpacecraftThrottle(val: number): void {
    this.spacecraftThrottle = THREE.MathUtils.clamp(val, -1, 1);
    this.engine.spacecraftThrottle = this.spacecraftThrottle;
    this.emitTelemetryNow();
  }

  public setSpacecraftVirtualInput(
    patch: Partial<{ forward: number; strafe: number; vertical: number; boost: boolean }>
  ): void {
    Object.assign(this.spacecraftVirtualInput, patch);
  }

  public triggerSpacecraftAutopilot(): void {
    if (!this.engine.spacecraftActive) return;
    const inspected = this.engine.getInspectedObject();
    if (inspected) {
      if (inspected.kind === 'star' && this.engine.selectedPlanetId) {
        const st = this.engine.stars.find((s) => s.id === inspected.id);
        const pl = st?.planets.find((p) => p.id === this.engine.selectedPlanetId);
        if (st && pl) {
          this.computePlanetWorldPos(st, pl, _planetPos);
          this.spacecraftAutopilotTarget = _planetPos.clone();
          this.spacecraftAutopilotStopDist = Math.max(pl.radius * 3.2, 0.0004);
          return;
        }
      }
      this.spacecraftAutopilotTarget = new THREE.Vector3(...inspected.position);
      this.spacecraftAutopilotStopDist =
        inspected.kind === 'galaxy'
          ? Math.max(4, (inspected.radius ?? 20) * 0.9)
          : Math.max(0.015, (inspected.radius ?? 0.002) * 8);
      return;
    }
    if (this.spacecraftNearestPlanet) {
      const { star, planet } = this.spacecraftNearestPlanet;
      this.computePlanetWorldPos(star, planet, _planetPos);
      this.spacecraftAutopilotTarget = _planetPos.clone();
      this.spacecraftAutopilotStopDist = Math.max(planet.radius * 3.2, 0.0004);
    }
  }

  public landFromSpacecraft(): void {
    if (!this.spacecraftNearestPlanet) return;
    const { star, planet } = this.spacecraftNearestPlanet;
    this.engine.spacecraftActive = false;
    this.spacecraftAutopilotTarget = null;
    if (this.spacecraftRig) this.spacecraftRig.group.visible = false;
    this.enterPlanetSurface(star.id, planet.id);
    // Align landing site directly beneath spacecraft's current approach direction!
    this.computePlanetWorldPos(star, planet, _planetPos);
    const dir = _vec3B.copy(this.spacecraftPos).sub(_planetPos).normalize();
    const spin = planet.axialSpinAngle ?? 0;
    this.surfaceLocalNormal.copy(dir).applyAxisAngle(_upAxis, -spin).normalize();
    this.emitTelemetryNow();
  }

  private stepSpacecraftFlight(deltaSec: number): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaSec));

    // Find nearest planet/star for adaptive multi-scale speed & landing check
    let nearestStarDist = Infinity;
    let nearestPlanetInfo: { star: StarEntity; planet: PlanetOrbit; dist: number } | null = null;
    const sx = this.spacecraftPos.x;
    const sy = this.spacecraftPos.y;
    const sz = this.spacecraftPos.z;
    for (let i = 0; i < this.engine.stars.length; i += 1) {
      const st = this.engine.stars[i];
      const sd = Math.hypot(st.x - sx, st.y - sy, st.z - sz);
      if (sd < nearestStarDist) nearestStarDist = sd;
      if (sd < 1.2 && st.planets.length > 0) {
        for (let pIdx = 0; pIdx < st.planets.length; pIdx += 1) {
          const pl = st.planets[pIdx];
          this.computePlanetWorldPos(st, pl, _planetPos);
          const pd = Math.hypot(_planetPos.x - sx, _planetPos.y - sy, _planetPos.z - sz);
          if (!nearestPlanetInfo || pd < nearestPlanetInfo.dist) {
            nearestPlanetInfo = { star: st, planet: pl, dist: pd };
          }
        }
      }
    }
    this.spacecraftNearestPlanet = nearestPlanetInfo;

    const planetRadius = nearestPlanetInfo?.planet.radius ?? 0;
    const nearPlanetRatio = nearestPlanetInfo ? nearestPlanetInfo.dist / Math.max(1e-6, planetRadius) : Infinity;

    let scaleMode: 'surface' | 'system' | 'interstellar' | 'intergalactic' = 'interstellar';
    let refDist = Math.max(0.0005, nearestStarDist);
    if (nearPlanetRatio < 25) {
      scaleMode = 'surface';
      refDist = Math.max(planetRadius * 0.15, nearestPlanetInfo!.dist - planetRadius);
    } else if (nearestStarDist < 12) {
      scaleMode = 'system';
      refDist = Math.max(0.01, nearestStarDist);
    } else if (nearestStarDist < 1200) {
      scaleMode = 'interstellar';
      refDist = nearestStarDist;
    } else {
      scaleMode = 'intergalactic';
      refDist = nearestStarDist;
    }
    this.engine.spacecraftScale = scaleMode;
    this.engine.spacecraftCanLand = nearPlanetRatio < 18;

    const boost = this.spacecraftKeys.has('shift') || this.spacecraftVirtualInput.boost;
    const fwdInput =
      (this.spacecraftKeys.has('w') || this.spacecraftKeys.has('arrowup') ? 1 : 0) -
      (this.spacecraftKeys.has('s') || this.spacecraftKeys.has('arrowdown') ? 1 : 0) +
      this.spacecraftVirtualInput.forward +
      this.spacecraftThrottle;
    const strafeInput =
      (this.spacecraftKeys.has('d') || this.spacecraftKeys.has('arrowright') ? 1 : 0) -
      (this.spacecraftKeys.has('a') || this.spacecraftKeys.has('arrowleft') ? 1 : 0) +
      this.spacecraftVirtualInput.strafe;
    const vertInput =
      (this.spacecraftKeys.has('e') || this.spacecraftKeys.has(' ') ? 1 : 0) -
      (this.spacecraftKeys.has('q') || this.spacecraftKeys.has('c') ? 1 : 0) +
      this.spacecraftVirtualInput.vertical;

    // Cancel autopilot if pilot manually thrusts
    if (Math.abs(fwdInput) > 0.15 || Math.abs(strafeInput) > 0.15 || Math.abs(vertInput) > 0.15) {
      this.spacecraftAutopilotTarget = null;
    }

    let baseSpeed = Math.max(planetRadius > 0 ? planetRadius * 0.65 : 0.0005, refDist * 0.85);
    if (scaleMode === 'intergalactic') baseSpeed = Math.max(25, refDist * 0.62);
    const maxSpeed = baseSpeed * (boost ? 4.2 : 1.35);

    this.spacecraftEuler.set(this.spacecraftPitch, this.spacecraftYaw, 0, 'YXZ');
    this.spacecraftLookQuat.setFromEuler(this.spacecraftEuler);

    const forward = _vec3A.set(0, 0, -1).applyQuaternion(this.spacecraftLookQuat).normalize();
    const right = _vec3B.set(1, 0, 0).applyQuaternion(this.spacecraftLookQuat).normalize();
    const up = _vec3C.set(0, 1, 0).applyQuaternion(this.spacecraftLookQuat).normalize();

    const desiredVel = new THREE.Vector3();
    if (this.spacecraftAutopilotTarget) {
      const toTgt = this.spacecraftAutopilotTarget.clone().sub(this.spacecraftPos);
      const dist = toTgt.length();
      if (dist <= this.spacecraftAutopilotStopDist) {
        this.spacecraftAutopilotTarget = null;
        this.spacecraftThrottle = 0;
        this.engine.spacecraftThrottle = 0;
      } else {
        toTgt.divideScalar(dist);
        const tgtYaw = Math.atan2(-toTgt.x, -toTgt.z);
        const tgtPitch = Math.asin(THREE.MathUtils.clamp(toTgt.y, -0.95, 0.95));
        const dYaw = Math.atan2(Math.sin(tgtYaw - this.spacecraftYaw), Math.cos(tgtYaw - this.spacecraftYaw));
        this.spacecraftYaw += dYaw * Math.min(1, dt * 4.5);
        this.spacecraftPitch = THREE.MathUtils.lerp(this.spacecraftPitch, tgtPitch, Math.min(1, dt * 4.5));
        const warpSpeed = Math.max(0.0004, Math.min(dist * 2.2, Math.max(1.5, dist * 0.9)));
        desiredVel.copy(toTgt).multiplyScalar(warpSpeed);
      }
    } else {
      desiredVel
        .addScaledVector(forward, THREE.MathUtils.clamp(fwdInput, -1, 1) * maxSpeed)
        .addScaledVector(right, THREE.MathUtils.clamp(strafeInput, -1, 1) * maxSpeed * 0.72)
        .addScaledVector(up, THREE.MathUtils.clamp(vertInput, -1, 1) * maxSpeed * 0.72);
    }

    const damp = 1 - Math.exp(-5.0 * dt);
    this.spacecraftVel.lerp(desiredVel, damp);
    this.spacecraftPos.addScaledVector(this.spacecraftVel, dt);

    // Keep ship safely outside planet surface crust
    if (nearestPlanetInfo && planetRadius > 0) {
      this.computePlanetWorldPos(nearestPlanetInfo.star, nearestPlanetInfo.planet, _planetPos);
      const minRad = planetRadius * 1.04;
      const offset = _vec3C.copy(this.spacecraftPos).sub(_planetPos);
      const d = offset.length();
      if (d < minRad) {
        offset.normalize().multiplyScalar(minRad);
        this.spacecraftPos.copy(_planetPos).add(offset);
      }
    }

    // Subtle dynamic FOV widening during warp boost & bank roll during strafe
    const speedRatio = THREE.MathUtils.clamp(this.spacecraftVel.length() / Math.max(1e-6, maxSpeed), 0, 1.5);
    const targetFov = 54 + speedRatio * (boost ? 22 : 9);
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
    }
    this.spacecraftRoll = THREE.MathUtils.lerp(this.spacecraftRoll, -strafeInput * 0.24, Math.min(1, dt * 6));

    // Position camera (cockpit or smoothly trailing chase cam)
    const isChase = this.engine.spacecraftView === 'chase';
    const visualScale =
      scaleMode === 'surface'
        ? THREE.MathUtils.clamp(refDist * 0.025, 0.00004, 0.25)
        : THREE.MathUtils.clamp(refDist * 0.015, 0.0002, 4.0);
    const scTargetNear =
      scaleMode === 'surface'
        ? Math.max(0.00001, visualScale * 0.25)
        : THREE.MathUtils.clamp(visualScale * 0.25, 0.0001, 1.2);
    const scTargetFar =
      scaleMode === 'surface' || scaleMode === 'system'
        ? Math.min(38000, Math.max(1200, scTargetNear * 24000))
        : 38000;
    if (
      Math.abs(this.camera.near - scTargetNear) / Math.max(1e-6, this.camera.near) > 0.08 ||
      Math.abs(this.camera.far - scTargetFar) / Math.max(1, this.camera.far) > 0.08
    ) {
      this.camera.near = scTargetNear;
      this.camera.far = scTargetFar;
      this.camera.updateProjectionMatrix();
    }
    if (isChase) {
      this.camera.position
        .copy(this.spacecraftPos)
        .addScaledVector(forward, -visualScale * 7.2)
        .addScaledVector(up, visualScale * 2.1);
    } else {
      this.camera.position.copy(this.spacecraftPos);
    }
    this.controls.target.copy(this.spacecraftPos).addScaledVector(forward, Math.max(visualScale * 22, 0.002));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.controls.target);

    if (this.spacecraftRig) {
      this.spacecraftRig.group.visible = isChase;
      if (isChase) {
        this.spacecraftRig.group.position.copy(this.spacecraftPos);
        this.spacecraftEuler.set(this.spacecraftPitch, this.spacecraftYaw, this.spacecraftRoll, 'YXZ');
        this.spacecraftRig.group.quaternion.setFromEuler(this.spacecraftEuler);
        this.spacecraftRig.group.scale.setScalar(visualScale);
        const plumeLen = 0.25 + speedRatio * (boost ? 2.4 : 1.35);
        this.spacecraftRig.plumeLeft.scale.set(1, 1, plumeLen);
        this.spacecraftRig.plumeRight.scale.set(1, 1, plumeLen);
        this.spacecraftRig.plumeMat.color.setHex(boost ? 0xf59e0b : 0x38bdf8);
        this.spacecraftRig.plumeMat.opacity = Math.min(0.95, 0.22 + speedRatio * 0.65);
      }
    }

    // Format crisp human-readable speed & altitude telemetry
    const vScene = this.spacecraftVel.length();
    if (scaleMode === 'surface' && nearestPlanetInfo) {
      const altKm = Math.max(0, (nearestPlanetInfo.dist / Math.max(1e-6, planetRadius) - 1) * 6371);
      const kmPerSec = (vScene / Math.max(1e-6, planetRadius)) * 6371;
      this.engine.spacecraftAltLabel = `${altKm < 100 ? altKm.toFixed(1) : Math.round(altKm).toLocaleString()} km`;
      this.engine.spacecraftSpeedLabel = `${kmPerSec < 10 ? kmPerSec.toFixed(1) : Math.round(kmPerSec).toLocaleString()} km/s`;
    } else if (scaleMode === 'system') {
      const au = refDist / SCENE_UNITS_PER_AU;
      const auPerSec = vScene / SCENE_UNITS_PER_AU;
      this.engine.spacecraftAltLabel = `${au.toFixed(au < 1 ? 3 : 2)} AU`;
      this.engine.spacecraftSpeedLabel = `${auPerSec.toFixed(auPerSec < 1 ? 3 : 2)} AU/s`;
    } else if (scaleMode === 'interstellar') {
      const ly = refDist * 0.8;
      const lyPerSec = vScene * 0.8;
      this.engine.spacecraftAltLabel = `${ly.toFixed(1)} ly`;
      this.engine.spacecraftSpeedLabel = `${lyPerSec.toFixed(lyPerSec < 10 ? 2 : 1)} ly/s`;
    } else {
      const mly = refDist * 0.004;
      const mlyPerSec = vScene * 0.004;
      this.engine.spacecraftAltLabel = `${mly.toFixed(2)} Mly`;
      this.engine.spacecraftSpeedLabel = `${mlyPerSec.toFixed(2)} Mly/s`;
    }
  }

  public emitTelemetryNow(): void {
    this.onTelemetry(this.engine.getTelemetry());
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('dblclick', this.handleDoubleClick);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('touchstart', this.handleTouchStart);
    dom.removeEventListener('touchmove', this.handleTouchMove);
    dom.removeEventListener('touchend', this.handleTouchEnd);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.fisheyeAtlasRT?.dispose();
    this.surfaceSceneRT?.dispose();
    this.surfaceBloomPass?.dispose();
    this.surfaceComposer?.dispose();
    this.fisheyeMat?.dispose();
    this.surfaceFrameMat?.dispose();
    this.spacecraftRig?.dispose();

    for (const bundle of this.detailBundles.values()) {
      this.disposeDetailBundle(bundle);
    }
    this.detailBundles.clear();

    for (const item of this.mobileLensSprites) {
      item.mat.dispose();
    }

    this.starGeometry.dispose();
    this.planetGeometry.dispose();
    this.ringGeometry.dispose();
    this.accretionGeometry.dispose();
    this.lensingGeometry.dispose();
    this.supernovaGeometry.dispose();
    this.glowTexture.dispose();

    this.heroSphereGeo.dispose();
    this.heroCloudGeo.dispose();
    this.heroRingGeo.dispose();
    this.heroTerrainMat.dispose();
    this.heroCloudMat.dispose();
    this.heroAtmoLimbMat.dispose();
    this.heroSkyDomeMat.dispose();
    this.heroRingMat.dispose();
    this.heroHostPlanetTerrainMat?.dispose();
    this.heroHostPlanetCloudMat?.dispose();
    this.heroHostPlanetAtmoLimbMat?.dispose();
    this.heroHostPlanetRingGeo?.dispose();
    this.heroHostPlanetRingMat?.dispose();
    this.heroMoonSphereGeo?.dispose();
    this.heroMoonCloudGeo?.dispose();
    for (const rig of this.heroMoonRigs) {
      rig.terrainMat.dispose();
      rig.cloudMat.dispose();
      rig.atmoLimbMat.dispose();
      rig.orbitGeo.dispose();
      rig.orbitMat.dispose();
    }
    this.heroMoonRigs = [];
    this.heroDebrisGeo?.dispose();
    this.heroDebrisMat?.dispose();
    this.heroHostStarDebrisGeo?.dispose();
    this.heroHostStarDebrisMat?.dispose();
    this.chunkGeo?.dispose();
    this.heroChunkMat?.dispose();
    this.heroSolarCoronaGeo?.dispose();
    this.heroSolarCoronaMat?.dispose();
    this.heroAuroraNorthGeo.dispose();
    this.heroAuroraSouthGeo.dispose();
    this.heroAuroraNorthMat.dispose();
    this.heroAuroraSouthMat.dispose();
    this.heroFieldLinesGeo.dispose();
    this.heroFieldLinesMat.dispose();
    this.heroMagnetotailGeo.dispose();
    this.heroMagnetotailMat.dispose();
    this.planetBeaconGeo.dispose();
    this.planetBeaconMat.dispose();

    this.nebulaMesh.geometry.dispose();
    this.nebulaMat.dispose();
    this.nebulaBakeTarget?.dispose();
    this.nebulaBakeTarget = null;
    this.allStarsGeo.dispose();
    this.allStarsMat.dispose();
    this.galTexA.dispose();
    this.galTexB.dispose();
    this.galTexC.dispose();
    this.galTexD.dispose();
    this.gpuGalaxyGeo.dispose();
    this.gpuGalaxyMat.dispose();
    this.spiralDustGeo.dispose();
    this.spiralDustMat.dispose();
    this.filamentGeo.dispose();
    this.filamentMat.dispose();
    this.darkMatterGeo.dispose();
    this.darkMatterMat.dispose();
    this.constellationGeo.dispose();
    this.constellationMat.dispose();

    if (this.auditTimerHandle !== null) {
      window.clearTimeout(this.auditTimerHandle);
      this.auditTimerHandle = null;
    }
    this.auditDispatchQueue.length = 0;
    for (const w of this.gpuWorkers) {
      w.terminate();
    }
    this.gpuWorkers.length = 0;
    this.gpuWorkerPending = 0;
    this.gpuWorkerResults = [];

    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
