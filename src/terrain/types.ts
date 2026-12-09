/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const TILE_SIZE = 128;
export const W3E_MAGIC = 'W3E!';
export const W3E_VERSION = 11;
export const W3E_VERSION_11 = 11;
export const W3E_VERSION_12 = 12;
export const ZERO_HEIGHT = 8192;
export const BASE_LAYER_HEIGHT = 2;
export const LAYER_HEIGHT_STEP = 512;
export const WATER_Z_OFFSET = 89.6;
export const CLIFF_TEXTURE_NONE = 15;
export const MIN_LAYER_HEIGHT = 0;
export const MAX_LAYER_HEIGHT = 15;
export const MAX_CLIFF_LEVEL_DELTA = 2;
export const W3E_VERTEX_BYTE_SIZE = 7;
export const W3E_V11_VERTEX_BYTE_SIZE = 7;
export const W3E_V12_VERTEX_BYTE_SIZE = 8;
export const MAX_GROUND_TEXTURES = 64;

export type TilesetCode =
  | 'A' // Ashenvale
  | 'B' // Barrens
  | 'C' // Felwood
  | 'D' // Dungeon
  | 'F' // Lordaeron Fall
  | 'G' // Underground
  | 'I' // Icecrown
  | 'J' // Dalaran Ruins
  | 'K' // Black Citadel
  | 'L' // Lordaeron Summer
  | 'N' // Northrend
  | 'O' // Outland
  | 'Q' // Village Fall
  | 'V' // Village
  | 'W' // Lordaeron Winter
  | 'X' // Dalaran
  | 'Y' // Cityscape
  | 'Z'; // Sunken Ruins

export interface TerrainVertex {
  /** Uint16 raw height value; 8192 corresponds to 0 offset. */
  groundHeight: number;
  /** 14-bit raw water height (0..16383); 8192 corresponds to base water level. */
  waterHeight: number;
  /** Bit 14 (0x4000) of bytes 2-3: map edge shadow / perimeter border. */
  isMapEdge: boolean;
  /** Ground tileset texture index (0..15 in v11, 0..63 in v12). */
  groundTexture: number;
  /** v11: bit 4 (0x10) of byte 4; v12: bit 6 (0x40) of uint16 flags. */
  isRamp: boolean;
  /** v11: bit 5 (0x20) of byte 4; v12: bit 7 (0x80) of uint16 flags. */
  isBlight: boolean;
  /** v11: bit 6 (0x40) of byte 4; v12: bit 8 (0x100) of uint16 flags. */
  isWater: boolean;
  /** v11: bit 7 (0x80) of byte 4; v12: bit 9 (0x200) of uint16 flags. */
  isBoundary: boolean;
  /** Ground tile variation index (0..31, lower 5 bits of variation byte). */
  groundVariation: number;
  /** Cliff piece variation index (0..7, upper 3 bits of variation byte). */
  cliffVariation: number;
  /** Cliff layer tier (0..15, lower 4 bits of layer byte; 2 is base level). */
  layerHeight: number;
  /** Cliff tileset index (0..14, or 15 reserved for none; upper 4 bits of layer byte). */
  cliffTexture: number;
}

export interface TerrainMapData {
  version: number;
  tileset: string;
  customTileset: number;
  groundTextures: string[];
  cliffTextures: string[];
  widthInVertices: number;
  heightInVertices: number;
  offsetX: number;
  offsetY: number;
  vertices: TerrainVertex[];
}

export interface TileCornerIndices {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

export interface TileCorners {
  tl: TerrainVertex;
  tr: TerrainVertex;
  br: TerrainVertex;
  bl: TerrainVertex;
}

export interface TileBlendLayer {
  textureIndex: number;
  variant: number;
  isBase: boolean;
}
