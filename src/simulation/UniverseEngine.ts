import {
  CompactSerializedUniverseState,
  ConstellationEdge,
  CosmologyConfig,
  CosmicScale,
  CrossValidationReport,
  EclipseSeekState,
  EvolutionStage,
  GalaxyEntity,
  GalaxyMorphology,
  GalaxyUpdatePatch,
  InspectedObject,
  MoonOrbit,
  PenConfig,
  PlanetOrbit,
  PlanetType,
  PlanetViewMode,
  SavedStarSystemSlot,
  SavedUniverseSlot,
  SerializedUniverseState,
  SpacecraftScale,
  SpectralClass,
  StarEntity,
  StarUpdatePatch,
  StellarComponent,
  TelemetrySnapshot,
  TidalDebrisStream,
  UniversePresetId,
  VirtualStarOverrideEntry,
} from '../types/universe';
import {
  BASE_MYR_PER_SEC,
  DEFAULT_APPROACH_DISTANCE_SCALE,
  describeGalaxyEpoch,
  formatCosmicDistance,
  GALAXY_CATALOG_NAMES,
  GALAXY_MORPHOLOGY_LABELS,
  getDefaultGalaxyFormationAgeGyr,
  GLOBULAR_CLUSTER_NAMES,
  hexToRgbUnit,
  INDEX_TO_STAGE,
  inferScaleFromDistance,
  KEYFRAME_REAL_INTERVAL_SEC,
  MAX_ACTIVE_NBODY_STARS,
  MAX_PLANET_ANGULAR_SPEED,
  MAX_PLANET_RADIUS,
  MAX_PLANET_SEMI_MAJOR,
  MAX_PLANET_TIME_SPEED,
  MAX_ROTATION_PERIOD_HOURS,
  MAX_TIMELINE_KEYFRAMES,
  MAX_TOTAL_STARS,
  MAX_TRAIL_POINTS,
  MAX_TIME_SPEED,
  MIN_PLANET_ANGULAR_SPEED,
  MIN_PLANET_RADIUS,
  MIN_PLANET_SEMI_MAJOR,
  MIN_PLANET_TIME_SPEED,
  MIN_ROTATION_PERIOD_HOURS,
  MIN_TIME_SPEED,
  MYR_PER_PHYSICS_UNIT,
  OPEN_CLUSTER_NAMES,
  pickRandomSpectralClass,
  PLANET_TYPE_ORDER,
  PLANET_TYPE_PRESETS,
  sampleTemperatureInClass,
  SCENE_UNITS_PER_AU,
  SPECTRAL_ORDER,
  SPECTRAL_PRESETS,
  STAGE_INDEX,
  STAR_PREFIXES,
  temperatureToColorHex,
  temperatureToSpectralClass,
} from './universeConstants';
import {
  computeKeplerAngularSpeed,
  computeStellarLuminositySun,
  getDefaultAtmosphereForPlanet,
  getDefaultRotationPeriodHours,
  PLANET_GAS_CATALOG,
} from './planetAtmosphere';
import {
  getDefaultMineralsForPlanet,
  resolvePlanetBaseColorHex,
  SURFACE_MINERAL_CATALOG,
} from './planetMinerals';
import { PLANET_RING_ORDER } from './planetRings';
import {
  computeDefaultNodalPrecessionRate,
  computeHostStarApparentRadiusRad,
  computeLunarEclipseFactor,
  computeMoonKeplerAngularSpeed,
  computeMoonLocalPosRp,
  computeRocheLimitRp,
  computeSolarEclipseFactor,
  computeSolarEclipseObserverRp,
  computeStarRocheLimitScene,
  createDefaultMoon,
  MAX_MOON_ANGULAR_SPEED,
  MAX_MOON_RADIUS_RP,
  MAX_MOON_SEMI_MAJOR_RP,
  MIN_MOON_ANGULAR_SPEED,
  MIN_MOON_RADIUS_RP,
  MIN_MOON_SEMI_MAJOR_RP,
  normalizeMoonOrbit,
  resolveMoonBaseColorHex,
} from './planetMoons';
import {
  BULGE_RING_EDGES,
  computeSpiralLogCoord,
  createMaterializedStarEntity,
  DISK_RING_EDGES,
  evaluateVirtualStarWorldPos,
  getMajorGalaxyClusters,
  getMorphologyDefaults,
  hashString32,
  isMajorGalaxy,
  isSpiralDiskMorphology,
  LIN_SHU_OMEGA_PATTERN,
  makeVirtualKey,
  resolveGalaxyMorphology,
  sampleVirtualStarSlot,
  VIRTUAL_RINGS,
} from './virtualStarCatalog';

interface TimelineKeyframe {
  t: number; // Myr
  scaleFactor: number;
  redshift: number;
  starCount: number;
  sx: Float32Array;
  sy: Float32Array;
  sz: Float32Array;
  svx: Float32Array;
  svy: Float32Array;
  svz: Float32Array;
  sMass: Float32Array;
  sRadius: Float32Array;
  sTemp: Float32Array;
  sAge: Float32Array;
  sStage: Uint8Array;
  starTemplate: StarEntity[];
  galaxyCount: number;
  gx: Float32Array;
  gy: Float32Array;
  gz: Float32Array;
  gvx: Float32Array;
  gvy: Float32Array;
  gvz: Float32Array;
  gMass: Float32Array;
  gRadius: Float32Array;
  gSpinPhase: Float32Array;
  gMergerProgress: Float32Array;
  gTidalHeat: Float32Array;
  gPericenter: Uint8Array;
  galaxyTemplate: GalaxyEntity[];
  deletedVirtualKeys: string[];
  persistentVirtualKeys: string[];
}

interface SpatialCell {
  cx: number;
  cy: number;
  cz: number;
  mass: number;
  mx: number;
  my: number;
  mz: number;
  indices: number[];
}

const STORAGE_KEY = 'aetherion_cosmos_v2_saves';
const G_CONST = 1.65;
const G_GAL_BULK = 0.026; // Exact Newtonian calibration for 40 Myr/phys-unit galaxy pair orbits
const G_TIDAL = 0.18; // Differential tidal tensor coupling for realistic tidal tails during close encounters
const SOFT_SQ = 0.85;
const SOFT_GAL_INTERNAL_SQ = 1.85;
const CELL_SIZE = 190;
const MAX_GAL_INTERACT_DIST = 185;

let idCounter = 1;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

function cloneMoon(m: MoonOrbit): MoonOrbit {
  return {
    ...m,
    atmosphereGases: m.atmosphereGases ? { ...m.atmosphereGases } : undefined,
    surfaceMinerals: m.surfaceMinerals ? { ...m.surfaceMinerals } : undefined,
  };
}

function clonePlanet(p: PlanetOrbit): PlanetOrbit {
  return {
    ...p,
    atmosphereGases: p.atmosphereGases ? { ...p.atmosphereGases } : undefined,
    surfaceMinerals: p.surfaceMinerals ? { ...p.surfaceMinerals } : undefined,
    moons: p.moons ? p.moons.map(cloneMoon) : undefined,
  };
}

function cloneStars(stars: StarEntity[]): StarEntity[] {
  return stars.map((s) => ({
    ...s,
    rgbCache: s.rgbCache ? ([s.rgbCache[0], s.rgbCache[1], s.rgbCache[2]] as [number, number, number]) : undefined,
    planets: s.planets.map(clonePlanet),
    trail: s.trail.slice(),
  }));
}

function cloneGalaxies(galaxies: GalaxyEntity[]): GalaxyEntity[] {
  return galaxies.map((g) => ({
    ...g,
    spinAxis: [g.spinAxis[0], g.spinAxis[1], g.spinAxis[2]],
  }));
}

/**
 * Computes enclosed NFW dark matter halo mass M_DM(<r) for flat galactic rotation curves
 * and strong gravitational binding against tidal scattering.
 */
function nfwEnclosedMass(
  r: number,
  darkMatterMass: number,
  haloRadius: number,
  concentration: number
): number {
  if (darkMatterMass <= 0 || haloRadius <= 0.1) return 0;
  const c = Math.max(1.5, concentration);
  const rs = Math.max(0.5, haloRadius / c);
  const x = Math.min(c * 1.65, r / rs);
  const fc = Math.log(1 + c) - c / (1 + c);
  if (fc <= 1e-6) return 0;
  const fx = Math.log(1 + x) - x / (1 + x);
  return darkMatterMass * (fx / fc);
}

/**
 * Realistic multi-component galactic enclosed mass:
 * Central SMBH + Hernquist Bulge + Exponential Disk + NFW Dark Matter Halo.
 */
function galaxyEnclosedMass(g: GalaxyEntity, r: number): number {
  const bulgeFrac =
    g.bulgeFraction ??
    (g.galaxyType === 'elliptical' ? 0.78 : g.galaxyType === 'dwarf' ? 0.15 : 0.24);
  const totalStarMass = Math.max(8, g.mass);
  const mCore = totalStarMass * 0.12;
  const mBulgeTotal = totalStarMass * bulgeFrac;
  const mDiskTotal = totalStarMass * Math.max(0.05, 1 - 0.12 - bulgeFrac);

  const aBulge = Math.max(0.8, g.radius * 0.16);
  const bulgeRatio = r / (r + aBulge);
  const bulgeEnc = mBulgeTotal * bulgeRatio * bulgeRatio;

  const rDiskScale = Math.max(1.2, g.radius * 0.34);
  const u = r / rDiskScale;
  const diskEnc = mDiskTotal * (1 - (1 + u) * Math.exp(-u));

  const dmEnc = nfwEnclosedMass(r, g.darkMatterMass, g.haloRadius, g.haloConcentration);
  return mCore + bulgeEnc + diskEnc + dmEnc;
}

function buildDiskBasis(spinAxis: [number, number, number]): {
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
} {
  const refX = Math.abs(spinAxis[0]) < 0.8 ? 1 : 0;
  const refY = Math.abs(spinAxis[0]) < 0.8 ? 0 : 1;
  let ux = refY * spinAxis[2];
  let uy = -refX * spinAxis[2];
  let uz = refX * spinAxis[1] - refY * spinAxis[0];
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;
  const vx = spinAxis[1] * uz - spinAxis[2] * uy;
  const vy = spinAxis[2] * ux - spinAxis[0] * uz;
  const vz = spinAxis[0] * uy - spinAxis[1] * ux;
  return { ux, uy, uz, vx, vy, vz };
}

export class UniverseEngine {
  public stars: StarEntity[] = [];
  public galaxies: GalaxyEntity[] = [];
  public filamentPairs: Array<[number, number]> = [];

  private galaxyStarMap = new Map<string, number[]>();
  private starIndexById = new Map<string, number>();
  private galaxyIndexById = new Map<string, number>();

  private activeFreeStarIndices: number[] = [];
  private focalGalaxyIds = new Set<string>();
  public interactingNeighborIdx: Int32Array = new Int32Array(4096);
  private poolRefreshCounter = 0;

  // Virtual star catalog (100% unified GPU rendering; shared override table for edits & planets)
  public deletedVirtualKeys = new Set<string>();
  public persistentVirtualKeys = new Set<string>();
  public activeVirtualStarByKey = new Map<string, StarEntity>();
  public starOverrides = new Map<string, VirtualStarOverrideEntry>();
  public crossValidationReport: CrossValidationReport | null = null;
  public virtualMaskDirty = true;

  // Per-galaxy synced state for zero-drift background LOD, staggered rotation & GPU DataTexture phase
  private galSyncedX: Float64Array = new Float64Array(4096);
  private galSyncedY: Float64Array = new Float64Array(4096);
  private galSyncedZ: Float64Array = new Float64Array(4096);
  private galOrbitAccumPhys: Float64Array = new Float64Array(4096);
  public galSpinPhase: Float64Array = new Float64Array(4096);
  private framePhase = 0;

  private galaxyNameSeq = 1;
  private openClusterSeq = 1;
  private globularClusterSeq = 1;
  private activeStrokeClusterName: string | null = null;
  private activeStrokeStarSeq = 1;

  // Star formation state (in Myr)
  public autoStarFormation = true;
  private starFormationCooldownMyr = 0;
  private starFormationSeq = 1;

  // Active universe seed & preset id for deterministic full-universe regeneration
  public universeSeed = 421337;
  public activePresetId: UniversePresetId = 'spiral_dwarf_merger';
  public showConstellations = false;
  public constellationEdges: ConstellationEdge[] = [];
  public constellationsDirty = true;

  // Cosmology & expansion state
  public cosmology: CosmologyConfig = {
    expansionEnabled: false,
    darkEnergyDensity: 0.7,
    hubbleRate: 0.055,
    scaleFactor: 1.0,
    redshift: 0.0,
  };

  // Playback & YouTube-style timeline state (currentTime/maxTime in Myr)
  public currentTime = 0;
  public maxTime = 0;
  public isPlaying = true;
  public direction: 1 | -1 = 1;
  public speed = 1; // 0.0001x .. 10000x
  private keyframes: TimelineKeyframe[] = [];
  private keyframeRealAccumSec = 0;
  private cachedStarTemplate: StarEntity[] = [];
  private cachedGalaxyTemplate: GalaxyEntity[] = [];
  private topologyDirty = true;

  // Inspection & camera state
  public inspectedId: string | null = null;
  public inspectedKind: 'star' | 'galaxy' | null = null;
  public selectedPlanetId: string | null = null;
  public planetViewMode: PlanetViewMode = 'none';
  public planetTimeSpeedSecPerSec = 3600; // Default 1 hour/sec on surface (range: 1s/s .. 5yr/s)
  public surfaceAltitudeKm = 0;
  public surfaceAzimuthDeg = 0;
  public surfaceElevationDeg = 42;
  public surfaceFovDeg = 56;
  public showSurfaceGround = true;
  public eclipseSeek: EclipseSeekState | null = null;
  private eclipseSeekRealElapsed = 0;
  private eclipseSeekStartNodeErr = 1;
  private eclipseSeekStartPhaseErr = 1;
  public pendingEclipseObserverMove: {
    starId: string;
    planetId: string;
    moonId: string;
    mode: 'solar' | 'lunar';
  } | null = null;
  public spacecraftActive = false;
  public spacecraftView: 'cockpit' | 'chase' = 'chase';
  public spacecraftScale: SpacecraftScale = 'system';
  public spacecraftSpeedLabel = '0 km/s';
  public spacecraftAltLabel = '0 km';
  public spacecraftThrottle = 0;
  public spacecraftCanLand = false;
  public orbitalAutoTour = false;
  public orbitalIlluminationAuto = true;
  public orbitalIlluminationAzimuthDeg = 35;
  public orbitalIlluminationElevationDeg = 18;
  public showMagneticFieldLines = true;
  public showMagnetotail = true;
  public showAurora = true;
  public isMobileActive = false;
  public renderedGpuStarCount = 0;
  public cameraDistance = 105;
  public cameraTarget: [number, number, number] = [0, 0, 0];

  // Visual sync flags
  public renderDirty = true;
  public filamentsDirty = true;
  public gpuPoolDirty = true;
  public planetDirtyStarIds = new Set<string>();

  // Scratch buffers
  private axBuf = new Float64Array(MAX_ACTIVE_NBODY_STARS);
  private ayBuf = new Float64Array(MAX_ACTIVE_NBODY_STARS);
  private azBuf = new Float64Array(MAX_ACTIVE_NBODY_STARS);
  private gaxBuf = new Float64Array(4096);
  private gayBuf = new Float64Array(4096);
  private gazBuf = new Float64Array(4096);
  private gridCellMap = new Map<number, SpatialCell>();
  private gridCellList: SpatialCell[] = [];
  private gridCellPool: SpatialCell[] = [];
  private freeStarSet = new Set<number>();
  private pendingMergePairs: Array<[number, number]> = [];
  private lastHubbleParam = 0;

  public clearAll(): void {
    this.stars = [];
    this.galaxies = [];
    this.filamentPairs = [];
    this.showConstellations = false;
    this.constellationEdges = [];
    this.constellationsDirty = true;
    this.galaxyStarMap.clear();
    this.starIndexById.clear();
    this.galaxyIndexById.clear();
    this.activeFreeStarIndices = [];
    this.focalGalaxyIds.clear();
    this.deletedVirtualKeys.clear();
    this.persistentVirtualKeys.clear();
    this.activeVirtualStarByKey.clear();
    this.virtualMaskDirty = true;
    this.currentTime = 0;
    this.maxTime = 0;
    this.keyframeRealAccumSec = 0;
    this.keyframes = [];
    this.cachedStarTemplate = [];
    this.cachedGalaxyTemplate = [];
    this.topologyDirty = true;
    this.inspectedId = null;
    this.inspectedKind = null;
    this.selectedPlanetId = null;
    this.planetViewMode = 'none';
    this.surfaceAltitudeKm = 0;
    this.renderedGpuStarCount = 0;
    this.surfaceAzimuthDeg = 0;
    this.surfaceElevationDeg = 42;
    this.orbitalAutoTour = false;
    this.orbitalIlluminationAuto = true;
    this.orbitalIlluminationAzimuthDeg = 35;
    this.orbitalIlluminationElevationDeg = 18;
    this.planetDirtyStarIds.clear();
    this.starOverrides.clear();
    this.crossValidationReport = null;
    this.cosmology.scaleFactor = 1.0;
    this.cosmology.redshift = 0.0;
    this.galaxyNameSeq = 1;
    this.openClusterSeq = 1;
    this.globularClusterSeq = 1;
    this.starFormationSeq = 1;
    this.starFormationCooldownMyr = 0;
    this.galSpinPhase.fill(0);
    this.renderDirty = true;
    this.filamentsDirty = true;
    this.gpuPoolDirty = true;
  }

  /**
   * Mirrors edits to a virtual catalog star into the shared override table so both the GPU
   * shader pool and v6 saves stay 100% consistent without creating a conflicting CPU-only pool.
   */
  public syncVirtualStarOverride(s: StarEntity, posChanged = false): void {
    if (!s.virtualKey) return;
    const prev = this.starOverrides.get(s.virtualKey) ?? {};
    const entry: VirtualStarOverrideEntry = {
      ...prev,
      name: s.name,
      mass: s.mass,
      temperature: s.temperature,
      spectralClass: s.spectralClass,
      colorHex: s.colorHex,
      planets: s.planets.map(clonePlanet),
    };

    if (posChanged) {
      const gIdx = s.galaxyId ? this.galaxyIndexById.get(s.galaxyId) : undefined;
      if (gIdx === undefined) {
        entry.freeWorldPos = [s.x, s.y, s.z];
        delete entry.orbitOverride;
      } else {
        const g = this.galaxies[gIdx];
        const rx = s.x - g.x;
        const ry = s.y - g.y;
        const rz = s.z - g.z;
        const distFromCenter = Math.hypot(rx, ry, rz);
        if (distFromCenter > g.radius * 2.2) {
          // Far outside host galaxy: route through same GPU shader free-world branch (galIdx = -2)
          entry.freeWorldPos = [s.x, s.y, s.z];
          delete entry.orbitOverride;
        } else {
          // Project edited world position into host galaxy local frame so GPU orbital math matches
          const sLen = Math.hypot(g.spinAxis[0], g.spinAxis[1], g.spinAxis[2]) || 1;
          const sn: [number, number, number] = [
            g.spinAxis[0] / sLen,
            g.spinAxis[1] / sLen,
            g.spinAxis[2] / sLen,
          ];
          const basis = buildDiskBasis(sn);
          const uCoord = rx * basis.ux + ry * basis.uy + rz * basis.uz;
          const vCoord = rx * basis.vx + ry * basis.vy + rz * basis.vz;
          const yLocal = rx * sn[0] + ry * sn[1] + rz * sn[2];
          const rLocal = Math.max(0.05, Math.hypot(uCoord, vCoord));
          const spinPhase = this.galSpinPhase[gIdx] ?? 0;
          const omegaScale = prev.orbitOverride?.[3] ?? Math.max(0.25, Math.min(2.6, Math.sqrt(Math.max(0.1, g.radius / (rLocal + 0.8)))));
          const baseAngle = Math.atan2(vCoord, uCoord) - spinPhase * omegaScale;
          entry.orbitOverride = [rLocal, baseAngle, yLocal, omegaScale];
          delete entry.freeWorldPos;
        }
      }
    }

    this.starOverrides.set(s.virtualKey, entry);
    this.virtualMaskDirty = true;
    this.gpuPoolDirty = true;
  }

  private ensureGalaxyBuffers(count: number): void {
    if (this.gaxBuf.length < count) {
      const nextCap = Math.max(count + 512, this.gaxBuf.length * 2);
      this.gaxBuf = new Float64Array(nextCap);
      this.gayBuf = new Float64Array(nextCap);
      this.gazBuf = new Float64Array(nextCap);
      this.galSyncedX = new Float64Array(nextCap);
      this.galSyncedY = new Float64Array(nextCap);
      this.galSyncedZ = new Float64Array(nextCap);
      this.galOrbitAccumPhys = new Float64Array(nextCap);
      const nextSpin = new Float64Array(nextCap);
      nextSpin.set(this.galSpinPhase);
      this.galSpinPhase = nextSpin;
      this.interactingNeighborIdx = new Int32Array(nextCap);
    }
  }

  public rebuildIndices(): void {
    this.galaxyStarMap.clear();
    this.starIndexById.clear();
    this.galaxyIndexById.clear();
    this.ensureGalaxyBuffers(this.galaxies.length);

    for (let i = 0; i < this.galaxies.length; i += 1) {
      const g = this.galaxies[i];
      g.starCount = 0;
      this.galaxyIndexById.set(g.id, i);
      this.galaxyStarMap.set(g.id, []);
      this.galSyncedX[i] = g.x;
      this.galSyncedY[i] = g.y;
      this.galSyncedZ[i] = g.z;
      this.galOrbitAccumPhys[i] = 0;
      this.interactingNeighborIdx[i] = -1;
    }

    this.activeVirtualStarByKey.clear();
    const freeStars: number[] = [];
    for (let i = 0; i < this.stars.length; i += 1) {
      const s = this.stars[i];
      this.starIndexById.set(s.id, i);
      if (s.virtualKey) {
        this.activeVirtualStarByKey.set(s.virtualKey, s);
      }
      if (s.galaxyId) {
        const list = this.galaxyStarMap.get(s.galaxyId);
        if (list) {
          list.push(i);
          const gIdx = this.galaxyIndexById.get(s.galaxyId);
          if (gIdx !== undefined) this.galaxies[gIdx].starCount += 1;
        }
      } else if (freeStars.length < MAX_ACTIVE_NBODY_STARS) {
        freeStars.push(i);
      }
    }

    this.activeFreeStarIndices = freeStars;
    this.topologyDirty = true;
    this.refreshFocalPool();
    this.renderDirty = true;
    this.gpuPoolDirty = true;
    this.virtualMaskDirty = true;
  }

  public ensureStarCapacity(neededCount: number, protectPos?: [number, number, number]): void {
    const deficit = this.stars.length + neededCount - MAX_TOTAL_STARS;
    if (deficit <= 0) return;

    const px = protectPos ? protectPos[0] : this.cameraTarget[0];
    const py = protectPos ? protectPos[1] : this.cameraTarget[1];
    const pz = protectPos ? protectPos[2] : this.cameraTarget[2];

    const dropIndices = new Set<number>();

    const farthestGalaxies = this.galaxies
      .filter((g) => g.id !== this.inspectedId)
      .map((g) => ({
        g,
        dSq: (g.x - px) ** 2 + (g.y - py) ** 2 + (g.z - pz) ** 2,
      }))
      .sort((a, b) => b.dSq - a.dSq);

    for (const item of farthestGalaxies) {
      if (dropIndices.size >= deficit) break;
      const members = this.galaxyStarMap.get(item.g.id);
      if (!members || members.length <= 20) continue;

      let removable = members.length - 18;
      for (
        let k = members.length - 1;
        k >= 0 && removable > 0 && dropIndices.size < deficit;
        k -= 2
      ) {
        const idx = members[k];
        const st = this.stars[idx];
        if (
          !st ||
          st.isGalaxyCore ||
          st.id === this.inspectedId ||
          st.isPersistentEdit ||
          st.planets.length > 0
        ) {
          continue;
        }
        dropIndices.add(idx);
        removable -= 1;
      }
    }

    if (dropIndices.size < deficit) {
      for (let i = 0; i < this.stars.length && dropIndices.size < deficit; i += 1) {
        const st = this.stars[i];
        if (
          !st.isGalaxyCore &&
          st.id !== this.inspectedId &&
          !st.isPersistentEdit &&
          st.planets.length === 0 &&
          !dropIndices.has(i)
        ) {
          dropIndices.add(i);
        }
      }
    }

    if (dropIndices.size > 0) {
      for (const idx of dropIndices) {
        const st = this.stars[idx];
        if (st?.virtualKey && !st.isPersistentEdit) {
          this.activeVirtualStarByKey.delete(st.virtualKey);
        }
      }
      this.stars = this.stars.filter((_, idx) => !dropIndices.has(idx));
      this.rebuildIndices();
    }
  }

  public rebuildCosmicFilaments(): void {
    const pairs: Array<[number, number]> = [];
    const maxDist = 275 * Math.max(0.75, Math.min(2.5, this.cosmology.scaleFactor));
    const maxDistSq = maxDist * maxDist;
    const cellLen = Math.max(115, maxDist);

    const cellMap = new Map<string, number[]>();
    for (let i = 0; i < this.galaxies.length; i += 1) {
      const g = this.galaxies[i];
      if (g.galaxyType === 'dwarf' && (g.visualStarCount ?? g.starCount) < 20000 && g.starCount < 16) {
        continue;
      }
      const cx = Math.floor(g.x / cellLen);
      const cy = Math.floor(g.y / cellLen);
      const cz = Math.floor(g.z / cellLen);
      const key = `${cx},${cy},${cz}`;
      let arr = cellMap.get(key);
      if (!arr) {
        arr = [];
        cellMap.set(key, arr);
      }
      arr.push(i);
    }

    for (let i = 0; i < this.galaxies.length; i += 1) {
      const a = this.galaxies[i];
      if (a.galaxyType === 'dwarf' && (a.visualStarCount ?? a.starCount) < 20000 && a.starCount < 16) {
        continue;
      }
      const cx = Math.floor(a.x / cellLen);
      const cy = Math.floor(a.y / cellLen);
      const cz = Math.floor(a.z / cellLen);

      const candidates: Array<{ j: number; dSq: number }> = [];
      for (let dxC = -1; dxC <= 1; dxC += 1) {
        for (let dyC = -1; dyC <= 1; dyC += 1) {
          for (let dzC = -1; dzC <= 1; dzC += 1) {
            const list = cellMap.get(`${cx + dxC},${cy + dyC},${cz + dzC}`);
            if (!list) continue;
            for (let k = 0; k < list.length; k += 1) {
              const j = list[k];
              if (j <= i) continue;
              const b = this.galaxies[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dz = b.z - a.z;
              const dSq = dx * dx + dy * dy + dz * dz;
              if (dSq < maxDistSq) {
                candidates.push({ j, dSq });
              }
            }
          }
        }
      }

      if (candidates.length > 0) {
        candidates.sort((u, v) => u.dSq - v.dSq);
        for (let k = 0; k < Math.min(3, candidates.length); k += 1) {
          pairs.push([i, candidates[k].j]);
          if (pairs.length >= 9600) break;
        }
      }
      if (pairs.length >= 9600) break;
    }

    this.filamentPairs = pairs;
    this.filamentsDirty = true;
  }

  private refreshFocalPool(): void {
    this.focalGalaxyIds.clear();
    const tx = this.cameraTarget[0];
    const ty = this.cameraTarget[1];
    const tz = this.cameraTarget[2];
    const focalRadiusSq = Math.max(360, this.cameraDistance * 1.95) ** 2;

    const nearGalaxies: Array<{ idx: number; g: GalaxyEntity; dSq: number }> = [];
    for (let i = 0; i < this.galaxies.length; i += 1) {
      const g = this.galaxies[i];
      const dx = g.x - tx;
      const dy = g.y - ty;
      const dz = g.z - tz;
      const dSq = dx * dx + dy * dy + dz * dz;
      const isHero = g.starCount >= 220;
      const isInteracting = this.interactingNeighborIdx[i] >= 0;
      if (dSq < focalRadiusSq || isHero || isInteracting || g.id === this.inspectedId) {
        nearGalaxies.push({ idx: i, g, dSq });
      }
    }

    nearGalaxies.sort((a, b) => a.dSq - b.dSq);

    let starBudget = 0;
    for (let i = 0; i < nearGalaxies.length; i += 1) {
      const item = nearGalaxies[i];
      if (starBudget + item.g.starCount <= 12000 || this.focalGalaxyIds.size < 4) {
        this.focalGalaxyIds.add(item.g.id);
        starBudget += item.g.starCount;
      }
    }
  }

  public initTimelineBaseline(): void {
    this.currentTime = 0;
    this.maxTime = 0;
    this.keyframeRealAccumSec = 0;
    this.topologyDirty = true;
    this.keyframes = [this.captureKeyframe(0)];
  }

  public prewarmTimeline(durationMyr: number, stepMyr = 1.0): void {
    const steps = Math.max(1, Math.floor(durationMyr / stepMyr));
    for (let i = 0; i < steps; i += 1) {
      // Advance orbital & dynamical states during prewarm without aging/triggering supernovae!
      // Stellar aging and supernovae strictly run in real-time interactive simulation.
      this.stepPhysics(stepMyr, 0.025, false);
      this.currentTime += stepMyr;
      this.maxTime = this.currentTime;
    }
    this.flushBackgroundGalaxySync(0);
    this.pushKeyframe(this.currentTime);
  }

  private truncateFutureIfBranched(): void {
    if (this.currentTime < this.maxTime - 0.0001) {
      this.keyframes = this.keyframes.filter((k) => k.t <= this.currentTime + 0.0001);
      if (this.keyframes.length === 0) {
        this.keyframes.push(this.captureKeyframe(this.currentTime));
      }
      this.maxTime = this.currentTime;
    }
  }

  private captureKeyframe(t: number): TimelineKeyframe {
    const persistentStars = this.stars.filter((s) => !s.virtualKey || s.isPersistentEdit);
    if (this.topologyDirty || this.cachedStarTemplate.length !== persistentStars.length) {
      this.cachedStarTemplate = cloneStars(persistentStars);
      this.cachedGalaxyTemplate = cloneGalaxies(this.galaxies);
      this.topologyDirty = false;
    }

    const sCount = persistentStars.length;
    const sx = new Float32Array(sCount);
    const sy = new Float32Array(sCount);
    const sz = new Float32Array(sCount);
    const svx = new Float32Array(sCount);
    const svy = new Float32Array(sCount);
    const svz = new Float32Array(sCount);
    const sMass = new Float32Array(sCount);
    const sRadius = new Float32Array(sCount);
    const sTemp = new Float32Array(sCount);
    const sAge = new Float32Array(sCount);
    const sStage = new Uint8Array(sCount);

    for (let i = 0; i < sCount; i += 1) {
      const s = persistentStars[i];
      sx[i] = s.x;
      sy[i] = s.y;
      sz[i] = s.z;
      svx[i] = s.vx;
      svy[i] = s.vy;
      svz[i] = s.vz;
      sMass[i] = s.mass;
      sRadius[i] = s.radius;
      sTemp[i] = s.temperature;
      sAge[i] = s.age;
      sStage[i] = STAGE_INDEX[s.stage];
    }

    const gCount = this.galaxies.length;
    const gx = new Float32Array(gCount);
    const gy = new Float32Array(gCount);
    const gz = new Float32Array(gCount);
    const gvx = new Float32Array(gCount);
    const gvy = new Float32Array(gCount);
    const gvz = new Float32Array(gCount);
    const gMass = new Float32Array(gCount);
    const gRadius = new Float32Array(gCount);
    const gSpinPhase = new Float32Array(gCount);
    const gMergerProgress = new Float32Array(gCount);
    const gTidalHeat = new Float32Array(gCount);
    const gPericenter = new Uint8Array(gCount);

    for (let i = 0; i < gCount; i += 1) {
      const g = this.galaxies[i];
      gx[i] = g.x;
      gy[i] = g.y;
      gz[i] = g.z;
      gvx[i] = g.vx;
      gvy[i] = g.vy;
      gvz[i] = g.vz;
      gMass[i] = g.mass;
      gRadius[i] = g.radius;
      gSpinPhase[i] = this.galSpinPhase[i] ?? 0;
      gMergerProgress[i] = g.mergerProgress ?? 0;
      gTidalHeat[i] = g.tidalHeat ?? 0;
      gPericenter[i] = Math.min(255, g.pericenterCount ?? 0);
    }

    return {
      t,
      scaleFactor: this.cosmology.scaleFactor,
      redshift: this.cosmology.redshift,
      starCount: sCount,
      sx,
      sy,
      sz,
      svx,
      svy,
      svz,
      sMass,
      sRadius,
      sTemp,
      sAge,
      sStage,
      starTemplate: this.cachedStarTemplate,
      galaxyCount: gCount,
      gx,
      gy,
      gz,
      gvx,
      gvy,
      gvz,
      gMass,
      gRadius,
      gSpinPhase,
      gMergerProgress,
      gTidalHeat,
      gPericenter,
      galaxyTemplate: this.cachedGalaxyTemplate,
      deletedVirtualKeys: Array.from(this.deletedVirtualKeys),
      persistentVirtualKeys: Array.from(this.persistentVirtualKeys),
    };
  }

  private pushKeyframe(t: number): void {
    const last = this.keyframes[this.keyframes.length - 1];
    if (last && Math.abs(t - last.t) < 1e-7) return;
    this.keyframes.push(this.captureKeyframe(t));
    const maxKf = this.stars.length > 45000 ? 64 : MAX_TIMELINE_KEYFRAMES;
    if (this.keyframes.length > maxKf) {
      const splitIdx = Math.floor(this.keyframes.length * 0.55);
      const thinned: TimelineKeyframe[] = [this.keyframes[0]];
      for (let i = 1; i < splitIdx; i += 2) thinned.push(this.keyframes[i]);
      for (let i = splitIdx; i < this.keyframes.length; i += 1) thinned.push(this.keyframes[i]);
      this.keyframes = thinned;
    }
  }

  public seekToTime(targetTime: number): void {
    if (this.keyframes.length === 0) return;
    const clamped = Math.max(0, Math.min(this.maxTime, targetTime));
    this.currentTime = clamped;

    let lo = 0;
    let hi = this.keyframes.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.keyframes[mid].t <= clamped) lo = mid;
      else hi = mid;
    }

