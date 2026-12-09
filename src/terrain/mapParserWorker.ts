/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Web Worker dedicado al parseo de mapas Warcraft III (.w3e / .w3x / .w3m).
 * Ejecuta todo el trabajo pesado de lectura binaria (W3E, MPQ, DOO, UnitsDoo, W3I, WPM)
 * fuera del hilo principal para no bloquear la UI al importar mapas grandes.
 *
 * Entrada:  { id, bytes: ArrayBuffer, fileName: string, textureTable: TextureMappingTable }
 * Salida:   { id, success: true, bundle }  |  { id, success: false, error: string }
 */

declare const self: any;

import { parseW3E, W3EError } from './w3e';
import {
  parseW3I,
  parseWPM,
  parseDoo,
  parseUnitsDoo,
  type W3IMapInfo,
  type W3PMPatternData,
  type DooData,
  type UnitsDooData,
} from './w3xParsers';
import { MpqArchive, MpqError, isArchive } from '../mpq';
import { buildTextureWarnings } from './w3xLoader';
import { DEFAULT_TEXTURE_MAPPING_TABLE } from './textureRegistry';
import { getMapDimensionsInTiles } from './grid';
import type { TerrainMapData } from './types';
import type {
  ImportedMapBundle,
  ImportedMapExtras,
  MapImportReport,
} from './w3xLoader';
import type { TextureMappingTable } from './textureRegistry';

// ── Tipos de mensajes ──────────────────────────────────────────────────────

interface ParseRequest {
  id: number;
  bytes: ArrayBuffer;
  fileName: string;
  textureTable: TextureMappingTable;
}

interface ParseSuccess {
  id: number;
  success: true;
  bundle: ImportedMapBundle;
}

interface ParseFailure {
  id: number;
  success: false;
  error: string;
}

// ── Helpers internos ───────────────────────────────────────────────────────

function detectContainerType(
  fileName: string,
  bytes: Uint8Array
): 'w3e' | 'w3m' | 'w3x' {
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

/**
 * Ejecuta el pipeline completo de importación dentro del worker.
 * Equivalente a loadMapFromFileBytes pero sin depender del DOM.
 */
function loadMapFromWorkerBytes(
  input: ArrayBuffer | Uint8Array,
  fileName: string,
  textureTable: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): ImportedMapBundle {
  const bytes =
    input instanceof Uint8Array ? input : new Uint8Array(input);
  const containerType = detectContainerType(fileName, bytes);

  if (containerType === 'w3e' && !isArchive(bytes)) {
    let map: TerrainMapData;
    try {
      map = parseW3E(bytes);
    } catch (err) {
      if (err instanceof W3EError) throw err;
      throw new Error(
        `No se pudo leer el archivo .w3e: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const dims = getMapDimensionsInTiles(map);
    const { unknownGroundTextures, unknownCliffTextures, textureWarnings } =
      buildTextureWarnings(map.groundTextures, map.cliffTextures, textureTable);

    const extras: ImportedMapExtras = {
      w3i: null,
      wpm: null,
      doo: null,
      unitsDoo: null,
      hm3wMapName: null,
      ignoredScripts: [],
    };

    const report: MapImportReport = {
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
    };

    return { map, extras, report };
  }

  const archive = new MpqArchive();
  try {
    archive.load(bytes, true);
  } catch (err) {
    if (err instanceof MpqError) {
      throw new Error(err.message);
    }
    throw new Error(
      `No se pudo abrir el contenedor MPQ (.w3x/.w3m): ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const w3eFile = archive.get('war3map.w3e');
  if (!w3eFile) {
    throw new Error(
      'El archivo MPQ no contiene "war3map.w3e" (terreno obligatorio) o su tabla hash está oculta/protegida.'
    );
  }

  let w3eBytes: Uint8Array | null;
  try {
    w3eBytes = w3eFile.bytes();
  } catch (err) {
    if (err instanceof MpqError) {
      throw new Error(`Error al extraer war3map.w3e: ${err.message}`);
    }
    throw new Error(
      `No se pudo descomprimir war3map.w3e: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!w3eBytes) {
    throw new Error(
      'No se pudo decodificar war3map.w3e: el archivo está protegido, dañado o usa compresión no soportada.'
    );
  }

  let map: TerrainMapData;
  try {
    map = parseW3E(w3eBytes);
  } catch (err) {
    if (err instanceof W3EError) throw err;
    throw new Error(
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
        warnings.push(
          'No se pudo descomprimir war3map.w3i; se omiten metadatos y límites de cámara.'
        );
      }
    } catch (err) {
      warnings.push(
        `Aviso en war3map.w3i: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else {
    warnings.push(
      'No se encontró war3map.w3i dentro del mapa; se usarán límites por defecto.'
    );
  }

  let wpm: W3PMPatternData | null = null;
  const wpmFile = archive.get('war3map.wpm');
  if (wpmFile) {
    try {
      const wpmBytes = wpmFile.bytes();
      if (wpmBytes) {
        wpm = parseWPM(wpmBytes);
      } else {
        warnings.push(
          'No se pudo descomprimir war3map.wpm; no se cargó la transitabilidad.'
        );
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
        warnings.push(
          'No se pudo descomprimir war3map.doo; no se cargaron árboles/objetos.'
        );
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
        warnings.push(
          'No se pudo descomprimir war3mapUnits.doo; no se cargaron unidades.'
        );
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

  const extras: ImportedMapExtras = {
    w3i,
    wpm,
    doo,
    unitsDoo,
    hm3wMapName: archive.hm3wMapName,
    ignoredScripts,
  };

  const report: MapImportReport = {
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
  };

  return { map, extras, report };
}

// ── Punto de entrada del worker ────────────────────────────────────────────

self.onmessage = (event: MessageEvent<ParseRequest>): void => {
  const { id, bytes, fileName, textureTable } = event.data;

  // Ejecutar de forma async para no bloquear el evento del worker ni permitir
  // que el hilo principal quede congelado durante el parseo.
  void (async () => {
    try {
      const bundle = loadMapFromWorkerBytes(bytes, fileName, textureTable);
      const response: ParseSuccess = { id, success: true, bundle };
      self.postMessage(response);
    } catch (err) {
      const response: ParseFailure = {
        id,
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(response);
    }
  })();
};
