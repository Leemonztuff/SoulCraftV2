/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { MpqArchive } from '../src/mpq';
import { buildGroundInstanceBatch } from '../src/terrain/blend';
import { createTerrainMap } from '../src/terrain/grid';
import {
  generateProceduralTile,
  generateTilesetAtlases,
} from '../src/terrain/proceduralTextures';
import {
  DEFAULT_TEXTURE_MAPPING_TABLE,
  parseTextureMappingJson,
  stringifyTextureMappingTable,
} from '../src/terrain/textureRegistry';
import { W3E_VERSION_12 } from '../src/terrain/types';
import { writeW3E } from '../src/terrain/w3e';
import {
  MapImportError,
  loadMapFromFileBytes,
  recomputeReportTextureWarnings,
} from '../src/terrain/w3xLoader';

function encodeAscii(str: string): number[] {
  return Array.from(str).map((c) => c.charCodeAt(0) & 0xff);
}

function buildW3I(opts: {
  name: string;
  version?: number;
  buildMajor?: number;
  buildMinor?: number;
  bounds?: [number, number, number, number];
}): Uint8Array {
  const version = opts.version ?? 31;
  const encoder = new TextEncoder();
  const nameBytes = encoder.encode(opts.name);
  const authorBytes = encoder.encode('Autor Prueba');
  const descBytes = encoder.encode('Mapa de prueba');
  const recBytes = encoder.encode('1v1');
  const [minX, minY, maxX, maxY] = opts.bounds ?? [-1024, -1024, 1024, 1024];

  const buf = new Uint8Array(256 + nameBytes.length + authorBytes.length + descBytes.length);
  const view = new DataView(buf.buffer);
  let off = 0;
  view.setInt32(off, version, true); off += 4;
  view.setInt32(off, 1, true); off += 4; // saves
  view.setInt32(off, 6059, true); off += 4; // editorVersion
  if (version > 27) {
    view.setUint32(off, opts.buildMajor ?? 1, true); off += 4;
    view.setUint32(off, opts.buildMinor ?? 32, true); off += 4;
    view.setUint32(off, 0, true); off += 4;
    view.setUint32(off, 12345, true); off += 4;
  }

  const writeCStr = (bytes: Uint8Array) => {
    buf.set(bytes, off);
    off += bytes.length;
    buf[off++] = 0;
  };
  writeCStr(nameBytes);
  writeCStr(authorBytes);
  writeCStr(descBytes);
  writeCStr(recBytes);

  const rawBounds = [minX, minY, maxX, maxY, minX, maxY, maxX, minY];
  for (const val of rawBounds) {
    view.setFloat32(off, val, true);
    off += 4;
  }

  for (let i = 0; i < 4; i++) {
    view.setInt32(off, 0, true);
    off += 4;
  }
  view.setInt32(off, 16, true); off += 4;
  view.setInt32(off, 16, true); off += 4;
  view.setUint32(off, 0, true); off += 4;
  buf[off++] = 'L'.charCodeAt(0);

  return buf.subarray(0, off);
}

function buildWPM(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(16 + width * height);
  const view = new DataView(buf.buffer);
  buf.set(encodeAscii('MP3W'), 0);
  view.setInt32(4, 0, true);
  view.setInt32(8, width, true);
  view.setInt32(12, height, true);
  for (let i = 0; i < width * height; i++) {
    buf[16 + i] = i % 5 === 0 ? 0x02 : 0x00;
  }
  return buf;
}

