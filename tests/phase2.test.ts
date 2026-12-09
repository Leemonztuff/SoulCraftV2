/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { createTileQuadGeometry, TILE_QUAD_INDICES } from '../src/render/terrainMesh';
import { buildGroundInstanceBatch } from '../src/terrain/blend';
import { createTerrainMap } from '../src/terrain/grid';
import { generateProceduralTile } from '../src/terrain/proceduralTextures';
import { evaluateBlendMaskAt, generateAtlasFromTile, generateBlendMask } from '../tools/atlasGenerator';

describe('Fase 2: Mezcla de texturas, generador de atlas sin costuras e instanciado', () => {
  it('genera un atlas 4x4 y un atlas extendido 8x4 con dimensiones exactas', () => {
    const base = generateProceduralTile('Lgrs', 64);
    const atlas4x4 = generateAtlasFromTile(base, { tileSize: 64, extended8x4: false });
    expect(atlas4x4.width).toBe(256);
    expect(atlas4x4.height).toBe(256);
    expect(atlas4x4.data.length).toBe(256 * 256 * 4);

    const atlas8x4 = generateAtlasFromTile(base, { tileSize: 64, extended8x4: true });
    expect(atlas8x4.width).toBe(512);
    expect(atlas8x4.height).toBe(256);
    expect(atlas8x4.data.length).toBe(512 * 256 * 4);
  });

  it('mantiene continuidad exacta entre casillas vecinas dependiendo solo de los dos vértices compartidos', () => {
    // Casilla A: TR = 1 (bit 4), BR = 0, TL = 0, BL = 0 => variante 4
    // Casilla B (a la derecha de A): TL = 1 (bit 8), BL = 0, TR = 0, BR = 0 => variante 8
    // La arista compartida es u=1 en A y u=0 en B, para todo v in [0, 1].
    for (let i = 0; i <= 32; i++) {
      const v = i / 32;
      const alphaRightOfA = evaluateBlendMaskAt(4, 1.0, v, 42);
      const alphaLeftOfB = evaluateBlendMaskAt(8, 0.0, v, 42);
      expect(alphaRightOfA).toBeCloseTo(alphaLeftOfB, 6);
    }

    // Casilla C (arriba): BL = 1 (bit 2), BR = 0, TL = 1 (bit 8), TR = 1 (bit 4) => variante 14
    // Casilla D (abajo): TL = 1 (bit 8), TR = 0, BL = 0, BR = 0 => variante 8
    // La arista compartida es v=0 en C (BL=1, BR=0) y v=1 en D (TL=1, TR=0).
    for (let i = 0; i <= 32; i++) {
      const u = i / 32;
      const alphaBottomOfC = evaluateBlendMaskAt(14, u, 0.0, 42);
      const alphaTopOfD = evaluateBlendMaskAt(8, u, 1.0, 42);
      expect(alphaBottomOfC).toBeCloseTo(alphaTopOfD, 6);
    }
  });

  it('ranura 0 (base) y ranura 15 (todas las esquinas) son completamente opacas', () => {
    const mask0 = generateBlendMask(0, 32);
    const mask15 = generateBlendMask(15, 32);
    for (let i = 0; i < mask0.length; i++) {
      expect(mask0[i]).toBe(1);
      expect(mask15[i]).toBe(1);
    }
  });

  it('omite casillas de acantilado del suelo plano y ordena capas de mezcla', () => {
    const map = createTerrainMap(4, 4, { defaultGroundTexture: 0 });
    // Esquina (1,1) pertenece a 4 casillas: (0,0), (1,0), (0,1), (1,1).
    // Si elevamos layerHeight a 3 en (1,1), esas 4 casillas son acantilado y se omiten (16 - 4 = 12).
    map.vertices[1 * map.widthInVertices + 1].layerHeight = 3;

    // En la casilla plana (2, 2): TL(2,3)=0, TR(3,3)=0, BL(2,2)=0, BR(3,2)=1
    map.vertices[2 * map.widthInVertices + 3].groundTexture = 1;

    const batch = buildGroundInstanceBatch(map);
    expect(batch.tileCount).toBe(12);

    // Localiza la casilla (2, 2) en el batch instanciado
    let idx22 = -1;
    for (let i = 0; i < batch.tileCount; i++) {
      if (batch.tileCoords[i * 2] === 2 && batch.tileCoords[i * 2 + 1] === 2) {
        idx22 = i;
        break;
      }
    }
    expect(idx22).toBeGreaterThanOrEqual(0);
    expect(batch.texLayers[idx22 * 4]).toBe(0);
    expect(batch.texLayers[idx22 * 4 + 1]).toBe(1);
    expect(batch.texVariants[idx22 * 4 + 1]).toBe(1); // BR*1 = 1
    expect(batch.texLayers[idx22 * 4 + 2]).toBe(-1);
  });

  it('usa diagonal de arriba-izquierda a abajo-derecha en la geometría de casilla', () => {
    const geom = createTileQuadGeometry();
    const index = geom.getIndex();
    expect(index).not.toBeNull();
    expect(Array.from(index!.array)).toEqual(Array.from(TILE_QUAD_INDICES));
    // Índices 0=BL, 1=BR, 2=TL, 3=TR => Triángulo 1: TL(2), BL(0), BR(1); Triángulo 2: TL(2), BR(1), TR(3)
    expect(Array.from(TILE_QUAD_INDICES)).toEqual([2, 0, 1, 2, 1, 3]);
    geom.dispose();
  });

  it('construye un batch instanciado de 128x128 (16384 casillas) eficientemente', () => {
    const map = createTerrainMap(128, 128);
    const t0 = performance.now();
    const batch = buildGroundInstanceBatch(map);
    const elapsed = performance.now() - t0;
    expect(batch.tileCount).toBe(16384);
    expect(elapsed).toBeLessThan(250);
  });
});
