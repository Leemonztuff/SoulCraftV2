/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BASE_LAYER_HEIGHT,
  CLIFF_TEXTURE_NONE,
  LAYER_HEIGHT_STEP,
  TILE_SIZE,
  TileBlendLayer,
  TileCornerIndices,
  TileCorners,
  TerrainMapData,
  TerrainVertex,
  WATER_Z_OFFSET,
  W3E_VERSION,
  ZERO_HEIGHT,
} from './types';

/**
 * Calculates world Z coordinate for ground from raw groundHeight and layerHeight.
 * Formula: z = (groundHeight - 8192 + (layerHeight - 2) * 512) / 4
 */
export function calculateGroundZ(groundHeight: number, layerHeight: number): number {
  return (groundHeight - ZERO_HEIGHT + (layerHeight - BASE_LAYER_HEIGHT) * LAYER_HEIGHT_STEP) / 4;
}

/**
 * Calculates world Z coordinate for water from raw 14-bit waterHeight.
 * Formula: z = (waterHeight - 8192) / 4 - 89.6
 */
export function calculateWaterZ(waterHeight: number): number {
  return (waterHeight - ZERO_HEIGHT) / 4 - WATER_Z_OFFSET;
}

export function getVertexGroundZ(vertex: TerrainVertex): number {
  return calculateGroundZ(vertex.groundHeight, vertex.layerHeight);
}

/**
 * Precomputes ground Z values for all vertices into a Float32Array indexed by
 * vertex index (vy * widthInVertices + vx). Reusing this typed array avoids
 * recalculating `getVertexGroundZ` on every access during batch builds,
 * raycasting, and walkability checks.
 */
export function precomputeVertexGroundZ(map: TerrainMapData): Float32Array {
  const { widthInVertices, heightInVertices, vertices } = map;
  const out = new Float32Array(widthInVertices * heightInVertices);
  for (let i = 0; i < vertices.length; i++) {
    out[i] = getVertexGroundZ(vertices[i]);
  }
  return out;
}

/**
 * Precomputes water Z values for all vertices into a Float32Array indexed by
 * vertex index (vy * widthInVertices + vx).
 */
export function precomputeVertexWaterZ(map: TerrainMapData): Float32Array {
  const { widthInVertices, heightInVertices, vertices } = map;
  const out = new Float32Array(widthInVertices * heightInVertices);
  for (let i = 0; i < vertices.length; i++) {
    out[i] = getVertexWaterZ(vertices[i]);
  }
  return out;
}

export function getVertexWaterZ(vertex: TerrainVertex): number {
  return calculateWaterZ(vertex.waterHeight);
}

/**
 * Computes centering offset (-W*128/2, -H*128/2) for a map of W x H tiles.
 */
export function calculateCenterOffset(
  widthInTiles: number,
  heightInTiles: number
): { offsetX: number; offsetY: number } {
  return {
    offsetX: -(widthInTiles * TILE_SIZE) / 2,
    offsetY: -(heightInTiles * TILE_SIZE) / 2,
  };
}

export function getMapDimensionsInTiles(map: TerrainMapData): { width: number; height: number } {
  return {
    width: Math.max(0, map.widthInVertices - 1),
    height: Math.max(0, map.heightInVertices - 1),
  };
}

export function getVertexIndex(map: TerrainMapData, vx: number, vy: number): number {
  if (vx < 0 || vx >= map.widthInVertices || vy < 0 || vy >= map.heightInVertices) {
    throw new RangeError(
      `Vertex (${vx}, ${vy}) out of bounds for ${map.widthInVertices}x${map.heightInVertices} vertex grid`
    );
  }
  return vy * map.widthInVertices + vx;
}

export function getVertexWorldXY(
  map: TerrainMapData,
  vx: number,
  vy: number
): { x: number; y: number } {
  return {
    x: map.offsetX + vx * TILE_SIZE,
    y: map.offsetY + vy * TILE_SIZE,
  };
}

