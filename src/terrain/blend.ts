/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  computeTileTextureBlend,
  getMapDimensionsInTiles,
  getTileCorners,
  getVertexGroundZ,
  isCliffTile,
  resolveCornerEffectiveTexture,
} from './grid';
import { TerrainMapData } from './types';

export interface GroundInstanceBatch {
  tileCount: number;
  /** (tx, ty) per instance, length = tileCount * 2. Relative to chunk origin if chunkRect is set. */
  tileCoords: Float32Array;
  /** (zTL, zTR, zBR, zBL) per instance, length = tileCount * 4 */
  cornerHeights: Float32Array;
  /** (tex0, tex1, tex2, tex3) per instance (-1 if unused), length = tileCount * 4 */
  texLayers: Float32Array;
  /** (var0, var1, var2, var3) per instance, length = tileCount * 4 */
  texVariants: Float32Array;
  /** (edgeTL, edgeTR, edgeBR, edgeBL) map-edge darkening factor, length = tileCount * 4 */
  cornerEdgeMask: Float32Array;
  /** Chunk origin tile (tx, ty) when chunkRect was used, otherwise (0, 0). */
  chunkOrigin: { tx: number; ty: number };
}

export interface BuildGroundInstancesOptions {
  /** Layer index in the texture array used for blight vertices (defaults to groundTextures.length). */
  blightTextureIndex?: number;
  /** Mapping from cliffTexture index (0..14) to groundTexture index for vertices touching cliffs. */
  cliffGroundTextureMap?: Readonly<Record<number, number>>;
  /** Whether the loaded ground atlases support extended 8x4 full-tile variations (16..31). */
  extendedAtlas?: boolean;
  /** Tile keys ("tx,ty") occupied by ramps or other transitions to exclude from flat ground. */
  excludedTiles?: ReadonlySet<string>;
  /** Optional chunk rectangle { tx, ty, width, height } to only build instances for a sub-region.
   * When provided, tileCoords are relative to the chunk origin (tx, ty). */
  chunkRect?: { tx: number; ty: number; width: number; height: number };
}

/**
 * Extracts instanced GPU data for all non-cliff ground tiles in the map.
 * Pure TypeScript (no Three.js dependency).
 */
export function buildGroundInstanceBatch(
  map: TerrainMapData,
  options: BuildGroundInstancesOptions = {}
): GroundInstanceBatch {
  const { width, height } = getMapDimensionsInTiles(map);
  const blightIdx = options.blightTextureIndex ?? map.groundTextures.length;

  // Chunk rectangle: when provided, only build instances for this sub-region
  const chunkTx = options.chunkRect?.tx ?? 0;
  const chunkTy = options.chunkRect?.ty ?? 0;
  const chunkWidth = options.chunkRect?.width ?? width;
  const chunkHeight = options.chunkRect?.height ?? height;
  const startTx = Math.max(0, chunkTx);
  const startTy = Math.max(0, chunkTy);
  const endTx = Math.min(width, chunkTx + chunkWidth);
  const endTy = Math.min(height, chunkTy + chunkHeight);

  const maxTiles = (endTx - startTx) * (endTy - startTy);

  // Pre-compute effective texture per vertex once (O(W*H))
  const effectiveTex = new Int16Array(map.widthInVertices * map.heightInVertices);
  for (let vy = 0; vy < map.heightInVertices; vy++) {
    for (let vx = 0; vx < map.widthInVertices; vx++) {
      const idx = vy * map.widthInVertices + vx;
      effectiveTex[idx] = resolveCornerEffectiveTexture(map, vx, vy, {
        blightTextureIndex: blightIdx,
        cliffGroundTextureMap: options.cliffGroundTextureMap,
      });
    }
  }

  const tileCoords = new Float32Array(maxTiles * 2);
  const cornerHeights = new Float32Array(maxTiles * 4);
  const texLayers = new Float32Array(maxTiles * 4);
  const texVariants = new Float32Array(maxTiles * 4);
  const cornerEdgeMask = new Float32Array(maxTiles * 4);

  let count = 0;

  for (let ty = startTy; ty < endTy; ty++) {
    for (let tx = startTx; tx < endTx; tx++) {
      if (options.excludedTiles?.has(`${tx},${ty}`)) {
        continue;
      }

      const corners = getTileCorners(map, tx, ty);

      // Cliff tiles do not draw flat ground ("En ella no se dibuja el suelo plano")
      if (isCliffTile(corners)) {
        continue;
      }

      const blIdx = ty * map.widthInVertices + tx;
      const brIdx = ty * map.widthInVertices + (tx + 1);
      const tlIdx = (ty + 1) * map.widthInVertices + tx;
      const trIdx = (ty + 1) * map.widthInVertices + (tx + 1);

      const tlTex = effectiveTex[tlIdx];
      const trTex = effectiveTex[trIdx];
      const brTex = effectiveTex[brIdx];
      const blTex = effectiveTex[blIdx];

      // Choose base variation: on extended 8x4 atlases use 16 + (groundVariation % 16);
      // on standard 4x4 atlases, slot 0 is the full base tile (or 15).
      const rawVar = corners.bl.groundVariation;
      const baseVariant = options.extendedAtlas ? 16 + (rawVar % 16) : 0;

      const layers = computeTileTextureBlend(tlTex, trTex, brTex, blTex, baseVariant);

      const c2 = count * 2;
      const c4 = count * 4;

      // Absolute tile coords (shader uses uMapOffset + tileCoord * TILE_SIZE for world position)
      tileCoords[c2] = tx;
      tileCoords[c2 + 1] = ty;

      cornerHeights[c4] = getVertexGroundZ(corners.tl);
      cornerHeights[c4 + 1] = getVertexGroundZ(corners.tr);
      cornerHeights[c4 + 2] = getVertexGroundZ(corners.br);
      cornerHeights[c4 + 3] = getVertexGroundZ(corners.bl);

      for (let l = 0; l < 4; l++) {
        if (l < layers.length) {
          texLayers[c4 + l] = layers[l].textureIndex;
          texVariants[c4 + l] = layers[l].variant;
        } else {
          texLayers[c4 + l] = -1;
          texVariants[c4 + l] = 0;
        }
      }

      cornerEdgeMask[c4] = corners.tl.isMapEdge || corners.tl.isBoundary ? 1.0 : 0.0;
      cornerEdgeMask[c4 + 1] = corners.tr.isMapEdge || corners.tr.isBoundary ? 1.0 : 0.0;
      cornerEdgeMask[c4 + 2] = corners.br.isMapEdge || corners.br.isBoundary ? 1.0 : 0.0;
      cornerEdgeMask[c4 + 3] = corners.bl.isMapEdge || corners.bl.isBoundary ? 1.0 : 0.0;

      count++;
    }
  }

  return {
    tileCount: count,
    tileCoords: tileCoords.subarray(0, count * 2),
    cornerHeights: cornerHeights.subarray(0, count * 4),
    texLayers: texLayers.subarray(0, count * 4),
    texVariants: texVariants.subarray(0, count * 4),
    cornerEdgeMask: cornerEdgeMask.subarray(0, count * 4),
    chunkOrigin: { tx: chunkTx, ty: chunkTy },
  };
}