function buildDoo(includeSkin: boolean): Uint8Array {
  const buf = new Uint8Array(256);
  const view = new DataView(buf.buffer);
  let off = 0;
  buf.set(encodeAscii('W3do'), off); off += 4;
  view.setInt32(off, 8, true); off += 4;
  view.setUint32(off, 11, true); off += 4;
  view.setInt32(off, 2, true); off += 4; // 2 doodads (1 tree + 1 prop)

  const writeDoodad = (id: string, x: number, y: number, editorId: number) => {
    buf.set(encodeAscii(id), off); off += 4;
    view.setInt32(off, 0, true); off += 4;
    view.setFloat32(off, x, true); off += 4;
    view.setFloat32(off, y, true); off += 4;
    view.setFloat32(off, 16, true); off += 4;
    view.setFloat32(off, 0.5, true); off += 4;
    view.setFloat32(off, 1, true); off += 4;
    view.setFloat32(off, 1, true); off += 4;
    view.setFloat32(off, 1, true); off += 4;
    if (includeSkin) {
      buf.set(encodeAscii(id), off); off += 4;
    }
    buf[off++] = 2;
    buf[off++] = 100;
    view.setUint32(off, 0xffffffff, true); off += 4;
    view.setUint32(off, 0, true); off += 4;
    view.setInt32(off, editorId, true); off += 4;
  };

  writeDoodad('LTlt', -256, 128, 1);
  writeDoodad('LOsh', 256, -128, 2);

  view.setInt32(off, 0, true); off += 4; // u2
  view.setInt32(off, 0, true); off += 4; // terrainDoodads count
  return buf.subarray(0, off);
}

function buildUnitsDoo(includeSkin: boolean): Uint8Array {
  const buf = new Uint8Array(256);
  const view = new DataView(buf.buffer);
  let off = 0;
  buf.set(encodeAscii('W3do'), off); off += 4;
  view.setInt32(off, 8, true); off += 4;
  view.setUint32(off, 11, true); off += 4;
  view.setInt32(off, 2, true); off += 4;

  const writeUnit = (id: string, player: number, gold: number, creationNum: number) => {
    buf.set(encodeAscii(id), off); off += 4;
    view.setInt32(off, 0, true); off += 4;
    view.setFloat32(off, 0, true); off += 4;
    view.setFloat32(off, 0, true); off += 4;
    view.setFloat32(off, 0, true); off += 4;
    view.setFloat32(off, 0, true); off += 4;
    view.setFloat32(off, 1, true); off += 4;
    view.setFloat32(off, 1, true); off += 4;
    view.setFloat32(off, 1, true); off += 4;
    if (includeSkin) {
      buf.set(encodeAscii(id), off); off += 4;
    }
    buf[off++] = 0;
    view.setInt32(off, player, true); off += 4;
    view.setUint16(off, 0, true); off += 2;
    view.setInt32(off, -1, true); off += 4; // hp
    view.setInt32(off, -1, true); off += 4; // mana
    view.setInt32(off, -1, true); off += 4; // droppedItemTable (subversion > 10)
    view.setInt32(off, 0, true); off += 4; // droppedSetsCount
    view.setInt32(off, gold, true); off += 4;
    view.setFloat32(off, -1, true); off += 4; // targetAcq
    view.setInt32(off, 1, true); off += 4; // heroLevel
    off += 12; // str/agi/int
    view.setInt32(off, 0, true); off += 4; // invCount
    view.setInt32(off, 0, true); off += 4; // abilCount
    view.setInt32(off, 0, true); off += 4; // randomFlag = 0
    off += 4; // random0 extra
    view.setInt32(off, -1, true); off += 4; // customTeamColor
    view.setInt32(off, -1, true); off += 4; // waygate
    view.setInt32(off, creationNum, true); off += 4;
  };

  writeUnit('ngol', 12, 12500, 100);
  writeUnit('hpea', 0, 0, 101);
  return buf.subarray(0, off);
}

function wrapWithHm3w(mpqBytes: Uint8Array, hm3wName = 'Mapa HM3W'): Uint8Array {
  const out = new Uint8Array(512 + mpqBytes.byteLength);
  out.set(encodeAscii('HM3W'), 0);
  const nameBytes = new TextEncoder().encode(hm3wName);
  out.set(nameBytes, 8);
  out.set(mpqBytes, 512);
  return out;
}

