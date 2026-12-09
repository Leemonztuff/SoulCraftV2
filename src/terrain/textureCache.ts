/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Caché de texturas procedimentales en IndexedDB.
 * Evita regenerar los atlases de suelo y acantilados en cada recarga de página
 * o cada vez que se cambia la tabla de texturas, ya que su generación es
 * intensiva en CPU (renderizado píxel a píxel en JavaScript).
 *
 * Estructura de la base de datos:
 *  - nombre: soulcraft_texture_cache
 *  - almacén: atlases  (keyPath: "key")
 *  - entrada: { key, atlasData: ArrayBuffer[], atlasWidth, atlasHeight, ids, unknownCodes, timestamp }
 */

const DB_NAME = 'soulcraft_texture_cache';
const DB_VERSION = 1;
const STORE_NAME = 'atlases';

type CachedAtlasEntry = {
  key: string;
  /** Array de ArrayBuffer, uno por capa de atlas (mismo orden que `ids`). */
  atlasData: ArrayBuffer[];
  atlasWidth: number;
  atlasHeight: number;
  ids: string[];
  unknownCodes: string[];
  timestamp: number;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => {
      // No bloquear: permitir que otras pestañas sigan usando la DB
    };
  });
  return dbPromise;
}

/**
 * Genera una clave de caché determinística a partir de los parámetros de generación.
 */
export function generateCacheKey(
  textureIds: string[],
  tileSize: number,
  extended8x4: boolean
): string {
  const idsPart = textureIds.join(',');
  const raw = `${idsPart}|${tileSize}|${extended8x4 ? 1 : 0}`;
  // Hash simple FNV-1a para mantener la clave corta y estable
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = (hash * 16777619) >>> 0;
  }
  return `atlas_${hash.toString(16)}`;
}

/**
 * Obtiene los atlases desde el caché. Devuelve null si no hay entrada o si IndexedDB no está disponible.
 */
export async function getCachedAtlases(
  key: string
): Promise<{
  atlases: Uint8Array[];
  atlasWidth: number;
  atlasHeight: number;
  ids: string[];
  unknownCodes: string[];
} | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const entry: CachedAtlasEntry | undefined = await new Promise(
      (resolve, reject) => {
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }
    );
    if (!entry) return null;

    return {
      atlases: entry.atlasData.map((ab) => new Uint8Array(ab)),
      atlasWidth: entry.atlasWidth,
      atlasHeight: entry.atlasHeight,
      ids: entry.ids,
      unknownCodes: entry.unknownCodes,
    };
  } catch {
    return null;
  }
}

/**
 * Guarda los atlases generados en el caché.
 */
export async function setCachedAtlases(
  key: string,
  data: {
    atlases: Uint8Array[];
    atlasWidth: number;
    atlasHeight: number;
    ids: string[];
    unknownCodes: string[];
  }
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const entry: CachedAtlasEntry = {
      key,
      atlasData: data.atlases.map((a: Uint8Array) => a.buffer.slice(0) as ArrayBuffer), // copia para evitar compartir memoria
      atlasWidth: data.atlasWidth,
      atlasHeight: data.atlasHeight,
      ids: data.ids,
      unknownCodes: data.unknownCodes,
      timestamp: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const req = store.put(entry);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallo silencioso: el caché es opcional, no debe romper la app
  }
}

/**
 * Limpia entradas antiguas del caché (más de 7 días). Opcional, llamado al iniciar.
 */
export async function pruneOldEntries(maxAgeMs = 7 * 24 * 60 * 60 * 1000): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const cutoff = Date.now() - maxAgeMs;
    const req = store.openCursor();
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if ((cursor.value as CachedAtlasEntry).timestamp < cutoff) {
            cursor.delete();
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallo silencioso
  }
}
