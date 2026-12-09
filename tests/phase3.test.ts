/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { buildGroundInstanceBatch } from '../src/terrain/blend';
import {
  ALL_CLIFF_SIGNATURES,
  analyzeCliffsAndRamps,
  getGroundHeightDeviation,
  interpolateCornerDeviation,
  isValidCliffSignature,
  parseCliffSignature,
  resolveCliffVariation,
} from '../src/terrain/cliffs';
import { createTerrainMap, getCliffSignature } from '../src/terrain/grid';
import { ZERO_HEIGHT } from '../src/terrain/types';
import { evaluateCliffEdgeZ, evaluateCliffSurfaceZ } from '../src/render/cliffGeometry';

describe('Fase 3: Acantilados y rampas', () => {
  it('genera exactamente 64 firmas de acantilado válidas sin AAAA ni combinaciones mayores a 2 niveles', () => {
    expect(ALL_CLIFF_SIGNATURES).toHaveLength(64);
    expect(ALL_CLIFF_SIGNATURES).not.toContain('AAAA');
    expect(isValidCliffSignature('BAAA')).toBe(true);
    expect(isValidCliffSignature('CCAA')).toBe(true);
    expect(isValidCliffSignature('BBBB')).toBe(false);
    expect(isValidCliffSignature('DAAA')).toBe(false);
  });

  it('calcula la firma BAAA cuando TL=13 y el resto es 12', () => {
    expect(getCliffSignature(13, 12, 12, 12)).toBe('BAAA');
    expect(parseCliffSignature('BAAA')).toEqual([1, 0, 0, 0]);
  });

  it('ajusta cliffVariation al máximo disponible cuando no existe la variación solicitada', () => {
    expect(resolveCliffVariation(0, 4)).toBe(0);
    expect(resolveCliffVariation(3, 4)).toBe(3);
    expect(resolveCliffVariation(7, 4)).toBe(3);
    expect(resolveCliffVariation(-1, 4)).toBe(0);
  });

  it('interpola bilinealmente groundHeight para deformar acantilados sin grietas', () => {
    const devTL = getGroundHeightDeviation(ZERO_HEIGHT + 400); // +100
    const devTR = getGroundHeightDeviation(ZERO_HEIGHT + 200); // +50
    const devBR = getGroundHeightDeviation(ZERO_HEIGHT - 200); // -50
    const devBL = getGroundHeightDeviation(ZERO_HEIGHT); // 0

    expect(interpolateCornerDeviation(devTL, devTR, devBR, devBL, 0, 0)).toBeCloseTo(0, 6);
    expect(interpolateCornerDeviation(devTL, devTR, devBR, devBL, 1, 0)).toBeCloseTo(-50, 6);
    expect(interpolateCornerDeviation(devTL, devTR, devBR, devBL, 0, 1)).toBeCloseTo(100, 6);
    expect(interpolateCornerDeviation(devTL, devTR, devBR, devBL, 1, 1)).toBeCloseTo(50, 6);
    expect(interpolateCornerDeviation(devTL, devTR, devBR, devBL, 0.5, 0.5)).toBeCloseTo(25, 6);
  });

  it('garantiza continuidad exacta (cero grietas) en bordes compartidos entre acantilados y con el suelo plano', () => {
    const samples = [0, 0.125, 0.25, 0.5, 0.75, 0.875, 1];
    for (const t of samples) {
      // Simetría al invertir un borde: f(c0, c1, t) === f(c1, c0, 1 - t)
      expect(evaluateCliffEdgeZ(0, 1, t)).toBeCloseTo(evaluateCliffEdgeZ(1, 0, 1 - t), 6);
      expect(evaluateCliffEdgeZ(0, 2, t)).toBeCloseTo(evaluateCliffEdgeZ(2, 0, 1 - t), 6);
      expect(evaluateCliffEdgeZ(1, 2, t)).toBeCloseTo(evaluateCliffEdgeZ(2, 1, 1 - t), 6);

      // Borde plano coincide exactamente con el nivel constante de la casilla plana vecina
      expect(evaluateCliffEdgeZ(0, 0, t)).toBe(0);
      expect(evaluateCliffEdgeZ(1, 1, t)).toBe(128);
      expect(evaluateCliffEdgeZ(2, 2, t)).toBe(256);

      // Borde derecho de BAAA (TR=0, BR=0) coincide con suelo plano y con borde izquierdo de ABAA (TL=0, BL=0)
      const rightBAAA = evaluateCliffSurfaceZ(1, 0, 0, 0, 1, t, 2);
      const leftABAA = evaluateCliffSurfaceZ(0, 1, 0, 0, 0, t, 3);
      expect(rightBAAA).toBeCloseTo(0, 6);
      expect(leftABAA).toBeCloseTo(0, 6);

      // Borde compartido elevado entre BBAA (TR=1, BR=0) y BAAA (TL=1, BL=0)
      const rightBBAA = evaluateCliffSurfaceZ(1, 1, 0, 0, 1, t, 1);
      const leftBAAA = evaluateCliffSurfaceZ(1, 0, 0, 0, 0, t, 3);
      expect(rightBBAA).toBeCloseTo(leftBAAA, 6);

      // Borde compartido de salto doble entre CCAA (TR=2, BR=0) y CAAA (TL=2, BL=0)
      const rightCCAA = evaluateCliffSurfaceZ(2, 2, 0, 0, 1, t, 0);
      const leftCAAA = evaluateCliffSurfaceZ(2, 0, 0, 0, 0, t, 2);
      expect(rightCCAA).toBeCloseTo(leftCAAA, 6);
    }
  });

  it('detecta rampas 1x2 verticales y 2x1 horizontales con sus flancos y las excluye del suelo plano', () => {
    const map = createTerrainMap(12, 12, { defaultLayerHeight: 2 });
    const w = map.widthInVertices;
    const setV = (vx: number, vy: number, layer: number, ramp: boolean) => {
      const v = map.vertices[vy * w + vx];
      v.layerHeight = layer;
      v.isRamp = ramp;
      v.cliffTexture = 0;
    };

    // Meseta norte en layer=3 desde vy >= 6
    for (let vy = 6; vy < map.heightInVertices; vy++) {
      for (let vx = 0; vx < map.widthInVertices; vx++) {
        setV(vx, vy, 3, false);
      }
    }

    // Rampa vertical 1x2 centrada en vx = 5..6, conectando vy=4 (2) -> vy=5 (2) -> vy=6 (3)
    for (let vy = 4; vy <= 6; vy++) {
      for (let vx = 5; vx <= 6; vx++) {
        setV(vx, vy, vy === 6 ? 3 : 2, true);
      }
    }

    const layout = analyzeCliffsAndRamps(map);
    const slopes = layout.ramps.filter((r) => r.kind === 'slope');
    const flanks = layout.ramps.filter((r) => r.kind === 'flank');

    expect(slopes).toHaveLength(1);
    expect(slopes[0].orientation).toBe('vertical');
    expect(slopes[0].highSide).toBe('north');
    expect(slopes[0].tx).toBe(5);
    expect(slopes[0].ty).toBe(4);

    // Dos flancos adyacentes (tx=4 y tx=6)
    expect(flanks).toHaveLength(2);
    expect(flanks.map((f) => f.tx).sort()).toEqual([4, 6]);

    // La malla de suelo plano debe excluir tanto acantilados como todas las casillas de rampa
    const batch = buildGroundInstanceBatch(map, { excludedTiles: layout.excludedGroundTiles });
    expect(layout.excludedGroundTiles.has('5,4')).toBe(true);
    expect(layout.excludedGroundTiles.has('5,5')).toBe(true);
    expect(layout.excludedGroundTiles.has('4,4')).toBe(true);
    expect(layout.excludedGroundTiles.has('4,5')).toBe(true);
    expect(batch.tileCount).toBe(12 * 12 - layout.excludedGroundTiles.size);

    // Prueba de rampa horizontal 2x1 sobre un mapa separado
    const hMap = createTerrainMap(10, 10, { defaultLayerHeight: 2 });
    const hw = hMap.widthInVertices;
    for (let vy = 0; vy < hMap.heightInVertices; vy++) {
      for (let vx = 5; vx < hMap.widthInVertices; vx++) {
        hMap.vertices[vy * hw + vx].layerHeight = 3;
      }
    }
    for (let vy = 4; vy <= 5; vy++) {
      for (let vx = 3; vx <= 5; vx++) {
        const v = hMap.vertices[vy * hw + vx];
        v.layerHeight = vx === 5 ? 3 : 2;
        v.isRamp = true;
      }
    }
    const hLayout = analyzeCliffsAndRamps(hMap);
    const hSlopes = hLayout.ramps.filter((r) => r.kind === 'slope');
    expect(hSlopes).toHaveLength(1);
    expect(hSlopes[0].orientation).toBe('horizontal');
    expect(hSlopes[0].highSide).toBe('east');
  });
});