/**
 * Returns vertex indices for tile (tx, ty) where (0,0) is bottom-left tile.
 */
export function getTileCornerIndices(
  map: TerrainMapData,
  tx: number,
  ty: number
): TileCornerIndices {
  const { width, height } = getMapDimensionsInTiles(map);
  if (tx < 0 || tx >= width || ty < 0 || ty >= height) {
    throw new RangeError(`Tile (${tx}, ${ty}) out of bounds for ${width}x${height} tile grid`);
  }
  const bl = ty * map.widthInVertices + tx;
  const br = ty * map.widthInVertices + (tx + 1);
  const tl = (ty + 1) * map.widthInVertices + tx;
  const tr = (ty + 1) * map.widthInVertices + (tx + 1);
  return { tl, tr, br, bl };
}

export function getTileCorners(map: TerrainMapData, tx: number, ty: number): TileCorners {
  const idx = getTileCornerIndices(map, tx, ty);
  return {
    tl: map.vertices[idx.tl],
    tr: map.vertices[idx.tr],
    br: map.vertices[idx.br],
    bl: map.vertices[idx.bl],
  };
}

/**
 * A tile is a cliff if its 4 corners do not all share the same layerHeight.
 */
export function isCliffTile(corners: TileCorners): boolean {
  const base = corners.tl.layerHeight;
  return (
    corners.tr.layerHeight !== base ||
    corners.br.layerHeight !== base ||
    corners.bl.layerHeight !== base
  );
}

/**
 * Computes the 4-character cliff signature in TL, TR, BR, BL order.
 * Example: TL = 13, others = 12 -> base = 12 -> 'BAAA'.
 */
export function getCliffSignature(
  tlLayer: number,
  trLayer: number,
  brLayer: number,
  blLayer: number
): string {
  const base = Math.min(tlLayer, trLayer, brLayer, blLayer);
  const codeA = 65; // 'A'
  return (
    String.fromCharCode(codeA + (tlLayer - base)) +
    String.fromCharCode(codeA + (trLayer - base)) +
    String.fromCharCode(codeA + (brLayer - base)) +
    String.fromCharCode(codeA + (blLayer - base))
  );
}

export function getTileCliffSignature(corners: TileCorners): string {
  return getCliffSignature(
    corners.tl.layerHeight,
    corners.tr.layerHeight,
    corners.br.layerHeight,
    corners.bl.layerHeight
  );
}

/**
 * Checks whether vertex (vx, vy) touches any cliff tile among its up-to-4 adjacent tiles.
 */
export function vertexTouchesCliff(map: TerrainMapData, vx: number, vy: number): boolean {
  const { width, height } = getMapDimensionsInTiles(map);
  const minTx = Math.max(0, vx - 1);
  const maxTx = Math.min(width - 1, vx);
  const minTy = Math.max(0, vy - 1);
  const maxTy = Math.min(height - 1, vy);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (isCliffTile(getTileCorners(map, tx, ty))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Resolves effective vertex texture index following Warcraft III priority:
 * 1) cliff ground texture (when touching any cliff tile and cliffTexture < 15),
 * 2) blight texture slot (when isBlight and blightTextureSlot provided),
 * 3) vertex groundTexture.
 */
export function resolveCornerEffectiveTexture(
  map: TerrainMapData,
  vx: number,
  vy: number,
  options?: {
    blightTextureIndex?: number;
    cliffGroundTextureMap?: Readonly<Record<number, number>>;
  }
): number {
  const v = map.vertices[getVertexIndex(map, vx, vy)];

  if (v.cliffTexture < CLIFF_TEXTURE_NONE && vertexTouchesCliff(map, vx, vy)) {
    const mapped = options?.cliffGroundTextureMap?.[v.cliffTexture];
    if (mapped !== undefined) {
      return mapped;
    }
  }

  if (v.isBlight && options?.blightTextureIndex !== undefined) {
    return options.blightTextureIndex;
  }

  return v.groundTexture;
}

