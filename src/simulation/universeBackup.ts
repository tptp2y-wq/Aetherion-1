import { SavedStarSystemSlot, SavedUniverseSlot } from '../types/universe';

const BACKUP_FORMAT = 'aetherion_cosmos_backup' as const;
const BACKUP_VERSION = 1 as const;

export interface UniverseBackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  kind: 'universe';
  exportedAt: number;
  data: SavedUniverseSlot;
}

export interface StarSystemBackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  kind: 'star_system';
  exportedAt: number;
  data: SavedStarSystemSlot;
}

export type ParsedBackupResult =
  | { ok: true; kind: 'universe'; slot: SavedUniverseSlot }
  | { ok: true; kind: 'star_system'; slot: SavedStarSystemSlot }
  | { ok: false; error: string };

function sanitizeFilename(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

function makeFreshSlotId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_imp_${Date.now().toString(36)}_${rand}`;
}

function triggerJsonDownload(payload: unknown, filename: string): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadUniverseJson(slot: SavedUniverseSlot): void {
  const wrapper: UniverseBackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kind: 'universe',
    exportedAt: Date.now(),
    data: slot,
  };
  const base = sanitizeFilename(slot.name, 'universe');
  triggerJsonDownload(wrapper, `${base}_universe.json`);
}

export function downloadStarSystemJson(slot: SavedStarSystemSlot): void {
  const wrapper: StarSystemBackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    kind: 'star_system',
    exportedAt: Date.now(),
    data: slot,
  };
  const base = sanitizeFilename(slot.name, 'star_system');
  triggerJsonDownload(wrapper, `${base}_starsystem.json`);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateUniverseSlot(raw: unknown): SavedUniverseSlot | null {
  if (!isObject(raw)) return null;
  const payload = raw.payload;
  if (!isObject(payload)) return null;
  if (!Array.isArray(payload.galaxies)) return null;
  const hasStars = Array.isArray(payload.stars);
  const hasCompactStars = Array.isArray(payload.compactStars);
  if (!hasStars && !hasCompactStars) return null;
  if (!isObject(payload.cosmology)) return null;

  const starCount =
    typeof raw.starCount === 'number' && Number.isFinite(raw.starCount)
      ? Math.max(0, Math.round(raw.starCount))
      : hasCompactStars
      ? (payload.compactStars as unknown[]).length
      : (payload.stars as unknown[]).length;
  const galaxyCount =
    typeof raw.galaxyCount === 'number' && Number.isFinite(raw.galaxyCount)
      ? Math.max(0, Math.round(raw.galaxyCount))
      : payload.galaxies.length;

  return {
    ...(raw as unknown as SavedUniverseSlot),
    id: makeFreshSlotId('save'),
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 80)
        : '가져온 우주',
    savedAt: Date.now(),
    presetHint:
      typeof raw.presetHint === 'string' && raw.presetHint.trim()
        ? raw.presetHint.trim().slice(0, 32)
        : '파일 불러오기',
    starCount,
    galaxyCount,
  };
}

function validateStarSystemSlot(raw: unknown): SavedStarSystemSlot | null {
  if (!isObject(raw)) return null;
  const payload = raw.payload;
  if (!isObject(payload) || !Array.isArray(payload.stars) || payload.stars.length === 0) {
    return null;
  }
  const firstStar = payload.stars[0];
  if (!isObject(firstStar) || typeof firstStar.id !== 'string' || !Array.isArray(firstStar.planets)) {
    return null;
  }

  let planetCount = 0;
  let moonCount = 0;
  for (const st of payload.stars) {
    if (!isObject(st) || !Array.isArray(st.planets)) return null;
    planetCount += st.planets.length;
    for (const p of st.planets) {
      if (isObject(p) && Array.isArray(p.moons)) {
        moonCount += p.moons.length;
      }
    }
  }

  const primaryName =
    typeof raw.primaryName === 'string' && raw.primaryName.trim()
      ? raw.primaryName.trim().slice(0, 80)
      : typeof firstStar.name === 'string' && firstStar.name.trim()
      ? firstStar.name.trim().slice(0, 80)
      : '이름 없는 항성';

  const isBinary = payload.stars.length > 1 || Boolean(raw.isBinary);

  return {
    ...(raw as unknown as SavedStarSystemSlot),
    id: makeFreshSlotId('starsys'),
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 80)
        : isBinary
        ? `${primaryName} 쌍성계`
        : primaryName,
    savedAt: Date.now(),
    primaryName,
    isBinary,
    planetCount,
    moonCount,
  };
}

export async function parseBackupJsonFile(file: File): Promise<ParsedBackupResult> {
  if (!file) {
    return { ok: false, error: '선택된 파일이 없습니다.' };
  }
  let text = '';
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: '파일을 읽을 수 없습니다.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: '올바른 JSON 파일이 아닙니다.' };
  }

  if (!isObject(parsed)) {
    return { ok: false, error: '지원하지 않는 백업 파일 형식입니다.' };
  }

  if (parsed.format === BACKUP_FORMAT && parsed.kind === 'universe') {
    const slot = validateUniverseSlot(parsed.data);
    if (!slot) {
      return { ok: false, error: '우주 백업 데이터가 손상되었거나 필수 항목이 누락되었습니다.' };
    }
    return { ok: true, kind: 'universe', slot };
  }

  if (parsed.format === BACKUP_FORMAT && parsed.kind === 'star_system') {
    const slot = validateStarSystemSlot(parsed.data);
    if (!slot) {
      return { ok: false, error: '항성계 백업 데이터가 손상되었거나 필수 항목이 누락되었습니다.' };
    }
    return { ok: true, kind: 'star_system', slot };
  }

  return {
    ok: false,
    error: '이 시뮬레이터에서 내보낸 우주·항성계 JSON 백업 파일이 아닙니다.',
  };
}