    const k0 = this.keyframes[lo];
    const k1 = this.keyframes[hi];
    const span = k1.t - k0.t;
    const alpha = span > 1e-9 ? Math.max(0, Math.min(1, (clamped - k0.t) / span)) : 0;

    this.cosmology.scaleFactor = k0.scaleFactor + (k1.scaleFactor - k0.scaleFactor) * alpha;
    this.cosmology.redshift = k0.redshift + (k1.redshift - k0.redshift) * alpha;

    // Purge unmodified transient vicinity virtual stars before restoring persistent keyframe state
    const currentPersistentCount = this.stars.reduce(
      (acc, s) => acc + (!s.virtualKey || s.isPersistentEdit ? 1 : 0),
      0
    );
    const hasTransient = currentPersistentCount !== this.stars.length;

    if (
      hasTransient ||
      k0.starTemplate !== this.cachedStarTemplate ||
      currentPersistentCount !== k0.starCount ||
      this.galaxies.length !== k0.galaxyCount
    ) {
      this.stars = cloneStars(k0.starTemplate.slice(0, k0.starCount));
      this.galaxies = cloneGalaxies(k0.galaxyTemplate.slice(0, k0.galaxyCount));
      this.rebuildIndices();
      this.rebuildCosmicFilaments();
      this.cachedStarTemplate = k0.starTemplate;
      this.cachedGalaxyTemplate = k0.galaxyTemplate;
      this.topologyDirty = false;
    }

    // 1. Restore Galaxies + SpinPhase + Gradual Merger Progress first so stars can use host frame!
    const gSame = k0.galaxyCount === k1.galaxyCount;
    const gCount = Math.min(this.galaxies.length, k0.galaxyCount);
    const k0GalMap = new Map<string, number>();
    for (let i = 0; i < gCount; i += 1) {
      const g = this.galaxies[i];
      k0GalMap.set(g.id, i);
      if (gSame) {
        g.x = k0.gx[i] + (k1.gx[i] - k0.gx[i]) * alpha;
        g.y = k0.gy[i] + (k1.gy[i] - k0.gy[i]) * alpha;
        g.z = k0.gz[i] + (k1.gz[i] - k0.gz[i]) * alpha;
        g.vx = k0.gvx[i] + (k1.gvx[i] - k0.gvx[i]) * alpha;
        g.vy = k0.gvy[i] + (k1.gvy[i] - k0.gvy[i]) * alpha;
        g.vz = k0.gvz[i] + (k1.gvz[i] - k0.gvz[i]) * alpha;
        g.mass = k0.gMass[i] + (k1.gMass[i] - k0.gMass[i]) * alpha;
        g.radius = k0.gRadius[i] + (k1.gRadius[i] - k0.gRadius[i]) * alpha;
        this.galSpinPhase[i] = k0.gSpinPhase[i] + (k1.gSpinPhase[i] - k0.gSpinPhase[i]) * alpha;
        g.mergerProgress =
          k0.gMergerProgress[i] + (k1.gMergerProgress[i] - k0.gMergerProgress[i]) * alpha;
        g.tidalHeat = k0.gTidalHeat[i] + (k1.gTidalHeat[i] - k0.gTidalHeat[i]) * alpha;
        g.pericenterCount = alpha > 0.5 ? k1.gPericenter[i] : k0.gPericenter[i];
      } else {
        g.x = k0.gx[i];
        g.y = k0.gy[i];
        g.z = k0.gz[i];
        g.vx = k0.gvx[i];
        g.vy = k0.gvy[i];
        g.vz = k0.gvz[i];
        g.mass = k0.gMass[i];
        g.radius = k0.gRadius[i];
        this.galSpinPhase[i] = k0.gSpinPhase[i];
        g.mergerProgress = k0.gMergerProgress[i];
        g.tidalHeat = k0.gTidalHeat[i];
        g.pericenterCount = k0.gPericenter[i];
      }
      if ((g.mergerProgress ?? 0) > 0.01) g.mergerStage = 'coalescing';
      else if ((g.pericenterCount ?? 0) >= 1) g.mergerStage = 'inspiraling';
      else if ((g.tidalHeat ?? 0) > 0.02) g.mergerStage = 'encounter';
      else g.mergerStage = 'none';

      this.galSyncedX[i] = g.x;
      this.galSyncedY[i] = g.y;
      this.galSyncedZ[i] = g.z;
      this.galOrbitAccumPhys[i] = 0;
    }

    this.deletedVirtualKeys = new Set(k0.deletedVirtualKeys);
    this.persistentVirtualKeys = new Set(k0.persistentVirtualKeys);

    // 2. Restore Stars using host-relative cylindrical/polar arc interpolation (zero orbital chord collapse!)
    const basisCache = new Map<string, ReturnType<typeof buildDiskBasis>>();
    const sameCounts = k0.starCount === k1.starCount && gSame;
    const count = Math.min(this.stars.length, k0.starCount);
    for (let i = 0; i < count; i += 1) {
      const s = this.stars[i];
      if (sameCounts) {
        const gIdx = s.galaxyId ? k0GalMap.get(s.galaxyId) : undefined;
        if (gIdx !== undefined && !s.isGalaxyCore && alpha > 0.001 && alpha < 0.999) {
          const g = this.galaxies[gIdx];
          let basis = basisCache.get(g.id);
          if (!basis) {
            basis = buildDiskBasis(g.spinAxis);
            basisCache.set(g.id, basis);
          }
          const rx0 = k0.sx[i] - k0.gx[gIdx];
          const ry0 = k0.sy[i] - k0.gy[gIdx];
          const rz0 = k0.sz[i] - k0.gz[gIdx];
          const lx0 = rx0 * basis.ux + ry0 * basis.uy + rz0 * basis.uz;
          const lz0 = rx0 * basis.vx + ry0 * basis.vy + rz0 * basis.vz;
          const ly0 = rx0 * g.spinAxis[0] + ry0 * g.spinAxis[1] + rz0 * g.spinAxis[2];

          const rx1 = k1.sx[i] - k1.gx[gIdx];
          const ry1 = k1.sy[i] - k1.gy[gIdx];
          const rz1 = k1.sz[i] - k1.gz[gIdx];
          const lx1 = rx1 * basis.ux + ry1 * basis.uy + rz1 * basis.uz;
          const lz1 = rx1 * basis.vx + ry1 * basis.vy + rz1 * basis.vz;
          const ly1 = rx1 * g.spinAxis[0] + ry1 * g.spinAxis[1] + rz1 * g.spinAxis[2];

          const r0 = Math.hypot(lx0, lz0);
          const r1 = Math.hypot(lx1, lz1);
          const a0 = Math.atan2(lz0, lx0);
          const a1 = Math.atan2(lz1, lx1);
          const dAng = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));

          const rInterp = r0 + (r1 - r0) * alpha;
          const aInterp = a0 + dAng * alpha;
          const lyInterp = ly0 + (ly1 - ly0) * alpha;
          const lxInterp = Math.cos(aInterp) * rInterp;
          const lzInterp = Math.sin(aInterp) * rInterp;

          s.x = g.x + lxInterp * basis.ux + lyInterp * g.spinAxis[0] + lzInterp * basis.vx;
          s.y = g.y + lxInterp * basis.uy + lyInterp * g.spinAxis[1] + lzInterp * basis.vy;
          s.z = g.z + lxInterp * basis.uz + lyInterp * g.spinAxis[2] + lzInterp * basis.vz;
        } else {
          s.x = k0.sx[i] + (k1.sx[i] - k0.sx[i]) * alpha;
          s.y = k0.sy[i] + (k1.sy[i] - k0.sy[i]) * alpha;
          s.z = k0.sz[i] + (k1.sz[i] - k0.sz[i]) * alpha;
        }