/**
 * Computes ordered blend layers for a tile from its 4 corner texture indices.
 * Lowest distinct texture index is drawn full as base (using baseVariation),
 * and each higher distinct texture is overlaid with bitmask BR*1 + BL*2 + TR*4 + TL*8.
 */
export function computeTileTextureBlend(
  tlTex: number,
  trTex: number,
  brTex: number,
  blTex: number,
  baseVariation = 0
): TileBlendLayer[] {
  const distinct = Array.from(new Set([tlTex, trTex, brTex, blTex])).sort((a, b) => a - b);
  if (distinct.length === 0) return [];

  const layers: TileBlendLayer[] = [
    {
      textureIndex: distinct[0],
      variant: baseVariation,
      isBase: true,
    },
  ];

  for (let i = 1; i < distinct.length; i++) {
    const tex = distinct[i];
    const variant =
      (brTex === tex ? 1 : 0) |
      (blTex === tex ? 2 : 0) |
      (trTex === tex ? 4 : 0) |
      (tlTex === tex ? 8 : 0);
    layers.push({
      textureIndex: tex,
      variant,
      isBase: false,
    });
  }

  return layers;
}

export function createDefaultVertex(overrides?: Partial<TerrainVertex>): TerrainVertex {
  return {
    groundHeight: ZERO_HEIGHT,
    waterHeight: ZERO_HEIGHT,
    isMapEdge: false,
    groundTexture: 0,
    isRamp: false,
    isBlight: false,
    isWater: false,
    isBoundary: false,
    groundVariation: 0,
    cliffVariation: 0,
    layerHeight: BASE_LAYER_HEIGHT,
    cliffTexture: CLIFF_TEXTURE_NONE,
    ...overrides,
  };
}

export interface CreateTerrainMapOptions {
  tileset?: string;
  customTileset?: number;
  groundTextures?: string[];
  cliffTextures?: string[];
  defaultGroundTexture?: number;
  defaultLayerHeight?: number;
  markMapEdges?: boolean;
}

export function createTerrainMap(
  widthInTiles: number,
  heightInTiles: number,
  options: CreateTerrainMapOptions = {}
): TerrainMapData {
  if (!Number.isInteger(widthInTiles) || widthInTiles < 1) {
    throw new RangeError(`widthInTiles must be an integer >= 1, got ${widthInTiles}`);
  }
  if (!Number.isInteger(heightInTiles) || heightInTiles < 1) {
    throw new RangeError(`heightInTiles must be an integer >= 1, got ${heightInTiles}`);
  }

  const widthInVertices = widthInTiles + 1;
  const heightInVertices = heightInTiles + 1;
  const { offsetX, offsetY } = calculateCenterOffset(widthInTiles, heightInTiles);

  const groundTextures = options.groundTextures ?? ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'];
  const cliffTextures = options.cliffTextures ?? ['CLdi', 'CLgr'];
  const defaultGroundTexture = options.defaultGroundTexture ?? 0;
  const defaultLayerHeight = options.defaultLayerHeight ?? BASE_LAYER_HEIGHT;
  const markMapEdges = options.markMapEdges ?? true;

  const vertices: TerrainVertex[] = new Array(widthInVertices * heightInVertices);
  for (let vy = 0; vy < heightInVertices; vy++) {
    for (let vx = 0; vx < widthInVertices; vx++) {
      const idx = vy * widthInVertices + vx;
      const isEdge =
        markMapEdges &&
        (vx === 0 || vy === 0 || vx === widthInVertices - 1 || vy === heightInVertices - 1);
      vertices[idx] = createDefaultVertex({
        groundTexture: defaultGroundTexture,
        layerHeight: defaultLayerHeight,
        isMapEdge: isEdge,
      });
    }
  }

  return {
    version: W3E_VERSION,
    tileset: options.tileset ?? 'L',
    customTileset: options.customTileset ?? 0,
    groundTextures: [...groundTextures],
    cliffTextures: [...cliffTextures],
    widthInVertices,
    heightInVertices,
    offsetX,
    offsetY,
    vertices,
  };
}
