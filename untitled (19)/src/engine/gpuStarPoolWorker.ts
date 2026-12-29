import {
  GalaxyEntity,
  ImfCounts,
  VirtualStarOverrideEntry,
} from '../types/universe';
import {
  computeSpiralLogCoord,
  createGpuStarSampleScratch,
  fillVirtualStarGpuScratch,
  getMorphologyDefaults,
  hashString32,
  LIN_SHU_OMEGA_PATTERN,
  MajorGalaxyClusterDef,
  resolveGalaxyMorphology,
} from '../simulation/virtualStarCatalog';
import {
  getPlanetOccurrenceProbability,
  hexToRgbUnit,
  temperatureToSpectralClass,
} from '../simulation/universeConstants';

export interface WorkerGalaxyJob {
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
  starOffset: number;
  dustOffset: number;
  hiddenSlots: number[];
  overrides?: Array<[number, VirtualStarOverrideEntry]>;
  galaxy: GalaxyEntity;
}

export interface WorkerBuildRequest {
  type?: 'build';
  gen: number;
  jobs: WorkerGalaxyJob[];
  totalStars: number;
  totalDust: number;
}

export interface WorkerAuditSlice {
  gIdx: number;
  galSeed: number;
  isMajor: boolean;
  clusters: MajorGalaxyClusterDef[];
  starOffset: number;
  galaxy: GalaxyEntity;
  pos: Float32Array;
  col: Uint8Array;
  orbit: Float32Array;
  props: Uint8Array;
  slotIndices: Int32Array;
  overrides?: Array<[number, VirtualStarOverrideEntry]>;
}

export interface WorkerAuditRequest {
  type: 'audit';
  sweepId: number;
  slices: WorkerAuditSlice[];
}

export interface WorkerRepairEntry {
  vertIndex: number;
  pos: [number, number, number];
  col: [number, number, number];
  orbit: [number, number, number, number];
  props: [number, number, number, number];
}

export interface WorkerGalaxyImfStat {
  gIdx: number;
  total: number;
  ageGyr: number;
  counts: ImfCounts;
}

export interface WorkerBuildResponse {
  type: 'build';
  gen: number;
  ok: boolean;
  jobResults: Array<{
    starOffset: number;
    starCount: number;
    dustOffset: number;
    dustCount: number;
    pos: Float32Array;
    col: Uint8Array;
    orbit: Float32Array;
    props: Uint8Array;
    galIndices: Int32Array;
    slotIndices: Int32Array;
    maskedVerts: number[];
    freeWorldCount: number;
    dCol: Float32Array;
    dGalIdx: Float32Array;
    dOrbit: Float32Array;
    dProps: Float32Array;
  }>;
}

export interface WorkerAuditResponse {
  type: 'audit';
  sweepId: number;
  auditedSlots: number;
  nanFixed: number;
  posFixed: number;
  imfFixed: number;
  planetChecked: number;
  planetsDetected: number;
  freeWorldCount: number;
  imfCounts: ImfCounts;
  galaxyStats: WorkerGalaxyImfStat[];
  repairs: WorkerRepairEntry[];
}

type WorkerIncoming = WorkerBuildRequest | WorkerAuditRequest;

function mulMod(a: number, b: number, m: number): number {
  if (m <= 1) return 0;
  const prod = a * b;
  if (prod < 9007199254740991) return prod % m;
  return Number((BigInt(a) * BigInt(b)) % BigInt(m));
}

function emptyImfCounts(): ImfCounts {
  return { O: 0, B: 0, A: 0, F: 0, G: 0, K: 0, M: 0, BD: 0 };
}

function incrementImf(counts: ImfCounts, tempK: number): void {
  const cls = temperatureToSpectralClass(tempK);
  if (cls === 'O') counts.O += 1;
  else if (cls === 'B') counts.B += 1;
  else if (cls === 'A') counts.A += 1;
  else if (cls === 'F') counts.F += 1;
  else if (cls === 'G') counts.G += 1;
  else if (cls === 'K') counts.K += 1;
  else if (cls === 'M') counts.M += 1;
  else if (cls === 'BD') counts.BD += 1;
}

