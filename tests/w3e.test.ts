/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  calculateCenterOffset,
  calculateGroundZ,
  calculateWaterZ,
  computeTileTextureBlend,
  createDefaultVertex,
  createTerrainMap,
  getCliffSignature,
  getTileCorners,
  getVertexWorldXY,
  isCliffTile,
  resolveCornerEffectiveTexture,
} from '../src/terrain/grid';
import {
  CLIFF_TEXTURE_NONE,
  TerrainMapData,
  W3E_VERSION,
  W3E_VERSION_12,
  ZERO_HEIGHT,
} from '../src/terrain/types';
import { W3EError, parseW3E, writeW3E } from '../src/terrain/w3e';

describe('Fase 1 y Soporte v11/v12: Modelo de datos del terreno y formato war3map.w3e', () => {
  it('calcula z = 0 para groundHeight 8192 en nivel 2 y z = 128 en nivel 3', () => {
    expect(calculateGroundZ(8192, 2)).toBe(0);
    expect(calculateGroundZ(8192, 3)).toBe(128);
    expect(calculateGroundZ(8192 + 512, 2)).toBe(128);
  });

  it('calcula z = -89.6 para waterHeight 8192', () => {
    expect(calculateWaterZ(8192)).toBeCloseTo(-89.6, 5);
  });

  it('centra la rejilla WxH con desplazamiento (-W*128/2, -H*128/2) y primer vértice abajo-izquierda', () => {
    const map = createTerrainMap(32, 64);
    expect(map.widthInVertices).toBe(33);
    expect(map.heightInVertices).toBe(65);
    expect(map.vertices.length).toBe(33 * 65);
    expect(calculateCenterOffset(32, 64)).toEqual({ offsetX: -2048, offsetY: -4096 });
    expect(map.offsetX).toBe(-2048);
    expect(map.offsetY).toBe(-4096);

    expect(getVertexWorldXY(map, 0, 0)).toEqual({ x: -2048, y: -4096 });
    expect(getVertexWorldXY(map, 32, 64)).toEqual({ x: 2048, y: 4096 });
  });

  it('genera firma BAAA cuando TL = 13 y el resto = 12', () => {
    expect(getCliffSignature(13, 12, 12, 12)).toBe('BAAA');
    expect(getCliffSignature(12, 12, 12, 12)).toBe('AAAA');
    expect(getCliffSignature(2, 3, 4, 2)).toBe('ABCA');
  });

  it('calcula mezcla de texturas: TL, TR, BL = 0 y BR = 1 produce base 0 completa y textura 1 con variante 1', () => {
    const layers = computeTileTextureBlend(0, 0, 1, 0, 7);
    expect(layers).toEqual([
      { textureIndex: 0, variant: 7, isBase: true },
      { textureIndex: 1, variant: 1, isBase: false },
    ]);

    const multi = computeTileTextureBlend(3, 1, 2, 1, 0);
    expect(multi).toEqual([
      { textureIndex: 1, variant: 0, isBase: true },
      { textureIndex: 2, variant: 1, isBase: false },
      { textureIndex: 3, variant: 8, isBase: false },
    ]);
  });

  it('aplica prioridad de textura por vértice: acantilado > plaga > groundTexture', () => {
    const map = createTerrainMap(2, 2, {
      defaultGroundTexture: 0,
      defaultLayerHeight: 2,
    });
    const vCenter = map.vertices[1 * map.widthInVertices + 1];
    vCenter.layerHeight = 3;
    vCenter.cliffTexture = 0;
    vCenter.isBlight = true;

    const vTopRight = map.vertices[2 * map.widthInVertices + 2];
    vTopRight.isBlight = true;
    vTopRight.layerHeight = 2;

    expect(isCliffTile(getTileCorners(map, 0, 0))).toBe(true);
    expect(isCliffTile(getTileCorners(map, 1, 1))).toBe(true);

    const texCenter = resolveCornerEffectiveTexture(map, 1, 1, {
      blightTextureIndex: 5,
      cliffGroundTextureMap: { 0: 4 },
    });
    expect(texCenter).toBe(4);

    vCenter.layerHeight = 2;
    const texTopRight = resolveCornerEffectiveTexture(map, 2, 2, {
      blightTextureIndex: 5,
      cliffGroundTextureMap: { 0: 4 },
    });
    expect(texTopRight).toBe(5);
  });

  it('leer y volver a escribir un .w3e versión 11 (7 bytes/vértice) produce bytes idénticos', () => {
    const map: TerrainMapData = {
      version: W3E_VERSION,
      tileset: 'L',
      customTileset: 1,
      groundTextures: ['Ldrt', 'Lgrs', 'Lrok', 'Lgrd'],
      cliffTextures: ['CLdi', 'CLgr'],
      widthInVertices: 4,
      heightInVertices: 3,
      offsetX: -192,
      offsetY: -128,
      vertices: [],
    };

    for (let i = 0; i < map.widthInVertices * map.heightInVertices; i++) {
      map.vertices.push(
        createDefaultVertex({
          groundHeight: ZERO_HEIGHT + (i - 5) * 37,
          waterHeight: (ZERO_HEIGHT + i * 113) & 0x3fff,
          isMapEdge: i % 3 === 0,
          groundTexture: i % 16,
          isRamp: (i & 1) !== 0,
          isBlight: (i & 2) !== 0,
          isWater: (i & 4) !== 0,
          isBoundary: (i & 8) !== 0,
          groundVariation: (i * 7) % 32,
          cliffVariation: (i * 3) % 8,
          layerHeight: (i + 2) % 16,
          cliffTexture: i === 0 ? CLIFF_TEXTURE_NONE : i % 15,
        })
      );
    }

    const bytes1 = writeW3E(map);
    const parsed = parseW3E(bytes1);
    expect(parsed).toEqual(map);

    const bytes2 = writeW3E(parsed);
    expect(bytes2.byteLength).toBe(bytes1.byteLength);
    expect(Buffer.compare(Buffer.from(bytes1), Buffer.from(bytes2))).toBe(0);
  });

  it('lee y escribe versión 12 (8 bytes/vértice, 64 texturas de suelo y bits de flags uint16)', () => {
    const groundTextures = Array.from({ length: 64 }, (_, idx) =>
      `T${String(idx).padStart(3, '0')}`
    );
    const map: TerrainMapData = {
      version: W3E_VERSION_12,
      tileset: 'X',
      customTileset: 1,
      groundTextures,
      cliffTextures: ['CLdi', 'CLgr'],
      widthInVertices: 8,
      heightInVertices: 8,
      offsetX: -448,
      offsetY: -448,
      vertices: [],
    };

    for (let i = 0; i < 64; i++) {
      map.vertices.push(
        createDefaultVertex({
          groundHeight: ZERO_HEIGHT + (i - 32) * 19,
          waterHeight: (ZERO_HEIGHT + i * 71) & 0x3fff,
          isMapEdge: i % 5 === 0,
          groundTexture: i, // 0..63 completo
          isRamp: (i & 1) !== 0,
          isBlight: (i & 2) !== 0,
          isWater: (i & 4) !== 0,
          isBoundary: (i & 8) !== 0,
          groundVariation: (i * 5) % 32,
          cliffVariation: (i * 3) % 8,
          layerHeight: (i + 2) % 16,
          cliffTexture: i % 2 === 0 ? CLIFF_TEXTURE_NONE : i % 15,
        })
      );
    }

    const bytes = writeW3E(map);
    // 37 cabecera fija + 64 texturas * 4 + 2 acantilados * 4 + 64 vértices * 8 bytes = 813
    expect(bytes.byteLength).toBe(37 + 64 * 4 + 2 * 4 + 64 * 8);

    const parsed = parseW3E(bytes);
    expect(parsed).toEqual(map);
    expect(parsed.vertices[63].groundTexture).toBe(63);
  });

  it('comprueba coincidencia exacta de tamaño (ancho x alto x bytesPorVertice)', () => {
    const map = createTerrainMap(2, 2);
    const bytes = writeW3E(map);

    // Cambiar cabecera a v12 sin ampliar bytes por vértice (7 -> 8) debe fallar por tamaño
    const wrongSizeForV12 = new Uint8Array(bytes);
    new DataView(wrongSizeForV12.buffer).setInt32(4, W3E_VERSION_12, true);
    expect(() => parseW3E(wrongSizeForV12)).toThrowError(W3EError);
    expect(() => parseW3E(wrongSizeForV12)).toThrowError(/Tamaño de datos \.w3e incompatible/i);

    // Bytes extra al final también deben ser rechazados
    const extraBytes = new Uint8Array(bytes.byteLength + 4);
    extraBytes.set(bytes, 0);
    expect(() => parseW3E(extraBytes)).toThrowError(/Tamaño de datos \.w3e incompatible/i);
  });

  it('rechaza versiones no soportadas (distintas de 11 y 12) y cabeceras inválidas', () => {
    const map = createTerrainMap(2, 2);
    const bytes = writeW3E(map);
    new DataView(bytes.buffer).setInt32(4, 10, true);
    expect(() => parseW3E(bytes)).toThrowError(W3EError);
    expect(() => parseW3E(bytes)).toThrowError(/Versión \.w3e no soportada \(10\)/i);

    const badMagic = new Uint8Array(40);
    badMagic.set([66, 65, 68, 33], 0); // "BAD!"
    expect(() => parseW3E(badMagic)).toThrowError(/cabecera mágica "W3E!"/i);

    const tooSmall = new Uint8Array(10);
    expect(() => parseW3E(tooSmall)).toThrowError(/buffer demasiado pequeño/i);
  });
});