describe('Importación de mapas .w3x / .w3m en el navegador', () => {
  it('abre un contenedor .w3x con cabecera HM3W de 512 bytes, carga v12 + capas e ignora scripts', () => {
    const map = createTerrainMap(8, 8, {
      groundTextures: ['Ldrt', 'Lgrs', 'Xunk'],
      cliffTextures: ['CLdi'],
    });
    map.version = W3E_VERSION_12;
    map.vertices[0].groundTexture = 2;

    const archive = new MpqArchive();
    archive.set('war3map.w3e', writeW3E(map));
    archive.set('war3map.w3i', buildW3I({ name: 'Valle de Pruebas', bounds: [-512, -512, 512, 512] }));
    archive.set('war3map.wpm', buildWPM(32, 32));
    archive.set('war3map.doo', buildDoo(true));
    archive.set('war3mapUnits.doo', buildUnitsDoo(true));
    archive.set('war3map.j', 'function main takes nothing returns nothing\nendfunction');
    archive.set('war3map.lua', 'print("ignored")');

    const mpqBytes = archive.save()!;
    expect(mpqBytes).not.toBeNull();
    const w3xBytes = wrapWithHm3w(mpqBytes, 'Nombre HM3W');

    const bundle = loadMapFromFileBytes(w3xBytes, 'valle_pruebas.w3x');

    expect(bundle.report.containerType).toBe('w3x');
    expect(bundle.report.mapName).toBe('Valle de Pruebas');
    expect(bundle.report.w3eVersion).toBe(12);
    expect(bundle.report.tilesWidth).toBe(8);
    expect(bundle.report.tilesHeight).toBe(8);
    expect(bundle.report.cameraBounds).toEqual({
      minX: -512,
      minY: -512,
      maxX: 512,
      maxY: 512,
    });
    expect(bundle.report.wpmSize).toEqual([32, 32]);
    expect(bundle.report.doodadCount).toBe(2);
    expect(bundle.report.treeCount).toBe(1);
    expect(bundle.report.unitCount).toBe(2);
    expect(bundle.report.ignoredScripts).toEqual(['war3map.j', 'war3map.lua']);
    expect(bundle.report.unknownGroundTextures).toEqual(['Xunk']);
    expect(bundle.report.warnings.some((w) => w.includes('Xunk'))).toBe(true);
  });

  it('abre un contenedor .w3m versión 11 sin skins y reporta versión y tamaños correctamente', () => {
    const map = createTerrainMap(6, 4, {
      groundTextures: ['Ldrt', 'Lgrs'],
      cliffTextures: ['CLdi'],
    });

    const archive = new MpqArchive();
    archive.set('war3map.w3e', writeW3E(map));
    archive.set('war3map.w3i', buildW3I({ name: 'Clásico RoC', version: 18 }));
    archive.set('war3map.doo', buildDoo(false));
    archive.set('war3mapUnits.doo', buildUnitsDoo(false));

    const w3mBytes = wrapWithHm3w(archive.save()!, 'RoC');
    const bundle = loadMapFromFileBytes(w3mBytes, 'clasico.w3m');

    expect(bundle.report.containerType).toBe('w3m');
    expect(bundle.report.w3eVersion).toBe(11);
    expect(bundle.report.tilesWidth).toBe(6);
    expect(bundle.report.tilesHeight).toBe(4);
    expect(bundle.report.doodadCount).toBe(2);
    expect(bundle.report.unitCount).toBe(2);
    expect(bundle.report.warnings).toEqual([]);
  });

  it('dibuja códigos desconocidos con color llamativo y permite editarlos en la tabla JSON CC0', () => {
    const tile = generateProceduralTile('Qzzz', 16, 101);
    // Verifica píxeles llamativos magenta (R alto, B alto) o amarillo (R alto, G alto)
    const r = tile.data[8 * 16 * 4 + 8 * 4];
    const g = tile.data[8 * 16 * 4 + 8 * 4 + 1];
    const b = tile.data[8 * 16 * 4 + 8 * 4 + 2];
    expect(r).toBeGreaterThan(200);
    expect(g > 200 || b > 180).toBe(true);

    const atlasOut = generateTilesetAtlases(['Ldrt', 'Qzzz'], { tileSize: 32 });
    expect(atlasOut.unknownCodes).toEqual(['Qzzz']);

    const json = stringifyTextureMappingTable({
      ...DEFAULT_TEXTURE_MAPPING_TABLE,
      Qzzz: {
        label: 'Musgo personalizado',
        license: 'CC0-1.0',
        source: 'cc0:custom',
        style: 'grass',
        palette: {
          base: [70, 130, 60],
          dark: [40, 90, 35],
          light: [105, 170, 90],
          accent: [55, 115, 50],
        },
      },
    });
    const editedTable = parseTextureMappingJson(json);
    const atlasAfterEdit = generateTilesetAtlases(['Ldrt', 'Qzzz'], {
      tileSize: 32,
      textureTable: editedTable,
    });
    expect(atlasAfterEdit.unknownCodes).toEqual([]);

    const fakeReport = {
      fileName: 'x.w3x',
      containerType: 'w3x' as const,
      mapName: 'X',
      w3eVersion: 12,
      tilesWidth: 4,
      tilesHeight: 4,
      tileset: 'L',
      groundTextures: ['Ldrt', 'Qzzz'],
      cliffTextures: ['CLdi'],
      unknownGroundTextures: ['Qzzz'],
      unknownCliffTextures: [],
      cameraBounds: null,
      wpmSize: null,
      doodadCount: 0,
      treeCount: 0,
      unitCount: 0,
      ignoredScripts: [],
      warnings: ['Código de textura de suelo desconocido "Qzzz"'],
    };
    const updated = recomputeReportTextureWarnings(fakeReport, editedTable);
    expect(updated.unknownGroundTextures).toEqual([]);
    expect(updated.warnings).toEqual([]);
  });

  it('admite hasta 64 texturas de suelo en el batch de renderizado interno', () => {
    const groundTextures = Array.from({ length: 64 }, (_, i) => `T${String(i).padStart(3, '0')}`);
    const map = createTerrainMap(4, 4, { groundTextures });
    map.version = W3E_VERSION_12;
    map.vertices[0].groundTexture = 63;

    const batch = buildGroundInstanceBatch(map);
    // La casilla (0,0) contiene los vértices (0,0)=63 y el resto 0 -> la segunda capa es 63
    expect(batch.texLayers[0]).toBe(0);
    expect(batch.texLayers[1]).toBe(63);
  });

  it('explica claramente errores de mapa protegido, dañado, sin war3map.w3e o compresión no soportada', () => {
    // 1. Archivo sin cabecera MPQ / dañado
    expect(() => loadMapFromFileBytes(new Uint8Array(600), 'roto.w3x')).toThrowError(
      MapImportError
    );

    // 2. MPQ sin war3map.w3e (protegido / tabla hash oculta)
    const emptyArchive = new MpqArchive();
    emptyArchive.set('war3map.w3i', buildW3I({ name: 'Sin terreno' }));
    expect(() => loadMapFromFileBytes(emptyArchive.save()!, 'protegido.w3x')).toThrowError(
      /war3map\.w3e/i
    );

    // 3. MPQ con compresión no soportada (BZIP2 0x10 en el sector comprimido)
    const fakeArchive = new MpqArchive();
    const repeating = new Uint8Array(512);
    for (let i = 0; i < repeating.length; i++) repeating[i] = i & 0x03;
    fakeArchive.set('war3map.w3e', repeating);
    const bytes = fakeArchive.save()!;
    const loadedCheck = new MpqArchive();
    loadedCheck.load(bytes, true);
    const w3eBlock = loadedCheck.get('war3map.w3e')!.block;
    // El primer sector comprimido empieza en headerOffset (0) + block.offset + 8 (tabla de 2 offsets uint32)
    const bzipArchiveBytes = new Uint8Array(bytes);
    bzipArchiveBytes[w3eBlock.offset + 8] = 0x10; // BZIP2
    expect(() => loadMapFromFileBytes(bzipArchiveBytes, 'bzip2.w3x')).toThrowError(
      /bzip2.*no soportada/i
    );

    // 4. Tabla hash inválida / protegida en cabecera MPQ
    const corruptHeaderBytes = new Uint8Array(bytes);
    new DataView(corruptHeaderBytes.buffer).setUint32(24, 999, true); // hashSize no es potencia de 2
    expect(() => loadMapFromFileBytes(corruptHeaderBytes, 'corrupto.w3x')).toThrowError(
      /protegido o dañado/i
    );
  });
});