const scratch = createGpuStarSampleScratch();

function handleBuild(req: WorkerBuildRequest): void {
  const { gen, jobs } = req;
  const transferList: Transferable[] = [];
  const jobResults: WorkerBuildResponse['jobResults'] = [];

  for (let j = 0; j < jobs.length; j += 1) {
    const job = jobs[j];
    const g = job.galaxy;
    const starCount = job.allocCount;
    const dustCount = job.dustAlloc;

    const pos = new Float32Array(starCount * 3);
    const col = new Uint8Array(starCount * 3);
    const orbit = new Float32Array(starCount * 4);
    const props = new Uint8Array(starCount * 4);
    const galIndices = new Int32Array(starCount);
    const slotIndices = new Int32Array(starCount);
    const maskedVerts: number[] = [];
    let freeWorldCount = 0;

    const dCol = new Float32Array(dustCount * 3);
    const dGalIdx = new Float32Array(dustCount);
    const dOrbit = new Float32Array(dustCount * 4);
    const dProps = new Float32Array(dustCount * 3);

    if (dustCount > 0) {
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

      for (let d = 0; d < dustCount; d += 1) {
        const rNorm = 0.14 + Math.pow(rand(), 0.88) * 0.86;
        let rLocal = Math.max(0.4, gRadius * rNorm);
        let angle: number;
        let dustStrength = 0.42 + rand() * 0.28;

        if (morph === 'S0_lenticular') {
          rLocal = gRadius * (0.24 + rand() * 0.32);
          angle = rand() * Math.PI * 2;
          dustStrength = 0.34 + rand() * 0.22;
        } else if (isBarred && rNorm < 0.34) {
          const barSide = d % 2 === 0 ? 0 : Math.PI;
          const barBend = Math.max(0, Math.min(1, (rNorm - 0.1) / 0.24));
          angle = barSide - 0.16 * barBend + (rand() - 0.5) * 0.07;
        } else if (rNorm > 0.32 && rand() < 0.26) {
          const spurFreq = numArms * 2 + 1;
          const spurIdx = d % spurFreq;
          const uLog = computeSpiralLogCoord(rNorm, isBarred);
          const spurPhase = -pitch * 1.18 * uLog - (Math.sin(rNorm * 5.2) * 0.28) / spurFreq;
          angle =
            (spurIdx / spurFreq) * Math.PI * 2 +
            spurPhase -
            0.12 / spurFreq +
            (rand() - 0.5) * 0.08;
          dustStrength *= 0.68;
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
        const cOff = d * 3;
        dCol[cOff] = 0.024 + ageNorm * 0.036;
        dCol[cOff + 1] = 0.016 + (1 - Math.abs(ageNorm - 0.5) * 2) * 0.008;
        dCol[cOff + 2] = 0.048 - ageNorm * 0.028;

        dGalIdx[d] = job.gIdx;

        const oOff = d * 4;
        dOrbit[oOff] = rLocal;
        dOrbit[oOff + 1] = angle;
        dOrbit[oOff + 2] = yLocal;
        dOrbit[oOff + 3] = LIN_SHU_OMEGA_PATTERN;

        dProps[cOff] = (1.6 + rand() * 1.35) * (gRadius / 24);
        dProps[cOff + 1] = dustStrength;
        dProps[cOff + 2] = rand();
      }
    }

    const hiddenSet = job.hiddenSlots.length > 0 ? new Set<number>(job.hiddenSlots) : null;
    const overrideMap =
      job.overrides && job.overrides.length > 0
        ? new Map<number, VirtualStarOverrideEntry>(job.overrides)
        : null;

    for (let i = 0; i < starCount; i += 1) {
      const slotIdx = job.stride === 1 ? i : mulMod(i, job.stride, job.desiredTotal);
      fillVirtualStarGpuScratch(g, job.galSeed, job.isMajor, job.clusters, slotIdx, scratch);

      const v3 = i * 3;
      const v4 = i * 4;

      let px = scratch.rLocal;
      let py = scratch.baseAngle;
      let pz = scratch.yLocal;
      let r8 = scratch.r8;
      let g8 = scratch.g8;
      let b8 = scratch.b8;
      let gIdxVal = job.gIdx;
      let omegaScale = scratch.omegaScale;
      let tempK = scratch.temperature;
      const starSize = scratch.size;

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
          gIdxVal = -2; // Route through same unified GPU shader free-world branch
          freeWorldCount += 1;
        } else if (ov.orbitOverride) {
          px = ov.orbitOverride[0];
          py = ov.orbitOverride[1];
          pz = ov.orbitOverride[2];
          omegaScale = ov.orbitOverride[3];
        }
      }

      pos[v3] = px;
      pos[v3 + 1] = py;
      pos[v3 + 2] = pz;

      col[v3] = r8;
      col[v3 + 1] = g8;
      col[v3 + 2] = b8;

      orbit[v4] = gIdxVal;
      orbit[v4 + 1] = omegaScale;
      orbit[v4 + 2] = tempK;
      orbit[v4 + 3] = starSize;

      const isHidden = hiddenSet !== null && hiddenSet.has(slotIdx);
      props[v4] = Math.round(scratch.gasWeight * 255);
      props[v4 + 1] = Math.round((scratch.kindFlag / 10.0) * 255);
      props[v4 + 2] =
        scratch.isDisk > 0.5
          ? 255
          : scratch.stellarComponent === 'globular'
          ? 170
          : scratch.stellarComponent === 'halo'
          ? 85
          : 0;
      props[v4 + 3] = isHidden ? 255 : 0;

      galIndices[i] = job.gIdx;
      slotIndices[i] = slotIdx;
      if (isHidden) {
        maskedVerts.push(job.starOffset + i);
      }
    }

    transferList.push(
      pos.buffer,
      col.buffer,
      orbit.buffer,
      props.buffer,
      galIndices.buffer,
      slotIndices.buffer,
      dCol.buffer,
      dGalIdx.buffer,
      dOrbit.buffer,
      dProps.buffer
    );

    jobResults.push({
      starOffset: job.starOffset,
      starCount,
      dustOffset: job.dustOffset,
      dustCount,
      pos,
      col,
      orbit,
      props,
      galIndices,
      slotIndices,
      maskedVerts,
      freeWorldCount,
      dCol,
      dGalIdx,
      dOrbit,
      dProps,
    });
  }

  const response: WorkerBuildResponse = { type: 'build', gen, ok: true, jobResults };
  (self as unknown as Worker).postMessage(response, transferList);
}

