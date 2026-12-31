import { SavedStarSystemSlot, SavedUniverseSlot } from '../types/universe';

const DB_NAME = 'aetherion_cosmos_idb';
const DB_VERSION = 2;
const STORE_NAME = 'saves';
const STAR_SYSTEM_STORE_NAME = 'star_systems';
const LEGACY_LOCAL_KEY = 'aetherion_cosmos_v2_saves';
const FALLBACK_LOCAL_KEY = 'aetherion_cosmos_v4_saves';
const STAR_SYSTEM_FALLBACK_LOCAL_KEY = 'aetherion_cosmos_v4_star_systems';
const MAX_SAVES = 20;
const MAX_STAR_SYSTEM_SAVES = 50;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STAR_SYSTEM_STORE_NAME)) {
        db.createObjectStore(STAR_SYSTEM_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

function readAllFromDb(db: IDBDatabase): Promise<SavedUniverseSlot[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = Array.isArray(req.result) ? (req.result as SavedUniverseSlot[]) : [];
      list.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
  });
}

function putSlotToDb(db: IDBDatabase, slot: SavedUniverseSlot): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
  });
}

function deleteSlotFromDb(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
  });
}

function readLocalFallback(key: string): SavedUniverseSlot[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalFallbackSafe(slots: SavedUniverseSlot[]): { ok: boolean; saved: SavedUniverseSlot[] } {
  for (let limit = slots.length; limit >= 1; limit -= 1) {
    const slice = slots.slice(0, limit);
    try {
      localStorage.setItem(FALLBACK_LOCAL_KEY, JSON.stringify(slice));
      return { ok: true, saved: slice };
    } catch {
      // Retry with fewer slots if quota is tight
    }
  }
  return { ok: false, saved: readLocalFallback(FALLBACK_LOCAL_KEY) };
}

export async function loadSavedSlots(): Promise<SavedUniverseSlot[]> {
  try {
    const db = await openDatabase();
    try {
      // Migrate any legacy localStorage saves once so nothing is lost and localStorage quota is freed
      const legacy = readLocalFallback(LEGACY_LOCAL_KEY);
      if (legacy.length > 0) {
        for (const item of legacy) {
          if (item && item.id && item.payload) {
            await putSlotToDb(db, item);
          }
        }
        try {
          localStorage.removeItem(LEGACY_LOCAL_KEY);
        } catch {
          // ignore
        }
      }
      return await readAllFromDb(db);
    } finally {
      db.close();
    }
  } catch {
    const fallback = readLocalFallback(FALLBACK_LOCAL_KEY);
    if (fallback.length > 0) return fallback;
    return readLocalFallback(LEGACY_LOCAL_KEY);
  }
}

export async function saveUniverseSlot(
  slot: SavedUniverseSlot
): Promise<{ saves: SavedUniverseSlot[]; error?: string }> {
  try {
    const db = await openDatabase();
    try {
      await putSlotToDb(db, slot);
      const all = await readAllFromDb(db);
      if (all.length > MAX_SAVES) {
        for (const old of all.slice(MAX_SAVES)) {
          await deleteSlotFromDb(db, old.id);
        }
      }
      const trimmed = all.slice(0, MAX_SAVES);
      return { saves: trimmed };
    } finally {
      db.close();
    }
  } catch {
    // Safe fallback to localStorage without throwing uncaught QuotaExceededError
    const existing = readLocalFallback(FALLBACK_LOCAL_KEY);
    const next = [slot, ...existing.filter((s) => s.id !== slot.id)].slice(0, 6);
    const res = writeLocalFallbackSafe(next);
    if (!res.ok) {
      return {
        saves: res.saved,
        error: '브라우저 저장 공간이 부족하여 저장하지 못했습니다. 기존 슬롯을 삭제해 주세요.',
      };
    }
    return { saves: res.saved };
  }
}

export async function deleteSavedSlot(id: string): Promise<SavedUniverseSlot[]> {
  try {
    const db = await openDatabase();
    try {
      await deleteSlotFromDb(db, id);
      return await readAllFromDb(db);
    } finally {
      db.close();
    }
  } catch {
    const next = readLocalFallback(FALLBACK_LOCAL_KEY).filter((s) => s.id !== id);
    try {
      localStorage.setItem(FALLBACK_LOCAL_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }
}

function readAllStarSystemsFromDb(db: IDBDatabase): Promise<SavedStarSystemSlot[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STAR_SYSTEM_STORE_NAME, 'readonly');
    const req = tx.objectStore(STAR_SYSTEM_STORE_NAME).getAll();
    req.onsuccess = () => {
      const list = Array.isArray(req.result) ? (req.result as SavedStarSystemSlot[]) : [];
      list.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
  });
}

function putStarSystemToDb(db: IDBDatabase, slot: SavedStarSystemSlot): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STAR_SYSTEM_STORE_NAME, 'readwrite');
    tx.objectStore(STAR_SYSTEM_STORE_NAME).put(slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
  });
}

