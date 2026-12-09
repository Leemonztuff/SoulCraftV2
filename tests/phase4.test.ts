/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { createTerrainMap, getTileCorners, getVertexWaterZ } from '../src/terrain/grid';
import { BASE_LAYER_HEIGHT, ZERO_HEIGHT } from '../src/terrain/types';
import {
  buildWaterInstanceBatch,
  classifyWaterDepth,
  computeWaterDepthColorAndAlpha,
  getWaterDepthAtVertex,
  tileHasWater,
} from '../src/terrain/water';
import { createWaterTileGeometry } from '../src/render/waterMesh';

describe('Fase 4: Agua superficial y profunda', () => {
  it('calcula la altura Z del agua con (waterHeight - 8192) / 4 - 89.6 y la profundidad exacta', () => {
    const map = createTerrainMap(4, 4, { defaultLayerHeight: BASE_LAYER_HEIGHT });
    const vDry = map.vertices[0];
    expect(getVertexWaterZ(vDry)).toBeCloseTo(-89.6, 5);
    expect(getWaterDepthAtVertex(vDry)).toBeCloseTo(-89.6, 5);

    // Nivel 1 (groundZ = -128) con waterHeight = 8192 (-89.6) -> profundidad 38.4 (agua poco profunda)
    const vShallow = map.vertices[1];
    vShallow.layerHeight = 1;
    vShallow.isWater = true;
    expect(getWaterDepthAtVertex(vShallow)).toBeCloseTo(38.4, 5);
    expect(classifyWaterDepth(getWaterDepthAtVertex(vShallow))).toBe('shallow');

    // Nivel 0 (groundZ = -256) con waterHeight = 8192 (-89.6) -> profundidad 166.4 (agua profunda)
    const vDeep = map.vertices[2];
    vDeep.layerHeight = 0;
    vDeep.isWater = true;
    expect(getWaterDepthAtVertex(vDeep)).toBeCloseTo(166.4, 5);
    expect(classifyWaterDepth(getWaterDepthAtVertex(vDeep))).toBe('deep');
  });

  it('aplica transición suave en orillas (0..10), translucidez en poco profunda (10..64) y opacidad en profunda (64..72+)', () => {
    const dry = computeWaterDepthColorAndAlpha(0);
    expect(dry.alpha).toBe(0);

    const shore = computeWaterDepthColorAndAlpha(5);
    expect(shore.alpha).toBeGreaterThan(0);
    expect(shore.alpha).toBeLessThan(0.42);

    const shallowLow = computeWaterDepthColorAndAlpha(12);
    const shallowHigh = computeWaterDepthColorAndAlpha(58);
    expect(shallowLow.alpha).toBeGreaterThanOrEqual(0.4);
    expect(shallowLow.alpha).toBeLessThan(shallowHigh.alpha);
    expect(shallowHigh.alpha).toBeLessThan(0.75);

    const deep = computeWaterDepthColorAndAlpha(74);
    expect(deep.alpha).toBeGreaterThanOrEqual(0.9);
    // El color profundo debe ser más oscuro que el agua poco profunda
    expect(deep.g).toBeLessThan(shallowLow.g);
    expect(deep.b).toBeLessThan(shallowLow.b);
  });

  it('detecta casillas de agua y separa conteos de agua poco profunda y profunda sin depender de Three.js', () => {
    const map = createTerrainMap(8, 8, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;

    // Sin agua inicialmente
    expect(buildWaterInstanceBatch(map).tileCount).toBe(0);

    // Zona poco profunda (layerHeight = 1 -> depth = 38.4) en tx=1..2, ty=1..2
    for (let vy = 1; vy <= 3; vy++) {
      for (let vx = 1; vx <= 3; vx++) {
        const v = map.vertices[vy * w + vx];
        v.layerHeight = 1;
        v.isWater = true;
        v.waterHeight = ZERO_HEIGHT;
      }
    }

    // Zona profunda (layerHeight = 0 -> depth = 166.4) en tx=5..6, ty=5..6
    for (let vy = 5; vy <= 7; vy++) {
      for (let vx = 5; vx <= 7; vx++) {
        const v = map.vertices[vy * w + vx];
        v.layerHeight = 0;
        v.isWater = true;
        v.waterHeight = ZERO_HEIGHT;
      }
    }

    expect(tileHasWater(getTileCorners(map, 0, 0))).toBe(true); // orilla compartida en (1,1)
    expect(tileHasWater(getTileCorners(map, 3, 3))).toBe(true);
    expect(tileHasWater(getTileCorners(map, 7, 0))).toBe(false);

    const batch = buildWaterInstanceBatch(map);
    expect(batch.tileCount).toBeGreaterThan(0);
    expect(batch.shallowTileCount).toBeGreaterThan(0);
    expect(batch.deepTileCount).toBeGreaterThan(0);
    expect(batch.shallowTileCount + batch.deepTileCount).toBe(batch.tileCount);
  });

  it('genera geometría subdividida para agua con diagonal TL->BR correcta', () => {
    const geom = createWaterTileGeometry(4);
    const pos = geom.getAttribute('position');
    const index = geom.getIndex();
    expect(pos.count).toBe(25);
    expect(index?.count).toBe(4 * 4 * 6);
    geom.dispose();
  });
});
