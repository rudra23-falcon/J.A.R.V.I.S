/**
 * Browser-side IndexedDB cache for downloaded GLB ArrayBuffers.
 * Repeat requests for the same hologram model load instantaneously without re-downloading.
 */
const DB_NAME = 'jarvis-glb-cache';
const STORE_NAME = 'models';
const DB_VERSION = 1;
const MAX_CACHE_BYTES = 80 * 1024 * 1024; // 80 MB safety cap

interface CachedGlbEntry {
  key: string;
  buffer: ArrayBuffer;
  cachedAt: number;
  size: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function getCachedGlb(key: string): Promise<ArrayBuffer | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const entry = req.result as CachedGlbEntry | undefined;
        resolve(entry?.buffer ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedGlb(key: string, buffer: ArrayBuffer): Promise<void> {
  if (!buffer || buffer.byteLength === 0 || buffer.byteLength > 28 * 1024 * 1024) {
    return; // Skip empty or oversized single files (>28 MB)
  }
  const db = await openCacheDb();
  if (!db) return;
  try {
    // Prune oldest entries if total exceeds budget
    const entries = await new Promise<CachedGlbEntry[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as CachedGlbEntry[]) || []);
      req.onerror = () => resolve([]);
    });

    let total = entries.reduce((sum, e) => sum + (e.size || 0), 0);
    if (total + buffer.byteLength > MAX_CACHE_BYTES) {
      entries.sort((a, b) => a.cachedAt - b.cachedAt);
      const txDel = db.transaction(STORE_NAME, 'readwrite');
      const storeDel = txDel.objectStore(STORE_NAME);
      for (const old of entries) {
        if (total + buffer.byteLength <= MAX_CACHE_BYTES) break;
        storeDel.delete(old.key);
        total -= old.size || 0;
      }
    }

    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      key,
      buffer: buffer.slice(0),
      cachedAt: Date.now(),
      size: buffer.byteLength,
    } satisfies CachedGlbEntry);
  } catch {
    // Ignore storage quota errors silently
  }
}