function handleAudit(req: WorkerAuditRequest): void {
  let auditedSlots = 0;
  let nanFixed = 0;
  let posFixed = 0;
  let imfFixed = 0;
  let planetChecked = 0;
  let planetsDetected = 0;
  let freeWorldCount = 0;
  const globalCounts = emptyImfCounts();
  const galaxyStats: WorkerGalaxyImfStat[] = [];
  const repairs: WorkerRepairEntry[] = [];
  const MAX_REPAIRS_PER_BATCH = 512;

  for (let s = 0; s < req.slices.length; s += 1) {
    const sl = req.slices[s];
    const g = sl.galaxy;
    const gCounts = emptyImfCounts();
    const overrideMap =
      sl.overrides && sl.overrides.length > 0
        ? new Map<number, VirtualStarOverrideEntry>(sl.overrides)
        : null;
    const count = sl.slotIndices.length;

    for (let i = 0; i < count; i += 1) {
      auditedSlots += 1;
      const v3 = i * 3;
      const v4 = i * 4;
      const slotIdx = sl.slotIndices[i];
      const ov = overrideMap ? overrideMap.get(slotIdx) : undefined;

      const px = sl.pos[v3];
      const py = sl.pos[v3 + 1];
      const pz = sl.pos[v3 + 2];
      const galIdxVal = sl.orbit[v4];
      const omegaScale = sl.orbit[v4 + 1];
      const tempK = sl.orbit[v4 + 2];
      const starSize = sl.orbit[v4 + 3];

      const isFreeWorld = galIdxVal < -1.5;
      if (isFreeWorld) freeWorldCount += 1;

      const isNan =
        !Number.isFinite(px) ||
        !Number.isFinite(py) ||
        !Number.isFinite(pz) ||
        !Number.isFinite(galIdxVal) ||
        !Number.isFinite(omegaScale) ||
        !Number.isFinite(tempK) ||
        !Number.isFinite(starSize);

      const isPosBad =
        !isFreeWorld &&
        (galIdxVal < -0.5 || px < -0.01 || px > Math.max(20, g.radius * 5.0));

      const isImfBad = !Number.isFinite(tempK) || tempK < 400 || tempK > 120000;

      let effTemp = tempK;

      if (isNan || isPosBad || isImfBad) {
        if (isNan) nanFixed += 1;
        else if (isPosBad) posFixed += 1;
        else imfFixed += 1;

        fillVirtualStarGpuScratch(g, sl.galSeed, sl.isMajor, sl.clusters, slotIdx, scratch);
        let rPos: [number, number, number] = [scratch.rLocal, scratch.baseAngle, scratch.yLocal];
        let rCol: [number, number, number] = [scratch.r8, scratch.g8, scratch.b8];
        let rOrbit: [number, number, number, number] = [
          sl.gIdx,
          scratch.omegaScale,
          scratch.temperature,
          scratch.size,
        ];
        if (ov) {
          if (ov.temperature !== undefined && Number.isFinite(ov.temperature)) {
            rOrbit[2] = ov.temperature;
          }
          if (ov.colorHex) {
            const [ur, ug, ub] = hexToRgbUnit(ov.colorHex);
            rCol = [Math.round(ur * 255), Math.round(ug * 255), Math.round(ub * 255)];
          }
          if (ov.freeWorldPos) {
            rPos = [ov.freeWorldPos[0], ov.freeWorldPos[1], ov.freeWorldPos[2]];
            rOrbit[0] = -2;
          } else if (ov.orbitOverride) {
            rPos = [ov.orbitOverride[0], ov.orbitOverride[1], ov.orbitOverride[2]];
            rOrbit[1] = ov.orbitOverride[3];
          }
        }
        effTemp = rOrbit[2];
        if (repairs.length < MAX_REPAIRS_PER_BATCH) {
          repairs.push({
            vertIndex: sl.starOffset + i,
            pos: rPos,
            col: rCol,
            orbit: rOrbit,
            props: [sl.props[v4], sl.props[v4 + 1], sl.props[v4 + 2], sl.props[v4 + 3]],
          });
        }
      }

      // Accumulate IMF statistics across 100% of active slots
      incrementImf(globalCounts, effTemp);
      incrementImf(gCounts, effTemp);

      // Deterministic Kepler/NASA planet presence verification across active catalog
      if ((i & 15) === 0 || ov?.planets !== undefined) {
        planetChecked += 1;
        if (ov?.planets !== undefined) {
          if (ov.planets.length > 0) planetsDetected += 1;
        } else {
          const cls = temperatureToSpectralClass(effTemp);
          const pChance = getPlanetOccurrenceProbability(cls);
          const h = ((sl.galSeed ^ Math.imul(slotIdx + 1, 2654435761)) >>> 0) / 4294967296;
          if (h < pChance) planetsDetected += 1;
        }
      }
    }

    galaxyStats.push({
      gIdx: sl.gIdx,
      total: count,
      ageGyr: g.formationAgeGyr ?? 6.2,
      counts: gCounts,
    });
  }

  const response: WorkerAuditResponse = {
    type: 'audit',
    sweepId: req.sweepId,
    auditedSlots,
    nanFixed,
    posFixed,
    imfFixed,
    planetChecked,
    planetsDetected,
    freeWorldCount,
    imfCounts: globalCounts,
    galaxyStats,
    repairs,
  };
  (self as unknown as Worker).postMessage(response);
}

self.onmessage = (event: MessageEvent<WorkerIncoming>) => {
  const msg = event.data;
  if (msg && msg.type === 'audit') {
    handleAudit(msg);
  } else {
    handleBuild(msg as WorkerBuildRequest);
  }
};
