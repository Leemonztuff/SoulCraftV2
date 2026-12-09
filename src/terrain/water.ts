/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getMapDimensionsInTiles,
  getTileCorners,
  getVertexGroundZ,
  getVertexWaterZ,
} from './grid';
import { TerrainMapData, TerrainVertex, TileCorners } from './types';

export const WATER_SHALLOW_MIN_DEPTH = 10;
export const WATER_SHALLOW_MAX_DEPTH = 64;
export const WATER_DEEP_MIN_DEPTH = 64;
export const WATER_DEEP_MAX_DEPTH = 72;

export type WaterDepthCategory = 'dry' | 'shore' | 'shallow' | 'deep';

export interface WaterColorSample {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export interface WaterPalette {
  shallowLight: readonly [number, number, number];
  shallowMid: readonly [number, number, number];
  deepColor: readonly [number, number, number];
  shallowAlphaMin: number;
  shallowAlphaMax: number;
  deepAlpha: number;
}

export const DEFAULT_WATER_PALETTE: WaterPalette = {
  shallowLight: [0.24, 0.72, 0.78],
  shallowMid: [0.11, 0.45, 0.62],
  deepColor: [0.055, 0.24, 0.42],
  shallowAlphaMin: 0.42,
  shallowAlphaMax: 0.72,
  deepAlpha: 0.92,
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes water depth in world units at a single vertex: waterZ - groundZ.
 * Positive values indicate submerged ground; <= 0 indicates dry ground.
 */
export function getWaterDepthAtVertex(vertex: TerrainVertex): number {
  return getVertexWaterZ(vertex) - getVertexGroundZ(vertex);
}

/**
 * Classifies water depth following Warcraft III shallow (10..64) and deep (64..72+) ranges.
 */
export function classifyWaterDepth(depth: number): WaterDepthCategory {
  if (depth <= 0) return 'dry';
  if (depth < WATER_SHALLOW_MIN_DEPTH) return 'shore';
  if (depth < WATER_DEEP_MIN_DEPTH) return 'shallow';
  return 'deep';
}

/**
 * Computes RGBA water color and opacity for a given depth in world units.
 * - 0..10: soft shoreline feathering (alpha 0 -> shallowAlphaMin)
 * - 10..64: translucent shallow water (riverbed visible underneath)
 * - 64..72+: transition to deep opaque water
 */
export function computeWaterDepthColorAndAlpha(
  depth: number,
  palette: WaterPalette = DEFAULT_WATER_PALETTE
): WaterColorSample {
  if (depth <= 0) {
    return {
      r: palette.shallowLight[0],
      g: palette.shallowLight[1],
      b: palette.shallowLight[2],
      alpha: 0,
    };
  }

  const shoreT = smoothstep(0, WATER_SHALLOW_MIN_DEPTH, depth);
  const shallowT = smoothstep(WATER_SHALLOW_MIN_DEPTH, WATER_SHALLOW_MAX_DEPTH, depth);
  const deepT = smoothstep(WATER_DEEP_MIN_DEPTH, WATER_DEEP_MAX_DEPTH, depth);

  let r = lerp(palette.shallowLight[0], palette.shallowMid[0], shallowT);
  let g = lerp(palette.shallowLight[1], palette.shallowMid[1], shallowT);
  let b = lerp(palette.shallowLight[2], palette.shallowMid[2], shallowT);

  r = lerp(r, palette.deepColor[0], deepT);
  g = lerp(g, palette.deepColor[1], deepT);
  b = lerp(b, palette.deepColor[2], deepT);

  const shallowAlpha = lerp(palette.shallowAlphaMin, palette.shallowAlphaMax, shallowT);
  const baseAlpha = lerp(shallowAlpha, palette.deepAlpha, deepT);
  const alpha = shoreT * baseAlpha;

  return { r, g, b, alpha };
}

/**
 * Determines whether a tile requires a water quad: at least one corner must have
 * isWater enabled and water surface above ground at least at one corner.
 */
export function tileHasWater(corners: TileCorners): boolean {
  const anyFlag =
    corners.tl.isWater ||
    corners.tr.isWater ||
    corners.br.isWater ||
    corners.bl.isWater;
  if (!anyFlag) return false;

  const depths = [
    corners.tl.isWater ? getWaterDepthAtVertex(corners.tl) : -Infinity,
    corners.tr.isWater ? getWaterDepthAtVertex(corners.tr) : -Infinity,
    corners.br.isWater ? getWaterDepthAtVertex(corners.br) : -Infinity,
    corners.bl.isWater ? getWaterDepthAtVertex(corners.bl) : -Infinity,
  ];
  return Math.max(...depths) > 0;
}

export interface WaterInstanceBatch {
  tileCount: number;
  shallowTileCount: number;
  deepTileCount: number;
  /** (tx, ty) per instance, length = tileCount * 2. Relative to chunk origin if chunkRect is set. */
  tileCoords: Float32Array;
  /** (wzTL, wzTR, wzBR, wzBL) per instance, length = tileCount * 4 */
  waterCornerHeights: Float32Array;
  /** (gzTL, gzTR, gzBR, gzBL) per instance, length = tileCount * 4 */
  groundCornerHeights: Float32Array;
  /** (offTL, offTR, offBR, offBL) relative layer offsets for cliff shoreline depth, length = tileCount * 4 */
  cornerLayerOffsets: Float32Array;
  /** (flagTL, flagTR, flagBR, flagBL) 1.0 if vertex has isWater else 0.0, length = tileCount * 4 */
  cornerWaterFlags: Float32Array;
  /** Chunk origin tile (tx, ty) when chunkRect was used, otherwise (0, 0). */
  chunkOrigin: { tx: number; ty: number };
}

/**
 * Extracts instanced GPU data for all water tiles in the map.
 * Pure TypeScript (no Three.js dependency).
 */
export function buildWaterInstanceBatch(
  map: TerrainMapData,
  options?: { chunkRect?: { tx: number; ty: number; width: number; height: number } }
): WaterInstanceBatch {
  const { width, height } = getMapDimensionsInTiles(map);

  // Chunk rectangle: when provided, only build instances for this sub-region
  const chunkTx = options?.chunkRect?.tx ?? 0;
  const chunkTy = options?.chunkRect?.ty ?? 0;
  const chunkWidth = options?.chunkRect?.width ?? width;
  const chunkHeight = options?.chunkRect?.height ?? height;
  const startTx = Math.max(0, chunkTx);
  const startTy = Math.max(0, chunkTy);
  const endTx = Math.min(width, chunkTx + chunkWidth);
  const endTy = Math.min(height, chunkTy + chunkHeight);

  const maxTiles = (endTx - startTx) * (endTy - startTy);

  const tileCoords = new Float32Array(maxTiles * 2);
  const waterCornerHeights = new Float32Array(maxTiles * 4);
  const groundCornerHeights = new Float32Array(maxTiles * 4);
  const cornerLayerOffsets = new Float32Array(maxTiles * 4);
  const cornerWaterFlags = new Float32Array(maxTiles * 4);

  let count = 0;
  let shallowTileCount = 0;
  let deepTileCount = 0;

  for (let ty = startTy; ty < endTy; ty++) {
    for (let tx = startTx; tx < endTx; tx++) {
      const corners = getTileCorners(map, tx, ty);
      if (!tileHasWater(corners)) {
        continue;
      }

      const wzTL = getVertexWaterZ(corners.tl);
      const wzTR = getVertexWaterZ(corners.tr);
      const wzBR = getVertexWaterZ(corners.br);
      const wzBL = getVertexWaterZ(corners.bl);

      const gzTL = getVertexGroundZ(corners.tl);
      const gzTR = getVertexGroundZ(corners.tr);
      const gzBR = getVertexGroundZ(corners.br);
      const gzBL = getVertexGroundZ(corners.bl);

      const minLayer = Math.min(
        corners.tl.layerHeight,
        corners.tr.layerHeight,
        corners.br.layerHeight,
        corners.bl.layerHeight
      );

      const maxDepth = Math.max(wzTL - gzTL, wzTR - gzTR, wzBR - gzBR, wzBL - gzBL);
      if (maxDepth >= WATER_DEEP_MIN_DEPTH) {
        deepTileCount++;
      } else {
        shallowTileCount++;
      }

      const c2 = count * 2;
      const c4 = count * 4;

      // Absolute tile coords (shader uses uMapOffset + tileCoord * TILE_SIZE for world position)
      tileCoords[c2] = tx;
      tileCoords[c2 + 1] = ty;

      waterCornerHeights[c4] = wzTL;
      waterCornerHeights[c4 + 1] = wzTR;
      waterCornerHeights[c4 + 2] = wzBR;
      waterCornerHeights[c4 + 3] = wzBL;

      groundCornerHeights[c4] = gzTL;
      groundCornerHeights[c4 + 1] = gzTR;
      groundCornerHeights[c4 + 2] = gzBR;
      groundCornerHeights[c4 + 3] = gzBL;

      cornerLayerOffsets[c4] = corners.tl.layerHeight - minLayer;
      cornerLayerOffsets[c4 + 1] = corners.tr.layerHeight - minLayer;
      cornerLayerOffsets[c4 + 2] = corners.br.layerHeight - minLayer;
      cornerLayerOffsets[c4 + 3] = corners.bl.layerHeight - minLayer;

      cornerWaterFlags[c4] = corners.tl.isWater ? 1.0 : 0.0;
      cornerWaterFlags[c4 + 1] = corners.tr.isWater ? 1.0 : 0.0;
      cornerWaterFlags[c4 + 2] = corners.br.isWater ? 1.0 : 0.0;
      cornerWaterFlags[c4 + 3] = corners.bl.isWater ? 1.0 : 0.0;

      count++;
    }
  }

  return {
    tileCount: count,
    shallowTileCount,
    deepTileCount,
    tileCoords: tileCoords.subarray(0, count * 2),
    waterCornerHeights: waterCornerHeights.subarray(0, count * 4),
    groundCornerHeights: groundCornerHeights.subarray(0, count * 4),
    cornerLayerOffsets: cornerLayerOffsets.subarray(0, count * 4),
    cornerWaterFlags: cornerWaterFlags.subarray(0, count * 4),
    chunkOrigin: { tx: chunkTx, ty: chunkTy },
  };
}
