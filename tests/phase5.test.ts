/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  applyEditorBrush,
  cloneVertices,
  createStrokeContext,
  getVerticesInBrush,
} from '../src/editor/brush';
import { TerrainHistoryManager } from '../src/editor/history';
import { raycastTerrainMap } from '../src/editor/raycast';
import { EditorBrushSettings } from '../src/editor/types';
import { analyzeCliffsAndRamps } from '../src/terrain/cliffs';
import { createTerrainMap, getVertexGroundZ } from '../src/terrain/grid';
import {
  BASE_LAYER_HEIGHT,
  MAX_CLIFF_LEVEL_DELTA,
  TILE_SIZE,
  ZERO_HEIGHT,
} from '../src/terrain/types';
import { parseW3E, writeW3E } from '../src/terrain/w3e';
import { buildWaterInstanceBatch } from '../src/terrain/water';

function makeSettings(overrides: Partial<EditorBrushSettings> = {}): EditorBrushSettings {
  return {
    category: 'texture',
    size: 1,
    shape: 'circle',
    strength: 5,
    textureIndex: 0,
    cliffTextureIndex: 0,
    cliffMode: 'increase_1',
    heightMode: 'raise',
    flagMode: 'blight_add',
    ...overrides,
  };
}

describe('Fase 5: Editor de terreno (pinceles, raycasting e historial)', () => {
  it('calcula vértices afectados por tamaño y forma respetando los bordes del mapa', () => {
    const map = createTerrainMap(8, 8);

    expect(getVerticesInBrush(map, 4, 4, 1, 'circle')).toHaveLength(1);
    expect(getVerticesInBrush(map, 4, 4, 2, 'square')).toHaveLength(4);

    const sq3 = getVerticesInBrush(map, 4, 4, 3, 'square');
    expect(sq3).toHaveLength(9);

    const circ3 = getVerticesInBrush(map, 4, 4, 3, 'circle');
    // Radio 1.25 excluye las 4 esquinas diagonales (sqrt(2) = 1.414 > 1.25) -> cruz de 5 vértices
    expect(circ3).toHaveLength(5);

    // En la esquina (0, 0), ningún índice se sale del mapa
    const corner = getVerticesInBrush(map, 0, 0, 5, 'square');
    expect(corner.every((v) => v.vx >= 0 && v.vy >= 0 && v.vx < 9 && v.vy < 9)).toBe(true);
    expect(corner).toHaveLength(9);
  });

  it('pinta texturas de suelo y banderas (plaga / borde) sin alterar layerHeight', () => {
    const map = createTerrainMap(8, 8, {
      groundTextures: ['Lgrs', 'Ldrt', 'Lrok'],
      defaultGroundTexture: 0,
    });
    const ctx = createStrokeContext(map, 4, 4);

    applyEditorBrush(
      map,
      4,
      4,
      makeSettings({ category: 'texture', size: 3, shape: 'square', textureIndex: 2 }),
      ctx
    );

    const w = map.widthInVertices;
    expect(map.vertices[4 * w + 4].groundTexture).toBe(2);
    expect(map.vertices[3 * w + 3].groundTexture).toBe(2);
    expect(map.vertices[4 * w + 4].layerHeight).toBe(BASE_LAYER_HEIGHT);

    // Aplicar y quitar plaga y borde
    applyEditorBrush(
      map,
      4,
      4,
      makeSettings({ category: 'flags', size: 1, flagMode: 'blight_add' }),
      ctx
    );
    expect(map.vertices[4 * w + 4].isBlight).toBe(true);

    applyEditorBrush(
      map,
      4,
      4,
      makeSettings({ category: 'flags', size: 1, flagMode: 'blight_remove' }),
      ctx
    );
    expect(map.vertices[4 * w + 4].isBlight).toBe(false);

    applyEditorBrush(
      map,
      4,
      4,
      makeSettings({ category: 'flags', size: 1, flagMode: 'boundary_add' }),
      ctx
    );
    expect(map.vertices[4 * w + 4].isBoundary).toBe(true);
  });

  it('aplica acantilados +1/+2/-1/-2 relativos al trazo y respeta el límite delta <= 2', () => {
    const map = createTerrainMap(10, 10, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;

    // Primer trazo +2
    const ctx1 = createStrokeContext(map, 5, 5);
    const sUp2 = makeSettings({
      category: 'cliff',
      size: 3,
      shape: 'square',
      cliffMode: 'increase_2',
      cliffTextureIndex: 1,
    });
    applyEditorBrush(map, 5, 5, sUp2, ctx1);
    // Repetir sobre el mismo lugar dentro del mismo trazo no debe apilar a +4
    applyEditorBrush(map, 5, 5, sUp2, ctx1);
    expect(map.vertices[5 * w + 5].layerHeight).toBe(4);
    expect(map.vertices[5 * w + 5].cliffTexture).toBe(1);

    // Segundo trazo +2 en el centro: los vecinos deben quedar limitados a delta <= 2
    const ctx2 = createStrokeContext(map, 5, 5);
    applyEditorBrush(
      map,
      5,
      5,
      makeSettings({ category: 'cliff', size: 1, cliffMode: 'increase_2' }),
      ctx2
    );
    expect(map.vertices[5 * w + 5].layerHeight).toBe(6);

    for (let vy = 0; vy < map.heightInVertices; vy++) {
      for (let vx = 0; vx < w; vx++) {
        const c = map.vertices[vy * w + vx].layerHeight;
        if (vx + 1 < w) {
          expect(Math.abs(c - map.vertices[vy * w + (vx + 1)].layerHeight)).toBeLessThanOrEqual(
            MAX_CLIFF_LEVEL_DELTA
          );
        }
        if (vy + 1 < map.heightInVertices) {
          expect(Math.abs(c - map.vertices[(vy + 1) * w + vx].layerHeight)).toBeLessThanOrEqual(
            MAX_CLIFF_LEVEL_DELTA
          );
        }
      }
    }

    const layout = analyzeCliffsAndRamps(map);
    expect(layout.cliffs.length).toBeGreaterThan(0);
  });

  it('crea agua poco profunda, agua profunda y estanques suaves coherentes con el motor de agua', () => {
    const map = createTerrainMap(12, 12, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;

    const ctxShallow = createStrokeContext(map, 3, 3);
    applyEditorBrush(
      map,
      3,
      3,
      makeSettings({ category: 'cliff', size: 3, shape: 'square', cliffMode: 'shallow_water' }),
      ctxShallow
    );
    expect(map.vertices[3 * w + 3].isWater).toBe(true);
    expect(map.vertices[3 * w + 3].layerHeight).toBe(1);

    const ctxDeep = createStrokeContext(map, 8, 8);
    applyEditorBrush(
      map,
      8,
      8,
      makeSettings({ category: 'cliff', size: 3, shape: 'square', cliffMode: 'deep_water' }),
      ctxDeep
    );
    expect(map.vertices[8 * w + 8].isWater).toBe(true);
    expect(map.vertices[8 * w + 8].layerHeight).toBe(0);

    const waterBatch = buildWaterInstanceBatch(map);
    expect(waterBatch.shallowTileCount).toBeGreaterThan(0);
    expect(waterBatch.deepTileCount).toBeGreaterThan(0);

    // Estanque suave no cambia layerHeight pero deprime groundHeight por debajo del nivel de agua
    const mapPond = createTerrainMap(8, 8, { defaultLayerHeight: 2 });
    const ctxPond = createStrokeContext(mapPond, 4, 4);
    applyEditorBrush(
      mapPond,
      4,
      4,
      makeSettings({ category: 'cliff', size: 3, shape: 'circle', cliffMode: 'water_pond' }),
      ctxPond
    );
    const vPond = mapPond.vertices[4 * mapPond.widthInVertices + 4];
    expect(vPond.layerHeight).toBe(2);
    expect(vPond.isWater).toBe(true);
    expect(vPond.groundHeight).toBeLessThan(ZERO_HEIGHT);
  });

  it('coloca rampas válidas sobre desniveles de 1 nivel y las detecta analyzeCliffsAndRamps', () => {
    const map = createTerrainMap(10, 10, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;

    // Meseta de nivel 3 en vy >= 5
    for (let vy = 5; vy < map.heightInVertices; vy++) {
      for (let vx = 0; vx < w; vx++) {
        map.vertices[vy * w + vx].layerHeight = 3;
      }
    }

    // Marcar un bloque de rampa 3x3 centrado en (5, 5)
    const ctx = createStrokeContext(map, 5, 5);
    applyEditorBrush(
      map,
      5,
      5,
      makeSettings({ category: 'cliff', size: 3, shape: 'square', cliffMode: 'ramp_add' }),
      ctx
    );

    const layout = analyzeCliffsAndRamps(map);
    expect(layout.ramps.length).toBeGreaterThan(0);

    // Quitar rampa
    applyEditorBrush(
      map,
      5,
      5,
      makeSettings({ category: 'cliff', size: 3, shape: 'square', cliffMode: 'ramp_remove' }),
      ctx
    );
    expect(analyzeCliffsAndRamps(map).ramps).toHaveLength(0);
  });

  it('deforma alturas (elevar, bajar, meseta, suavizar, ruido)', () => {
    const map = createTerrainMap(8, 8, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;

    const ctxRaise = createStrokeContext(map, 4, 4);
    applyEditorBrush(
      map,
      4,
      4,
      makeSettings({ category: 'height', size: 3, strength: 6, heightMode: 'raise' }),
      ctxRaise
    );
    const raisedZ = map.vertices[4 * w + 4].groundHeight;
    expect(raisedZ).toBeGreaterThan(ZERO_HEIGHT);

    const ctxLower = createStrokeContext(map, 2, 2);
    applyEditorBrush(
      map,
      2,
      2,
      makeSettings({ category: 'height', size: 1, strength: 6, heightMode: 'lower' }),
      ctxLower
    );
    expect(map.vertices[2 * w + 2].groundHeight).toBeLessThan(ZERO_HEIGHT);

    // Meseta iguala al punto ancla
    const ctxPlateau = createStrokeContext(map, 2, 2);
    for (let i = 0; i < 6; i++) {
      applyEditorBrush(
        map,
        4,
        4,
        makeSettings({ category: 'height', size: 1, heightMode: 'plateau' }),
        ctxPlateau
      );
    }
    expect(
      Math.abs(map.vertices[4 * w + 4].groundHeight - map.vertices[2 * w + 2].groundHeight)
    ).toBeLessThan(30);

    // Suavizar reduce picos bruscos
    map.vertices[4 * w + 4].groundHeight = ZERO_HEIGHT + 1200;
    const ctxSmooth = createStrokeContext(map, 4, 4);
    applyEditorBrush(
      map,
      4,
      4,
      makeSettings({ category: 'height', size: 3, heightMode: 'smooth' }),
      ctxSmooth
    );
    expect(map.vertices[4 * w + 4].groundHeight).toBeLessThan(ZERO_HEIGHT + 1200);
  });

  it('gestiona Deshacer / Rehacer con deltas dispersos y exporta .w3e fielmente', () => {
    const map = createTerrainMap(8, 8, {
      groundTextures: ['Lgrs', 'Ldrt'],
      cliffTextures: ['CLdi', 'CLgr'],
    });
    const history = new TerrainHistoryManager();
    const w = map.widthInVertices;

    // Sin cambios -> recordStroke devuelve false
    const noopBefore = cloneVertices(map.vertices);
    expect(history.recordStroke('noop', noopBefore, map)).toBe(false);

    // Trazo 1: acantilado +1 en (3, 3)
    const before1 = cloneVertices(map.vertices);
    const ctx1 = createStrokeContext(map, 3, 3);
    applyEditorBrush(
      map,
      3,
      3,
      makeSettings({ category: 'cliff', size: 1, cliffMode: 'increase_1' }),
      ctx1
    );
    expect(history.recordStroke('cliff', before1, map)).toBe(true);
    expect(map.vertices[3 * w + 3].layerHeight).toBe(3);

    // Trazo 2: textura en (5, 5)
    const before2 = cloneVertices(map.vertices);
    const ctx2 = createStrokeContext(map, 5, 5);
    applyEditorBrush(
      map,
      5,
      5,
      makeSettings({ category: 'texture', size: 1, textureIndex: 1 }),
      ctx2
    );
    expect(history.recordStroke('texture', before2, map)).toBe(true);
    expect(map.vertices[5 * w + 5].groundTexture).toBe(1);

    // Undo 1 -> revierte textura pero conserva acantilado
    expect(history.undo(map)).toBe(true);
    expect(map.vertices[5 * w + 5].groundTexture).toBe(0);
    expect(map.vertices[3 * w + 3].layerHeight).toBe(3);

    // Undo 2 -> revierte acantilado
    expect(history.undo(map)).toBe(true);
    expect(map.vertices[3 * w + 3].layerHeight).toBe(2);
    expect(history.canUndo).toBe(false);
    expect(history.redoCount).toBe(2);

    // Redo 1 -> vuelve a aplicar acantilado y verifica ida y vuelta .w3e
    expect(history.redo(map)).toBe(true);
    expect(map.vertices[3 * w + 3].layerHeight).toBe(3);

    const bytes = writeW3E(map);
    const parsed = parseW3E(bytes);
    expect(parsed.vertices[3 * w + 3].layerHeight).toBe(3);

    // Nuevo trazo limpia la pila de rehacer
    const before3 = cloneVertices(map.vertices);
    const ctx3 = createStrokeContext(map, 1, 1);
    applyEditorBrush(
      map,
      1,
      1,
      makeSettings({ category: 'flags', size: 1, flagMode: 'blight_add' }),
      ctx3
    );
    history.recordStroke('blight', before3, map);
    expect(history.canRedo).toBe(false);
  });

  it('calcula intersecciones ray-terreno exactas sobre suelo plano, colinas y acantilados', () => {
    const map = createTerrainMap(8, 8, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;

    // Rayo vertical sobre el vértice (4, 4)
    const vx = 4;
    const vy = 4;
    const expectedX = map.offsetX + vx * TILE_SIZE;
    const expectedY = map.offsetY + vy * TILE_SIZE;

    const hitFlat = raycastTerrainMap(map, [expectedX, expectedY, 1000], [0, 0, -1]);
    expect(hitFlat).not.toBeNull();
    expect(hitFlat?.vx).toBe(vx);
    expect(hitFlat?.vy).toBe(vy);
    expect(hitFlat?.worldZ).toBeCloseTo(0, 3);

    // Elevar (4, 4) en 2 niveles (+256 en Z) y verificar el impacto
    map.vertices[vy * w + vx].layerHeight = 4;
    const expectedZ = getVertexGroundZ(map.vertices[vy * w + vx]);
    expect(expectedZ).toBeCloseTo(256, 3);

    const hitCliff = raycastTerrainMap(map, [expectedX, expectedY, 1000], [0, 0, -1]);
    expect(hitCliff).not.toBeNull();
    expect(hitCliff?.vx).toBe(vx);
    expect(hitCliff?.vy).toBe(vy);
    expect(hitCliff?.worldZ).toBeCloseTo(256, 2);

    // Rayo que apunta hacia arriba no impacta el mapa
    expect(raycastTerrainMap(map, [expectedX, expectedY, 1000], [0, 0, 1])).toBeNull();
  });
});
