/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MpqArchive, MpqError, isArchive } from '../mpq';
import { getMapDimensionsInTiles } from './grid';
import {
  DEFAULT_TEXTURE_MAPPING_TABLE,
  TextureMappingTable,
  findUnknownTextureCodes,
} from './textureRegistry';
import { TerrainMapData } from './types';
import { W3EError, parseW3E } from './w3e';
import {
  DooData,
  UnitsDooData,
  W3ICameraBounds,
  W3IMapInfo,
  W3PMPatternData,
  parseDoo,
  parseUnitsDoo,
  parseW3I,
  parseWPM,
} from './w3xParsers';

export interface ImportedMapExtras {
  w3i: W3IMapInfo | null;
  wpm: W3PMPatternData | null;
  doo: DooData | null;
  unitsDoo: UnitsDooData | null;
  hm3wMapName: string | null;
  ignoredScripts: string[];
}

export interface MapImportReport {
  fileName: string;
  containerType: 'w3e' | 'w3m' | 'w3x';
  mapName: string;
  w3eVersion: number;
  tilesWidth: number;
  tilesHeight: number;
  tileset: string;
  groundTextures: string[];
  cliffTextures: string[];
  unknownGroundTextures: string[];
  unknownCliffTextures: string[];
  cameraBounds: W3ICameraBounds | null;
  wpmSize: [number, number] | null;
  doodadCount: number;
  treeCount: number;
  unitCount: number;
  ignoredScripts: string[];
  warnings: string[];
}

export interface ImportedMapBundle {
  map: TerrainMapData;
  extras: ImportedMapExtras;
  report: MapImportReport;
}

export class MapImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapImportError';
  }
}

function detectContainerType(fileName: string, bytes: Uint8Array): 'w3e' | 'w3m' | 'w3x' {
  const lower = fileName.toLowerCase();
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x57 &&
    bytes[1] === 0x33 &&
    bytes[2] === 0x45 &&
    bytes[3] === 0x21
  ) {
    return 'w3e';
  }
  if (lower.endsWith('.w3m')) return 'w3m';
  if (lower.endsWith('.w3x')) return 'w3x';
  if (isArchive(bytes)) return 'w3x';
  return 'w3e';
}

export function buildTextureWarnings(
  groundTextures: string[],
  cliffTextures: string[],
  textureTable: TextureMappingTable
): {
  unknownGroundTextures: string[];
  unknownCliffTextures: string[];
  textureWarnings: string[];
} {
  const unknownGroundTextures = findUnknownTextureCodes(groundTextures, textureTable);
  const unknownCliffTextures = findUnknownTextureCodes(cliffTextures, textureTable);
  const textureWarnings: string[] = [];

  for (const code of unknownGroundTextures) {
    textureWarnings.push(
      `Código de textura de suelo desconocido "${code}": se muestra con patrón de advertencia magenta/amarillo. Puedes asignarlo en la tabla JSON.`
    );
  }
  for (const code of unknownCliffTextures) {
    textureWarnings.push(
      `Código de textura de acantilado desconocido "${code}": se muestra con patrón de advertencia magenta/amarillo. Puedes asignarlo en la tabla JSON.`
    );
  }

  return { unknownGroundTextures, unknownCliffTextures, textureWarnings };
}

export function recomputeReportTextureWarnings(
  report: MapImportReport,
  textureTable: TextureMappingTable
): MapImportReport {
  const { unknownGroundTextures, unknownCliffTextures, textureWarnings } =
    buildTextureWarnings(report.groundTextures, report.cliffTextures, textureTable);
  const nonTextureWarnings = report.warnings.filter(
    (w) => !w.startsWith('Código de textura ')
  );
  return {
    ...report,
    unknownGroundTextures,
    unknownCliffTextures,
    warnings: [...textureWarnings, ...nonTextureWarnings],
  };
}

/**
 * Loads and validates a .w3e, .w3m, or .w3x file completely inside the browser.
 * Explicitly ignores war3map.j and war3map.lua scripts and explains protection/compression errors clearly.
 */