function deleteStarSystemFromDb(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STAR_SYSTEM_STORE_NAME, 'readwrite');
    tx.objectStore(STAR_SYSTEM_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
  });
}

function readLocalStarSystemsFallback(): SavedStarSystemSlot[] {
  try {
    const raw = localStorage.getItem(STAR_SYSTEM_FALLBACK_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedStarSystemSlot[]) : [];
  } catch {
    return [];
  }
}

function writeLocalStarSystemsFallbackSafe(
  slots: SavedStarSystemSlot[]
): { ok: boolean; saved: SavedStarSystemSlot[] } {
  for (let limit = slots.length; limit >= 1; limit -= 1) {
    const slice = slots.slice(0, limit);
    try {
      localStorage.setItem(STAR_SYSTEM_FALLBACK_LOCAL_KEY, JSON.stringify(slice));
      return { ok: true, saved: slice };
    } catch {
      // Retry with fewer slots if quota is tight
    }
  }
  return { ok: false, saved: readLocalStarSystemsFallback() };
}

export async function loadSavedStarSystems(): Promise<SavedStarSystemSlot[]> {
  try {
    const db = await openDatabase();
    try {
      return await readAllStarSystemsFromDb(db);
    } finally {
      db.close();
    }
  } catch {
    return readLocalStarSystemsFallback();
  }
}

export async function saveStarSystemSlot(
  slot: SavedStarSystemSlot
): Promise<{ saves: SavedStarSystemSlot[]; error?: string }> {
  try {
    const db = await openDatabase();
    try {
      await putStarSystemToDb(db, slot);
      const all = await readAllStarSystemsFromDb(db);
      if (all.length > MAX_STAR_SYSTEM_SAVES) {
        for (const old of all.slice(MAX_STAR_SYSTEM_SAVES)) {
          await deleteStarSystemFromDb(db, old.id);
        }
      }
      return { saves: all.slice(0, MAX_STAR_SYSTEM_SAVES) };
    } finally {
      db.close();
    }
  } catch {
    const existing = readLocalStarSystemsFallback();
    const next = [slot, ...existing.filter((s) => s.id !== slot.id)].slice(0, 15);
    const res = writeLocalStarSystemsFallbackSafe(next);
    if (!res.ok) {
      return {
        saves: res.saved,
        error: '브라우저 저장 공간이 부족하여 항성계를 저장하지 못했습니다. 기존 슬롯을 삭제해 주세요.',
      };
    }
    return { saves: res.saved };
  }
}

export async function deleteSavedStarSystemSlot(id: string): Promise<SavedStarSystemSlot[]> {
  try {
    const db = await openDatabase();
    try {
      await deleteStarSystemFromDb(db, id);
      return await readAllStarSystemsFromDb(db);
    } finally {
      db.close();
    }
  } catch {
    const next = readLocalStarSystemsFallback().filter((s) => s.id !== id);
    try {
      localStorage.setItem(STAR_SYSTEM_FALLBACK_LOCAL_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }
}