        s.vx = k0.svx[i] + (k1.svx[i] - k0.svx[i]) * alpha;
        s.vy = k0.svy[i] + (k1.svy[i] - k0.svy[i]) * alpha;
        s.vz = k0.svz[i] + (k1.svz[i] - k0.svz[i]) * alpha;
        s.mass = k0.sMass[i] + (k1.sMass[i] - k0.sMass[i]) * alpha;
        s.radius = k0.sRadius[i] + (k1.sRadius[i] - k0.sRadius[i]) * alpha;
        s.temperature = k0.sTemp[i] + (k1.sTemp[i] - k0.sTemp[i]) * alpha;
        s.age = k0.sAge[i] + (k1.sAge[i] - k0.sAge[i]) * alpha;
        const stIdx = alpha > 0.5 ? k1.sStage[i] : k0.sStage[i];
        s.stage = INDEX_TO_STAGE[stIdx] ?? 'main_sequence';
      } else {
        s.x = k0.sx[i];
        s.y = k0.sy[i];
        s.z = k0.sz[i];
        s.vx = k0.svx[i];
        s.vy = k0.svy[i];
        s.vz = k0.svz[i];
        s.mass = k0.sMass[i];
        s.radius = k0.sRadius[i];
        s.temperature = k0.sTemp[i];
        s.age = k0.sAge[i];
        s.stage = INDEX_TO_STAGE[k0.sStage[i]] ?? 'main_sequence';
      }
      if (s.stage === 'black_hole') {
        s.colorHex = s.isGalaxyCore ? '#F59E0B' : '#334155';
      } else if (s.stage === 'neutron_star') {
        s.colorHex = '#67E8F9';
      } else if (s.stage === 'red_giant') {
        s.colorHex = temperatureToColorHex(Math.max(2800, Math.min(3600, s.temperature || 3250)));
      } else if (s.stage === 'supergiant') {
        s.colorHex = temperatureToColorHex(Math.max(3000, Math.min(28000, s.temperature || 3600)));
      } else if (s.temperature > 0) {
        s.colorHex = temperatureToColorHex(s.temperature);
      }
      s.rgbCache = hexToRgbUnit(s.colorHex);
    }

    this.syncCameraVicinityMaterialization(true);
    this.filamentsDirty = true;
    this.virtualMaskDirty = true;
    this.renderDirty = true;
  }

  public advance(realDeltaSec: number): void {
    const clampedReal = Math.min(0.04, Math.max(0.001, realDeltaSec));
    if (this.eclipseSeek && this.eclipseSeek.active && this.eclipseSeek.status !== 'arrived') {
      this.stepEclipseSeek(clampedReal);
      this.renderDirty = true;
      return;
    }
    if (!this.isPlaying) return;

    if (this.planetViewMode === 'planet_surface' || this.planetViewMode === 'planet_orbit') {
      const dtRealSec = clampedReal * this.planetTimeSpeedSecPerSec * this.direction;
      const dtYears = dtRealSec / 31_557_600;
      const dtMyr = dtYears / 1_000_000;

      for (let i = 0; i < this.stars.length; i += 1) {
        const s = this.stars[i];
        if (s.planets.length === 0) continue;
        for (let pIdx = 0; pIdx < s.planets.length; pIdx += 1) {
          const p = s.planets[pIdx];
          p.angle += p.angularSpeed * 6.0 * dtYears;
          if (p.tidallyLocked) {
            p.axialSpinAngle = (((-p.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          } else {
            const rawRot = p.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(p.planetType);
            const sign = rawRot < 0 ? -1 : 1;
            const rotHours =
              sign *
              Math.max(
                MIN_ROTATION_PERIOD_HOURS,
                Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(rawRot))
              );
            const spinDelta = (dtRealSec / (rotHours * 3600)) * Math.PI * 2;
            p.axialSpinAngle =
              (((p.axialSpinAngle ?? 0) + spinDelta) % (Math.PI * 2) + Math.PI * 2) %
              (Math.PI * 2);
          }
          if (p.moons && p.moons.length > 0) {
            for (let mIdx = 0; mIdx < p.moons.length; mIdx += 1) {
              const m = p.moons[mIdx];
              m.angle += m.angularSpeed * 6.0 * dtYears;
              const nodeRate =
                m.nodalPrecessionRate ?? computeDefaultNodalPrecessionRate(m.angularSpeed);
              m.ascendingNode = (m.ascendingNode ?? 0) + nodeRate * 6.0 * dtYears;
              if (m.tidallyLocked) {
                m.axialSpinAngle = (((-m.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
              } else {
                const rawMRot = m.axialRotationPeriodHours ?? 28;
                const mSign = rawMRot < 0 ? -1 : 1;
                const mRotHours =
                  mSign *
                  Math.max(
                    MIN_ROTATION_PERIOD_HOURS,
                    Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(rawMRot))
                  );
                const mSpinDelta = (dtRealSec / (mRotHours * 3600)) * Math.PI * 2;
                m.axialSpinAngle =
                  (((m.axialSpinAngle ?? 0) + mSpinDelta) % (Math.PI * 2) + Math.PI * 2) %
                  (Math.PI * 2);
              }
            }
          }
        }
      }
      this.stepBinaryStarOrbits(6.0 * dtYears);

      if (this.direction === 1) {
        this.stepRocheDisruption(clampedReal, 1.0);
        if (dtMyr > 1e-12) {
          if (dtMyr > 1e-9) {
            this.stepPhysics(dtMyr, 0, false);
            this.flushBackgroundGalaxySync(clampedReal);
          }
          this.currentTime += dtMyr;
          this.maxTime = Math.max(this.maxTime, this.currentTime);
        }
      } else if (this.direction === -1) {
        this.currentTime = Math.max(0, this.currentTime + dtMyr);
      }
      this.renderDirty = true;
      return;
    }

    const dtMyr = clampedReal * BASE_MYR_PER_SEC * this.speed;

    if (this.direction === -1) {
      const nextT = Math.max(0, this.currentTime - dtMyr);
      this.seekToTime(nextT);
      if (nextT <= 1e-7) {
        this.isPlaying = false;
        this.direction = 1;
      }
      return;
    }

    if (this.currentTime < this.maxTime - 1e-5) {
      const nextT = Math.min(this.maxTime, this.currentTime + dtMyr);
      this.seekToTime(nextT);
      return;
    }

    const totalPhysDt = dtMyr / MYR_PER_PHYSICS_UNIT;
    const subSteps = Math.min(18, Math.max(1, Math.ceil(totalPhysDt / 0.025)));
    const subMyr = dtMyr / subSteps;
    const visualPlanetDt =
      Math.min(0.32, Math.max(0.00015, clampedReal * Math.pow(Math.max(0.0001, this.speed), 0.35))) /
      subSteps;

    for (let s = 0; s < subSteps; s += 1) {
      this.stepPhysics(subMyr, visualPlanetDt);
    }
    this.stepRocheDisruption(
      clampedReal,
      Math.min(2.2, Math.max(0.8, Math.pow(Math.max(0.1, this.speed), 0.15)))
    );
    this.flushBackgroundGalaxySync(clampedReal);

    this.currentTime += dtMyr;
    this.maxTime = this.currentTime;

    if (this.autoStarFormation) {
      this.stepAutoStarFormation(dtMyr);
    }

    this.keyframeRealAccumSec += clampedReal;
    if (this.keyframeRealAccumSec >= KEYFRAME_REAL_INTERVAL_SEC) {
      this.keyframeRealAccumSec = 0;
      this.pushKeyframe(this.currentTime);
    }
  }

  public stepByDelta(dtMyr: number): void {
    if (dtMyr < 0) {
      this.seekToTime(Math.max(0, this.currentTime + dtMyr));
      return;
    }
    if (this.currentTime < this.maxTime - 1e-5) {
      this.seekToTime(Math.min(this.maxTime, this.currentTime + dtMyr));
      return;
    }
    const totalPhysDt = dtMyr / MYR_PER_PHYSICS_UNIT;
    const subSteps = Math.min(24, Math.max(1, Math.ceil(totalPhysDt / 0.025)));
    const subMyr = dtMyr / subSteps;
    for (let s = 0; s < subSteps; s += 1) {
      this.stepPhysics(subMyr, 0.08 / subSteps);
    }
    this.flushBackgroundGalaxySync(0.05);
    this.currentTime += dtMyr;
    this.maxTime = this.currentTime;
    if (this.autoStarFormation) {
      this.stepAutoStarFormation(dtMyr);
    }
    this.pushKeyframe(this.currentTime);
  }

  public setExpansionEnabled(enabled: boolean): void {
    this.truncateFutureIfBranched();
    this.cosmology.expansionEnabled = enabled;
  }

  public setDarkEnergyDensity(omegaLambda: number): void {
    this.truncateFutureIfBranched();
    this.cosmology.darkEnergyDensity = Math.max(0, Math.min(2.4, omegaLambda));
  }

  public setSpeed(speed: number): void {
    this.speed = Math.max(MIN_TIME_SPEED, Math.min(MAX_TIME_SPEED, speed));
  }

  public setPlanetTimeSpeed(secPerSec: number): void {
    this.planetTimeSpeedSecPerSec = Math.max(
      MIN_PLANET_TIME_SPEED,
      Math.min(MAX_PLANET_TIME_SPEED, secPerSec)
    );
  }

  private computeGalaxyGridAcceleration(dtMyr: number): void {
    const gCount = this.galaxies.length;
    if (gCount === 0) return;

    this.ensureGalaxyBuffers(gCount);
    this.gridCellMap.clear();
    for (let c = 0; c < this.gridCellList.length; c += 1) {
      this.gridCellList[c].indices.length = 0;
    }
    this.gridCellList.length = 0;
    this.pendingMergePairs.length = 0;

    for (let i = 0; i < gCount; i += 1) {
      const g = this.galaxies[i];
      this.gaxBuf[i] = 0;
      this.gayBuf[i] = 0;
      this.gazBuf[i] = 0;
      this.interactingNeighborIdx[i] = -1;

      const cx = Math.floor(g.x / CELL_SIZE);
      const cy = Math.floor(g.y / CELL_SIZE);
      const cz = Math.floor(g.z / CELL_SIZE);
      const key = (cx + 500) * 1000000 + (cy + 500) * 1000 + (cz + 500);
      let cell = this.gridCellMap.get(key);
      if (!cell) {
        const poolIdx = this.gridCellList.length;
        cell = this.gridCellPool[poolIdx];
        if (!cell) {
          cell = { cx, cy, cz, mass: 0, mx: 0, my: 0, mz: 0, indices: [] };
          this.gridCellPool.push(cell);
        } else {
          cell.cx = cx;
          cell.cy = cy;
          cell.cz = cz;
          cell.mass = 0;
          cell.mx = 0;
          cell.my = 0;
          cell.mz = 0;
        }
        this.gridCellMap.set(key, cell);
        this.gridCellList.push(cell);
      }
      cell.indices.push(i);
    }

    // Cosmological Principle & Local Peculiar Gravity + Chandrasekhar Dynamical Friction & Multi-Stage Coalescence
    for (let i = 0; i < gCount; i += 1) {
      const ga = this.galaxies[i];
      const gcx = Math.floor(ga.x / CELL_SIZE);
      const gcy = Math.floor(ga.y / CELL_SIZE);
      const gcz = Math.floor(ga.z / CELL_SIZE);

      const mA = ga.mass + ga.darkMatterMass * 0.55;
      let ax = 0;
      let ay = 0;
      let az = 0;
      let closestInteractingIdx = -1;
      let closestInteractingDSq = Infinity;
      let closestDist = Infinity;
      let peakTidalStr = 0;
      let closestVEscSq = 1;
      let closestVRelSq = 999;

      for (let dcx = -1; dcx <= 1; dcx += 1) {
        for (let dcy = -1; dcy <= 1; dcy += 1) {
          for (let dcz = -1; dcz <= 1; dcz += 1) {
            const key = (gcx + dcx + 500) * 1000000 + (gcy + dcy + 500) * 1000 + (gcz + dcz + 500);
            const cell = this.gridCellMap.get(key);
            if (!cell) continue;
            const list = cell.indices;

            for (let k = 0; k < list.length; k += 1) {
              const j = list[k];
              if (j === i) continue;
              const gb = this.galaxies[j];
              const dx = gb.x - ga.x;
              const dy = gb.y - ga.y;
              const dz = gb.z - ga.z;
              const rSqRaw = dx * dx + dy * dy + dz * dz;

              const sumR = ga.radius + gb.radius;
              const rCut = Math.min(MAX_GAL_INTERACT_DIST, Math.max(64, 2.55 * sumR));
              if (rSqRaw >= rCut * rCut) continue;

              const r = Math.sqrt(rSqRaw);
              const mB = gb.mass + gb.darkMatterMass * 0.55;
              const softSq = sumR * sumR * 0.22 + 110;
              const distSq = rSqRaw + softSq;

              if (r < rCut * 0.94 && rSqRaw < closestInteractingDSq) {
                closestInteractingDSq = rSqRaw;
                closestInteractingIdx = j;
                closestDist = r;
                closestVRelSq =
                  (ga.vx - gb.vx) ** 2 + (ga.vy - gb.vy) ** 2 + (ga.vz - gb.vz) ** 2;
                closestVEscSq = (2.15 * G_GAL_BULK * (mA + mB)) / Math.sqrt(distSq);
              }

              // Smooth flat-plateau + C1 screening taper (zero force beyond rCut)
              const rPlateau = rCut * 0.72;
              let taper = 1.0;
              if (r > rPlateau) {
                const u = (r - rPlateau) / Math.max(1e-4, rCut - rPlateau);
                taper = (1 - u) * (1 - u);
              }

              const f = (G_GAL_BULK * mB * taper) / (distSq * Math.sqrt(distSq));
              ax += dx * f;
              ay += dy * f;
              az += dz * f;

              // True NFW-weighted Chandrasekhar Dynamical Friction during overlapping halos
              const haloOverlap = Math.min(rCut, 1.22 * (ga.haloRadius + gb.haloRadius));
              if (r < haloOverlap) {
                const rs = Math.max(4, Math.max(ga.haloRadius, gb.haloRadius) / 6.5);
                const xNfw = Math.max(0.18, r / rs);
                const nfwDensityFactor = 1.0 / (xNfw * (1 + xNfw) * (1 + xNfw));
                const overlapFrac = 1 - r / Math.max(1, haloOverlap);
                const coalescingBoost =
                  ga.mergerStage === 'coalescing' && gb.mergerPartnerId === ga.id ? 2.4 : 1.0;
                const dfCoeff =
                  0.095 *
                  coalescingBoost *
                  Math.min(1.6, 0.35 + nfwDensityFactor * 1.1) *
                  overlapFrac *
                  (mB / Math.max(1, mA + mB));

                ax -= (ga.vx - gb.vx) * dfCoeff;
                ay -= (ga.vy - gb.vy) * dfCoeff;
                az -= (ga.vz - gb.vz) * dfCoeff;

                const tidalVal = Math.min(
                  1.0,
                  (mB / Math.max(1, mA)) * Math.pow(ga.radius / Math.max(ga.radius * 0.45, r), 2.1) * 0.65
                );
                if (tidalVal > peakTidalStr) peakTidalStr = tidalVal;
              }
            }
          }
        }
      }

      this.gaxBuf[i] = ax;
      this.gayBuf[i] = ay;
      this.gazBuf[i] = az;
      this.interactingNeighborIdx[i] = closestInteractingIdx;

      // Multi-stage merger state machine (never instant disappearance on first contact!)
      if (closestInteractingIdx >= 0) {
        const partner = this.galaxies[closestInteractingIdx];
        const sumR = ga.radius + partner.radius;
        const prevSep = ga.prevSep ?? closestDist;
        const slope = closestDist - prevSep;
        const prevSlope = ga.prevSepSlope ?? slope;

        // Pericenter passage detection -> tidal shock & heating
        if (prevSlope < 0 && slope >= 0 && closestDist < 0.85 * sumR) {
          ga.pericenterCount = (ga.pericenterCount ?? 0) + 1;
          ga.tidalHeat = Math.min(1.0, (ga.tidalHeat ?? 0) + 0.28);
          ga.starFormationRate = Math.min(1.85, ga.starFormationRate + 0.25);
        }

        ga.prevSep = closestDist;
        ga.prevSepSlope = slope;
        ga.mergerPartnerId = partner.id;
        ga.tidalHeat = Math.min(
          1.0,
          Math.max(ga.tidalHeat ?? 0, peakTidalStr * 0.82) + dtMyr * 0.00055 * peakTidalStr
        );

        const peri = ga.pericenterCount ?? 0;
        const readyToCoalesce =
          (peri >= 2 && closestDist < 0.42 * sumR) ||
          (closestDist < 0.24 * sumR && closestVRelSq < 0.48 * closestVEscSq);

        if (readyToCoalesce || ga.mergerStage === 'coalescing') {
          ga.mergerStage = 'coalescing';
          // Gradual ~190 Myr Violent Relaxation coalescence ramp
          const nextProg = Math.min(1.0, (ga.mergerProgress ?? 0) + dtMyr / 190.0);
          ga.mergerProgress = nextProg;

          if (
            i < closestInteractingIdx &&
            this.currentTime >= 60 &&
            nextProg >= 1.0 &&
            closestDist < Math.max(3.2, 0.16 * sumR)
          ) {
            this.pendingMergePairs.push([i, closestInteractingIdx]);
          }
        } else if (peri >= 1) {
          ga.mergerStage = 'inspiraling';
        } else {
          ga.mergerStage = 'encounter';
        }
      } else {
        ga.mergerPartnerId = null;
        ga.prevSep = undefined;
        ga.prevSepSlope = undefined;
        if (ga.mergerStage !== 'coalescing') {
          ga.mergerStage = 'none';
          ga.tidalHeat = Math.max(0, (ga.tidalHeat ?? 0) - dtMyr * 0.00035);
          ga.mergerProgress = Math.max(0, (ga.mergerProgress ?? 0) - dtMyr * 0.001);
        }
      }
    }
  }

  private resolvePendingGalaxyMergers(): void {
    if (this.pendingMergePairs.length === 0) return;

    // Ensure all background galaxy member stars are translated to current host centers before transfer
    this.flushBackgroundGalaxySync(0);

    const absorbedIds = new Set<string>();
    const activeInStep = new Set<string>();

    for (let p = 0; p < this.pendingMergePairs.length; p += 1) {
      const [idxA, idxB] = this.pendingMergePairs[p];
      const ga = this.galaxies[idxA];
      const gb = this.galaxies[idxB];
      if (!ga || !gb) continue;
      if (activeInStep.has(ga.id) || activeInStep.has(gb.id)) continue;

      const mDynA = ga.mass + ga.darkMatterMass * 0.55;
      const mDynB = gb.mass + gb.darkMatterMass * 0.55;
      const host = mDynA >= mDynB ? ga : gb;
      const guest = mDynA >= mDynB ? gb : ga;
      const mHost = Math.max(mDynA, mDynB);
      const mGuest = Math.min(mDynA, mDynB);
      const mTot = Math.max(1, mHost + mGuest);

      activeInStep.add(host.id);
      activeInStep.add(guest.id);
      absorbedIds.add(guest.id);

      // Momentum & Center-of-Mass Conservation
      host.x = (host.x * mHost + guest.x * mGuest) / mTot;
      host.y = (host.y * mHost + guest.y * mGuest) / mTot;
      host.z = (host.z * mHost + guest.z * mGuest) / mTot;
      host.vx = (host.vx * mHost + guest.vx * mGuest) / mTot;
      host.vy = (host.vy * mHost + guest.vy * mGuest) / mTot;
      host.vz = (host.vz * mHost + guest.vz * mGuest) / mTot;

      // Toomre Merger Remnant Physics (Violent Relaxation completion)
      const stellarRatio = guest.mass / Math.max(1, host.mass);
      host.mass += guest.mass;
      host.darkMatterMass += guest.darkMatterMass * 0.92;
      host.gasReserve = Math.min(2400, host.gasReserve + guest.gasReserve * 0.85);
      host.mergedCount += guest.mergedCount;
      host.visualStarCount =
        (host.visualStarCount ?? host.starCount) + (guest.visualStarCount ?? guest.starCount);
      host.radius = Math.min(58, Math.cbrt(host.radius ** 3 + guest.radius ** 3 * 0.55));
      host.haloRadius = Math.max(host.haloRadius, host.radius * 2.25);
      host.starFormationRate = Math.min(1.8, host.starFormationRate + 0.35);
      host.mergerStage = 'none';
      host.mergerPartnerId = null;
      host.mergerProgress = 0;
      host.pericenterCount = 0;
      host.tidalHeat = Math.min(0.85, (host.tidalHeat ?? 0.3) * 0.75);

      if (stellarRatio > 0.32 && host.galaxyType !== 'elliptical') {
        host.galaxyType = 'elliptical';
        host.morphology = 'E_giant';
        host.barStrength = 0;
        host.bulgeFraction = 0.9;
        host.spurStrength = 0;
        const hostAge =
          host.formationAgeGyr ??
          getDefaultGalaxyFormationAgeGyr('E_giant', host.seed ?? hashString32(host.id));
        host.colorTint = describeGalaxyEpoch(hostAge).colorHex;
      }

      const hostMembers = this.galaxyStarMap.get(host.id) ?? [];
      for (let k = 0; k < hostMembers.length; k += 1) {
        const st = this.stars[hostMembers[k]];
        if (st?.isGalaxyCore) {
          st.x = host.x;
          st.y = host.y;
          st.z = host.z;
          st.vx = host.vx;
          st.vy = host.vy;
          st.vz = host.vz;
        }
      }

      const guestMembers = this.galaxyStarMap.get(guest.id) ?? [];
      for (let k = 0; k < guestMembers.length; k += 1) {
        const st = this.stars[guestMembers[k]];
        if (!st) continue;
        st.galaxyId = host.id;
        st.groupName = host.name;
        if (st.isGalaxyCore) {
          st.isGalaxyCore = false;
          st.name = `${guest.name} Core Remnant`;
        }
      }
      host.starCount += guestMembers.length;

      if (this.inspectedId === guest.id) {
        this.inspectedId = host.id;
      }
    }

    if (absorbedIds.size > 0) {
      this.galaxies = this.galaxies.filter((g) => !absorbedIds.has(g.id));
      this.rebuildIndices();
      this.rebuildCosmicFilaments();
      this.topologyDirty = true;
    }
    this.pendingMergePairs.length = 0;
  }

  private stepPhysics(dtMyr: number, visualPlanetDt: number, advanceEvolution = true): void {
    const dt = dtMyr / MYR_PER_PHYSICS_UNIT; // Dynamical physics time step
    this.poolRefreshCounter += 1;
    if (this.poolRefreshCounter >= 12) {
      this.poolRefreshCounter = 0;
      this.refreshFocalPool();
    }

    // 1. Friedmann Cosmic Expansion Scale Factor a(t) (in Gyr/physics units)
    let expansionRatio = 1.0;
    const dtGyr = dtMyr / 1000;
    if (this.cosmology.expansionEnabled) {
      const a = Math.max(0.25, this.cosmology.scaleFactor);
      const omegaM = 0.3;
      const omegaL = this.cosmology.darkEnergyDensity;
      const hubble = this.cosmology.hubbleRate * Math.sqrt(omegaM / (a * a * a) + omegaL + 0.02);
      this.lastHubbleParam = hubble;
      const newA = Math.min(18.0, a + a * hubble * dtGyr);
      expansionRatio = newA / a;
      this.cosmology.scaleFactor = newA;
      this.cosmology.redshift = Math.max(0, newA - 1.0);
    } else {
      this.lastHubbleParam = 0;
    }

    // 2. Free / Cluster Stars Direct Pairwise O(N^2) N-Body Gravity + Nearby Galaxy Pull
    const free = this.activeFreeStarIndices;
    const nFree = free.length;
    if (nFree > 0) {
      for (let i = 0; i < nFree; i += 1) {
        this.axBuf[i] = 0;
        this.ayBuf[i] = 0;
        this.azBuf[i] = 0;
      }

      for (let i = 0; i < nFree; i += 1) {
        const a = this.stars[free[i]];
        if (!a) continue;
        let axA = this.axBuf[i];
        let ayA = this.ayBuf[i];
        let azA = this.azBuf[i];

        for (let j = i + 1; j < nFree; j += 1) {
          const b = this.stars[free[j]];
          if (!b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const distSq = dx * dx + dy * dy + dz * dz + SOFT_SQ;
          const invDist3 = G_CONST / (distSq * Math.sqrt(distSq));
          const fOnA = b.mass * invDist3;
          const fOnB = a.mass * invDist3;
          axA += dx * fOnA;
          ayA += dy * fOnA;
          azA += dz * fOnA;
          this.axBuf[j] -= dx * fOnB;
          this.ayBuf[j] -= dy * fOnB;
          this.azBuf[j] -= dz * fOnB;
        }
        this.axBuf[i] = axA;
        this.ayBuf[i] = ayA;
        this.azBuf[i] = azA;
      }

      for (let i = 0; i < nFree; i += 1) {
        const s = this.stars[free[i]];
        if (!s) continue;
        for (let gIdx = 0; gIdx < this.galaxies.length; gIdx += 1) {
          const g = this.galaxies[gIdx];
          if (!this.focalGalaxyIds.has(g.id)) continue;
          const dx = g.x - s.x;
          const dy = g.y - s.y;
          const dz = g.z - s.z;
          const rSqRaw = dx * dx + dy * dy + dz * dz;
          const haloRange = g.haloRadius * 3.0;
          if (rSqRaw < haloRange * haloRange) {
            const r = Math.sqrt(rSqRaw);
            if (r > 0.05) {
              const mEnc = galaxyEnclosedMass(g, r);
              const dSq = rSqRaw + SOFT_GAL_INTERNAL_SQ;
              const f = (G_CONST * mEnc) / (dSq * Math.sqrt(dSq));
              this.axBuf[i] += dx * f;
              this.ayBuf[i] += dy * f;
              this.azBuf[i] += dz * f;
            }
          }
        }
        s.vx += this.axBuf[i] * dt;
        s.vy += this.ayBuf[i] * dt;
        s.vz += this.azBuf[i] * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
      }
    }

    // 3. Galaxy Bulk Dynamics (Spatial Grid + Leapfrog) & Focal Galactic Mean-Field Orbits
    const gCount = this.galaxies.length;
    if (gCount > 0) {
      this.computeGalaxyGridAcceleration(dtMyr);
      const expandDelta = expansionRatio - 1.0;

      for (let i = 0; i < gCount; i += 1) {
        const g = this.galaxies[i];
        const prevGx = g.x;
        const prevGy = g.y;
        const prevGz = g.z;
        const dvx = this.gaxBuf[i] * dt;
        const dvy = this.gayBuf[i] * dt;
        const dvz = this.gazBuf[i] * dt;

        // Symplectic velocity-Verlet / leapfrog half-kick-drift
        const midVx = g.vx + dvx * 0.5;
        const midVy = g.vy + dvy * 0.5;
        const midVz = g.vz + dvz * 0.5;
        g.vx += dvx;
        g.vy += dvy;
        g.vz += dvz;
        g.x += midVx * dt;
        g.y += midVy * dt;
        g.z += midVz * dt;

        if (expandDelta > 0 && this.interactingNeighborIdx[i] < 0) {
          // Only gravitationally unbound structures follow cosmological Hubble expansion + Hubble drag
          g.x += g.x * expandDelta;
          g.y += g.y * expandDelta;
          g.z += g.z * expandDelta;
          const hubbleDrag = Math.max(0.95, 1 - 1.4 * this.lastHubbleParam * dtGyr);
          g.vx *= hubbleDrag;
          g.vy *= hubbleDrag;
          g.vz *= hubbleDrag;
        }

        const dxBulk = g.x - prevGx;
        const dyBulk = g.y - prevGy;
        const dzBulk = g.z - prevGz;
        const morph = resolveGalaxyMorphology(g);
        const spinSign = morph === 'E_giant' || morph === 'dSph_ultracompact' ? 0.1 : 1.0;
        const rRef = Math.max(3.5, g.radius * 0.52);
        const mRef = galaxyEnclosedMass(g, rRef);
        this.galSpinPhase[i] +=
          spinSign * Math.sqrt((G_CONST * mRef) / (rRef * rRef * rRef)) * dt;

        if (this.focalGalaxyIds.has(g.id)) {
          const members = this.galaxyStarMap.get(g.id) ?? [];
          const interactingIdx = this.interactingNeighborIdx[i];
          const partner = interactingIdx >= 0 ? this.galaxies[interactingIdx] : null;
          const isSpiralDiskGal = isSpiralDiskMorphology(morph);
          const basis = buildDiskBasis(g.spinAxis);
          const clusters = isMajorGalaxy(g) ? getMajorGalaxyClusters(g) : [];
          const numArms = Math.max(2, g.spiralArms ?? 3);
          const pitch =
            g.pitchAngle ?? getMorphologyDefaults(morph, g.seed ?? hashString32(g.id)).pitchAngle;
          const phiPattern = LIN_SHU_OMEGA_PATTERN * this.galSpinPhase[i];
          const waveCoherence =
            Math.max(0.05, 1 - (g.tidalHeat ?? 0) * 0.68) *
            Math.max(0.05, 1 - (g.mergerProgress ?? 0) * 0.85);

          for (let k = 0; k < members.length; k += 1) {
            const st = this.stars[members[k]];
            if (!st) continue;

            if (st.isGalaxyCore) {
              st.x = g.x;
              st.y = g.y;
              st.z = g.z;
              st.vx = g.vx;
              st.vy = g.vy;
              st.vz = g.vz;
              continue;
            }

            // Move star smoothly in host comoving frame + integrate internal relative velocity
            st.x += dxBulk;
            st.y += dyBulk;
            st.z += dzBulk;
            st.vx += dvx;
            st.vy += dvy;
            st.vz += dvz;

            // Relative position & velocity to updated galaxy center
            const rx = st.x - g.x;
            const ry = st.y - g.y;
            const rz = st.z - g.z;
            let rvx = st.vx - g.vx;
            let rvy = st.vy - g.vy;
            let rvz = st.vz - g.vz;

            // Symplectic Drift 1 (half step)
            const halfDt = dt * 0.5;
            const rxMid = rx + rvx * halfDt;
            const ryMid = ry + rvy * halfDt;
            const rzMid = rz + rvz * halfDt;

            const rSqRaw = rxMid * rxMid + ryMid * ryMid + rzMid * rzMid;
            const r = Math.sqrt(rSqRaw);
            const mEnc = galaxyEnclosedMass(g, r);
            const dSq = rSqRaw + SOFT_GAL_INTERNAL_SQ;
            const fHost = (G_CONST * mEnc) / (dSq * Math.sqrt(dSq));

            let axRel = -rxMid * fHost;
            let ayRel = -ryMid * fHost;
            let azRel = -rzMid * fHost;

            const comp: StellarComponent =
              st.stellarComponent ?? (g.galaxyType === 'elliptical' ? 'elliptical' : 'disk');

            // Component-aware 3D physics:
            // ONLY 'disk' stars receive vertical thin-disk flattening & Lin-Shu spiral density wave torque!
            // Bulge, Halo, Elliptical, and Globular Cluster stars remain strictly 3D!
            if (comp === 'disk' && isSpiralDiskGal) {
              const hRel =
                rxMid * g.spinAxis[0] + ryMid * g.spinAxis[1] + rzMid * g.spinAxis[2];
              const vRest = -fHost * 1.45 * hRel;
              axRel += g.spinAxis[0] * vRest;
              ayRel += g.spinAxis[1] * vRest;
              azRel += g.spinAxis[2] * vRest;

              // Lin-Shu m-arm + feathered spur density wave gravitational perturbation
              const lx = rxMid * basis.ux + ryMid * basis.uy + rzMid * basis.uz;
              const lz = rxMid * basis.vx + ryMid * basis.vy + rzMid * basis.vz;
              const rDisk = Math.hypot(lx, lz);
              if (rDisk > g.radius * 0.1 && rDisk < g.radius * 1.28 && waveCoherence > 0.06) {
                const rNormDisk = rDisk / Math.max(1, g.radius);
                const theta = Math.atan2(lz, lx);
                const isBarredGal = morph === 'SB_barred' && (g.barStrength ?? 0) > 0.15;
                const uLog = computeSpiralLogCoord(rNormDisk, isBarredGal);
                const armPhase = numArms * (theta - phiPattern + pitch * uLog);
                const mainCrest = Math.pow(Math.max(0, 0.5 + 0.5 * Math.cos(armPhase)), 2.6);
                const spurFreq = numArms * 2 + 1;
                const spurPhase =
                  spurFreq * (theta - phiPattern + pitch * 1.24 * uLog) +
                  Math.sin(rNormDisk * 5.2) * 0.28;
                const spurGain = morph === 'SA_flocculent' ? 0.34 : 0.22;
                const tSpur = Math.max(0, Math.min(1, (rNormDisk - 0.28) / 0.4));
                const spurEnv = tSpur * tSpur * (3 - 2 * tSpur) * (1.0 - mainCrest * 0.68);
                let armBlend = 1.0;
                if (isBarredGal) {
                  const tBar = Math.max(0, Math.min(1, (rNormDisk - 0.18) / 0.24));
                  armBlend = tBar * tBar * (3 - 2 * tBar);
                }

                const amp = 0.088 * waveCoherence * (r * fHost);
                const waveTan =
                  -(Math.sin(armPhase) * armBlend + Math.sin(spurPhase) * spurGain * spurEnv) *
                  amp;
                const waveRad =
                  (Math.cos(armPhase) * armBlend + Math.cos(spurPhase) * spurGain * spurEnv) *
                  amp *
                  0.32;
                const rxUnit = lx / rDisk;
                const rzUnit = lz / rDisk;
                const radX = rxUnit * basis.ux + rzUnit * basis.vx;
                const radY = rxUnit * basis.uy + rzUnit * basis.vy;
                const radZ = rxUnit * basis.uz + rzUnit * basis.vz;
                const txDisk = -rzUnit * basis.ux + rxUnit * basis.vx;
                const tyDisk = -rzUnit * basis.uy + rxUnit * basis.vy;
                const tzDisk = -rzUnit * basis.uz + rxUnit * basis.vz;
                axRel += txDisk * waveTan + radX * waveRad;
                ayRel += tyDisk * waveTan + radY * waveRad;
                azRel += tzDisk * waveTan + radZ * waveRad;
              }
            } else if (comp === 'globular' && st.clusterIdx !== undefined) {
              // 3D Plummer self-gravity binding toward orbiting globular cluster core
              const c = clusters[st.clusterIdx % Math.max(1, clusters.length)];
              if (c) {
                const thetaC = c.angleCluster + this.galSpinPhase[i] * c.omegaScale;
                const clx = Math.cos(thetaC) * c.rCluster;
                const clz = Math.sin(thetaC) * c.rCluster;
                const cxRel = clx * basis.ux + c.yCluster * g.spinAxis[0] + clz * basis.vx;
                const cyRel = clx * basis.uy + c.yCluster * g.spinAxis[1] + clz * basis.vy;
                const czRel = clx * basis.uz + c.yCluster * g.spinAxis[2] + clz * basis.vz;
                const dcx = cxRel - rxMid;
                const dcy = cyRel - ryMid;
                const dcz = czRel - rzMid;
                const dcSq = dcx * dcx + dcy * dcy + dcz * dcz + Math.max(0.08, c.clusterRadius * 0.25) ** 2;
                const fCluster = 14.5 / (dcSq * Math.sqrt(dcSq));
                axRel += dcx * fCluster;
                ayRel += dcy * fCluster;
                azRel += dcz * fCluster;
              }
            }

            // Real Tidal Gravity from merging / passing neighbor galaxy (produces tidal tails!)
            if (partner) {
              const px = partner.x - (g.x + rxMid);
              const py = partner.y - (g.y + ryMid);
              const pz = partner.z - (g.z + rzMid);
              const pSq = px * px + py * py + pz * pz + 16.0;
              const fP =
                (G_TIDAL * (partner.mass + partner.darkMatterMass * 0.45)) / (pSq * Math.sqrt(pSq));
              const gxP = partner.x - g.x;
              const gyP = partner.y - g.y;
              const gzP = partner.z - g.z;
              const gPSq =
                gxP * gxP +
                gyP * gyP +
                gzP * gzP +
                (g.radius + partner.radius) ** 2 * 0.22 +
                120;
              const fHostP =
                (G_TIDAL * (partner.mass + partner.darkMatterMass * 0.45)) /
                (gPSq * Math.sqrt(gPSq));
              axRel += px * fP - gxP * fHostP;
              ayRel += py * fP - gyP * fHostP;
              azRel += pz * fP - gzP * fHostP;
            }

            // Kick + Drift 2 (exact Symplectic Leapfrog)
            rvx += axRel * dt;
            rvy += ayRel * dt;
            rvz += azRel * dt;

            st.vx = g.vx + rvx;
            st.vy = g.vy + rvy;
            st.vz = g.vz + rvz;
            st.x = g.x + rxMid + rvx * halfDt;
            st.y = g.y + ryMid + rvy * halfDt;
            st.z = g.z + rzMid + rvz * halfDt;
          }

          this.galSyncedX[i] = g.x;
          this.galSyncedY[i] = g.y;
          this.galSyncedZ[i] = g.z;
          this.galOrbitAccumPhys[i] = 0;
        } else {
          // Distant Cosmic Web galaxy: defer star translation + exact Rodrigues rotation until end of frame!
          this.galOrbitAccumPhys[i] += dt;
        }
      }

      if (this.pendingMergePairs.length > 0) {
        this.resolvePendingGalaxyMergers();
      }
    }

    // 4. Real-Time Stellar Evolution, Planetary Orbits & Focal Trails
    this.freeStarSet.clear();
    for (let i = 0; i < nFree; i += 1) {
      this.freeStarSet.add(free[i]);
    }
    const hasFree = nFree > 0;
    for (let i = 0; i < this.stars.length; i += 1) {
      const s = this.stars[i];
      if (s.planets.length > 0 && visualPlanetDt > 0) {
        for (let pIdx = 0; pIdx < s.planets.length; pIdx += 1) {
          const planet = s.planets[pIdx];
          planet.angle += planet.angularSpeed * visualPlanetDt;
          if (planet.tidallyLocked) {
            planet.axialSpinAngle =
              (((-planet.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          } else {
            const rawRot =
              planet.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(planet.planetType);
            const sign = rawRot < 0 ? -1 : 1;
            const absRot = Math.max(
              MIN_ROTATION_PERIOD_HOURS,
              Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(rawRot))
            );
            const rateScale = 24 / (sign * absRot);
            planet.axialSpinAngle =
              (((planet.axialSpinAngle ?? 0) + visualPlanetDt * rateScale * 2.2) % (Math.PI * 2) +
                Math.PI * 2) %
              (Math.PI * 2);
          }
          if (planet.moons && planet.moons.length > 0) {
            for (let mIdx = 0; mIdx < planet.moons.length; mIdx += 1) {
              const m = planet.moons[mIdx];
              m.angle += m.angularSpeed * visualPlanetDt;
              if (m.tidallyLocked) {
                m.axialSpinAngle = (((-m.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
              } else {
                const rawMRot = m.axialRotationPeriodHours ?? 28;
                const mSign = rawMRot < 0 ? -1 : 1;
                const mAbsRot = Math.max(
                  MIN_ROTATION_PERIOD_HOURS,
                  Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(rawMRot))
                );
                const mRate = 24 / (mSign * mAbsRot);
                m.axialSpinAngle =
                  (((m.axialSpinAngle ?? 0) + visualPlanetDt * mRate * 2.2) % (Math.PI * 2) +
                    Math.PI * 2) %
                  (Math.PI * 2);
              }
            }
          }
        }
      }

      if (
        (hasFree && this.freeStarSet.has(i)) ||
        (s.galaxyId && this.focalGalaxyIds.has(s.galaxyId))
      ) {
        if (s.trail.length === 0 || Math.random() < 0.25) {
          s.trail.push(s.x, s.y, s.z);
          if (s.trail.length > MAX_TRAIL_POINTS * 3) {
            s.trail.splice(0, 3);
          }
        }
      }

      if (!advanceEvolution) continue;

      s.age += dtMyr;
      if (s.isNewlyFormed && s.age > 6.5) {
        s.isNewlyFormed = false;
      }

      if (s.stage === 'main_sequence' && s.age >= s.lifespan * 0.72 && s.lifespan < 400000) {
        if (s.mass >= 8.0) {
          s.stage = 'supergiant';
          s.temperature = s.mass >= 20 ? 11500 : 3550;
          s.spectralClass = temperatureToSpectralClass(s.temperature);
          s.colorHex = temperatureToColorHex(s.temperature);
        } else {
          s.stage = 'red_giant';
          s.temperature = 3250;
          s.spectralClass = temperatureToSpectralClass(s.temperature);
          s.colorHex = temperatureToColorHex(s.temperature);
        }
        s.rgbCache = hexToRgbUnit(s.colorHex);
      } else if (s.stage === 'red_giant') {
        const prog = Math.min(1, Math.max(0, (s.age - s.lifespan * 0.72) / (s.lifespan * 0.28)));
        s.radius = Math.min(0.011, Math.max(s.baseRadius * 2.1, s.baseRadius * (2.1 + prog * 2.4)));
        if (s.age >= s.lifespan) {
          if (s.mass >= 8.0) {
            s.stage = 'supergiant';
            s.temperature = 3500;
            s.colorHex = temperatureToColorHex(3500);
            s.rgbCache = hexToRgbUnit(s.colorHex);
          } else {
            s.stage = 'white_dwarf';
            s.radius = Math.max(0.00028, s.baseRadius * 0.36);
            s.temperature = 26000;
            s.spectralClass = temperatureToSpectralClass(s.temperature);
            s.colorHex = temperatureToColorHex(s.temperature);
            s.rgbCache = hexToRgbUnit(s.colorHex);
          }
        }
      } else if (s.stage === 'supergiant') {
        const prog = Math.min(1, Math.max(0, (s.age - s.lifespan * 0.72) / (s.lifespan * 0.28)));
        s.radius = Math.min(0.018, Math.max(s.baseRadius * 2.8, s.baseRadius * (2.8 + prog * 3.1)));
        if (s.age >= s.lifespan) {
          s.stage = 'supernova';
          s.supernovaTimer = 0.001;
          s.temperature = 95000;
          s.spectralClass = 'O';
          s.colorHex = '#CBE8FF';
          s.rgbCache = hexToRgbUnit(s.colorHex);
        }
      } else if (s.stage === 'supernova') {
        s.supernovaTimer += dtMyr;
        const snDuration = 0.14; // Myr (~2.8s at 1x)
        s.radius =
          s.baseRadius *
          (1.2 + Math.sin(Math.min(1, s.supernovaTimer / snDuration) * Math.PI) * 2.4);
        if (s.supernovaTimer >= snDuration) {
          if (s.mass >= 20) {
            s.stage = 'black_hole';
            s.spectralClass = 'BH';
            s.radius = s.isGalaxyCore ? 0.012 : 0.00055;
            s.baseRadius = s.radius;
            s.colorHex = s.isGalaxyCore ? '#F59E0B' : '#334155';
            s.temperature = 0;
          } else {
            s.stage = 'neutron_star';
            s.spectralClass = 'NS';
            s.radius = 0.00045;
            s.baseRadius = 0.00045;
            s.colorHex = '#67E8F9';
            s.temperature = 550000;
          }
          s.rgbCache = hexToRgbUnit(s.colorHex);
          s.supernovaTimer = 0;
        }
      }
    }

    if (visualPlanetDt > 0) {
      this.stepBinaryStarOrbits(visualPlanetDt);
    }

    if (expansionRatio !== 1.0) {
      this.filamentsDirty = true;
    }
    this.renderDirty = true;
  }

  /**
   * Translates all non-focal distant Cosmic Web galaxy member stars by exact net center delta,
   * and advances 1/8th of them per frame using exact energy-conserving Rodrigues rotation.
   */
  private flushBackgroundGalaxySync(_realDeltaSec: number): void {
    const gCount = this.galaxies.length;
    if (gCount === 0) return;

    this.framePhase = (this.framePhase + 1) & 7;

    for (let i = 0; i < gCount; i += 1) {
      const g = this.galaxies[i];
      if (this.focalGalaxyIds.has(g.id)) continue;

      const dx = g.x - this.galSyncedX[i];
      const dy = g.y - this.galSyncedY[i];
      const dz = g.z - this.galSyncedZ[i];
      const rotateSlice = (i & 7) === this.framePhase && this.galOrbitAccumPhys[i] > 1e-6;

      if (Math.abs(dx) < 1e-7 && Math.abs(dy) < 1e-7 && Math.abs(dz) < 1e-7 && !rotateSlice) {
        continue;
      }

      const members = this.galaxyStarMap.get(g.id);
      if (!members) continue;

      if (rotateSlice) {
        const dtRot = this.galOrbitAccumPhys[i];
        this.galOrbitAccumPhys[i] = 0;
        const kx = g.spinAxis[0];
        const ky = g.spinAxis[1];
        const kz = g.spinAxis[2];
        const morph = resolveGalaxyMorphology(g);
        const spinSign = morph === 'E_giant' || morph === 'dSph_ultracompact' ? 0.1 : 1.0;

        for (let k = 0; k < members.length; k += 1) {
          const st = this.stars[members[k]];
          if (!st) continue;
          if (st.isGalaxyCore) {
            st.x = g.x;
            st.y = g.y;
            st.z = g.z;
            st.vx = g.vx;
            st.vy = g.vy;
            st.vz = g.vz;
            continue;
          }

          const rx = st.x + dx - g.x;
          const ry = st.y + dy - g.y;
          const rz = st.z + dz - g.z;
          const rSq = rx * rx + ry * ry + rz * rz + 0.5;
          const r = Math.sqrt(rSq);
          const mEnc = galaxyEnclosedMass(g, r);
          const omega =
            spinSign * Math.sqrt((G_CONST * mEnc) / (rSq * Math.max(1.2, r)));
          const theta = omega * dtRot;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const oneMinusCos = 1 - cosT;
          const kDotR = kx * rx + ky * ry + kz * rz;

          const crossX = ky * rz - kz * ry;
          const crossY = kz * rx - kx * rz;
          const crossZ = kx * ry - ky * rx;

          st.x = g.x + rx * cosT + crossX * sinT + kx * kDotR * oneMinusCos;
          st.y = g.y + ry * cosT + crossY * sinT + ky * kDotR * oneMinusCos;
          st.z = g.z + rz * cosT + crossZ * sinT + kz * kDotR * oneMinusCos;

          const rvx = st.vx - g.vx;
          const rvy = st.vy - g.vy;
          const rvz = st.vz - g.vz;
          const kDotV = kx * rvx + ky * rvy + kz * rvz;
          const crossVx = ky * rvz - kz * rvy;
          const crossVy = kz * rvx - kx * rvz;
          const crossVz = kx * rvy - ky * rvx;

          st.vx = g.vx + rvx * cosT + crossVx * sinT + kx * kDotV * oneMinusCos;
          st.vy = g.vy + rvy * cosT + crossVy * sinT + ky * kDotV * oneMinusCos;
          st.vz = g.vz + rvz * cosT + crossVz * sinT + kz * kDotV * oneMinusCos;
        }
      } else {
        for (let k = 0; k < members.length; k += 1) {
          const st = this.stars[members[k]];
          if (!st) continue;
          st.x += dx;
          st.y += dy;
          st.z += dz;
        }
      }

      this.galSyncedX[i] = g.x;
      this.galSyncedY[i] = g.y;
      this.galSyncedZ[i] = g.z;
    }

    this.renderDirty = true;
  }

  // --- Internal Galaxy Star Formation (Fast relative to galactic merger timescales) ---

  private stepAutoStarFormation(dtMyr: number): void {
    this.starFormationCooldownMyr += dtMyr;
    // Triggers ~every 1.2s at 1x speed (0.06 Myr), rapid starburst at higher speeds
    if (this.starFormationCooldownMyr < 0.06) return;
    const burstsBudget = Math.min(4, Math.floor(this.starFormationCooldownMyr / 0.06));
    this.starFormationCooldownMyr = 0;

    if (this.stars.length >= MAX_TOTAL_STARS - 50) return;

    let bornAny = false;
    let spawnedThisTick = 0;

    for (let i = 0; i < this.galaxies.length; i += 1) {
      const g = this.galaxies[i];
      if (g.gasReserve < 4) continue;
      const isFocal = this.focalGalaxyIds.has(g.id);
      const isMerging = this.interactingNeighborIdx[i] >= 0;
      if (!isFocal && !isMerging) continue;

      const mergerShock = isMerging ? 3.8 : 1.0;
      const prob = Math.min(0.88, g.starFormationRate * mergerShock * 0.42);
      if (Math.random() < prob) {
        const nBirth = Math.min(3, burstsBudget);
        for (let b = 0; b < nBirth; b += 1) {
          this.birthStarInGalaxy(g, isMerging);
          spawnedThisTick += 1;
          bornAny = true;
          if (spawnedThisTick >= 6 || this.stars.length >= MAX_TOTAL_STARS - 30) break;
        }
      }
      if (spawnedThisTick >= 6 || this.stars.length >= MAX_TOTAL_STARS - 30) break;
    }

    if (bornAny) {
      this.topologyDirty = true;
      this.renderDirty = true;
    }
  }

  private computeComponentVelocity(
    g: GalaxyEntity,
    gIdx: number,
    basis: ReturnType<typeof buildDiskBasis>,
    rx: number,
    ry: number,
    rz: number,
    comp: StellarComponent,
    clusterIdx: number | undefined,
    disp: number,
    uIncl: number,
    uRandA: number,
    uRandB: number
  ): [number, number, number] {
    const rWorld = Math.hypot(rx, ry, rz) + 0.05;
    const mEnc = galaxyEnclosedMass(g, rWorld);
    const dSq = rWorld * rWorld + SOFT_GAL_INTERNAL_SQ;
    const ar = (G_CONST * mEnc * rWorld) / (dSq * Math.sqrt(dSq));
    const vCirc = Math.sqrt(Math.max(0.22, rWorld * ar));

    if (comp === 'globular' && clusterIdx !== undefined && clusterIdx >= 0 && isMajorGalaxy(g)) {
      const clusters = getMajorGalaxyClusters(g);
      const c = clusters[clusterIdx % Math.max(1, clusters.length)];
      if (c) {
        const thetaC = c.angleCluster + (this.galSpinPhase[gIdx] ?? 0) * c.omegaScale;
        const clx = Math.cos(thetaC) * c.rCluster;
        const clz = Math.sin(thetaC) * c.rCluster;
        const cxRel = clx * basis.ux + c.yCluster * g.spinAxis[0] + clz * basis.vx;
        const cyRel = clx * basis.uy + c.yCluster * g.spinAxis[1] + clz * basis.vy;
        const czRel = clx * basis.uz + c.yCluster * g.spinAxis[2] + clz * basis.vz;

        const rC = Math.hypot(cxRel, cyRel, czRel) + 0.1;
        const mEncC = galaxyEnclosedMass(g, rC);
        const dcSq = rC * rC + SOFT_GAL_INTERNAL_SQ;
        const arC = (G_CONST * mEncC * rC) / (dcSq * Math.sqrt(dcSq));
        const vCluster = Math.sqrt(Math.max(0.2, rC * arC));

        let ctx = g.spinAxis[1] * czRel - g.spinAxis[2] * cyRel;
        let cty = g.spinAxis[2] * cxRel - g.spinAxis[0] * czRel;
        let ctz = g.spinAxis[0] * cyRel - g.spinAxis[1] * cxRel;
        const ctLen = Math.hypot(ctx, cty, ctz) || 1;
        ctx /= ctLen;
        cty /= ctLen;
        ctz /= ctLen;

        // Internal 3D Plummer self-gravity circular velocity around globular cluster core
        const dxS = rx - cxRel;
        const dyS = ry - cyRel;
        const dzS = rz - czRel;
        const rStar = Math.hypot(dxS, dyS, dzS) + 0.06;
        const softC = Math.max(0.08, c.clusterRadius * 0.25);
        const vInt = Math.sqrt((14.5 * rStar * rStar) / Math.pow(rStar * rStar + softC * softC, 1.5)) * 0.78;
        // Pick random unit tangential vector around cluster center
        const ax = uIncl - 0.5;
        const ay = uRandA - 0.5;
        const az = uRandB - 0.5;
        let itx = ay * dzS - az * dyS;
        let ity = az * dxS - ax * dzS;
        let itz = ax * dyS - ay * dxS;
        const itLen = Math.hypot(itx, ity, itz) || 1;
        itx /= itLen;
        ity /= itLen;
        itz /= itLen;

        return [
          g.vx + ctx * vCluster + itx * vInt,
          g.vy + cty * vCluster + ity * vInt,
          g.vz + ctz * vCluster + itz * vInt,
        ];
      }
    }

    let tx = g.spinAxis[1] * rz - g.spinAxis[2] * ry;
    let ty = g.spinAxis[2] * rx - g.spinAxis[0] * rz;
    let tz = g.spinAxis[0] * ry - g.spinAxis[1] * rx;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    if (comp === 'disk') {
      const diskDisp = disp * 0.14;
      return [
        g.vx + tx * vCirc + (uRandA - 0.5) * diskDisp,
        g.vy + ty * vCirc + (uRandB - 0.5) * diskDisp * 0.35,
        g.vz + tz * vCirc + (uIncl - 0.5) * diskDisp,
      ];
    }

    // 3D Bulge / Halo / Elliptical: inclined spherical orbital plane so stars never dive flat onto disk!
    let px = ry * tz - rz * ty;
    let py = rz * tx - rx * tz;
    let pz = rx * ty - ry * tx;
    const pLen = Math.hypot(px, py, pz) || 1;
    px /= pLen;
    py /= pLen;
    pz /= pLen;

    const maxIncl = comp === 'bulge' ? 1.05 : Math.PI * 0.48;
    const inclPsi = (uIncl * 2 - 1) * maxIncl;
    const cPsi = Math.cos(inclPsi);
    const sPsi = Math.sin(inclPsi);
    const speedScale = comp === 'elliptical' ? 0.92 : comp === 'halo' ? 0.94 : 0.96;

    return [
      g.vx + (tx * cPsi + px * sPsi) * vCirc * speedScale + (uRandA - 0.5) * disp * 0.18,
      g.vy + (ty * cPsi + py * sPsi) * vCirc * speedScale + (uRandB - 0.5) * disp * 0.18,
      g.vz + (tz * cPsi + pz * sPsi) * vCirc * speedScale + (uIncl - 0.5) * disp * 0.18,
    ];
  }

  private birthStarInGalaxy(g: GalaxyEntity, isMergerBurst: boolean): StarEntity {
    const gIdx = this.galaxyIndexById.get(g.id) ?? 0;
    const basis = buildDiskBasis(g.spinAxis);
    const morph = resolveGalaxyMorphology(g);
    const rNorm = 0.14 + Math.pow(Math.random(), 0.85) * 0.84;
    const r = Math.max(0.8, rNorm * g.radius);
    const numArms = Math.max(2, g.spiralArms ?? 3);
    const pitch =
      g.pitchAngle ?? getMorphologyDefaults(morph, g.seed ?? hashString32(g.id)).pitchAngle;
    const phiPattern = LIN_SHU_OMEGA_PATTERN * (this.galSpinPhase[gIdx] ?? 0);

    let lx = 0;
    let ly = 0;
    let lz = 0;
    const comp: StellarComponent =
      morph === 'E_giant'
        ? 'elliptical'
        : morph === 'dSph_ultracompact'
        ? 'bulge'
        : 'disk';

    if (comp !== 'disk') {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      lx = r * 0.65 * Math.sin(phi) * Math.cos(theta);
      ly = r * 0.55 * Math.cos(phi);
      lz = r * 0.65 * Math.sin(phi) * Math.sin(theta);
    } else if (isSpiralDiskMorphology(morph)) {
      const isBarredGal = morph === 'SB_barred' && (g.barStrength ?? 0) > 0.15;
      const uLog = computeSpiralLogCoord(rNorm, isBarredGal);
      const isSpur = Math.random() < 0.3 && rNorm > 0.34;
      if (isSpur) {
        const spurFreq = numArms * 2 + 1;
        const spurIdx = Math.floor(Math.random() * spurFreq);
        const armAngle =
          phiPattern +
          (spurIdx / spurFreq) * Math.PI * 2 -
          pitch * 1.24 * uLog -
          (Math.sin(rNorm * 5.2) * 0.28) / spurFreq +
          (Math.random() - 0.5) * 0.2;
        lx = Math.cos(armAngle) * r;
        lz = Math.sin(armAngle) * r;
      } else {
        const armIdx = Math.floor(Math.random() * numArms);
        const armAngle =
          phiPattern +
          (armIdx / numArms) * Math.PI * 2 -
          pitch * uLog +
          (Math.random() - 0.5) * 0.2;
        lx = Math.cos(armAngle) * r;
        lz = Math.sin(armAngle) * r;
      }
      const uClamped = Math.max(0.02, Math.min(0.98, Math.random()));
      ly = g.radius * 0.018 * 0.5 * Math.log(uClamped / (1 - uClamped));
    } else {
      const a = Math.random() * Math.PI * 2;
      lx = Math.cos(a) * r;
      lz = Math.sin(a) * r;
      const uClamped = Math.max(0.02, Math.min(0.98, Math.random()));
      ly = g.radius * 0.045 * 0.5 * Math.log(uClamped / (1 - uClamped));
    }

    const wx = g.x + lx * basis.ux + ly * g.spinAxis[0] + lz * basis.vx;
    const wy = g.y + lx * basis.uy + ly * g.spinAxis[1] + lz * basis.vy;
    const wz = g.z + lx * basis.uz + ly * g.spinAxis[2] + lz * basis.vz;

    const vel = this.computeComponentVelocity(
      g,
      gIdx,
      basis,
      wx - g.x,
      wy - g.y,
      wz - g.z,
      comp,
      undefined,
      isMergerBurst ? 0.55 : 0.2,
      Math.random(),
      Math.random(),
      Math.random()
    );

    const hostAge =
      g.formationAgeGyr ??
      getDefaultGalaxyFormationAgeGyr(resolveGalaxyMorphology(g), g.seed ?? hashString32(g.id));
    const birthBias: 'young' | 'old' | 'balanced' = isMergerBurst
      ? 'young'
      : hostAge >= 9.0
      ? 'old'
      : hostAge <= 4.5
      ? 'young'
      : 'balanced';
    const cls = pickRandomSpectralClass(birthBias);
    const starName = `${g.name} SF-${String(this.starFormationSeq++).padStart(3, '0')}`;

    const star = this.addStar({
      name: starName,
      galaxyId: g.id,
      groupName: g.name,
      isNewlyFormed: true,
      birthTime: this.currentTime,
      stellarComponent: comp,
      pos: [wx, wy, wz],
      vel,
      spectralClass: cls,
      withPlanets: Math.random() < 0.05,
    });

    g.gasReserve = Math.max(0, g.gasReserve - 0.6);
    g.mass += star.mass;
    g.starCount += 1;

    const idx = this.stars.length - 1;
    this.starIndexById.set(star.id, idx);
    const list = this.galaxyStarMap.get(g.id);
    if (list) list.push(idx);

    return star;
  }

  public triggerStarFormation(galaxyId: string, burstCount = 32): number {
    const gIdx = this.galaxyIndexById.get(galaxyId);
    if (gIdx === undefined) return 0;
    const g = this.galaxies[gIdx];
    if (!g) return 0;

    this.truncateFutureIfBranched();
    this.ensureStarCapacity(burstCount, [g.x, g.y, g.z]);
    g.gasReserve = Math.max(40, g.gasReserve);

    for (let i = 0; i < burstCount; i += 1) {
      this.birthStarInGalaxy(g, true);
    }

    this.rebuildIndices();
    return burstCount;
  }

  // --- Pen Placement & Randomized Hierarchical Star Spawning ---

  public beginPenStroke(): void {
    this.activeStrokeClusterName = null;
    this.activeStrokeStarSeq = 1;
  }

  public placeWithPen(
    config: PenConfig,
    pos: [number, number, number],
    vel: [number, number, number],
    isStrokeContinuation: boolean
  ): void {
    this.truncateFutureIfBranched();
    const { penType, thickness, density, dispersion } = config;

    if (penType === 'single_star') {
      this.ensureStarCapacity(1, pos);
      const cls = pickRandomSpectralClass('balanced');
      this.addStar({ pos, vel, spectralClass: cls, withPlanets: false });
      this.rebuildIndices();
      return;
    }

    if (penType === 'binary_star') {
      if (isStrokeContinuation) return;
      this.ensureStarCapacity(2, pos);
      const bc = config.binaryConfig;
      const baseSep = bc ? bc.separation : Math.max(0.008, 0.015 * thickness);
      this.addBinaryStarSystem({
        pos,
        vel,
        primaryClass: bc?.primaryClass,
        primaryStage: bc?.primaryStage,
        secondaryClass: bc?.companionClass,
        secondaryStage: bc?.companionStage,
        separation: Math.max(0.006, baseSep),
        eccentricity: bc?.eccentricity,
        withPlanets: true,
      });
      this.rebuildIndices();
      return;
    }

    if (penType === 'planetary_system') {
      if (isStrokeContinuation) return;
      this.ensureStarCapacity(1, pos);
      const cls = pickRandomSpectralClass('balanced');
      this.addStar({ pos, vel, spectralClass: cls, withPlanets: true });
      this.rebuildIndices();
      return;
    }

    if (penType === 'black_hole') {
      if (isStrokeContinuation) return;
      this.ensureStarCapacity(1, pos);
      this.addStar({
        pos,
        vel,
        spectralClass: 'BH',
        massOverride: 18 * thickness,
        withPlanets: false,
      });
      this.rebuildIndices();
      return;
    }

    if (penType === 'open_cluster' || penType === 'globular_cluster') {
      const isGlobular = penType === 'globular_cluster';
      if (!isStrokeContinuation || !this.activeStrokeClusterName) {
        const baseList = isGlobular ? GLOBULAR_CLUSTER_NAMES : OPEN_CLUSTER_NAMES;
        const seq = isGlobular ? this.globularClusterSeq++ : this.openClusterSeq++;
        this.activeStrokeClusterName = `${baseList[(seq - 1) % baseList.length]}-${seq}`;
        this.activeStrokeStarSeq = 1;
      }

      const clusterName = this.activeStrokeClusterName;
      const baseCount = isStrokeContinuation
        ? Math.max(4, Math.round(6 * density))
        : Math.max(12, Math.round((isGlobular ? 56 : 32) * density));
      this.ensureStarCapacity(baseCount, pos);

      const spread = (isGlobular ? 4.8 : 7.8) * thickness;
      const bias = isGlobular ? 'old' : 'young';

      for (let i = 0; i < baseCount; i += 1) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const radialPow = isGlobular ? 1.45 : 0.72;
        const r = Math.pow(Math.random(), radialPow) * spread;
        const sx = pos[0] + r * Math.sin(phi) * Math.cos(theta);
        const sy = pos[1] + r * Math.cos(phi) * (isGlobular ? 0.92 : 0.68);
        const sz = pos[2] + r * Math.sin(phi) * Math.sin(theta);

        const swirl = (isGlobular ? 1.5 : 0.85) * Math.sqrt(density);
        const disp = dispersion * 0.75;
        const svx = vel[0] - Math.sin(theta) * swirl + (Math.random() - 0.5) * disp;
        const svy = vel[1] + (Math.random() - 0.5) * disp;
        const svz = vel[2] + Math.cos(theta) * swirl + (Math.random() - 0.5) * disp;

        const cls = pickRandomSpectralClass(bias);
        const label = `${clusterName} #${String(this.activeStrokeStarSeq++).padStart(2, '0')}`;
        this.addStar({
          name: label,
          groupName: clusterName,
          stellarComponent: isGlobular ? 'globular' : 'halo',
          pos: [sx, sy, sz],
          vel: [svx, svy, svz],
          spectralClass: cls,
          withPlanets: false,
        });
      }
      this.rebuildIndices();
      return;
    }

    if (
      penType === 'spiral_galaxy' ||
      penType === 'barred_galaxy' ||
      penType === 'elliptical_galaxy' ||
      penType === 'dwarf_galaxy' ||
      penType === 'ultracompact_dwarf'
    ) {
      if (isStrokeContinuation) return;
      const isUcd = penType === 'ultracompact_dwarf';
      const isDwarf = penType === 'dwarf_galaxy';
      const starBudget = isUcd
        ? Math.max(48, Math.min(360, Math.round(120 * density)))
        : isDwarf
        ? Math.max(90, Math.min(600, Math.round(240 * density)))
        : Math.max(160, Math.min(1400, Math.round(480 * density)));
      this.ensureStarCapacity(starBudget, pos);

      const morph: GalaxyMorphology =
        penType === 'barred_galaxy'
          ? 'SB_barred'
          : penType === 'elliptical_galaxy'
          ? 'E_giant'
          : penType === 'ultracompact_dwarf'
          ? 'dSph_ultracompact'
          : penType === 'dwarf_galaxy'
          ? Math.random() < 0.38
            ? 'Irr_starburst'
            : 'dIrr_dwarf'
          : Math.random() < 0.44
          ? 'SA_flocculent'
          : 'SA_grand';

      const radius = isUcd
        ? (1.5 + Math.random() * 1.4) * thickness
        : isDwarf
        ? (8.5 + Math.random() * 4.5) * thickness
        : 26 * thickness;

      this.spawnGalaxy({
        type:
          morph === 'E_giant'
            ? 'elliptical'
            : isUcd || isDwarf
            ? 'dwarf'
            : 'spiral',
        morphology: morph,
        pos,
        vel,
        radius,
        starCount: starBudget,
        visualStarCount: isUcd
          ? Math.round(6200 * density)
          : isDwarf
          ? Math.round(22000 * density)
          : undefined,
        dispersion,
        tiltEuler: [(Math.random() - 0.5) * 1.15, 0, (Math.random() - 0.5) * 1.15],
      });
      this.rebuildIndices();
      this.rebuildCosmicFilaments();
      return;
    }

    if (penType === 'galaxy_group') {
      if (isStrokeContinuation) return;
      const memberGalaxies = 7;
      const groupRadius = 64 * thickness;
      const perGalStars = Math.max(80, Math.min(440, Math.round(200 * density)));
      this.ensureStarCapacity(memberGalaxies * perGalStars, pos);

      const groupMorphs: GalaxyMorphology[] = [
        'E_giant',
        'SA_grand',
        'SB_barred',
        'SA_flocculent',
        'S0_lenticular',
        'dIrr_dwarf',
        'dSph_ultracompact',
      ];

      for (let k = 0; k < memberGalaxies; k += 1) {
        const ang = (k / memberGalaxies) * Math.PI * 2 + Math.random() * 0.45;
        const dist = k === 0 ? 0 : groupRadius * (0.45 + Math.random() * 0.62);
        const gPos: [number, number, number] = [
          pos[0] + Math.cos(ang) * dist,
          pos[1] + (Math.random() - 0.5) * groupRadius * 0.34,
          pos[2] + Math.sin(ang) * dist,
        ];
        const orbSpeed = k === 0 ? 0 : 0.85;
        const gVel: [number, number, number] = [
          vel[0] - Math.sin(ang) * orbSpeed,
          vel[1],
          vel[2] + Math.cos(ang) * orbSpeed,
        ];
        const morph = groupMorphs[k % groupMorphs.length];
        const isUcd = morph === 'dSph_ultracompact';
        const isDwarf = morph === 'dIrr_dwarf';
        this.spawnGalaxy({
          type: morph === 'E_giant' ? 'elliptical' : isUcd || isDwarf ? 'dwarf' : 'spiral',
          morphology: morph,
          pos: gPos,
          vel: gVel,
          radius: (isUcd ? 2.2 : isDwarf ? 9.5 : k === 0 ? 24 : 19) * thickness,
          starCount: isUcd ? Math.min(90, perGalStars) : perGalStars,
          visualStarCount: isUcd ? 5800 : undefined,
          dispersion,
          tiltEuler: [(Math.random() - 0.5) * 1.3, 0, (Math.random() - 0.5) * 1.3],
        });
      }
      this.rebuildIndices();
      this.rebuildCosmicFilaments();
    }
  }

  public addStar(opts: {
    name?: string;
    galaxyId?: string | null;
    groupName?: string | null;
    isGalaxyCore?: boolean;
    isNewlyFormed?: boolean;
    birthTime?: number;
    stellarComponent?: StellarComponent;
    clusterIdx?: number;
    initialAge?: number;
    pos: [number, number, number];
    vel: [number, number, number];
    spectralClass: SpectralClass;
    massOverride?: number;
    withPlanets?: boolean;
  }): StarEntity {
    const preset = SPECTRAL_PRESETS[opts.spectralClass];
    const autoName =
      opts.name ??
      `${STAR_PREFIXES[Math.floor(Math.random() * STAR_PREFIXES.length)]}-${Math.floor(
        100 + Math.random() * 899
      )}`;

    const isBH = opts.spectralClass === 'BH';
    const isNS = opts.spectralClass === 'NS';
    const starRadius = isBH ? (opts.isGalaxyCore ? 0.012 : 0.00055) : preset.radius;
    const starTemp =
      isBH || isNS || opts.isGalaxyCore
        ? preset.temperature
        : sampleTemperatureInClass(opts.spectralClass, Math.random());
    const starColor = isBH
      ? opts.isGalaxyCore
        ? '#F59E0B'
        : '#334155'
      : isNS
      ? preset.colorHex
      : temperatureToColorHex(starTemp);

    const planets: PlanetOrbit[] = [];
    if (opts.withPlanets && opts.spectralClass !== 'BH' && opts.spectralClass !== 'NS') {
      const pCount = 3 + Math.floor(Math.random() * 3);
      const roman = ['b', 'c', 'd', 'e', 'f'];
      const hostMass = opts.massOverride ?? preset.mass;
      const lumSun = computeStellarLuminositySun({
        temperature: starTemp,
        mass: hostMass,
      });
      const lumScale = Math.max(0.35, Math.min(3.2, Math.sqrt(lumSun)));
      let cursorAxis = Math.max(starRadius * 2.8, 0.004 * lumScale);
      for (let i = 0; i < pCount; i += 1) {
        const pType: PlanetType =
          i === 0
            ? 'rocky'
            : i === 1
            ? 'ocean'
            : i === 2
            ? 'gas_giant'
            : i === 3
            ? 'ice_giant'
            : 'desert';
        const pSpec = PLANET_TYPE_PRESETS[pType];
        const dist = Number(
          Math.max(MIN_PLANET_SEMI_MAJOR, Math.min(MAX_PLANET_SEMI_MAJOR, cursorAxis)).toFixed(5)
        );
        cursorAxis += (0.0036 + Math.random() * 0.0032) * lumScale;
        const planet: PlanetOrbit = {
          id: nextId('pl'),
          name: `${autoName} ${roman[i] ?? i + 1}`,
          planetType: pType,
          semiMajorAxis: dist,
          angle: Math.random() * Math.PI * 2,
          angularSpeed: computeKeplerAngularSpeed(hostMass, dist),
          radius: pSpec.defaultRadius * (0.85 + Math.random() * 0.3),
          color: pSpec.swatches[i % pSpec.swatches.length] ?? pSpec.defaultColor,
          hasRing: pSpec.defaultRing && i >= 2,
          ringPreset: 'auto',
          inclination: (Math.random() - 0.5) * 0.14,
          atmosphereGases: getDefaultAtmosphereForPlanet(pType),
          surfaceMinerals: getDefaultMineralsForPlanet(pType),
          surfaceColorAuto: true,
          approachDistanceScale: DEFAULT_APPROACH_DISTANCE_SCALE,
          axialSpinAngle: Math.random() * Math.PI * 2,
          axialRotationPeriodHours: getDefaultRotationPeriodHours(pType),
          tidallyLocked: false,
          magneticFieldAuto: true,
        };
        planet.color = resolvePlanetBaseColorHex(planet);
        planets.push(planet);
      }
    }

    const safeInitialAge =
      isBH || opts.spectralClass === 'NS'
        ? 0
        : Math.max(0, Math.min(3600, opts.initialAge ?? 0, preset.lifespan * 0.52));

    const star: StarEntity = {
      id: nextId('star'),
      name: autoName,
      galaxyId: opts.galaxyId ?? null,
      groupName: opts.groupName ?? null,
      isGalaxyCore: opts.isGalaxyCore,
      isNewlyFormed: opts.isNewlyFormed,
      birthTime: opts.birthTime,
      stellarComponent: opts.stellarComponent,
      clusterIdx: opts.clusterIdx,
      rgbCache: hexToRgbUnit(starColor),
      x: opts.pos[0],
      y: opts.pos[1],
      z: opts.pos[2],
      vx: opts.vel[0],
      vy: opts.vel[1],
      vz: opts.vel[2],
      mass: opts.massOverride ?? preset.mass,
      baseRadius: starRadius,
      radius: starRadius,
      temperature: starTemp,
      spectralClass: opts.spectralClass,
      age: safeInitialAge,
      lifespan: preset.lifespan,
      stage:
        opts.spectralClass === 'BH'
          ? 'black_hole'
          : opts.spectralClass === 'NS'
          ? 'neutron_star'
          : 'main_sequence',
      supernovaTimer: 0,
      colorHex: starColor,
      planets,
      trail: [opts.pos[0], opts.pos[1], opts.pos[2]],
    };

    if (this.stars.length >= MAX_TOTAL_STARS) {
      const dropIdx = this.stars.findIndex(
        (item) =>
          !item.isGalaxyCore &&
          !item.isPersistentEdit &&
          item.planets.length === 0 &&
          item.id !== this.inspectedId
      );
      if (dropIdx >= 0) {
        const dropped = this.stars[dropIdx];
        if (dropped?.virtualKey) this.activeVirtualStarByKey.delete(dropped.virtualKey);
        this.stars.splice(dropIdx, 1);
      } else {
        this.stars.shift();
      }
    }
    this.stars.push(star);
    return star;
  }

  private stepBinaryStarOrbits(dtAngle: number): void {
    if (dtAngle === 0) return;
    for (let i = 0; i < this.stars.length; i += 1) {
      const primary = this.stars[i];
      if (primary.binaryRole !== 'primary' || !primary.binaryPartnerId) continue;
      const pIdx = this.starIndexById.get(primary.binaryPartnerId);
      if (pIdx === undefined) continue;
      const secondary = this.stars[pIdx];
      if (!secondary) continue;

      const m1 = Math.max(0.02, primary.mass);
      const m2 = Math.max(0.02, secondary.mass);
      const mTot = m1 + m2;
      const f1 = m1 / mTot;
      const f2 = m2 / mTot;

      const sep = Math.max(0.004, primary.binarySeparation ?? 0.015);
      const ecc = Math.max(0, Math.min(0.45, primary.binaryEccentricity ?? 0.08));
      const inc = primary.binaryInclination ?? 0.06;
      const omega = primary.binaryOrbitSpeed ?? computeKeplerAngularSpeed(mTot, sep) * 0.65;
      const nextAngle = (primary.binaryOrbitAngle ?? 0) + omega * dtAngle;
      primary.binaryOrbitAngle = nextAngle;
      secondary.binaryOrbitAngle = nextAngle;

      // Preserve shared barycenter position while rotating both components analytically
      const bx = primary.x * f1 + secondary.x * f2;
      const by = primary.y * f1 + secondary.y * f2;
      const bz = primary.z * f1 + secondary.z * f2;
      const r = (sep * (1 - ecc * ecc)) / (1 + ecc * Math.cos(nextAngle));
      const cosA = Math.cos(nextAngle);
      const sinA = Math.sin(nextAngle);
      const dirX = cosA;
      const dirY = sinA * Math.sin(inc);
      const dirZ = sinA * Math.cos(inc);

      primary.x = bx - dirX * r * f2;
      primary.y = by - dirY * r * f2;
      primary.z = bz - dirZ * r * f2;
      secondary.x = bx + dirX * r * f1;
      secondary.y = by + dirY * r * f1;
      secondary.z = bz + dirZ * r * f1;

      const bvx = primary.vx * f1 + secondary.vx * f2;
      const bvy = primary.vy * f1 + secondary.vy * f2;
      const bvz = primary.vz * f1 + secondary.vz * f2;
      secondary.vx = bvx;
      secondary.vy = bvy;
      secondary.vz = bvz;
      primary.vx = bvx;
      primary.vy = bvy;
      primary.vz = bvz;
    }
  }

  public addBinaryStarSystem(opts: {
    name?: string;
    galaxyId?: string | null;
    groupName?: string | null;
    stellarComponent?: StellarComponent;
    pos: [number, number, number];
    vel: [number, number, number];
    primaryClass?: SpectralClass;
    primaryStage?: EvolutionStage;
    secondaryClass?: SpectralClass;
    secondaryStage?: EvolutionStage;
    separation?: number;
    eccentricity?: number;
    inclination?: number;
    withPlanets?: boolean;
  }): [StarEntity, StarEntity] {
    const pairPresets: Array<[SpectralClass, SpectralClass]> = [
      ['G', 'K'],
      ['B', 'A'],
      ['F', 'K'],
      ['K', 'M'],
      ['A', 'G'],
      ['O', 'B'],
    ];
    const picked = pairPresets[Math.floor(Math.random() * pairPresets.length)];
    const c1 = opts.primaryClass ?? picked[0];
    const c2 = opts.secondaryClass ?? picked[1];
    const baseName =
      opts.name ??
      `${STAR_PREFIXES[Math.floor(Math.random() * STAR_PREFIXES.length)]}-${Math.floor(
        100 + Math.random() * 899
      )}`;

    const sep = Math.max(0.006, opts.separation ?? 0.015);
    const angle = Math.random() * Math.PI * 2;
    const inc = opts.inclination ?? (Math.random() - 0.5) * 0.28;
    const ecc =
      opts.eccentricity !== undefined
        ? Math.max(0, Math.min(0.85, opts.eccentricity))
        : 0.04 + Math.random() * 0.14;

    const p1Mass = SPECTRAL_PRESETS[c1].mass;
    const p2Mass = SPECTRAL_PRESETS[c2].mass;
    const mTot0 = p1Mass + p2Mass;
    const f1 = p1Mass / mTot0;
    const f2 = p2Mass / mTot0;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle) * Math.sin(inc);
    const dirZ = Math.sin(angle) * Math.cos(inc);

    const primary = this.addStar({
      name: `${baseName} A`,
      galaxyId: opts.galaxyId ?? null,
      groupName: opts.groupName ?? null,
      stellarComponent: opts.stellarComponent,
      pos: [opts.pos[0] - dirX * sep * f2, opts.pos[1] - dirY * sep * f2, opts.pos[2] - dirZ * sep * f2],
      vel: [...opts.vel] as [number, number, number],
      spectralClass: c1,
      withPlanets: opts.withPlanets ?? false,
    });

    const secondary = this.addStar({
      name: `${baseName} B`,
      galaxyId: opts.galaxyId ?? null,
      groupName: opts.groupName ?? null,
      stellarComponent: opts.stellarComponent,
      pos: [opts.pos[0] + dirX * sep * f1, opts.pos[1] + dirY * sep * f1, opts.pos[2] + dirZ * sep * f1],
      vel: [...opts.vel] as [number, number, number],
      spectralClass: c2,
      withPlanets: false,
    });

    this.rebuildIndices();
    if (opts.primaryStage && opts.primaryStage !== 'main_sequence') {
      this.updateStar(primary.id, { stage: opts.primaryStage });
    }
    if (opts.secondaryStage && opts.secondaryStage !== 'main_sequence') {
      this.updateStar(secondary.id, { stage: opts.secondaryStage });
    }

    const mTot = Math.max(0.04, primary.mass + secondary.mass);

    // Push circumbinary or wide S-type planets cleanly outside binary separation
    if (opts.withPlanets && primary.planets.length > 0) {
      let minSafeAxis = Math.max(sep * 2.1, primary.radius * 4.0);
      for (const p of primary.planets) {
        if (p.semiMajorAxis < minSafeAxis) {
          p.semiMajorAxis = Number(Math.min(MAX_PLANET_SEMI_MAJOR, minSafeAxis).toFixed(5));
          p.angularSpeed = computeKeplerAngularSpeed(mTot, p.semiMajorAxis);
        }
        minSafeAxis = Math.max(minSafeAxis + 0.0045, p.semiMajorAxis + 0.0045);
      }
    }

    const orbSpeed = computeKeplerAngularSpeed(mTot, sep) * 0.65;
    primary.binaryPartnerId = secondary.id;
    primary.binaryRole = 'primary';
    primary.binarySeparation = sep;
    primary.binaryOrbitAngle = angle;
    primary.binaryOrbitSpeed = orbSpeed;
    primary.binaryInclination = inc;
    primary.binaryEccentricity = ecc;

    secondary.binaryPartnerId = primary.id;
    secondary.binaryRole = 'secondary';
    secondary.binarySeparation = sep;
    secondary.binaryOrbitAngle = angle;
    secondary.binaryOrbitSpeed = orbSpeed;
    secondary.binaryInclination = inc;
    secondary.binaryEccentricity = ecc;

    this.topologyDirty = true;
    this.renderDirty = true;
    return [primary, secondary];
  }

  public addCompanionToStar(
    starId: string,
    companionClassOrOpts?:
      | SpectralClass
      | {
          companionClass?: SpectralClass;
          companionStage?: EvolutionStage;
          separation?: number;
          eccentricity?: number;
          inclination?: number;
        }
  ): StarEntity | null {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return null;
    const primary = this.stars[idx];
    if (!primary || primary.binaryPartnerId) return null;

    this.truncateFutureIfBranched();
    if (primary.virtualKey) {
      primary.isPersistentEdit = true;
      this.persistentVirtualKeys.add(primary.virtualKey);
      this.activeVirtualStarByKey.delete(primary.virtualKey);
      this.virtualMaskDirty = true;
    }

    const opts =
      typeof companionClassOrOpts === 'string'
        ? { companionClass: companionClassOrOpts }
        : companionClassOrOpts ?? {};

    const cls =
      opts.companionClass ??
      (primary.spectralClass === 'G' || primary.spectralClass === 'F'
        ? 'K'
        : primary.spectralClass === 'O' || primary.spectralClass === 'B'
        ? 'A'
        : 'M');
    const sep = Math.max(0.006, opts.separation ?? Math.max(0.012, primary.radius * 8.0));
    const angle = Math.random() * Math.PI * 2;
    const inc = opts.inclination ?? 0.08;
    const ecc =
      opts.eccentricity !== undefined
        ? Math.max(0, Math.min(0.85, opts.eccentricity))
        : 0.08;
    const m1 = Math.max(0.02, primary.mass);
    const m2 = SPECTRAL_PRESETS[cls].mass;
    const mTot = m1 + m2;
    const f1 = m1 / mTot;

    const cleanBase = primary.name.replace(/\s+[AB]$/, '');
    primary.name = `${cleanBase} A`;

    const secondary = this.addStar({
      name: `${cleanBase} B`,
      galaxyId: primary.galaxyId,
      groupName: primary.groupName,
      stellarComponent: primary.stellarComponent,
      pos: [
        primary.x + Math.cos(angle) * sep * f1,
        primary.y + Math.sin(angle) * sep * Math.sin(inc) * f1,
        primary.z + Math.sin(angle) * sep * Math.cos(inc) * f1,
      ],
      vel: [primary.vx, primary.vy, primary.vz],
      spectralClass: cls,
      withPlanets: false,
    });

    this.rebuildIndices();
    if (opts.companionStage && opts.companionStage !== 'main_sequence') {
      this.updateStar(secondary.id, { stage: opts.companionStage });
    }

    const finalMassTot = Math.max(0.04, primary.mass + secondary.mass);
    const orbSpeed = computeKeplerAngularSpeed(finalMassTot, sep) * 0.65;
    primary.binaryPartnerId = secondary.id;
    primary.binaryRole = 'primary';
    primary.binarySeparation = sep;
    primary.binaryOrbitAngle = angle;
    primary.binaryOrbitSpeed = orbSpeed;
    primary.binaryInclination = inc;
    primary.binaryEccentricity = ecc;

    secondary.binaryPartnerId = primary.id;
    secondary.binaryRole = 'secondary';
    secondary.binarySeparation = sep;
    secondary.binaryOrbitAngle = angle;
    secondary.binaryOrbitSpeed = orbSpeed;
    secondary.binaryInclination = inc;
    secondary.binaryEccentricity = ecc;

    this.planetDirtyStarIds.add(primary.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return secondary;
  }

  public updateBinarySystem(
    starId: string,
    patch: { separation?: number; eccentricity?: number; inclination?: number }
  ): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const a = this.stars[idx];
    if (!a || !a.binaryPartnerId) return false;
    const pIdx = this.starIndexById.get(a.binaryPartnerId);
    const b = pIdx !== undefined ? this.stars[pIdx] : undefined;
    if (!b) return false;

    this.truncateFutureIfBranched();
    const nextSep =
      patch.separation !== undefined && Number.isFinite(patch.separation)
        ? Math.max(0.006, Math.min(0.12, patch.separation))
        : a.binarySeparation ?? 0.018;
    const nextEcc =
      patch.eccentricity !== undefined && Number.isFinite(patch.eccentricity)
        ? Math.max(0, Math.min(0.85, patch.eccentricity))
        : a.binaryEccentricity ?? 0.08;
    const nextInc =
      patch.inclination !== undefined && Number.isFinite(patch.inclination)
        ? Math.max(-1.2, Math.min(1.2, patch.inclination))
        : a.binaryInclination ?? 0.08;

    const mTot = Math.max(0.04, a.mass + b.mass);
    const nextSpeed = computeKeplerAngularSpeed(mTot, nextSep) * 0.65;
    const angle = a.binaryOrbitAngle ?? 0;

    // Keep barycenter fixed while resizing separation cleanly
    const fa = b.mass / mTot;
    const fb = a.mass / mTot;
    const bx = a.x * (a.mass / mTot) + b.x * (b.mass / mTot);
    const by = a.y * (a.mass / mTot) + b.y * (b.mass / mTot);
    const bz = a.z * (a.mass / mTot) + b.z * (b.mass / mTot);
    const r = nextSep * (1 - nextEcc * Math.cos(angle));
    const dx = Math.cos(angle) * r;
    const dy = Math.sin(angle) * r * Math.sin(nextInc);
    const dz = Math.sin(angle) * r * Math.cos(nextInc);

    const primary = a.binaryRole === 'secondary' ? b : a;
    const secondary = a.binaryRole === 'secondary' ? a : b;
    primary.x = bx - dx * fa;
    primary.y = by - dy * fa;
    primary.z = bz - dz * fa;
    secondary.x = bx + dx * fb;
    secondary.y = by + dy * fb;
    secondary.z = bz + dz * fb;

    for (const s of [a, b]) {
      s.binarySeparation = nextSep;
      s.binaryEccentricity = nextEcc;
      s.binaryInclination = nextInc;
      s.binaryOrbitSpeed = nextSpeed;
    }

    this.planetDirtyStarIds.add(a.id);
    this.planetDirtyStarIds.add(b.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public separateBinaryStar(starId: string): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const a = this.stars[idx];
    if (!a || !a.binaryPartnerId) return false;
    const pIdx = this.starIndexById.get(a.binaryPartnerId);
    const b = pIdx !== undefined ? this.stars[pIdx] : undefined;

    this.truncateFutureIfBranched();
    a.binaryPartnerId = null;
    a.binaryRole = null;
    a.binarySeparation = undefined;
    a.binaryOrbitAngle = undefined;
    a.binaryOrbitSpeed = undefined;
    if (b) {
      b.binaryPartnerId = null;
      b.binaryRole = null;
      b.binarySeparation = undefined;
      b.binaryOrbitAngle = undefined;
      b.binaryOrbitSpeed = undefined;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      b.vx += (dx / len) * 0.08;
      b.vy += (dy / len) * 0.08;
      b.vz += (dz / len) * 0.08;
      a.vx -= (dx / len) * 0.08;
      a.vy -= (dy / len) * 0.08;
      a.vz -= (dz / len) * 0.08;
    }

    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public spawnGalaxy(opts: {
    name?: string;
    type: 'spiral' | 'elliptical' | 'dwarf';
    morphology?: GalaxyMorphology;
    pos: [number, number, number];
    vel: [number, number, number];
    radius: number;
    starCount: number;
    visualStarCount?: number;
    tiltEuler: [number, number, number];
    dispersion?: number;
    coreMass?: number;
    darkMatterMass?: number;
    haloRadius?: number;
    gasReserve?: number;
    colorTint?: string;
    spiralArms?: number;
    pitchAngle?: number;
    barStrength?: number;
    bulgeFraction?: number;
    spurStrength?: number;
    formationAgeGyr?: number;
  }): GalaxyEntity {
    const seq = this.galaxyNameSeq++;
    const galName =
      opts.name ??
      `${GALAXY_CATALOG_NAMES[(seq - 1) % GALAXY_CATALOG_NAMES.length]}-${seq}`;

    this.ensureStarCapacity(opts.starCount, opts.pos);

    const cx = Math.cos(opts.tiltEuler[0]);
    const sx = Math.sin(opts.tiltEuler[0]);
    const cz = Math.cos(opts.tiltEuler[2]);
    const sz = Math.sin(opts.tiltEuler[2]);
    const axisX = -sz * cx;
    const axisY = cz * cx;
    const axisZ = sx;
    const axLen = Math.hypot(axisX, axisY, axisZ) || 1;
    const spinAxis: [number, number, number] = [axisX / axLen, axisY / axLen, axisZ / axLen];
    const basis = buildDiskBasis(spinAxis);

    const galaxyId = nextId('gal');
    const galSeed = hashString32(`${this.universeSeed}:${galName}:${seq}`);
    const morph: GalaxyMorphology =
      opts.morphology ??
      (opts.type === 'elliptical'
        ? 'E_giant'
        : opts.type === 'dwarf'
        ? opts.radius < 4.5
          ? 'dSph_ultracompact'
          : 'dIrr_dwarf'
        : (opts.barStrength ?? 0) > 0.25
        ? 'SB_barred'
        : (opts.spiralArms ?? 3) >= 4
        ? 'SA_flocculent'
        : 'SA_grand');

    const morphDef = getMorphologyDefaults(morph, galSeed);
    const isUcd = morph === 'dSph_ultracompact';
    const coreMass =
      opts.coreMass ??
      (isUcd
        ? 14
        : morph === 'E_giant'
        ? 230
        : morph === 'S0_lenticular'
        ? 195
        : opts.type === 'dwarf'
        ? 55
        : 185);
    const totalStellarMass = coreMass + Math.max(10, opts.starCount - 1) * (isUcd ? 0.38 : 1.15);
    const dmMultiplier = isUcd
      ? 11.5
      : opts.type === 'dwarf'
      ? 7.8
      : morph === 'E_giant'
      ? 6.1
      : 5.4;
    const darkMatterMass = opts.darkMatterMass ?? totalStellarMass * dmMultiplier;
    const haloRadius = opts.haloRadius ?? Math.max(isUcd ? 5.5 : 18, opts.radius * 2.25);
    const haloConcentration = isUcd ? 12.0 : opts.type === 'dwarf' ? 8.4 : 7.0;
    const gasReserve =
      opts.gasReserve ??
      (morph === 'Irr_starburst'
        ? 360
        : isSpiralDiskMorphology(morph)
        ? 260
        : opts.type === 'dwarf' && !isUcd
        ? 135
        : morph === 'S0_lenticular'
        ? 35
        : 18);
    const formationAgeGyr =
      opts.formationAgeGyr !== undefined && Number.isFinite(opts.formationAgeGyr)
        ? Math.max(0.2, Math.min(13.5, opts.formationAgeGyr))
        : getDefaultGalaxyFormationAgeGyr(morph, galSeed);
    const epochInfo = describeGalaxyEpoch(formationAgeGyr);
    const ageNorm = Math.max(0, Math.min(1, formationAgeGyr / 13.5));
    const starFormationRate = Number(
      (
        (morph === 'Irr_starburst'
          ? 1.25
          : isSpiralDiskMorphology(morph)
          ? 0.95
          : morph === 'dIrr_dwarf'
          ? 0.62
          : 0.25) * Math.max(0.06, 1.35 - ageNorm * 1.15)
      ).toFixed(2)
    );
    const spiralArms = opts.spiralArms ?? morphDef.spiralArms;
    const pitchAngle = opts.pitchAngle ?? morphDef.pitchAngle;
    const barStrength = opts.barStrength ?? morphDef.barStrength;
    const bulgeFraction = opts.bulgeFraction ?? morphDef.bulgeFraction;
    const spurStrength = opts.spurStrength ?? morphDef.spurStrength;
    const defaultVisualCount =
      opts.visualStarCount ??
      (isUcd
        ? 5800
        : opts.starCount >= 350
        ? Math.round(opts.starCount * 145)
        : morph === 'E_giant'
        ? 95000
        : morph === 'S0_lenticular'
        ? 68000
        : isSpiralDiskMorphology(morph)
        ? 64000
        : 18000);

    const galaxy: GalaxyEntity = {
      id: galaxyId,
      name: galName,
      galaxyType: morphDef.galaxyType,
      morphology: morph,
      seed: galSeed,
      formationAgeGyr,
      x: opts.pos[0],
      y: opts.pos[1],
      z: opts.pos[2],
      vx: opts.vel[0],
      vy: opts.vel[1],
      vz: opts.vel[2],
      mass: totalStellarMass,
      darkMatterMass,
      haloRadius,
      haloConcentration,
      gasReserve,
      starFormationRate,
      radius: opts.radius,
      spinAxis,
      colorTint: opts.colorTint ?? epochInfo.colorHex,
      starCount: 0,
      visualStarCount: defaultVisualCount,
      mergedCount: 1,
      spiralArms,
      pitchAngle,
      barStrength,
      bulgeFraction,
      spurStrength,
      mergerPartnerId: null,
      mergerStage: 'none',
      mergerProgress: 0,
      tidalHeat: 0,
      pericenterCount: 0,
    };

    const gIdx = this.galaxies.length;
    this.galaxies.push(galaxy);

    const coreStar = this.addStar({
      name: `${galName} Core`,
      galaxyId,
      groupName: galName,
      isGalaxyCore: true,
      stellarComponent: 'bulge',
      pos: opts.pos,
      vel: opts.vel,
      spectralClass: 'BH',
      massOverride: coreMass,
      withPlanets: false,
    });

    const count = Math.max(12, opts.starCount - 1);
    const disp = opts.dispersion ?? 0.25;
    const isMajor = isMajorGalaxy(galaxy);
    const majorClusters = isMajor ? getMajorGalaxyClusters(galaxy) : [];
    const isLenticular = morph === 'S0_lenticular';
    const isEllipticalOrUcd = morph === 'E_giant' || morph === 'dSph_ultracompact';
    const isIrregular = morph === 'Irr_starburst' || morph === 'dIrr_dwarf';

    for (let i = 0; i < count; i += 1) {
      const populationRoll = Math.random();
      const isGlobularMember = isMajor && majorClusters.length > 0 && populationRoll > 0.945;
      const isHalo = !isGlobularMember && isMajor && populationRoll > 0.865;
      const isBulge =
        !isGlobularMember &&
        !isHalo &&
        (isEllipticalOrUcd ? true : populationRoll < bulgeFraction);

      let lx = 0;
      let ly = 0;
      let lz = 0;
      let comp: StellarComponent = 'disk';
      let clusterIdx: number | undefined;

      if (isGlobularMember) {
        comp = 'globular';
        clusterIdx = i % majorClusters.length;
        const c = majorClusters[clusterIdx];
        const rStar = c.clusterRadius * Math.pow(Math.random(), 0.92);
        const thetaStar = Math.random() * Math.PI * 2;
        const phiStar = Math.acos(2 * Math.random() - 1);
        lx = Math.cos(c.angleCluster) * c.rCluster + rStar * Math.sin(phiStar) * Math.cos(thetaStar);
        ly = c.yCluster + rStar * Math.cos(phiStar) * 0.94;
        lz = Math.sin(c.angleCluster) * c.rCluster + rStar * Math.sin(phiStar) * Math.sin(thetaStar);
      } else if (isEllipticalOrUcd || isBulge) {
        comp = morph === 'E_giant' ? 'elliptical' : 'bulge';
        const qBin = Math.floor(Math.random() * VIRTUAL_RINGS);
        const qFrac = Math.random();
        const bulgeR =
          BULGE_RING_EDGES[qBin] + (BULGE_RING_EDGES[qBin + 1] - BULGE_RING_EDGES[qBin]) * qFrac;
        const bulgeSpan = isEllipticalOrUcd
          ? isUcd
            ? 0.92
            : 1.24
          : isLenticular
          ? 0.58
          : bulgeFraction >= 0.3
          ? 0.38
          : bulgeFraction >= 0.2
          ? 0.32
          : 0.25;
        const r = Math.max(0.0015 * opts.radius, opts.radius * bulgeR * bulgeSpan);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const barBlend =
          morph === 'SB_barred' && r < opts.radius * 0.28
            ? Math.max(0, Math.min(1, (bulgeR - 0.04) / 0.18))
            : 0;
        const barMul = 1.0 + 0.24 * Math.cos(2.0 * theta) * (barBlend * barBlend * (3 - 2 * barBlend));
        lx = r * barMul * Math.sin(phi) * Math.cos(theta);
        ly =
          r *
          Math.cos(phi) *
          (isUcd ? 0.86 : morph === 'E_giant' ? 0.74 : isLenticular ? 0.66 : 0.56);
        lz = r * barMul * Math.sin(phi) * Math.sin(theta);
        if (morph === 'E_giant') {
          lx *= 1.15;
          lz *= 0.86;
        }
      } else if (isHalo) {
        comp = 'halo';
        const r = opts.radius * (0.08 + 1.48 * Math.pow(Math.random(), 1.52));
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        lx = r * Math.sin(phi) * Math.cos(theta);
        ly = r * Math.cos(phi) * 0.76;
        lz = r * Math.sin(phi) * Math.sin(theta);
      } else if (isIrregular) {
        comp = 'disk';
        const pocketCount = morph === 'Irr_starburst' ? 11 : 7;
        const pocketIdx = i % pocketCount;
        const pAngle = (((galSeed ^ Math.imul(pocketIdx + 50, 0x9e3779b1)) >>> 0) / 4294967296) * Math.PI * 2;
        const pRad = opts.radius * (0.08 + 0.68 * ((pocketIdx + 0.5) / pocketCount));
        const subR = opts.radius * (0.06 + 0.34 * Math.pow(Math.random(), 0.92));
        const subA = Math.random() * Math.PI * 2;
        lx = Math.cos(pAngle) * pRad + Math.cos(subA) * subR;
        lz = Math.sin(pAngle) * pRad + Math.sin(subA) * subR;
        const uClamped = Math.max(0.02, Math.min(0.98, Math.random()));
        const hIrr = opts.radius * (morph === 'Irr_starburst' ? 0.095 : 0.13);
        ly = hIrr * 0.5 * Math.log(uClamped / (1 - uClamped));
      } else {
        comp = 'disk';
        // Continuous exponential radial sampling & axisymmetric azimuth (no t=0 pre-clumping rings)
        const qBin = Math.floor(Math.random() * VIRTUAL_RINGS);
        const qFrac = Math.random();
        const rNorm = Math.max(
          0.02,
          DISK_RING_EDGES[qBin] + (DISK_RING_EDGES[qBin + 1] - DISK_RING_EDGES[qBin]) * qFrac
        );
        const r = opts.radius * rNorm;
        const angle = Math.random() * Math.PI * 2;
        lx = Math.cos(angle) * r;
        lz = Math.sin(angle) * r;
        const baseHz = opts.radius * (isLenticular ? 0.036 : 0.02);
        const tEdge = Math.max(0, Math.min(1, (rNorm - 0.65) / 0.73));
        const edgeTaper = 1.0 - 0.42 * (tEdge * tEdge * (3 - 2 * tEdge));
        const uClamped = Math.max(0.015, Math.min(0.985, Math.random()));
        ly = baseHz * edgeTaper * 0.5 * Math.log(uClamped / (1 - uClamped));
      }

      const wx = opts.pos[0] + lx * basis.ux + ly * spinAxis[0] + lz * basis.vx;
      const wy = opts.pos[1] + lx * basis.uy + ly * spinAxis[1] + lz * basis.vy;
      const wz = opts.pos[2] + lx * basis.uz + ly * spinAxis[2] + lz * basis.vz;

      const vel = this.computeComponentVelocity(
        galaxy,
        gIdx,
        basis,
        wx - opts.pos[0],
        wy - opts.pos[1],
        wz - opts.pos[2],
        comp,
        clusterIdx,
        disp,
        Math.random(),
        Math.random(),
        Math.random()
      );

      const epochBias =
        comp !== 'disk' || isLenticular || formationAgeGyr >= 8.5
          ? 'old'
          : formationAgeGyr <= 4.2
          ? 'young'
          : 'balanced';
      const cls = pickRandomSpectralClass(epochBias);
      const preset = SPECTRAL_PRESETS[cls];
      const starName = `${galName} #${String(i + 1).padStart(3, '0')}`;
      this.addStar({
        name: starName,
        galaxyId,
        groupName: galName,
        stellarComponent: comp,
        clusterIdx,
        initialAge: Math.min(3600, preset.lifespan * Math.random() * 0.5),
        isNewlyFormed: comp === 'disk' && !isLenticular && (cls === 'O' || cls === 'B') && Math.random() < 0.35,
        pos: [wx, wy, wz],
        vel,
        spectralClass: cls,
        withPlanets: i === 2,
      });
    }

    galaxy.starCount = 1 + count;
    if (coreStar.mass <= 0) galaxy.mass = totalStellarMass;
    return galaxy;
  }

  // --- Individual Star & Galaxy Editing APIs ---

  public updateStar(id: string, patch: StarUpdatePatch): boolean {
    const idx = this.starIndexById.get(id);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    if (!s) return false;

    this.truncateFutureIfBranched();
    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
    }

    if (patch.name !== undefined) s.name = patch.name.trim() || s.name;
    if (patch.mass !== undefined && Number.isFinite(patch.mass)) {
      s.mass = Math.max(0.02, Math.min(5000, patch.mass));
    }
    if (patch.spectralClass !== undefined && patch.spectralClass !== s.spectralClass) {
      const preset = SPECTRAL_PRESETS[patch.spectralClass];
      s.spectralClass = patch.spectralClass;
      s.temperature = preset.temperature;
      const nextRadius =
        patch.spectralClass === 'BH' ? (s.isGalaxyCore ? 0.012 : 0.00055) : preset.radius;
      s.baseRadius = nextRadius;
      s.radius = nextRadius;
      s.colorHex =
        patch.spectralClass === 'BH'
          ? s.isGalaxyCore
            ? '#F59E0B'
            : '#334155'
          : preset.colorHex;
      if (patch.spectralClass === 'BH') s.stage = 'black_hole';
      else if (patch.spectralClass === 'NS') s.stage = 'neutron_star';
      else if (s.stage === 'black_hole' || s.stage === 'neutron_star') s.stage = 'main_sequence';
    }
    if (patch.temperature !== undefined && Number.isFinite(patch.temperature)) {
      s.temperature = Math.max(0, Math.min(800000, patch.temperature));
      if (s.stage !== 'black_hole' && s.stage !== 'neutron_star') {
        s.spectralClass = temperatureToSpectralClass(s.temperature);
        s.colorHex = temperatureToColorHex(s.temperature);
      }
    }
    if (patch.stage !== undefined) {
      s.stage = patch.stage;
      if (patch.stage === 'black_hole') {
        s.spectralClass = 'BH';
        s.colorHex = s.isGalaxyCore ? '#F59E0B' : '#334155';
        s.radius = s.isGalaxyCore ? 0.012 : 0.00055;
        s.baseRadius = s.radius;
        s.temperature = 0;
      } else if (patch.stage === 'neutron_star') {
        s.spectralClass = 'NS';
        s.colorHex = '#67E8F9';
        s.radius = 0.00045;
        s.baseRadius = 0.00045;
        s.temperature = 550000;
      } else if (patch.stage === 'supernova') {
        s.supernovaTimer = 0.002;
        s.colorHex = '#CBE8FF';
      } else if (patch.stage === 'red_giant') {
        s.temperature = 3250;
        s.spectralClass = temperatureToSpectralClass(3250);
        s.colorHex = temperatureToColorHex(3250);
        s.radius = Math.min(0.011, Math.max(0.0024, s.baseRadius * 2.5));
      } else if (patch.stage === 'supergiant') {
        s.temperature = s.mass >= 20 ? 11500 : 3550;
        s.spectralClass = temperatureToSpectralClass(s.temperature);
        s.colorHex = temperatureToColorHex(s.temperature);
        s.radius = Math.min(0.018, Math.max(0.0045, s.baseRadius * 3.8));
      } else if (patch.stage === 'white_dwarf') {
        s.temperature = 26000;
        s.spectralClass = temperatureToSpectralClass(26000);
        s.colorHex = temperatureToColorHex(26000);
        s.radius = Math.max(0.00028, s.baseRadius * 0.36);
      } else {
        s.radius = s.baseRadius;
        if (s.temperature <= 0) s.temperature = 5780;
        s.spectralClass = temperatureToSpectralClass(s.temperature);
        s.colorHex = temperatureToColorHex(s.temperature);
      }
    }

    const posChanged =
      patch.x !== undefined || patch.y !== undefined || patch.z !== undefined;
    if (patch.x !== undefined && Number.isFinite(patch.x)) s.x = patch.x;
    if (patch.y !== undefined && Number.isFinite(patch.y)) s.y = patch.y;
    if (patch.z !== undefined && Number.isFinite(patch.z)) s.z = patch.z;
    if (patch.vx !== undefined && Number.isFinite(patch.vx)) s.vx = patch.vx;
    if (patch.vy !== undefined && Number.isFinite(patch.vy)) s.vy = patch.vy;
    if (patch.vz !== undefined && Number.isFinite(patch.vz)) s.vz = patch.vz;

    s.rgbCache = hexToRgbUnit(s.colorHex);
    if (s.virtualKey) {
      this.syncVirtualStarOverride(s, posChanged);
    }
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public updateGalaxy(id: string, patch: GalaxyUpdatePatch): boolean {
    const gIdx = this.galaxyIndexById.get(id);
    if (gIdx === undefined) return false;
    const g = this.galaxies[gIdx];
    const members = this.galaxyStarMap.get(id) ?? [];

    this.truncateFutureIfBranched();

    if (patch.name !== undefined) {
      const cleanName = patch.name.trim() || g.name;
      g.name = cleanName;
      if (patch.syncStarNames !== false) {
        let starNum = 1;
        for (const sIdx of members) {
          const s = this.stars[sIdx];
          s.groupName = cleanName;
          if (s.isGalaxyCore) {
            s.name = `${cleanName} Core`;
          } else {
            s.name = `${cleanName} #${String(starNum++).padStart(3, '0')}`;
          }
        }
      }
    }

    if (patch.massScale !== undefined && Number.isFinite(patch.massScale) && patch.massScale > 0) {
      const ratio = Math.max(0.1, Math.min(10, patch.massScale));
      for (const sIdx of members) {
        this.stars[sIdx].mass *= ratio;
      }
      g.mass *= ratio;
    }

    if (
      patch.darkMatterScale !== undefined &&
      Number.isFinite(patch.darkMatterScale) &&
      patch.darkMatterScale > 0
    ) {
      const ratio = Math.max(0.1, Math.min(10, patch.darkMatterScale));
      g.darkMatterMass = Math.max(20, g.darkMatterMass * ratio);
    }
    if (patch.darkMatterMass !== undefined && Number.isFinite(patch.darkMatterMass)) {
      g.darkMatterMass = Math.max(0, Math.min(100000, patch.darkMatterMass));
    }
    if (patch.gasReserve !== undefined && Number.isFinite(patch.gasReserve)) {
      g.gasReserve = Math.max(0, Math.min(2000, patch.gasReserve));
    }
    if (patch.formationAgeGyr !== undefined && Number.isFinite(patch.formationAgeGyr)) {
      const ageGyr = Math.max(0.2, Math.min(13.5, patch.formationAgeGyr));
      g.formationAgeGyr = ageGyr;
      const epochInfo = describeGalaxyEpoch(ageGyr);
      g.colorTint = epochInfo.colorHex;
      const morph = resolveGalaxyMorphology(g);
      const ageNorm = ageGyr / 13.5;
      g.starFormationRate = Number(
        (
          (morph === 'Irr_starburst'
            ? 1.25
            : isSpiralDiskMorphology(morph)
            ? 0.95
            : morph === 'dIrr_dwarf'
            ? 0.62
            : 0.25) * Math.max(0.06, 1.35 - ageNorm * 1.15)
        ).toFixed(2)
      );
      const epochBias: 'young' | 'old' | 'balanced' =
        ageGyr >= 8.5 ? 'old' : ageGyr <= 4.2 ? 'young' : 'balanced';
      const isLenticular = morph === 'S0_lenticular';
      for (const sIdx of members) {
        const s = this.stars[sIdx];
        if (
          !s ||
          s.isGalaxyCore ||
          s.isPersistentEdit ||
          s.stage === 'black_hole' ||
          s.stage === 'neutron_star' ||
          s.stage === 'supernova'
        ) {
          continue;
        }
        const comp = s.stellarComponent ?? 'disk';
        const memberBias: 'young' | 'old' | 'balanced' =
          comp !== 'disk' || isLenticular ? 'old' : epochBias;
        const hashRoll = (hashString32(s.id) % 10000) / 10000;
        const tempRoll = (hashString32(s.id + ':t') % 10000) / 10000;
        const nextCls = pickRandomSpectralClass(memberBias, hashRoll);
        const nextPreset = SPECTRAL_PRESETS[nextCls];
        const nextTemp = sampleTemperatureInClass(nextCls, tempRoll);
        const nextColor = temperatureToColorHex(nextTemp);
        s.spectralClass = nextCls;
        s.temperature = nextTemp;
        s.mass = nextPreset.mass;
        s.baseRadius = nextPreset.radius;
        s.radius = nextPreset.radius;
        s.lifespan = nextPreset.lifespan;
        s.colorHex = nextColor;
        s.rgbCache = hexToRgbUnit(nextColor);
      }
      this.gpuPoolDirty = true;
      this.virtualMaskDirty = true;
      this.filamentsDirty = true;
    }

    const dx = patch.x !== undefined && Number.isFinite(patch.x) ? patch.x - g.x : 0;
    const dy = patch.y !== undefined && Number.isFinite(patch.y) ? patch.y - g.y : 0;
    const dz = patch.z !== undefined && Number.isFinite(patch.z) ? patch.z - g.z : 0;
    const dvx = patch.vx !== undefined && Number.isFinite(patch.vx) ? patch.vx - g.vx : 0;
    const dvy = patch.vy !== undefined && Number.isFinite(patch.vy) ? patch.vy - g.vy : 0;
    const dvz = patch.vz !== undefined && Number.isFinite(patch.vz) ? patch.vz - g.vz : 0;

    if (dx !== 0 || dy !== 0 || dz !== 0 || dvx !== 0 || dvy !== 0 || dvz !== 0) {
      g.x += dx;
      g.y += dy;
      g.z += dz;
      g.vx += dvx;
      g.vy += dvy;
      g.vz += dvz;
      this.galSyncedX[gIdx] = g.x;
      this.galSyncedY[gIdx] = g.y;
      this.galSyncedZ[gIdx] = g.z;
      for (const sIdx of members) {
        const s = this.stars[sIdx];
        s.x += dx;
        s.y += dy;
        s.z += dz;
        s.vx += dvx;
        s.vy += dvy;
        s.vz += dvz;
      }
      this.filamentsDirty = true;
    }

    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public triggerSupernovaOnSelected(): boolean {
    if (this.inspectedKind !== 'star' || !this.inspectedId) return false;
    return this.updateStar(this.inspectedId, { stage: 'supernova', mass: 16 });
  }

  public promoteVirtualStar(
    galaxyId: string,
    slotIdx: number,
    asPersistentEdit = false
  ): StarEntity | null {
    const key = makeVirtualKey(galaxyId, slotIdx);
    if (this.deletedVirtualKeys.has(key)) return null;

    const existing =
      this.activeVirtualStarByKey.get(key) ??
      this.stars.find((st) => st.virtualKey === key);
    if (existing) {
      if (asPersistentEdit && !existing.isPersistentEdit) {
        existing.isPersistentEdit = true;
        this.persistentVirtualKeys.add(key);
        this.activeVirtualStarByKey.delete(key);
        this.topologyDirty = true;
      }
      return existing;
    }

    const gIdx = this.galaxyIndexById.get(galaxyId);
    if (gIdx === undefined) return null;
    const g = this.galaxies[gIdx];
    if (!g) return null;

    const sample = sampleVirtualStarSlot(g, slotIdx);
    const basis = buildDiskBasis(g.spinAxis);
    const spinPhase = this.galSpinPhase[gIdx] ?? 0;

    let tDx = 0;
    let tDy = 0;
    let tDz = 0;
    let tStr = 0;
    const partnerIdx = this.interactingNeighborIdx[gIdx];
    if (partnerIdx >= 0 && this.galaxies[partnerIdx]) {
      const p = this.galaxies[partnerIdx];
      const len = Math.hypot(p.x - g.x, p.y - g.y, p.z - g.z) || 1;
      tDx = (p.x - g.x) / len;
      tDy = (p.y - g.y) / len;
      tDz = (p.z - g.z) / len;
      tStr = g.tidalHeat ?? 0;
    }

    const pos = evaluateVirtualStarWorldPos(g, sample, spinPhase, basis, tDx, tDy, tDz, tStr);
    const vel = this.computeComponentVelocity(
      g,
      gIdx,
      basis,
      pos.wx - g.x,
      pos.wy - g.y,
      pos.wz - g.z,
      sample.stellarComponent,
      sample.clusterIdx >= 0 ? sample.clusterIdx : undefined,
      0.16,
      ((slotIdx * 2654435761) >>> 0) / 4294967296,
      (((slotIdx + 7) * 1597334677) >>> 0) / 4294967296,
      (((slotIdx + 13) * 2246822519) >>> 0) / 4294967296
    );

    const star = createMaterializedStarEntity(
      g,
      sample,
      pos.wx,
      pos.wy,
      pos.wz,
      vel[0],
      vel[1],
      vel[2],
      pos.crestBoost,
      this.currentTime,
      asPersistentEdit
    );

    const ov = this.starOverrides.get(key);
    if (ov) {
      if (ov.name !== undefined) star.name = ov.name;
      if (ov.mass !== undefined && Number.isFinite(ov.mass)) star.mass = ov.mass;
      if (ov.temperature !== undefined && Number.isFinite(ov.temperature)) {
        star.temperature = ov.temperature;
      }
      if (ov.spectralClass !== undefined) star.spectralClass = ov.spectralClass;
      if (ov.colorHex !== undefined) {
        star.colorHex = ov.colorHex;
        star.rgbCache = hexToRgbUnit(ov.colorHex);
      }
      if (Array.isArray(ov.planets)) {
        star.planets = ov.planets.map(clonePlanet);
      }
      if (ov.freeWorldPos) {
        star.x = ov.freeWorldPos[0];
        star.y = ov.freeWorldPos[1];
        star.z = ov.freeWorldPos[2];
        star.trail = [star.x, star.y, star.z];
      } else if (ov.orbitOverride) {
        const [rOv, aOv, yOv, wOv] = ov.orbitOverride;
        const theta = aOv + spinPhase * wOv;
        const sLen = Math.hypot(g.spinAxis[0], g.spinAxis[1], g.spinAxis[2]) || 1;
        const snx = g.spinAxis[0] / sLen;
        const sny = g.spinAxis[1] / sLen;
        const snz = g.spinAxis[2] / sLen;
        star.x = g.x + (basis.ux * Math.cos(theta) + basis.vx * Math.sin(theta)) * rOv + snx * yOv;
        star.y = g.y + (basis.uy * Math.cos(theta) + basis.vy * Math.sin(theta)) * rOv + sny * yOv;
        star.z = g.z + (basis.uz * Math.cos(theta) + basis.vz * Math.sin(theta)) * rOv + snz * yOv;
        star.trail = [star.x, star.y, star.z];
      }
      star.isPersistentEdit = true;
    }

    this.ensureStarCapacity(1, [star.x, star.y, star.z]);
    this.stars.push(star);
    const idx = this.stars.length - 1;
    this.starIndexById.set(star.id, idx);
    const list = this.galaxyStarMap.get(g.id);
    if (list) list.push(idx);
    g.starCount += 1;

    if (asPersistentEdit) {
      this.persistentVirtualKeys.add(key);
      this.topologyDirty = true;
    } else {
      this.activeVirtualStarByKey.set(key, star);
    }

    this.virtualMaskDirty = true;
    this.renderDirty = true;
    return star;
  }

  public materializeVirtualStarByInput(
    galaxyId: string,
    rawInput: string | number
  ): { star: StarEntity; slotIdx: number } | null {
    const gIdx = this.galaxyIndexById.get(galaxyId);
    if (gIdx === undefined) return null;
    const g = this.galaxies[gIdx];
    if (!g) return null;

    const totalSlots = Math.max(1, Math.min(240000, g.visualStarCount ?? g.starCount ?? 1));
    let slotIdx: number;
    if (typeof rawInput === 'number' && Number.isFinite(rawInput)) {
      slotIdx = ((Math.trunc(rawInput) % totalSlots) + totalSlots) % totalSlots;
    } else {
      const trimmed = String(rawInput).trim();
      if (!trimmed) return null;
      if (/^-?\d+$/.test(trimmed)) {
        const parsed = parseInt(trimmed, 10);
        if (!Number.isFinite(parsed)) return null;
        slotIdx = ((parsed % totalSlots) + totalSlots) % totalSlots;
      } else {
        slotIdx = (hashString32(trimmed) >>> 0) % totalSlots;
      }
    }

    const key = makeVirtualKey(galaxyId, slotIdx);
    if (this.deletedVirtualKeys.has(key)) {
      this.deletedVirtualKeys.delete(key);
      this.virtualMaskDirty = true;
    }

    const star = this.promoteVirtualStar(galaxyId, slotIdx, true);
    if (!star) return null;

    this.inspectedKind = 'star';
    this.inspectedId = star.id;
    this.selectedPlanetId = null;
    this.topologyDirty = true;
    this.renderDirty = true;
    return { star, slotIdx };
  }

  public materializeRandomVirtualStar(
    galaxyId: string
  ): { star: StarEntity; slotIdx: number } | null {
    const gIdx = this.galaxyIndexById.get(galaxyId);
    if (gIdx === undefined) return null;
    const g = this.galaxies[gIdx];
    if (!g) return null;

    const totalSlots = Math.max(1, Math.min(240000, g.visualStarCount ?? g.starCount ?? 1));
    const slotIdx = Math.floor(Math.random() * totalSlots);
    return this.materializeVirtualStarByInput(galaxyId, slotIdx);
  }

  public syncCameraVicinityMaterialization(_force = false): void {
    // 100% GPU galaxy rendering: automatic vicinity materialization is disabled to eliminate
    // bright CPU/GPU mismatch splatters. Individual stars are materialized strictly on
    // explicit user click/selection via pickGalaxyVirtualStarByScreen.
    let hasTransient = false;
    for (const st of this.activeVirtualStarByKey.values()) {
      if (!st.isPersistentEdit && st.id !== this.inspectedId) {
        hasTransient = true;
        break;
      }
    }
    if (hasTransient) {
      this.stars = this.stars.filter(
        (s) => !s.virtualKey || s.isPersistentEdit || s.id === this.inspectedId
      );
      this.rebuildIndicesPreservingTopology();
      this.virtualMaskDirty = true;
    }
  }

  private rebuildIndicesPreservingTopology(): void {
    const prevTopologyDirty = this.topologyDirty;
    this.galaxyStarMap.clear();
    this.starIndexById.clear();
    this.galaxyIndexById.clear();
    this.activeVirtualStarByKey.clear();
    this.ensureGalaxyBuffers(this.galaxies.length);

    for (let i = 0; i < this.galaxies.length; i += 1) {
      const g = this.galaxies[i];
      g.starCount = 0;
      this.galaxyIndexById.set(g.id, i);
      this.galaxyStarMap.set(g.id, []);
    }

    const freeStars: number[] = [];
    for (let i = 0; i < this.stars.length; i += 1) {
      const s = this.stars[i];
      this.starIndexById.set(s.id, i);
      if (s.virtualKey && !s.isPersistentEdit) {
        this.activeVirtualStarByKey.set(s.virtualKey, s);
      }
      if (s.galaxyId) {
        const list = this.galaxyStarMap.get(s.galaxyId);
        if (list) {
          list.push(i);
          const gIdx = this.galaxyIndexById.get(s.galaxyId);
          if (gIdx !== undefined) this.galaxies[gIdx].starCount += 1;
        }
      } else if (freeStars.length < MAX_ACTIVE_NBODY_STARS) {
        freeStars.push(i);
      }
    }

    this.activeFreeStarIndices = freeStars;
    this.topologyDirty = prevTopologyDirty;
    this.refreshFocalPool();
  }

  public deleteInspected(): boolean {
    if (!this.inspectedId || !this.inspectedKind) return false;
    this.truncateFutureIfBranched();

    if (this.inspectedKind === 'star') {
      const targetIdx = this.starIndexById.get(this.inspectedId);
      const target = targetIdx !== undefined ? this.stars[targetIdx] : undefined;
      if (target?.virtualKey) {
        this.deletedVirtualKeys.add(target.virtualKey);
        this.persistentVirtualKeys.delete(target.virtualKey);
        this.activeVirtualStarByKey.delete(target.virtualKey);
      }
      this.stars = this.stars.filter((s) => s.id !== this.inspectedId);
    } else if (this.inspectedKind === 'galaxy') {
      const targetGalId = this.inspectedId;
      const keyPrefix = `${targetGalId}:`;
      for (const k of this.deletedVirtualKeys) {
        if (k.startsWith(keyPrefix)) this.deletedVirtualKeys.delete(k);
      }
      for (const k of this.persistentVirtualKeys) {
        if (k.startsWith(keyPrefix)) this.persistentVirtualKeys.delete(k);
      }
      for (const k of this.activeVirtualStarByKey.keys()) {
        if (k.startsWith(keyPrefix)) this.activeVirtualStarByKey.delete(k);
      }
      this.galaxies = this.galaxies.filter((g) => g.id !== targetGalId);
      this.stars = this.stars.filter((s) => s.galaxyId !== targetGalId);
      this.virtualMaskDirty = true;
      this.gpuPoolDirty = true;
      this.rebuildCosmicFilaments();
    }

    this.inspectedId = null;
    this.inspectedKind = null;
    this.selectedPlanetId = null;
    this.rebuildIndices();
    return true;
  }

  // --- Planetary System CRUD (Compact Stellar Scale) ---

  public addPlanet(
    starId: string,
    planetType: PlanetType = 'rocky',
    custom?: Partial<PlanetOrbit>
  ): PlanetOrbit | null {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return null;
    const s = this.stars[idx];
    if (!s) return null;

    this.truncateFutureIfBranched();
    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
    }

    const spec = PLANET_TYPE_PRESETS[planetType] ?? PLANET_TYPE_PRESETS.rocky;
    const letters = 'bcdefghijklmnopqrstuvwxyz';
    const minAnchor = Math.max(s.radius * 2.8, 0.0036);
    const maxAxis = s.planets.reduce((m, p) => Math.max(m, p.semiMajorAxis), minAnchor - 0.0028);
    const rawAxis =
      custom?.semiMajorAxis ??
      Number(Math.min(MAX_PLANET_SEMI_MAJOR, maxAxis + 0.004).toFixed(5));
    const clampedAxis = Math.max(MIN_PLANET_SEMI_MAJOR, Math.min(MAX_PLANET_SEMI_MAJOR, rawAxis));
    const clampedRadius = Math.max(
      MIN_PLANET_RADIUS,
      Math.min(MAX_PLANET_RADIUS, custom?.radius ?? spec.defaultRadius)
    );
    const defaultMinerals = custom?.surfaceMinerals
      ? { ...custom.surfaceMinerals }
      : getDefaultMineralsForPlanet(planetType);
    const surfaceColorAuto = custom?.surfaceColorAuto ?? (custom?.color ? false : true);
    const basePlanet: PlanetOrbit = {
      id: nextId('pl'),
      name: custom?.name ?? `${s.name} ${letters[s.planets.length % letters.length]}`,
      planetType,
      semiMajorAxis: clampedAxis,
      angle: custom?.angle ?? Math.random() * Math.PI * 2,
      angularSpeed: custom?.angularSpeed ?? computeKeplerAngularSpeed(s.mass, clampedAxis),
      radius: clampedRadius,
      color: custom?.color ?? spec.defaultColor,
      hasRing: custom?.hasRing ?? spec.defaultRing,
      ringPreset: custom?.ringPreset ?? 'auto',
      surfaceMinerals: defaultMinerals,
      surfaceColorAuto,
      inclination: custom?.inclination ?? (Math.random() - 0.5) * 0.12,
      atmosphereGases: custom?.atmosphereGases
        ? { ...custom.atmosphereGases }
        : getDefaultAtmosphereForPlanet(planetType),
      approachDistanceScale: custom?.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE,
      axialSpinAngle: custom?.axialSpinAngle ?? Math.random() * Math.PI * 2,
      axialRotationPeriodHours:
        custom?.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(planetType),
      tidallyLocked: custom?.tidallyLocked ?? false,
    };
    if (basePlanet.surfaceColorAuto) {
      basePlanet.color = resolvePlanetBaseColorHex(basePlanet);
    }

    s.planets.push(basePlanet);
    if (s.virtualKey) {
      this.syncVirtualStarOverride(s, false);
    }
    this.selectedPlanetId = basePlanet.id;
    this.planetDirtyStarIds.add(s.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return basePlanet;
  }

  public updatePlanet(
    starId: string,
    planetId: string,
    patch: Partial<PlanetOrbit>
  ): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    if (!s) return false;
    const p = s.planets.find((item) => item.id === planetId);
    if (!p) return false;

    this.truncateFutureIfBranched();
    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
    }

    let geometryDirty = false;
    if (patch.name !== undefined) p.name = patch.name.trim() || p.name;
    if (patch.planetType !== undefined && PLANET_TYPE_ORDER.includes(patch.planetType)) {
      if (p.planetType !== patch.planetType) geometryDirty = true;
      p.planetType = patch.planetType;
    }
    if (patch.semiMajorAxis !== undefined && Number.isFinite(patch.semiMajorAxis)) {
      p.semiMajorAxis = Math.max(
        MIN_PLANET_SEMI_MAJOR,
        Math.min(MAX_PLANET_SEMI_MAJOR, patch.semiMajorAxis)
      );
      geometryDirty = true;
    }
    if (patch.angularSpeed !== undefined && Number.isFinite(patch.angularSpeed)) {
      p.angularSpeed = Math.max(
        MIN_PLANET_ANGULAR_SPEED,
        Math.min(MAX_PLANET_ANGULAR_SPEED, patch.angularSpeed)
      );
    }
    if (patch.radius !== undefined && Number.isFinite(patch.radius)) {
      p.radius = Math.max(MIN_PLANET_RADIUS, Math.min(MAX_PLANET_RADIUS, patch.radius));
    }
    if (patch.color !== undefined) {
      if (p.color !== patch.color) geometryDirty = true;
      p.color = patch.color;
    }
    if (patch.hasRing !== undefined) {
      if (p.hasRing !== patch.hasRing) geometryDirty = true;
      p.hasRing = patch.hasRing;
    }
    if (patch.ringPreset !== undefined) {
      if (p.ringPreset !== patch.ringPreset) geometryDirty = true;
      p.ringPreset = patch.ringPreset;
    }
    if (patch.surfaceMinerals !== undefined) {
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(patch.surfaceMinerals)) {
        if (Number.isFinite(v) && v > 0) {
          cleaned[k] = Math.max(0, Math.min(200, v));
        }
      }
      p.surfaceMinerals = cleaned;
      if (p.surfaceColorAuto !== false) {
        p.color = resolvePlanetBaseColorHex(p);
      }
      geometryDirty = true;
    }
    if (patch.surfaceColorAuto !== undefined) {
      p.surfaceColorAuto = patch.surfaceColorAuto;
      if (patch.surfaceColorAuto) {
        p.color = resolvePlanetBaseColorHex(p);
      }
      geometryDirty = true;
    }
    if (patch.inclination !== undefined && Number.isFinite(patch.inclination)) {
      p.inclination = Math.max(-1.0, Math.min(1.0, patch.inclination));
      geometryDirty = true;
    }
    if (patch.atmosphereGases !== undefined) {
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(patch.atmosphereGases)) {
        if (Number.isFinite(v) && v > 0) {
          cleaned[k] = Math.max(0, Math.min(250, v));
        }
      }
      p.atmosphereGases = cleaned;
    }
    if (patch.approachDistanceScale !== undefined && Number.isFinite(patch.approachDistanceScale)) {
      p.approachDistanceScale = Math.max(1.008, Math.min(2.5, patch.approachDistanceScale));
    }
    if (
      patch.axialRotationPeriodHours !== undefined &&
      Number.isFinite(patch.axialRotationPeriodHours)
    ) {
      const sign = patch.axialRotationPeriodHours < 0 ? -1 : 1;
      p.axialRotationPeriodHours =
        sign *
        Math.max(
          MIN_ROTATION_PERIOD_HOURS,
          Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(patch.axialRotationPeriodHours))
        );
    }
    if (patch.tidallyLocked !== undefined) {
      p.tidallyLocked = patch.tidallyLocked;
      if (p.tidallyLocked) {
        p.axialSpinAngle = (((-p.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
    }
    if (patch.axialSpinAngle !== undefined && Number.isFinite(patch.axialSpinAngle)) {
      p.axialSpinAngle = patch.axialSpinAngle;
    }
    if (patch.magneticFieldAuto !== undefined) {
      p.magneticFieldAuto = patch.magneticFieldAuto;
    }
    if (
      patch.magneticFieldStrengthGauss !== undefined &&
      Number.isFinite(patch.magneticFieldStrengthGauss)
    ) {
      p.magneticFieldStrengthGauss = Math.max(0, Math.min(25, patch.magneticFieldStrengthGauss));
    }
    if (patch.magneticTiltDeg !== undefined && Number.isFinite(patch.magneticTiltDeg)) {
      p.magneticTiltDeg = Math.max(0, Math.min(90, patch.magneticTiltDeg));
    }

    if (geometryDirty) {
      this.planetDirtyStarIds.add(s.id);
    }
    if (s.virtualKey) {
      this.syncVirtualStarOverride(s, false);
    }
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public randomizePlanet(starId: string, planetId: string): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    if (!s) return false;
    const p = s.planets.find((item) => item.id === planetId);
    if (!p) return false;

    this.truncateFutureIfBranched();
    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
    }

    const logRand = (min: number, max: number) => {
      const a = Math.max(1e-8, min);
      const b = Math.max(a * 1.0001, max);
      return a * Math.pow(b / a, Math.random());
    };

    const randomHexColor = (): string => {
      const h = Math.random() * 360;
      const sat = 0.22 + Math.random() * 0.62;
      const lig = 0.28 + Math.random() * 0.5;
      const c = (1 - Math.abs(2 * lig - 1)) * sat;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m = lig - c / 2;
      let r = 0;
      let g = 0;
      let b = 0;
      if (h < 60) [r, g, b] = [c, x, 0];
      else if (h < 120) [r, g, b] = [x, c, 0];
      else if (h < 180) [r, g, b] = [0, c, x];
      else if (h < 240) [r, g, b] = [0, x, c];
      else if (h < 300) [r, g, b] = [x, 0, c];
      else [r, g, b] = [c, 0, x];
      const toHex = (v: number) =>
        Math.round(Math.max(0, Math.min(255, (v + m) * 255)))
          .toString(16)
          .padStart(2, '0');
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    };

    const randomGasMix = (maxGases: number, allowVacuum: boolean): Record<string, number> => {
      const roll = Math.random();
      let totalBar = 0;
      if (allowVacuum && roll < 0.14) {
        return {};
      } else if (roll < 0.34) {
        totalBar = logRand(0.001, 0.08);
      } else if (roll < 0.64) {
        totalBar = logRand(0.18, 3.2);
      } else if (roll < 0.86) {
        totalBar = logRand(3.5, 13.0);
      } else {
        totalBar = logRand(13.0, 29.5);
      }

      const pool = [...PLANET_GAS_CATALOG];
      const count = 1 + Math.floor(Math.random() * Math.max(1, Math.min(maxGases, pool.length)));
      const picked: string[] = [];
      for (let i = 0; i < count && pool.length > 0; i += 1) {
        const pickIdx = Math.floor(Math.random() * pool.length);
        picked.push(pool[pickIdx].id);
        pool.splice(pickIdx, 1);
      }

      const rawWeights = picked.map((_, i) =>
        i === 0 ? 0.5 + Math.random() * 2.5 : Math.pow(Math.random(), 1.8) * 1.4 + 0.02
      );
      const wSum = rawWeights.reduce((acc, w) => acc + w, 0) || 1;
      const mix: Record<string, number> = {};
      for (let i = 0; i < picked.length; i += 1) {
        const bar = Number(((rawWeights[i] / wSum) * totalBar).toFixed(4));
        if (bar > 0) mix[picked[i]] = bar;
      }
      return mix;
    };

    const randomMineralMix = (minCount: number, maxCount: number): Record<string, number> => {
      const pool = [...SURFACE_MINERAL_CATALOG];
      const count = Math.min(
        pool.length,
        minCount + Math.floor(Math.random() * Math.max(1, maxCount - minCount + 1))
      );
      const picked: string[] = [];
      for (let i = 0; i < count && pool.length > 0; i += 1) {
        const pickIdx = Math.floor(Math.random() * pool.length);
        picked.push(pool[pickIdx].id);
        pool.splice(pickIdx, 1);
      }
      const weights = picked.map(() => 0.1 + Math.pow(Math.random(), 1.2) * 1.8);
      const wSum = weights.reduce((acc, w) => acc + w, 0) || 1;
      const mix: Record<string, number> = {};
      for (let i = 0; i < picked.length; i += 1) {
        mix[picked[i]] = Number(((weights[i] / wSum) * 100).toFixed(1));
      }
      return mix;
    };

    const namePrefixes = [
      'Aurelia',
      'Vespera',
      'Thalassa',
      'Nereid',
      'Cinder',
      'Borealis',
      'Helion',
      'Cygnus',
      'Orpheus',
      'Hyperion',
      'Kalypso',
      'Zephyra',
      'Solstice',
      'Caelum',
      'Saffron',
      'Nyx',
      'Valen',
      'Erebus',
      'Arden',
      'Lyra',
      'Kestrel',
      'Pelagia',
    ];
    const nameSuffixes = [
      'b',
      'c',
      'd',
      'e',
      'f',
      'I',
      'II',
      'III',
      'IV',
      'V',
      'VI',
      'Prime',
      'Minor',
      'Major',
    ];
    const ringChoices = PLANET_RING_ORDER.filter((r) => r !== 'auto');

    // 1. Identity & Type
    const pPrefix = namePrefixes[Math.floor(Math.random() * namePrefixes.length)];
    const pSuffix = nameSuffixes[Math.floor(Math.random() * nameSuffixes.length)];
    p.name = `${pPrefix}-${Math.floor(10 + Math.random() * 890)} ${pSuffix}`;
    p.planetType = PLANET_TYPE_ORDER[Math.floor(Math.random() * PLANET_TYPE_ORDER.length)];

    // 2. Orbit & Size (independent continuous ranges)
    const minAxis = Math.max(MIN_PLANET_SEMI_MAJOR, s.radius * 3.0);
    const maxAxis = Math.max(minAxis * 2.5, Math.min(MAX_PLANET_SEMI_MAJOR, 0.28));
    p.semiMajorAxis = Number(logRand(minAxis, maxAxis).toFixed(5));
    p.angle = Math.random() * Math.PI * 2;
    const baseOmega = computeKeplerAngularSpeed(p.semiMajorAxis, s.mass);
    const omegaJitter = 0.25 + Math.random() * 3.2;
    const omegaSign = Math.random() < 0.14 ? -1 : 1;
    p.angularSpeed = Math.max(
      MIN_PLANET_ANGULAR_SPEED,
      Math.min(MAX_PLANET_ANGULAR_SPEED, omegaSign * baseOmega * omegaJitter)
    );
    p.radius = Number(logRand(MIN_PLANET_RADIUS, MAX_PLANET_RADIUS * 0.65).toFixed(6));
    p.inclination = Number(((Math.random() * 2 - 1) * (Math.random() < 0.2 ? 0.85 : 0.36)).toFixed(4));

    // 3. Individual Atmosphere, Minerals & Surface Color (no preset reuse!)
    p.atmosphereGases = randomGasMix(7, true);
    p.surfaceMinerals = randomMineralMix(2, 6);
    p.surfaceColorAuto = Math.random() < 0.5;
    p.color = p.surfaceColorAuto ? resolvePlanetBaseColorHex(p) : randomHexColor();

    // 4. Rings
    p.hasRing = Math.random() < 0.45;
    p.ringPreset =
      ringChoices[Math.floor(Math.random() * ringChoices.length)] ?? 'saturn';

    // 5. Rotation, Axial Tilt & Tidal Lock
    p.axialTiltDeg = Number((Math.random() * 180).toFixed(1));
    p.tidallyLocked = Math.random() < 0.22;
    const spinSign = Math.random() < 0.22 ? -1 : 1;
    p.axialRotationPeriodHours = Number(
      (spinSign * logRand(MIN_ROTATION_PERIOD_HOURS, 3600)).toFixed(2)
    );
    p.axialSpinAngle = p.tidallyLocked
      ? (((-p.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      : Math.random() * Math.PI * 2;

    // 6. Magnetic Field (explicit individual values randomized)
    p.magneticFieldAuto = Math.random() < 0.22;
    p.magneticFieldStrengthGauss =
      Math.random() < 0.12 ? 0 : Number(logRand(0.02, 18.0).toFixed(3));
    p.magneticTiltDeg = Number((Math.random() * 90).toFixed(1));

    // 7. Completely custom randomized moons (0..6, every moon sub-field rolled independently)
    const moonCount = Math.floor(Math.random() * 7);
    const moonNames = [
      'Selene',
      'Phobos',
      'Deimos',
      'Io',
      'Europa',
      'Ganymede',
      'Callisto',
      'Titan',
      'Enceladus',
      'Rhea',
      'Miranda',
      'Triton',
      'Charon',
      'Mimas',
      'Oberon',
      'Ariel',
      'Dione',
      'Tethys',
      'Iapetus',
      'Umbriel',
    ];
    const nextMoons: MoonOrbit[] = [];
    const moonAxes: number[] = [];
    for (let mIdx = 0; mIdx < moonCount; mIdx += 1) {
      moonAxes.push(
        Number(logRand(MIN_MOON_SEMI_MAJOR_RP + 0.4, MAX_MOON_SEMI_MAJOR_RP * 0.9).toFixed(3))
      );
    }
    moonAxes.sort((a, b) => a - b);

    for (let mIdx = 0; mIdx < moonCount; mIdx += 1) {
      const mType = PLANET_TYPE_ORDER[Math.floor(Math.random() * PLANET_TYPE_ORDER.length)];
      const mNameBase = moonNames[Math.floor(Math.random() * moonNames.length)];
      const mAxis = moonAxes[mIdx];
      const mRad = Number(logRand(MIN_MOON_RADIUS_RP, MAX_MOON_RADIUS_RP).toFixed(4));
      const mAngle = Math.random() * Math.PI * 2;
      const mBaseOmega = computeMoonKeplerAngularSpeed(p, mAxis);
      const mOmegaSign = Math.random() < 0.18 ? -1 : 1;
      const mOmega = Math.max(
        MIN_MOON_ANGULAR_SPEED,
        Math.min(MAX_MOON_ANGULAR_SPEED, mOmegaSign * mBaseOmega * (0.3 + Math.random() * 2.8))
      );
      const mMinerals = randomMineralMix(2, 5);
      const mColorAuto = Math.random() < 0.5;
      const mLocked = Math.random() < 0.45;
      const mDraft: MoonOrbit = {
        id: nextId('mn'),
        name: `${mNameBase}-${String.fromCharCode(97 + (mIdx % 26))}`,
        moonType: mType,
        semiMajorAxis: mAxis,
        angle: mAngle,
        angularSpeed: mOmega,
        radius: mRad,
        color: randomHexColor(),
        inclination: Number(((Math.random() * 2 - 1) * 0.55).toFixed(4)),
        atmosphereGases: randomGasMix(5, true),
        surfaceMinerals: mMinerals,
        surfaceColorAuto: mColorAuto,
        axialRotationPeriodHours: Number(
          ((Math.random() < 0.2 ? -1 : 1) * logRand(4, 1400)).toFixed(2)
        ),
        tidallyLocked: mLocked,
        axialSpinAngle: mLocked
          ? (((-mAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
          : Math.random() * Math.PI * 2,
      };
      if (mColorAuto) {
        mDraft.color = resolveMoonBaseColorHex(mDraft);
      }
      nextMoons.push(normalizeMoonOrbit(mDraft, p));
    }
    p.moons = nextMoons;

    this.planetDirtyStarIds.add(s.id);
    if (s.virtualKey) {
      this.syncVirtualStarOverride(s, false);
    }
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public removePlanet(starId: string, planetId: string): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    if (!s) return false;
    const before = s.planets.length;
    s.planets = s.planets.filter((p) => p.id !== planetId);
    if (s.planets.length === before) return false;

    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
    }
    if (this.selectedPlanetId === planetId) {
      this.selectedPlanetId = s.planets[0]?.id ?? null;
    }
    if (s.virtualKey) {
      this.syncVirtualStarOverride(s, false);
    }
    this.planetDirtyStarIds.add(s.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public addMoon(
    starId: string,
    planetId: string,
    moonType: PlanetType = 'rocky',
    custom?: Partial<MoonOrbit>
  ): MoonOrbit | null {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return null;
    const s = this.stars[idx];
    const p = s?.planets.find((item) => item.id === planetId);
    if (!s || !p) return null;
    if (!Array.isArray(p.moons)) p.moons = [];
    if (p.moons.length >= 10) return null;

    const base = createDefaultMoon(p, moonType, p.moons.length, nextId('mn'));
    const next = normalizeMoonOrbit({ ...base, ...custom, id: base.id }, p);
    p.moons.push(next);

    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
      this.syncVirtualStarOverride(s, false);
    }
    this.planetDirtyStarIds.add(s.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return next;
  }

  public updateMoon(
    starId: string,
    planetId: string,
    moonId: string,
    patch: Partial<MoonOrbit>
  ): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    const p = s?.planets.find((item) => item.id === planetId);
    const m = p?.moons?.find((item) => item.id === moonId);
    if (!s || !p || !m) return false;

    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (trimmed) m.name = trimmed.slice(0, 32);
    }
    if (patch.moonType !== undefined) m.moonType = patch.moonType;
    if (patch.semiMajorAxis !== undefined && Number.isFinite(patch.semiMajorAxis)) {
      m.semiMajorAxis = Math.max(
        MIN_MOON_SEMI_MAJOR_RP,
        Math.min(MAX_MOON_SEMI_MAJOR_RP, patch.semiMajorAxis)
      );
    }
    if (patch.angle !== undefined && Number.isFinite(patch.angle)) m.angle = patch.angle;
    if (patch.angularSpeed !== undefined && Number.isFinite(patch.angularSpeed)) {
      m.angularSpeed = Math.max(
        MIN_MOON_ANGULAR_SPEED,
        Math.min(MAX_MOON_ANGULAR_SPEED, patch.angularSpeed)
      );
    }
    if (patch.radius !== undefined && Number.isFinite(patch.radius)) {
      m.radius = Math.max(MIN_MOON_RADIUS_RP, Math.min(MAX_MOON_RADIUS_RP, patch.radius));
    }
    if (patch.inclination !== undefined && Number.isFinite(patch.inclination)) {
      m.inclination = Math.max(-1.0, Math.min(1.0, patch.inclination));
    }
    if (patch.atmosphereGases !== undefined) {
      const cleanGases: Record<string, number> = {};
      for (const [k, v] of Object.entries(patch.atmosphereGases)) {
        if (Number.isFinite(v) && v > 0) cleanGases[k] = Math.max(0, Math.min(250, v));
      }
      m.atmosphereGases = cleanGases;
    }
    if (patch.surfaceMinerals !== undefined) {
      const cleanMinerals: Record<string, number> = {};
      for (const [k, v] of Object.entries(patch.surfaceMinerals)) {
        if (Number.isFinite(v) && v > 0) cleanMinerals[k] = Math.max(0, Math.min(100, v));
      }
      m.surfaceMinerals = cleanMinerals;
    }
    if (patch.surfaceColorAuto !== undefined) m.surfaceColorAuto = patch.surfaceColorAuto;
    if (patch.color !== undefined) m.color = patch.color;
    if (m.surfaceColorAuto) {
      m.color = resolveMoonBaseColorHex(m);
    }
    if (patch.axialRotationPeriodHours !== undefined && Number.isFinite(patch.axialRotationPeriodHours)) {
      const sign = patch.axialRotationPeriodHours < 0 ? -1 : 1;
      const absH = Math.max(
        MIN_ROTATION_PERIOD_HOURS,
        Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(patch.axialRotationPeriodHours))
      );
      m.axialRotationPeriodHours = sign * absH;
    }
    if (patch.tidallyLocked !== undefined) {
      m.tidallyLocked = patch.tidallyLocked;
      if (m.tidallyLocked) {
        m.axialSpinAngle = (((-m.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
    }
    if (patch.semiMajorAxis !== undefined && patch.angularSpeed === undefined && m.tidallyLocked) {
      // Keep Kepler sync helper accessible from UI without overriding user manual speeds unexpectedly
      void computeMoonKeplerAngularSpeed;
    }

    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
      this.syncVirtualStarOverride(s, false);
    }
    this.planetDirtyStarIds.add(s.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  public removeMoon(starId: string, planetId: string, moonId: string): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    const p = s?.planets.find((item) => item.id === planetId);
    if (!s || !p || !Array.isArray(p.moons)) return false;
    const before = p.moons.length;
    p.moons = p.moons.filter((m) => m.id !== moonId);
    if (p.moons.length === before) return false;

    if (s.virtualKey) {
      s.isPersistentEdit = true;
      this.persistentVirtualKeys.add(s.virtualKey);
      this.activeVirtualStarByKey.delete(s.virtualKey);
      this.virtualMaskDirty = true;
      this.syncVirtualStarOverride(s, false);
    }
    this.planetDirtyStarIds.add(s.id);
    this.topologyDirty = true;
    this.renderDirty = true;
    return true;
  }

  private stepRocheDisruption(realDtSec: number, visualBoost: number): void {
    const dt = Math.min(0.05, Math.max(0.001, realDtSec));
    const boost = Math.max(0.6, Math.min(2.4, visualBoost));
    const isHeroView =
      this.planetViewMode === 'planet_surface' || this.planetViewMode === 'planet_orbit';
    const dtYearsHero = (dt * this.planetTimeSpeedSecPerSec) / 31_557_600;
    const streamOrbitScale = isHeroView ? 6.0 * dtYearsHero : dt * Math.pow(Math.max(0.0001, this.speed), 0.35);

    const advanceStream = (stream: TidalDebrisStream, onRingOpacity: (val: number) => void) => {
      stream.baseAngle =
        (((stream.baseAngle + stream.angularSpeed * streamOrbitScale) % (Math.PI * 2)) +
          Math.PI * 2) %
        (Math.PI * 2);
      // Gradually spread orbiting fragment cluster into an elongated arc -> full 360° belt (~28-36s)
      if (stream.spreadProgress < 1) {
        stream.spreadProgress = Math.min(1, stream.spreadProgress + dt * 0.032 * boost);
      }
      // Once shards stretch past ~22% arc, collisions gradually grind chunks into dust/rings (~48s)
      if (stream.spreadProgress > 0.22 && stream.ringDiffusion < 1) {
        stream.ringDiffusion = Math.min(1, stream.ringDiffusion + dt * 0.022 * boost);
        onRingOpacity(stream.ringDiffusion);
      }
    };

    for (let sIdx = 0; sIdx < this.stars.length; sIdx += 1) {
      const s = this.stars[sIdx];
      let starChanged = false;

      // Advance existing stellar debris streams (even if all planets already fragmented!)
      if (s.debrisStreams && s.debrisStreams.length > 0) {
        let maxDiff = 0;
        let lastCol = s.debrisRingColor;
        let lastRad = s.debrisRingRadius ?? 0;
        for (let k = 0; k < s.debrisStreams.length; k += 1) {
          const st = s.debrisStreams[k];
          advanceStream(st, (diff) => {
            if (diff > maxDiff) {
              maxDiff = diff;
              lastCol = st.colorHex;
              lastRad = st.semiMajorAxis;
            }
          });
          if (st.ringDiffusion > maxDiff) {
            maxDiff = st.ringDiffusion;
            lastCol = st.colorHex;
            lastRad = st.semiMajorAxis;
          }
        }
        // Smoothly fade in the stellar dust ring from 0 as fragments grind down
        if (maxDiff > 0.01) {
          s.debrisRingIntensity = Math.min(1, Math.max(s.debrisRingIntensity ?? 0, maxDiff * 0.85));
          s.debrisRingRadius = Math.max(0.00012, lastRad || s.debrisStreams[0].semiMajorAxis);
          s.debrisRingColor = lastCol || s.debrisStreams[0].colorHex;
        }
      }

      if (!s.planets || s.planets.length === 0) continue;

      for (let pIdx = s.planets.length - 1; pIdx >= 0; pIdx -= 1) {
        const p = s.planets[pIdx];

        // Advance existing planetary moon-fragment debris streams -> gradual ring diffusion
        if (p.debrisStreams && p.debrisStreams.length > 0) {
          let maxDiff = 0;
          for (let k = 0; k < p.debrisStreams.length; k += 1) {
            const st = p.debrisStreams[k];
            advanceStream(st, () => {});
            if (st.ringDiffusion > maxDiff) maxDiff = st.ringDiffusion;
          }
          // Smooth ramp: zero sudden ring pop!
          if (maxDiff > 0.04) {
            p.hasRing = true;
            p.ringOpacityBoost = Math.min(1, Math.max(p.ringOpacityBoost ?? 0, maxDiff));
          }
        }

        // 1. Check planet inside host star Roche limit -> multi-stage stretch -> shard stream -> ring
        const starRoche = computeStarRocheLimitScene(s, p);
        if (p.semiMajorAxis < starRoche.fluidAuScene) {
          const depth = Math.max(
            0.05,
            (starRoche.fluidAuScene - p.semiMajorAxis) / Math.max(1e-6, starRoche.fluidAuScene)
          );
          const isRigid = p.semiMajorAxis < starRoche.rigidAuScene;
          const baseRate = isRigid ? 0.036 * (0.85 + depth * 1.45) : 0.014 * (0.75 + depth * 1.15);
          const nextRd = Math.min(1, (p.rocheDisruption ?? 0) + dt * baseRate * boost);
          p.rocheDisruption = nextRd;
          if (nextRd >= 1) {
            const stream: TidalDebrisStream = {
              id: `ds_p_${p.id}_${Math.random().toString(36).slice(2, 6)}`,
              semiMajorAxis: p.semiMajorAxis,
              inclination: p.inclination,
              baseAngle: p.angle,
              angularSpeed: p.angularSpeed,
              colorHex: resolvePlanetBaseColorHex(p),
              spreadProgress: 0.08,
              ringDiffusion: 0.0,
              chunkCount: 16,
              seed: Math.random() * 1000,
              radiusScale: Math.max(0.45, Math.min(2.2, p.radius / 0.00018)),
            };
            const list = s.debrisStreams ? [...s.debrisStreams, stream] : [stream];
            s.debrisStreams = list.length > 4 ? list.slice(list.length - 4) : list;
            s.debrisRingRadius = Math.max(0.00012, p.semiMajorAxis);
            s.debrisRingColor = stream.colorHex;
            // Do NOT jump debrisRingIntensity instantaneously — let advanceStream fade it in!
            s.planets.splice(pIdx, 1);
            if (this.selectedPlanetId === p.id) {
              this.selectedPlanetId = s.planets[0]?.id ?? null;
            }
            if (s.virtualKey) {
              s.isPersistentEdit = true;
              this.persistentVirtualKeys.add(s.virtualKey);
              this.activeVirtualStarByKey.delete(s.virtualKey);
              this.virtualMaskDirty = true;
              this.syncVirtualStarOverride(s, false);
            }
            starChanged = true;
            continue;
          }
        } else if ((p.rocheDisruption ?? 0) > 0) {
          const nextRd = Math.max(0, (p.rocheDisruption ?? 0) - dt * 0.08);
          p.rocheDisruption = nextRd > 0.001 ? nextRd : undefined;
        }

        // 2. Check moons inside host planet Roche limit -> multi-stage stretch -> shard stream -> ring
        if (p.moons && p.moons.length > 0) {
          for (let mIdx = p.moons.length - 1; mIdx >= 0; mIdx -= 1) {
            const m = p.moons[mIdx];
            const mRoche = computeRocheLimitRp(p, m);
            if (m.semiMajorAxis < mRoche.fluidRp) {
              const depth = Math.max(
                0.08,
                (mRoche.fluidRp - m.semiMajorAxis) / Math.max(0.1, mRoche.fluidRp)
              );
              const isRigid = m.semiMajorAxis < Math.max(1.02, mRoche.rigidRp);
              const baseRate = isRigid
                ? 0.042 * (0.85 + depth * 1.45)
                : 0.016 * (0.75 + depth * 1.15);
              const nextRd = Math.min(1, (m.rocheDisruption ?? 0) + dt * baseRate * boost);
              m.rocheDisruption = nextRd;
              if (nextRd >= 1) {
                const stream: TidalDebrisStream = {
                  id: `ds_m_${m.id}_${Math.random().toString(36).slice(2, 6)}`,
                  semiMajorAxis: m.semiMajorAxis,
                  inclination: m.inclination,
                  baseAngle: m.angle,
                  angularSpeed: m.angularSpeed,
                  colorHex: resolveMoonBaseColorHex(m),
                  spreadProgress: 0.08,
                  ringDiffusion: 0.0,
                  chunkCount: 16,
                  seed: Math.random() * 1000,
                  radiusScale: Math.max(0.35, Math.min(1.8, m.radius * 4.2)),
                };
                const list = p.debrisStreams ? [...p.debrisStreams, stream] : [stream];
                p.debrisStreams = list.length > 4 ? list.slice(list.length - 4) : list;
                // Do NOT snap hasRing=true immediately; let ringDiffusion ramp it in smoothly!
                p.moons.splice(mIdx, 1);
                if (s.virtualKey) {
                  s.isPersistentEdit = true;
                  this.persistentVirtualKeys.add(s.virtualKey);
                  this.activeVirtualStarByKey.delete(s.virtualKey);
                  this.virtualMaskDirty = true;
                  this.syncVirtualStarOverride(s, false);
                }
                starChanged = true;
              }
            } else if ((m.rocheDisruption ?? 0) > 0) {
              const nextRd = Math.max(0, (m.rocheDisruption ?? 0) - dt * 0.08);
              m.rocheDisruption = nextRd > 0.001 ? nextRd : undefined;
            }
          }
        }
      }

      if (starChanged) {
        this.planetDirtyStarIds.add(s.id);
        this.topologyDirty = true;
        this.renderDirty = true;
      }
    }
  }

  /**
   * Aligns a planet's moon precisely to a solar eclipse (0°) or lunar eclipse (180°)
   * Begins a real time-progressing eclipse seek that advances planet orbit, spin, moon orbit,
   * and lunar nodal regression (Ω) visibly until first contact at the ecliptic node, then
   * pauses right at eclipse entry. Never snaps orbital angles instantaneously.
   */
  public alignEclipse(
    starId: string,
    planetId: string,
    mode: 'solar' | 'lunar',
    moonId?: string
  ): boolean {
    return this.startEclipseSeek(starId, planetId, mode, moonId);
  }

  public startEclipseSeek(
    starId: string,
    planetId: string,
    mode: 'solar' | 'lunar',
    moonId?: string
  ): boolean {
    const idx = this.starIndexById.get(starId);
    if (idx === undefined) return false;
    const s = this.stars[idx];
    const p = s?.planets.find((pl) => pl.id === planetId);
    if (!s || !p || !p.moons || p.moons.length === 0) return false;
    const m = (moonId ? p.moons.find((mn) => mn.id === moonId) : undefined) ?? p.moons[0];
    if (!m) return false;

    if (m.ascendingNode === undefined || !Number.isFinite(m.ascendingNode)) {
      m.ascendingNode = 0;
    }
    if (m.nodalPrecessionRate === undefined || !Number.isFinite(m.nodalPrecessionRate)) {
      m.nodalPrecessionRate = computeDefaultNodalPrecessionRate(m.angularSpeed);
    }

    const metrics = this.computeEclipseSeekMetrics(s, p, m, mode);
    this.eclipseSeekRealElapsed = 0;
    this.eclipseSeekStartNodeErr = Math.max(0.08, metrics.nodeErrRad);
    this.eclipseSeekStartPhaseErr = Math.max(0.15, metrics.phaseErrRad);
    this.eclipseSeek = {
      active: true,
      mode,
      starId,
      planetId,
      moonId: m.id,
      moonName: m.name ?? '위성',
      status: metrics.nodeErrRad < 0.08 && Math.abs(m.inclination) > 0.015 ? 'approaching' : 'seeking',
      progress: 0,
      phaseErrDeg: metrics.phaseErrRad * (180 / Math.PI),
      eclipticLatDeg: metrics.eclipticLatRad * (180 / Math.PI),
      simDaysElapsed: 0,
    };
    this.pendingEclipseObserverMove = null;
    this.isPlaying = true;
    this.direction = 1;
    this.renderDirty = true;
    return true;
  }

  public cancelEclipseSeek(): void {
    if (!this.eclipseSeek) return;
    this.eclipseSeek = null;
    this.pendingEclipseObserverMove = null;
    this.renderDirty = true;
  }

  private computeEclipseSeekMetrics(
    s: StarEntity,
    p: PlanetOrbit,
    m: MoonOrbit,
    mode: 'solar' | 'lunar'
  ): {
    sunDx: number;
    sunDy: number;
    sunDz: number;
    moonDx: number;
    moonDy: number;
    moonDz: number;
    moonPosX: number;
    moonPosY: number;
    moonPosZ: number;
    phaseErrRad: number;
    eclipticLatRad: number;
    nodeErrRad: number;
    solarOverlap: number;
    lunarOverlap: number;
    totalAngRad: number;
    targetNodeAngle: number;
    sunAngRad: number;
    obsMoonAngRad: number;
    obsSepRad: number;
    lunarPerpRp: number;
    lunarProjRp: number;
  } {
    const px = Math.cos(p.angle) * p.semiMajorAxis;
    const py = Math.sin(p.angle) * p.semiMajorAxis * Math.sin(p.inclination);
    const pz = Math.sin(p.angle) * p.semiMajorAxis;
    const pDist = Math.max(1e-9, Math.hypot(px, py, pz));
    const sunDx = -px / pDist;
    const sunDy = -py / pDist;
    const sunDz = -pz / pDist;

    const mScratch: [number, number, number] = [0, 0, 0];
    computeMoonLocalPosRp(m, mScratch);
    const mDist = Math.max(1e-6, Math.hypot(mScratch[0], mScratch[1], mScratch[2]));
    const moonDx = mScratch[0] / mDist;
    const moonDy = mScratch[1] / mDist;
    const moonDz = mScratch[2] / mDist;

    const sign = mode === 'solar' ? 1 : -1;
    const tx = sunDx * sign;
    const ty = sunDy * sign;
    const tz = sunDz * sign;

    // 2D ecliptic elongation error (azimuth difference along orbital plane)
    const targetAz = Math.atan2(tz, tx);
    const moonAz = Math.atan2(moonDz, moonDx);
    let phaseDiff = moonAz - targetAz;
    while (phaseDiff > Math.PI) phaseDiff -= Math.PI * 2;
    while (phaseDiff < -Math.PI) phaseDiff += Math.PI * 2;
    const phaseErrRad = Math.abs(phaseDiff);

    // Total 3D angular separation from exact syzygy axis
    const dot3 = Math.max(-1, Math.min(1, moonDx * tx + moonDy * ty + moonDz * tz));
    const totalAngRad = Math.acos(dot3);

    // Ecliptic latitude difference relative to star-planet line
    const eclipticLatRad = Math.abs(
      Math.asin(Math.max(-1, Math.min(1, moonDy))) -
        Math.asin(Math.max(-1, Math.min(1, ty)))
    );

    // Shared apparent host star angular radius matching UniverseSceneController exactly
    const sunLum = computeStellarLuminositySun(s);
    const sunAngRad = computeHostStarApparentRadiusRad(
      s.x,
      s.y,
      s.z,
      sunLum,
      s.temperature || 5778,
      s.stage === 'black_hole',
      s.x + px,
      s.y + py,
      s.z + pz,
      SCENE_UNITS_PER_AU,
      true
    );

    // Compute exact surface observer position directly on the moon's shadow axis (eliminates parallax miss)
    const obs: [number, number, number] = [0, 0, 0];
    computeSolarEclipseObserverRp(sunDx, sunDy, sunDz, mScratch[0], mScratch[1], mScratch[2], obs, 1.008);
    const omx = mScratch[0] - obs[0];
    const omy = mScratch[1] - obs[1];
    const omz = mScratch[2] - obs[2];
    const omDist = Math.max(0.35, Math.hypot(omx, omy, omz));
    const oDirX = omx / omDist;
    const oDirY = omy / omDist;
    const oDirZ = omz / omDist;
    const obsDot = Math.max(-1, Math.min(1, oDirX * sunDx + oDirY * sunDy + oDirZ * sunDz));
    const obsSepRad = Math.acos(obsDot);
    const obsMoonAngRad = Math.asin(Math.min(0.45, m.radius / omDist));

    // Lunar eclipse cylinder distance from anti-solar umbra axis
    const lunarProjRp = -(mScratch[0] * sunDx + mScratch[1] * sunDy + mScratch[2] * sunDz);
    const lunarPerpSq = Math.max(
      0,
      mScratch[0] * mScratch[0] +
        mScratch[1] * mScratch[1] +
        mScratch[2] * mScratch[2] -
        lunarProjRp * lunarProjRp
    );
    const lunarPerpRp = Math.sqrt(lunarPerpSq);

    // Shortest distance from moon's line of nodes (Ω or Ω+π) to target syzygy azimuth
    const omega = m.ascendingNode ?? 0;
    const wrapPi = (a: number) => {
      let r = ((a % Math.PI) + Math.PI) % Math.PI;
      if (r > Math.PI * 0.5) r = Math.PI - r;
      return r;
    };
    const rawNodeErr = Math.abs(m.inclination) < 0.015 ? 0 : wrapPi(omega - targetAz);
    const solarOverlap = computeSolarEclipseFactor(
      sunDx,
      sunDy,
      sunDz,
      oDirX,
      oDirY,
      oDirZ,
      sunAngRad,
      obsMoonAngRad
    );
    const lunarOverlap = computeLunarEclipseFactor(
      sunDx,
      sunDy,
      sunDz,
      mScratch[0],
      mScratch[1],
      mScratch[2],
      1.0
    );

    return {
      sunDx,
      sunDy,
      sunDz,
      moonDx,
      moonDy,
      moonDz,
      moonPosX: mScratch[0],
      moonPosY: mScratch[1],
      moonPosZ: mScratch[2],
      phaseErrRad,
      eclipticLatRad,
      nodeErrRad: rawNodeErr,
      solarOverlap,
      lunarOverlap,
      totalAngRad,
      targetNodeAngle: targetAz,
      sunAngRad,
      obsMoonAngRad,
      obsSepRad,
      lunarPerpRp,
      lunarProjRp,
    };
  }

  private stepEclipseSeek(clampedRealSec: number): void {
    const seek = this.eclipseSeek;
    if (!seek || !seek.active) return;

    const idx = this.starIndexById.get(seek.starId);
    const s = idx !== undefined ? this.stars[idx] : undefined;
    const p = s?.planets.find((pl) => pl.id === seek.planetId);
    const m = p?.moons?.find((mn) => mn.id === seek.moonId);
    if (!s || !p || !m) {
      this.eclipseSeek = null;
      return;
    }

    this.eclipseSeekRealElapsed += clampedRealSec;
    const preMetrics = this.computeEclipseSeekMetrics(s, p, m, seek.mode);
    const moonSpeed = Math.max(0.02, Math.abs(m.angularSpeed));
    const nodeRate =
      Math.abs(m.nodalPrecessionRate ?? 0) > 1e-4
        ? (m.nodalPrecessionRate as number)
        : computeDefaultNodalPrecessionRate(m.angularSpeed);
    const absNodeRate = Math.max(0.015, Math.abs(nodeRate));

    // Adaptive visual fast-forward speed:
    // - Phase 1 (seeking): smoothly precess Ω across the ecliptic line
    // - Phase 2 (approaching): decelerate finely so disks kiss at exact first contact (< 0.1° error)
    const needsNode = Math.abs(m.inclination) >= 0.015 && preMetrics.nodeErrRad > 0.02;
    let targetMoonRadPerRealSec: number;
    let dtNodeFactor = 1.0;

    if (needsNode) {
      seek.status = 'seeking';
      const targetOmegaRadPerSec = Math.max(0.28, Math.min(0.95, preMetrics.nodeErrRad * 1.65));
      const dtYearsPerRealSec = targetOmegaRadPerSec / (6.0 * absNodeRate);
      targetMoonRadPerRealSec = Math.min(24.0, moonSpeed * 6.0 * dtYearsPerRealSec);
      dtNodeFactor = targetOmegaRadPerSec / Math.max(0.001, targetMoonRadPerRealSec * (absNodeRate / moonSpeed));
      dtNodeFactor = Math.max(1.0, Math.min(18.0, dtNodeFactor));
    } else {
      seek.status = 'approaching';
      targetMoonRadPerRealSec = Math.max(0.14, Math.min(3.2, preMetrics.phaseErrRad * 3.0));
      dtNodeFactor = 0.0;
    }

    const totalMoonDelta = targetMoonRadPerRealSec * clampedRealSec;
    const substeps = Math.max(6, Math.min(36, Math.ceil(totalMoonDelta / 0.025)));
    const subMoonAngle = totalMoonDelta / substeps;
    const subYears = subMoonAngle / (6.0 * moonSpeed);
    const subRealSec = subYears * 31_557_600;

    let hit = false;
    let bestMetrics = preMetrics;

    for (let step = 0; step < substeps; step += 1) {
      // Advance planet orbit + spin physically
      p.angle += p.angularSpeed * 6.0 * subYears;
      if (p.tidallyLocked) {
        p.axialSpinAngle = (((-p.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      } else {
        const rawRot = p.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(p.planetType);
        const sign = rawRot < 0 ? -1 : 1;
        const rotHours =
          sign *
          Math.max(
            MIN_ROTATION_PERIOD_HOURS,
            Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(rawRot))
          );
        const spinDelta = (subRealSec / (rotHours * 3600)) * Math.PI * 2;
        p.axialSpinAngle =
          (((p.axialSpinAngle ?? 0) + spinDelta) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      }

      // Advance ALL moons & nodal regression physically
      if (p.moons) {
        for (let mIdx = 0; mIdx < p.moons.length; mIdx += 1) {
          const mn = p.moons[mIdx];
          const isTarget = mn.id === m.id;
          mn.angle += mn.angularSpeed * 6.0 * subYears;
          const baseNodeRate =
            mn.nodalPrecessionRate ?? computeDefaultNodalPrecessionRate(mn.angularSpeed);
          if (isTarget) {
            if (needsNode) {
              const mBefore = this.computeEclipseSeekMetrics(s, p, mn, seek.mode);
              if (mBefore.nodeErrRad <= 0.018) {
                // Hold right on the ecliptic node while moon closes to exact first contact
              } else {
                const stepNode = baseNodeRate * 6.0 * subYears * dtNodeFactor;
                mn.ascendingNode = (mn.ascendingNode ?? 0) + stepNode;
              }
            } else {
              // Lock nodal crossing cleanly during final first-contact approach
              const mNow = this.computeEclipseSeekMetrics(s, p, mn, seek.mode);
              const tAz = mNow.targetNodeAngle;
              const curO = mn.ascendingNode ?? 0;
              const candA = tAz;
              const candB = tAz + Math.PI;
              const dA = Math.atan2(Math.sin(candA - curO), Math.cos(candA - curO));
              const dB = Math.atan2(Math.sin(candB - curO), Math.cos(candB - curO));
              const bestD = Math.abs(dA) <= Math.abs(dB) ? dA : dB;
              mn.ascendingNode = curO + bestD * 0.4;
            }
          } else {
            mn.ascendingNode = (mn.ascendingNode ?? 0) + baseNodeRate * 6.0 * subYears;
          }

          if (mn.tidallyLocked) {
            mn.axialSpinAngle = (((-mn.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          } else {
            const rawMRot = mn.axialRotationPeriodHours ?? 28;
            const mSign = rawMRot < 0 ? -1 : 1;
            const mRotHours =
              mSign *
              Math.max(
                MIN_ROTATION_PERIOD_HOURS,
                Math.min(MAX_ROTATION_PERIOD_HOURS, Math.abs(rawMRot))
              );
            mn.axialSpinAngle =
              (((mn.axialSpinAngle ?? 0) + (subRealSec / (mRotHours * 3600)) * Math.PI * 2) %
                (Math.PI * 2) +
                Math.PI * 2) %
              (Math.PI * 2);
          }
        }
      }

      seek.simDaysElapsed += subRealSec / 86400;
      const post = this.computeEclipseSeekMetrics(s, p, m, seek.mode);
      bestMetrics = post;

      // Exact disk-limb first contact detection (stop right when disks touch!)
      const solarContactRad = post.sunAngRad + post.obsMoonAngRad;
      const solarEntry =
        seek.mode === 'solar' &&
        post.obsSepRad <= solarContactRad + 0.002 &&
        post.obsSepRad >= Math.abs(post.obsMoonAngRad - post.sunAngRad) * 0.5;
      const lunarEntry =
        seek.mode === 'lunar' &&
        post.lunarProjRp > 0 &&
        post.lunarPerpRp <= 0.96 + m.radius + 0.015;

      if (!needsNode && (solarEntry || lunarEntry)) {
        hit = true;
        break;
      }
      if (needsNode && post.nodeErrRad <= 0.02 && (solarEntry || lunarEntry)) {
        hit = true;
        break;
      }
    }

    // Safety cap: finish cleanly right at exact first contact (zero 10° miss!)
    if (!hit && this.eclipseSeekRealElapsed > 6.8) {
      const mNow = this.computeEclipseSeekMetrics(s, p, m, seek.mode);
      const tAz = mNow.targetNodeAngle;
      const curO = m.ascendingNode ?? 0;
      const dA = Math.atan2(Math.sin(tAz - curO), Math.cos(tAz - curO));
      const dB = Math.atan2(Math.sin(tAz + Math.PI - curO), Math.cos(tAz + Math.PI - curO));
      m.ascendingNode = curO + (Math.abs(dA) <= Math.abs(dB) ? dA : dB);
      // Place moon limb right at exact geometric first contact on the ecliptic plane
      const contactAngleOffset =
        seek.mode === 'solar'
          ? -Math.max(0.015, (mNow.sunAngRad + mNow.obsMoonAngRad) * 0.98)
          : -Math.asin(Math.min(0.95, (0.96 + m.radius) / Math.max(1.2, m.semiMajorAxis)));
      m.angle = tAz + contactAngleOffset;
      if (m.tidallyLocked) {
        m.axialSpinAngle = (((-m.angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      }
      bestMetrics = this.computeEclipseSeekMetrics(s, p, m, seek.mode);
      hit = true;
    }

    const nodeProg = 1.0 - Math.min(1.0, bestMetrics.nodeErrRad / this.eclipseSeekStartNodeErr);
    const phaseProg = 1.0 - Math.min(1.0, bestMetrics.phaseErrRad / this.eclipseSeekStartPhaseErr);
    seek.phaseErrDeg = bestMetrics.phaseErrRad * (180 / Math.PI);
    seek.eclipticLatDeg = bestMetrics.eclipticLatRad * (180 / Math.PI);
    seek.progress = hit ? 1.0 : Math.max(0.03, Math.min(0.97, nodeProg * 0.65 + phaseProg * 0.35));

    if (hit) {
      seek.status = 'arrived';
      this.isPlaying = false;
      this.pendingEclipseObserverMove = {
        starId: s.id,
        planetId: p.id,
        moonId: m.id,
        mode: seek.mode,
      };
    }

    this.planetDirtyStarIds.add(s.id);
    this.renderDirty = true;
  }

  public getInspectedObject(): InspectedObject | null {
    if (!this.inspectedId || !this.inspectedKind) return null;

    if (this.inspectedKind === 'star') {
      const idx = this.starIndexById.get(this.inspectedId);
      const s = idx !== undefined ? this.stars[idx] : undefined;
      if (!s) return null;
      const partnerIdx = s.binaryPartnerId ? this.starIndexById.get(s.binaryPartnerId) : undefined;
      const partner = partnerIdx !== undefined ? this.stars[partnerIdx] : undefined;
      return {
        kind: 'star',
        id: s.id,
        name: s.name,
        groupName: s.groupName,
        subtitle: s.isGalaxyCore
          ? `${s.groupName ?? '은하'} 중심 블랙홀`
          : partner
          ? `${SPECTRAL_PRESETS[s.spectralClass].label} · 쌍성계`
          : SPECTRAL_PRESETS[s.spectralClass].label,
        position: [s.x, s.y, s.z],
        velocity: [s.vx, s.vy, s.vz],
        mass: s.mass,
        temperature: s.temperature,
        spectralClass: s.spectralClass,
        stage: s.stage,
        age: s.age,
        lifespan: s.lifespan,
        planets: s.planets.map(clonePlanet),
        binaryPartnerId: s.binaryPartnerId ?? null,
        binaryPartnerName: partner?.name ?? null,
        binaryPartnerClass: partner?.spectralClass,
        binaryPartnerStage: partner?.stage,
        binaryRole: s.binaryRole ?? null,
        binarySeparation: s.binarySeparation,
        binaryEccentricity: s.binaryEccentricity,
        binaryInclination: s.binaryInclination,
        debrisRingIntensity: s.debrisRingIntensity,
        debrisRingRadius: s.debrisRingRadius,
        debrisRingColor: s.debrisRingColor,
        debrisStreams: s.debrisStreams?.map((st) => ({ ...st })),
      };
    }

    const gIdx = this.galaxyIndexById.get(this.inspectedId);
    const g = gIdx !== undefined ? this.galaxies[gIdx] : undefined;
    if (!g) return null;
    const memberIndices = this.galaxyStarMap.get(g.id) ?? [];
    const morph = resolveGalaxyMorphology(g);
    const repStars = g.visualStarCount ?? memberIndices.length;
    const armInfo =
      isSpiralDiskMorphology(morph) && (g.spiralArms ?? 0) >= 2
        ? `${g.spiralArms}팔 · `
        : '';
    return {
      kind: 'galaxy',
      id: g.id,
      name: g.name,
      groupName: g.name,
      subtitle: `${GALAXY_MORPHOLOGY_LABELS[morph]} · ${armInfo}항성 ${repStars.toLocaleString()}개`,
      position: [g.x, g.y, g.z],
      velocity: [g.vx, g.vy, g.vz],
      mass: g.mass,
      galaxyType: g.galaxyType,
      morphology: morph,
      spiralArms: g.spiralArms,
      barStrength: g.barStrength,
      radius: g.radius,
      starCount: memberIndices.length,
      visualStarCount: repStars,
      seed: g.seed,
      mergedCount: g.mergedCount,
      darkMatterMass: g.darkMatterMass,
      haloRadius: g.haloRadius,
      gasReserve: g.gasReserve,
      starFormationRate: g.starFormationRate,
      formationAgeGyr: g.formationAgeGyr ?? getDefaultGalaxyFormationAgeGyr(morph, g.seed ?? 1),
      memberStars: memberIndices.slice(0, 80).map((idx) => {
        const st = this.stars[idx];
        return {
          id: st.id,
          name: st.name,
          spectralClass: st.spectralClass,
          stage: st.stage,
          mass: st.mass,
          temperature: st.temperature,
        };
      }),
    };
  }

  public getTelemetry(): TelemetrySnapshot {
    const scale: CosmicScale = inferScaleFromDistance(this.cameraDistance);
    let focalStars = this.activeFreeStarIndices.length;
    for (const gId of this.focalGalaxyIds) {
      focalStars += this.galaxyStarMap.get(gId)?.length ?? 0;
    }

    let visualStarCount = this.activeFreeStarIndices.length;
    for (let i = 0; i < this.galaxies.length; i += 1) {
      const g = this.galaxies[i];
      visualStarCount += g.visualStarCount ?? g.starCount;
    }

    return {
      scale,
      cameraDistance: this.cameraDistance,
      distanceLabel: formatCosmicDistance(this.cameraDistance),
      cosmicAgeGyr: 13.8 + this.currentTime / 1000,
      scaleFactor: this.cosmology.scaleFactor,
      redshift: this.cosmology.redshift,
      starCount: this.stars.length,
      visualStarCount,
      renderedGpuStarCount: this.renderedGpuStarCount,
      activeNBodyCount: focalStars,
      galaxyCount: this.galaxies.length,
      selectedPlanetId: this.selectedPlanetId,
      planetViewMode: this.planetViewMode,
      planetTimeSpeedSecPerSec: this.planetTimeSpeedSecPerSec,
      surfaceAltitudeKm: this.surfaceAltitudeKm,
      surfaceAzimuthDeg: this.surfaceAzimuthDeg,
      surfaceElevationDeg: this.surfaceElevationDeg,
      surfaceFovDeg: this.surfaceFovDeg,
      showSurfaceGround: this.showSurfaceGround,
      eclipseSeek: this.eclipseSeek ? { ...this.eclipseSeek } : null,
      spacecraftActive: this.spacecraftActive,
      spacecraftView: this.spacecraftView,
      spacecraftScale: this.spacecraftScale,
      spacecraftSpeedLabel: this.spacecraftSpeedLabel,
      spacecraftAltLabel: this.spacecraftAltLabel,
      spacecraftThrottle: this.spacecraftThrottle,
      spacecraftCanLand: this.spacecraftCanLand,
      orbitalAutoTour: this.orbitalAutoTour,
      orbitalIlluminationAuto: this.orbitalIlluminationAuto,
      orbitalIlluminationAzimuthDeg: this.orbitalIlluminationAzimuthDeg,
      orbitalIlluminationElevationDeg: this.orbitalIlluminationElevationDeg,
      showMagneticFieldLines: this.showMagneticFieldLines,
      showMagnetotail: this.showMagnetotail,
      showAurora: this.showAurora,
      isMobileActive: this.isMobileActive,
      timeline: {
        currentTime: this.currentTime,
        maxTime: Math.max(0.00001, this.maxTime),
        isPlaying: this.isPlaying,
        direction: this.direction,
        speed: this.speed,
      },
      inspected: this.getInspectedObject(),
      universeSeed: this.universeSeed,
      activePresetId: this.activePresetId,
      showConstellations: this.showConstellations,
      crossValidation: this.crossValidationReport ?? undefined,
    };
  }

  public getStarById(id: string): StarEntity | undefined {
    const idx = this.starIndexById.get(id);
    return idx !== undefined ? this.stars[idx] : undefined;
  }

  // --- Serialization & Compact Storage Persistence ---

  public serializeCompactState(): CompactSerializedUniverseState {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const persistentStars = this.stars.filter((s) => !s.virtualKey || s.isPersistentEdit);
    const starOverridesObj: Record<string, VirtualStarOverrideEntry> = {};
    this.starOverrides.forEach((val, key) => {
      starOverridesObj[key] = {
        ...val,
        planets: val.planets ? val.planets.map(clonePlanet) : undefined,
      };
    });
    return {
      version: 6,
      simTime: r3(this.currentTime),
      cosmology: { ...this.cosmology },
      galaxies: cloneGalaxies(this.galaxies),
      compactStars: persistentStars.map((s) => {
        const flagsBit =
          (s.isGalaxyCore ? 1 : 0) |
          (s.isNewlyFormed ? 2 : 0) |
          (s.virtualKey && s.isPersistentEdit ? 4 : 0);
        const spectralIdx = Math.max(0, SPECTRAL_ORDER.indexOf(s.spectralClass));
        const stageIdx = STAGE_INDEX[s.stage] ?? 0;
        return [
          s.id,
          s.name,
          s.galaxyId,
          s.groupName,
          flagsBit,
          r3(s.x),
          r3(s.y),
          r3(s.z),
          r3(s.vx),
          r3(s.vy),
          r3(s.vz),
          r3(s.mass),
          r3(s.baseRadius),
          r3(s.radius),
          Math.round(s.temperature),
          spectralIdx,
          r3(s.age),
          Math.round(s.lifespan),
          stageIdx,
          s.colorHex,
          s.planets.map(clonePlanet),
          s.binaryPartnerId ?? null,
          s.binaryRole ?? null,
          s.binarySeparation !== undefined ? r3(s.binarySeparation) : undefined,
          s.binaryEccentricity !== undefined ? r3(s.binaryEccentricity) : undefined,
          s.binaryInclination !== undefined ? r3(s.binaryInclination) : undefined,
          s.stellarComponent,
        ];
      }),
      cameraTarget: [
        r3(this.cameraTarget[0]),
        r3(this.cameraTarget[1]),
        r3(this.cameraTarget[2]),
      ],
      cameraDistance: r3(this.cameraDistance),
      deletedVirtualKeys: Array.from(this.deletedVirtualKeys),
      galSpinPhases: this.galaxies.map((_, idx) => r3(this.galSpinPhase[idx] ?? 0)),
      starOverrides: Object.keys(starOverridesObj).length > 0 ? starOverridesObj : undefined,
      universeSeed: this.universeSeed,
      activePresetId: this.activePresetId,
      showConstellations: this.showConstellations,
      constellationEdges:
        this.constellationEdges.length > 0 ? [...this.constellationEdges] : undefined,
    };
  }

  public serializeState(): SerializedUniverseState {
    return {
      version: 3,
      simTime: this.currentTime,
      cosmology: { ...this.cosmology },
      galaxies: cloneGalaxies(this.galaxies),
      stars: cloneStars(this.stars.filter((s) => !s.virtualKey || s.isPersistentEdit)),
      cameraTarget: [...this.cameraTarget] as [number, number, number],
      cameraDistance: this.cameraDistance,
      universeSeed: this.universeSeed,
      activePresetId: this.activePresetId,
      showConstellations: this.showConstellations,
      constellationEdges:
        this.constellationEdges.length > 0 ? [...this.constellationEdges] : undefined,
    };
  }

  public loadSerializedState(
    data: SerializedUniverseState | CompactSerializedUniverseState
  ): void {
    this.clearAll();
    if (typeof data.universeSeed === 'number' && Number.isFinite(data.universeSeed)) {
      this.universeSeed = Math.abs(Math.trunc(data.universeSeed)) >>> 0;
    }
    if (
      data.activePresetId === 'spiral_dwarf_merger' ||
      data.activePresetId === 'stellar_nursery' ||
      data.activePresetId === 'cosmic_web_filaments' ||
      data.activePresetId === 'virgo_supercluster'
    ) {
      this.activePresetId = data.activePresetId;
    }
    this.showConstellations = Boolean(data.showConstellations);
    this.constellationEdges = Array.isArray(data.constellationEdges)
      ? data.constellationEdges.map((e) => ({ ...e }))
      : [];
    this.constellationsDirty = true;
    this.cosmology = { ...data.cosmology };
    this.galaxies = cloneGalaxies(data.galaxies).map((g) => {
      const seed = g.seed ?? hashString32(g.id + g.name);
      const morph = resolveGalaxyMorphology({ ...g, seed });
      const def = getMorphologyDefaults(morph, seed);
      return {
        ...g,
        seed,
        morphology: morph,
        formationAgeGyr: g.formationAgeGyr ?? getDefaultGalaxyFormationAgeGyr(morph, seed),
        darkMatterMass: g.darkMatterMass ?? Math.max(200, g.mass * 5.2),
        haloRadius: g.haloRadius ?? Math.max(6, g.radius * 2.25),
        haloConcentration: g.haloConcentration ?? 7.0,
        gasReserve: g.gasReserve ?? 140,
        starFormationRate: g.starFormationRate ?? 0.65,
        visualStarCount:
          g.visualStarCount ??
          (morph === 'dSph_ultracompact'
            ? 5800
            : g.starCount >= 350
            ? Math.round(g.starCount * 145)
            : g.galaxyType === 'elliptical'
            ? 85000
            : g.galaxyType === 'spiral'
            ? 55000
            : 18000),
        spiralArms: g.spiralArms ?? def.spiralArms,
        pitchAngle: g.pitchAngle ?? def.pitchAngle,
        barStrength: g.barStrength ?? def.barStrength,
        bulgeFraction: g.bulgeFraction ?? def.bulgeFraction,
        spurStrength: g.spurStrength ?? def.spurStrength,
        mergerPartnerId: g.mergerPartnerId ?? null,
        mergerStage: g.mergerStage ?? 'none',
        mergerProgress: g.mergerProgress ?? 0,
        tidalHeat: g.tidalHeat ?? 0,
        pericenterCount: g.pericenterCount ?? 0,
      };
    });

    const normalizePlanet = (p: PlanetOrbit): PlanetOrbit => {
      const pType = p.planetType ?? 'rocky';
      const scaledAxis =
        p.semiMajorAxis > MAX_PLANET_SEMI_MAJOR
          ? Number(
              Math.max(
                MIN_PLANET_SEMI_MAJOR,
                Math.min(MAX_PLANET_SEMI_MAJOR, p.semiMajorAxis * (1 / 9))
              ).toFixed(5)
            )
          : Math.max(MIN_PLANET_SEMI_MAJOR, p.semiMajorAxis);
      const scaledRadius =
        p.radius > MAX_PLANET_RADIUS
          ? Number(
              Math.max(
                MIN_PLANET_RADIUS,
                Math.min(MAX_PLANET_RADIUS, p.radius * 0.18)
              ).toFixed(6)
            )
          : Math.max(MIN_PLANET_RADIUS, p.radius);
      const normalizedBase: PlanetOrbit = {
        ...p,
        semiMajorAxis: scaledAxis,
        radius: scaledRadius,
        atmosphereGases: p.atmosphereGases ?? getDefaultAtmosphereForPlanet(pType),
        approachDistanceScale: p.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE,
        axialSpinAngle: p.axialSpinAngle ?? 0,
        axialRotationPeriodHours: p.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(pType),
        tidallyLocked: p.tidallyLocked ?? false,
        magneticFieldAuto: p.magneticFieldAuto ?? true,
        magneticFieldStrengthGauss: p.magneticFieldStrengthGauss,
        magneticTiltDeg: p.magneticTiltDeg,
        ringPreset: p.ringPreset ?? 'auto',
        surfaceMinerals: p.surfaceMinerals ?? getDefaultMineralsForPlanet(pType),
        surfaceColorAuto: p.surfaceColorAuto ?? false,
      };
      return {
        ...normalizedBase,
        moons: Array.isArray(p.moons)
          ? p.moons.map((m) => normalizeMoonOrbit(m, normalizedBase))
          : [],
      };
    };

    const normalizeStarRadius = (r: number, isCore: boolean, stage: StarEntity['stage']): number => {
      if (stage === 'black_hole') {
        if (isCore) return r > 0.02 ? 0.012 : Math.max(0.004, r);
        return r > 0.003 ? 0.00055 : Math.max(0.00025, r);
      }
      if (r > 0.008) return Number(Math.max(0.00045, Math.min(0.008, r * 0.055)).toFixed(5));
      return r;
    };

    if ('compactStars' in data && Array.isArray(data.compactStars)) {
      if (Array.isArray(data.deletedVirtualKeys)) {
        for (const k of data.deletedVirtualKeys) this.deletedVirtualKeys.add(k);
      }
      if (data.starOverrides && typeof data.starOverrides === 'object') {
        for (const [k, v] of Object.entries(data.starOverrides)) {
          if (v && typeof v === 'object') {
            this.starOverrides.set(k, {
              ...v,
              planets: Array.isArray(v.planets)
                ? v.planets.map((p) => normalizePlanet(p))
                : undefined,
            });
          }
        }
      }

      this.stars = data.compactStars.map((t) => {
        const flagsBit = t[4] ?? 0;
        const isGalaxyCore = (flagsBit & 1) !== 0;
        const lastUnderscore = t[0].lastIndexOf('_');
        const isVirtualPersistent = (flagsBit & 4) !== 0 && t[0].startsWith('vs_') && lastUnderscore > 3;
        const originGalId = isVirtualPersistent ? t[0].slice(3, lastUnderscore) : '';
        const slotStr = isVirtualPersistent ? t[0].slice(lastUnderscore + 1) : '';
        const vKey =
          isVirtualPersistent && originGalId && slotStr
            ? makeVirtualKey(originGalId, Number(slotStr))
            : undefined;
        if (vKey) this.persistentVirtualKeys.add(vKey);

        const stage = INDEX_TO_STAGE[t[18]] ?? 'main_sequence';
        const spectralClass = SPECTRAL_ORDER[t[15]] ?? 'M';
        const radius = normalizeStarRadius(t[13], isGalaxyCore, stage);
        const baseRadius = normalizeStarRadius(t[12], isGalaxyCore, stage);
        const colorHex = t[19];
        return {
          id: t[0],
          name: t[1],
          galaxyId: t[2],
          groupName: t[3],
          isGalaxyCore,
          isNewlyFormed: (flagsBit & 2) !== 0,
          virtualKey: vKey,
          isPersistentEdit: Boolean(vKey),
          rgbCache: hexToRgbUnit(colorHex),
          x: t[5],
          y: t[6],
          z: t[7],
          vx: t[8],
          vy: t[9],
          vz: t[10],
          mass: t[11],
          baseRadius,
          radius,
          temperature: t[14],
          spectralClass,
          age: t[16],
          lifespan: t[17],
          stage,
          supernovaTimer: 0,
          colorHex,
          planets: Array.isArray(t[20]) ? t[20].map((p) => normalizePlanet(p)) : [],
          trail: [t[5], t[6], t[7]],
          binaryPartnerId: t[21] ?? null,
          binaryRole: t[22] ?? null,
          binarySeparation: t[23],
          binaryEccentricity: t[24],
          binaryInclination: t[25],
          stellarComponent: t[26],
        };
      });
    } else {
      this.stars = cloneStars((data as SerializedUniverseState).stars).map((s) => {
        const planets = s.planets.map((p) => normalizePlanet(p));
        const radius = normalizeStarRadius(s.radius, Boolean(s.isGalaxyCore), s.stage);
        const baseRadius = normalizeStarRadius(s.baseRadius, Boolean(s.isGalaxyCore), s.stage);
        const colorHex =
          s.stage === 'black_hole' && !s.isGalaxyCore && s.radius > 0.05 ? '#334155' : s.colorHex;
        return {
          ...s,
          radius,
          baseRadius,
          colorHex,
          rgbCache: hexToRgbUnit(colorHex),
          planets,
        };
      });
    }

    this.cameraTarget = data.cameraTarget ?? [0, 0, 0];
    this.cameraDistance = data.cameraDistance ?? 105;
    this.rebuildIndices();
    if ('galSpinPhases' in data && Array.isArray(data.galSpinPhases)) {
      for (let i = 0; i < data.galSpinPhases.length && i < this.galSpinPhase.length; i += 1) {
        this.galSpinPhase[i] = data.galSpinPhases[i] ?? 0;
      }
    }
    this.rebuildCosmicFilaments();
    this.initTimelineBaseline();
    this.syncCameraVicinityMaterialization(true);
  }

  public buildSaveSlot(name: string, existingCount = 0): SavedUniverseSlot {
    const scale = inferScaleFromDistance(this.cameraDistance);
    return {
      id: nextId('save'),
      name: name.trim() || `우주 기록 ${existingCount + 1}`,
      savedAt: Date.now(),
      presetHint: scale === 'stellar' ? '항성 규모' : scale === 'galaxy' ? '은하 규모' : '거대구조',
      starCount: this.stars.length,
      galaxyCount: this.galaxies.length,
      payload: this.serializeCompactState(),
    };
  }

  public buildStarSystemSaveSlot(
    starId: string,
    customName?: string
  ): SavedStarSystemSlot | null {
    const target = this.getStarById(starId);
    if (!target) return null;

    const partner = target.binaryPartnerId
      ? this.getStarById(target.binaryPartnerId)
      : undefined;

    let orderedRaw: StarEntity[];
    if (partner) {
      orderedRaw =
        target.binaryRole === 'secondary' && partner.binaryRole !== 'secondary'
          ? [partner, target]
          : [target, partner];
    } else {
      orderedRaw = [target];
    }

    const cloned = cloneStars(orderedRaw);
    const primary = cloned[0];
    const secondary = cloned[1];

    // Normalize relative to barycenter (binary) or selected star (single)
    let ox = primary.x;
    let oy = primary.y;
    let oz = primary.z;
    let ovx = primary.vx;
    let ovy = primary.vy;
    let ovz = primary.vz;

    if (secondary) {
      const m1 = Math.max(0.001, primary.mass);
      const m2 = Math.max(0.001, secondary.mass);
      const invTotal = 1 / (m1 + m2);
      ox = (primary.x * m1 + secondary.x * m2) * invTotal;
      oy = (primary.y * m1 + secondary.y * m2) * invTotal;
      oz = (primary.z * m1 + secondary.z * m2) * invTotal;
      ovx = (primary.vx * m1 + secondary.vx * m2) * invTotal;
      ovy = (primary.vy * m1 + secondary.vy * m2) * invTotal;
      ovz = (primary.vz * m1 + secondary.vz * m2) * invTotal;
    }

    let planetCount = 0;
    let moonCount = 0;
    for (const s of cloned) {
      s.x -= ox;
      s.y -= oy;
      s.z -= oz;
      s.vx -= ovx;
      s.vy -= ovy;
      s.vz -= ovz;
      s.galaxyId = null;
      s.groupName = null;
      s.isGalaxyCore = false;
      s.virtualKey = undefined;
      s.isPersistentEdit = false;
      s.trail = [s.x, s.y, s.z];
      if (!secondary) {
        s.binaryPartnerId = null;
        s.binaryRole = null;
      }
      planetCount += s.planets.length;
      for (const p of s.planets) {
        moonCount += Array.isArray(p.moons) ? p.moons.length : 0;
      }
    }

    const defaultName = secondary ? `${primary.name} 쌍성계` : primary.name;
    const trimmed = customName?.trim() || defaultName;

    return {
      id: nextId('starsys'),
      name: trimmed,
      savedAt: Date.now(),
      primaryName: primary.name,
      spectralClass: primary.spectralClass,
      stage: primary.stage,
      isBinary: Boolean(secondary),
      companionName: secondary?.name,
      companionClass: secondary?.spectralClass,
      planetCount,
      moonCount,
      payload: {
        version: 1,
        stars: cloned,
      },
    };
  }

  private instantiateStarSystemFromSlot(
    slot: SavedStarSystemSlot,
    originPos: [number, number, number]
  ): { primaryId: string; maxOrbit: number; binarySep: number } | null {
    const rawStars = slot?.payload?.stars;
    if (!Array.isArray(rawStars) || rawStars.length === 0) return null;

    const cloned = cloneStars(rawStars);
    const idMap = new Map<string, string>();
    for (const s of cloned) {
      idMap.set(s.id, nextId('star'));
    }

    let maxOrbit = 0;
    let binarySep = 0;

    const instantiated: StarEntity[] = cloned.map((s) => {
      const newId = idMap.get(s.id) ?? nextId('star');
      const remappedPartner = s.binaryPartnerId ? idMap.get(s.binaryPartnerId) ?? null : null;
      const sx = originPos[0] + (Number.isFinite(s.x) ? s.x : 0);
      const sy = originPos[1] + (Number.isFinite(s.y) ? s.y : 0);
      const sz = originPos[2] + (Number.isFinite(s.z) ? s.z : 0);

      const planets: PlanetOrbit[] = (Array.isArray(s.planets) ? s.planets : []).map((p) => {
        const pType = p.planetType ?? 'rocky';
        const semiMajorAxis = Math.max(
          MIN_PLANET_SEMI_MAJOR,
          Math.min(MAX_PLANET_SEMI_MAJOR, Number.isFinite(p.semiMajorAxis) ? p.semiMajorAxis : 0.05)
        );
        const radius = Math.max(
          MIN_PLANET_RADIUS,
          Math.min(MAX_PLANET_RADIUS, Number.isFinite(p.radius) ? p.radius : 0.002)
        );
        if (semiMajorAxis > maxOrbit) maxOrbit = semiMajorAxis;
        const basePlanet: PlanetOrbit = {
          ...clonePlanet(p),
          id: nextId('planet'),
          planetType: pType,
          semiMajorAxis,
          radius,
          atmosphereGases: p.atmosphereGases
            ? { ...p.atmosphereGases }
            : getDefaultAtmosphereForPlanet(pType),
          surfaceMinerals: p.surfaceMinerals
            ? { ...p.surfaceMinerals }
            : getDefaultMineralsForPlanet(pType),
          surfaceColorAuto: p.surfaceColorAuto ?? false,
          approachDistanceScale: p.approachDistanceScale ?? DEFAULT_APPROACH_DISTANCE_SCALE,
          axialSpinAngle: p.axialSpinAngle ?? 0,
          axialRotationPeriodHours:
            p.axialRotationPeriodHours ?? getDefaultRotationPeriodHours(pType),
          tidallyLocked: p.tidallyLocked ?? false,
          magneticFieldAuto: p.magneticFieldAuto ?? true,
          ringPreset: p.ringPreset ?? 'auto',
        };
        const moons = Array.isArray(p.moons)
          ? p.moons.map((m) => ({
              ...normalizeMoonOrbit(cloneMoon(m), basePlanet),
              id: nextId('moon'),
            }))
          : [];
        return { ...basePlanet, moons };
      });

      if (remappedPartner && Number.isFinite(s.binarySeparation)) {
        binarySep = Math.max(binarySep, s.binarySeparation ?? 0);
      }

      const colorHex = s.colorHex || '#fff3d6';
      return {
        ...s,
        id: newId,
        galaxyId: null,
        groupName: null,
        isGalaxyCore: false,
        virtualKey: undefined,
        isPersistentEdit: false,
        x: sx,
        y: sy,
        z: sz,
        vx: Number.isFinite(s.vx) ? s.vx : 0,
        vy: Number.isFinite(s.vy) ? s.vy : 0,
        vz: Number.isFinite(s.vz) ? s.vz : 0,
        rgbCache: hexToRgbUnit(colorHex),
        colorHex,
        planets,
        trail: [sx, sy, sz],
        binaryPartnerId: remappedPartner,
        binaryRole: remappedPartner ? s.binaryRole ?? null : null,
      };
    });

    for (const s of instantiated) {
      this.stars.push(s);
      this.planetDirtyStarIds.add(s.id);
    }

    this.rebuildIndices();
    this.topologyDirty = true;
    this.renderDirty = true;

    return {
      primaryId: instantiated[0].id,
      maxOrbit,
      binarySep,
    };
  }

  public addStarSystemToUniverse(slot: SavedStarSystemSlot): string | null {
    const baseTarget: [number, number, number] = [
      this.cameraTarget[0] ?? 0,
      this.cameraTarget[1] ?? 0,
      this.cameraTarget[2] ?? 0,
    ];

    // Gently offset if another star sits right on top of the camera target
    let spawnPos: [number, number, number] = [...baseTarget];
    const hasCrowdedStar = (pos: [number, number, number]) =>
      this.stars.some((s) => {
        const dx = s.x - pos[0];
        const dy = s.y - pos[1];
        const dz = s.z - pos[2];
        return dx * dx + dy * dy + dz * dz < 0.04;
      });

    if (hasCrowdedStar(spawnPos)) {
      let step = 1;
      while (step <= 12) {
        const angle = step * 1.15;
        const r = 0.28 * step;
        const candidate: [number, number, number] = [
          baseTarget[0] + Math.cos(angle) * r,
          baseTarget[1] + (step % 2 === 0 ? 0.06 : -0.04),
          baseTarget[2] + Math.sin(angle) * r,
        ];
        if (!hasCrowdedStar(candidate)) {
          spawnPos = candidate;
          break;
        }
        step += 1;
      }
    }

    const res = this.instantiateStarSystemFromSlot(slot, spawnPos);
    if (!res) return null;

    const primary = this.getStarById(res.primaryId);
    this.inspectedKind = 'star';
    this.inspectedId = res.primaryId;
    this.selectedPlanetId = primary?.planets?.[0]?.id ?? null;
    return res.primaryId;
  }

  public loadStarSystemSolo(slot: SavedStarSystemSlot): string | null {
    if (!slot?.payload?.stars?.length) return null;

    this.clearAll();
    this.cosmology.expansionEnabled = false;
    this.cosmology.scaleFactor = 1.0;
    this.cosmology.redshift = 0;

    const res = this.instantiateStarSystemFromSlot(slot, [0, 0, 0]);
    if (!res) return null;

    const primary = this.getStarById(res.primaryId);
    this.inspectedKind = 'star';
    this.inspectedId = res.primaryId;
    this.selectedPlanetId = primary?.planets?.[0]?.id ?? null;
    this.cameraTarget = [0, 0, 0];

    const framingSpan = Math.max(res.maxOrbit * 2.35, res.binarySep * 2.1);
    this.cameraDistance = framingSpan > 0 ? Math.min(2.2, Math.max(0.05, framingSpan)) : 0.095;

    this.initTimelineBaseline();
    return res.primaryId;
  }

  public static listLocalSaves(): SavedUniverseSlot[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public saveToLocalStorage(name: string): SavedUniverseSlot[] {
    const existing = UniverseEngine.listLocalSaves();
    const slot = this.buildSaveSlot(name, existing.length);
    const next = [slot, ...existing].slice(0, 8);
    for (let limit = next.length; limit >= 1; limit -= 1) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, limit)));
        break;
      } catch {
        // Retry with fewer entries
      }
    }
    return UniverseEngine.listLocalSaves();
  }

  public static deleteLocalSave(id: string): SavedUniverseSlot[] {
    const next = UniverseEngine.listLocalSaves().filter((s) => s.id !== id);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }
}