export function loadMapFromFileBytes(
  input: ArrayBuffer | Uint8Array,
  fileName: string,
  textureTable: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): ImportedMapBundle {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const containerType = detectContainerType(fileName, bytes);

  if (containerType === 'w3e' && !isArchive(bytes)) {
    try {
      const map = parseW3E(bytes);
      const dims = getMapDimensionsInTiles(map);
      const { unknownGroundTextures, unknownCliffTextures, textureWarnings } =
        buildTextureWarnings(map.groundTextures, map.cliffTextures, textureTable);

      return {
        map,
        extras: {
          w3i: null,
          wpm: null,
          doo: null,
          unitsDoo: null,
          hm3wMapName: null,
          ignoredScripts: [],
        },
        report: {
          fileName,
          containerType: 'w3e',
          mapName: fileName.replace(/\.w3e$/i, ''),
          w3eVersion: map.version,
          tilesWidth: dims.width,
          tilesHeight: dims.height,
          tileset: map.tileset,
          groundTextures: [...map.groundTextures],
          cliffTextures: [...map.cliffTextures],
          unknownGroundTextures,
          unknownCliffTextures,
          cameraBounds: null,
          wpmSize: null,
          doodadCount: 0,
          treeCount: 0,
          unitCount: 0,
          ignoredScripts: [],
          warnings: textureWarnings,
        },
      };
    } catch (err) {
      if (err instanceof W3EError) {
        throw new MapImportError(err.message);
      }
      throw new MapImportError(
        `No se pudo leer el archivo .w3e: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const archive = new MpqArchive();
  try {
    archive.load(bytes, true);
  } catch (err) {
    if (err instanceof MpqError) {
      throw new MapImportError(err.message);
    }
    throw new MapImportError(
      `No se pudo abrir el contenedor MPQ (.w3x/.w3m): ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const w3eFile = archive.get('war3map.w3e');
  if (!w3eFile) {
    throw new MapImportError(
      'El archivo MPQ no contiene "war3map.w3e" (terreno obligatorio) o su tabla hash está oculta/protegida.'
    );
  }

  let w3eBytes: Uint8Array | null;
  try {
    w3eBytes = w3eFile.bytes();
  } catch (err) {
    if (err instanceof MpqError) {
      throw new MapImportError(`Error al extraer war3map.w3e: ${err.message}`);
    }
    throw new MapImportError(
      `No se pudo descomprimir war3map.w3e: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!w3eBytes) {
    throw new MapImportError(
      'No se pudo decodificar war3map.w3e: el archivo está protegido, dañado o usa compresión no soportada.'
    );
  }

  let map: TerrainMapData;
  try {
    map = parseW3E(w3eBytes);
  } catch (err) {
    if (err instanceof W3EError) {
      throw new MapImportError(err.message);
    }
    throw new MapImportError(
      `Error al interpretar war3map.w3e: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const warnings: string[] = [];
  const { unknownGroundTextures, unknownCliffTextures, textureWarnings } =
    buildTextureWarnings(map.groundTextures, map.cliffTextures, textureTable);
  warnings.push(...textureWarnings);

  // Ignored scripts check (never read or execute)
  const ignoredScripts: string[] = [];
  if (archive.has('war3map.j')) ignoredScripts.push('war3map.j');
  if (archive.has('war3map.lua')) ignoredScripts.push('war3map.lua');

  // Optional auxiliary files
  let w3i: W3IMapInfo | null = null;
  const w3iFile = archive.get('war3map.w3i');
  if (w3iFile) {
    try {
      const w3iBytes = w3iFile.bytes();
      if (w3iBytes) {
        w3i = parseW3I(w3iBytes);
      } else {
        warnings.push('No se pudo descomprimir war3map.w3i; se omiten metadatos y límites de cámara.');
      }
    } catch (err) {
      warnings.push(
        `Aviso en war3map.w3i: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else {
    warnings.push('No se encontró war3map.w3i dentro del mapa; se usarán límites por defecto.');
  }

  let wpm: W3PMPatternData | null = null;
  const wpmFile = archive.get('war3map.wpm');
  if (wpmFile) {
    try {
      const wpmBytes = wpmFile.bytes();
      if (wpmBytes) {
        wpm = parseWPM(wpmBytes);
      } else {
        warnings.push('No se pudo descomprimir war3map.wpm; no se cargó la transitabilidad.');
      }
    } catch (err) {
      warnings.push(
        `Aviso en war3map.wpm: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const buildVersion = w3i?.buildVersion ?? 0;

  let doo: DooData | null = null;
  const dooFile = archive.get('war3map.doo');
  if (dooFile) {
    try {
      const dooBytes = dooFile.bytes();
      if (dooBytes) {
        doo = parseDoo(dooBytes, buildVersion);
      } else {
        warnings.push('No se pudo descomprimir war3map.doo; no se cargaron árboles/objetos.');
      }
    } catch (err) {
      warnings.push(
        `Aviso en war3map.doo: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  let unitsDoo: UnitsDooData | null = null;
  const unitsFile = archive.get('war3mapUnits.doo');
  if (unitsFile) {
    try {
      const unitsBytes = unitsFile.bytes();
      if (unitsBytes) {
        unitsDoo = parseUnitsDoo(unitsBytes, buildVersion);
      } else {
        warnings.push('No se pudo descomprimir war3mapUnits.doo; no se cargaron unidades.');
      }
    } catch (err) {
      warnings.push(
        `Aviso en war3mapUnits.doo: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const dims = getMapDimensionsInTiles(map);
  const rawW3iName = w3i?.name?.trim() ?? '';
  const mapName =
    rawW3iName && !rawW3iName.startsWith('TRIGSTR_')
      ? rawW3iName
      : archive.hm3wMapName || rawW3iName || fileName.replace(/\.(w3x|w3m)$/i, '');

  const doodadCount = doo?.doodads.length ?? 0;
  const treeCount = doo ? doo.doodads.filter((d) => d.isTree).length : 0;
  const unitCount = unitsDoo?.units.length ?? 0;

  return {
    map,
    extras: {
      w3i,
      wpm,
      doo,
      unitsDoo,
      hm3wMapName: archive.hm3wMapName,
      ignoredScripts,
    },
    report: {
      fileName,
      containerType,
      mapName,
      w3eVersion: map.version,
      tilesWidth: dims.width,
      tilesHeight: dims.height,
      tileset: map.tileset,
      groundTextures: [...map.groundTextures],
      cliffTextures: [...map.cliffTextures],
      unknownGroundTextures,
      unknownCliffTextures,
      cameraBounds: w3i?.cameraBounds ?? null,
      wpmSize: wpm ? [wpm.width, wpm.height] : null,
      doodadCount,
      treeCount,
      unitCount,
      ignoredScripts,
      warnings,
    },
  };
}

/**
 * Versión asíncrona de {@link loadMapFromFileBytes} que ejecuta el parseo
 * del mapa en un Web Worker, evitando bloquear el hilo principal en mapas grandes.
 *
 * Si el entorno no soporta Workers (SSR, workers deshabilitados), hace fallback
 * a la implementación síncrona {@link loadMapFromFileBytes}.
 *
 * @param input  Bytes del archivo .w3e / .w3x / .w3m
 * @param fileName  Nombre original del archivo (usado para detectar contenedor)
 * @param textureTable  Tabla de mapeo de texturas
 * @returns Promise que resuelve con el {@link ImportedMapBundle}
 */
export async function loadMapFromFileBytesAsync(
  input: ArrayBuffer | Uint8Array,
  fileName: string,
  textureTable: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): Promise<ImportedMapBundle> {
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input);

  // Fallback síncrono si no hay soporte para Worker
  if (typeof Worker === 'undefined') {
    return loadMapFromFileBytes(bytes, fileName, textureTable);
  }

  let worker: Worker;
  try {
    worker = new Worker(new URL('./mapParserWorker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    // El entorno no permite crear workers (ej. CSP estricto): fallback síncrono
    return loadMapFromFileBytes(bytes, fileName, textureTable);
  }

  return new Promise<ImportedMapBundle>((resolve, reject) => {
    // Transferir el ArrayBuffer para evitar copia; si es una vista parcial,
    // copiamos primero al buffer subyacente completo.
    const transferable = bytes.buffer.slice(0) as ArrayBuffer;
    const transferList: ArrayBuffer[] = [transferable];

    let resolved = false;
    const onMessage = (event: MessageEvent<{
      id: number;
      success: boolean;
      bundle?: ImportedMapBundle;
      error?: string;
    }>) => {
      if (resolved) return;
      resolved = true;
      worker.terminate();
      if (event.data.success && event.data.bundle) {
        resolve(event.data.bundle);
      } else {
        reject(new Error(event.data.error ?? 'Error desconocido al parsear el mapa'));
      }
    };
    const onError = (err: ErrorEvent) => {
      if (resolved) return;
      resolved = true;
      worker.terminate();
      reject(err);
    };

    worker.onmessage = onMessage;
    worker.onerror = onError;
    worker.postMessage(
      { id: 0, bytes: transferable, fileName, textureTable },
      transferList
    );
  });
}
