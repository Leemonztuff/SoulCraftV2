/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MAX_GROUND_TEXTURES,
  TerrainMapData,
  TerrainVertex,
  W3E_MAGIC,
  W3E_V11_VERTEX_BYTE_SIZE,
  W3E_V12_VERTEX_BYTE_SIZE,
  W3E_VERSION_11,
  W3E_VERSION_12,
} from './types';

export class W3EError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'W3EError';
  }
}

function readAscii(view: DataView, offset: number, length: number): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += String.fromCharCode(view.getUint8(offset + i));
  }
  return result;
}

function writeAscii(view: DataView, offset: number, value: string, length: number): void {
  for (let i = 0; i < length; i++) {
    const code = i < value.length ? value.charCodeAt(i) & 0xff : 0x20;
    view.setUint8(offset + i, code);
  }
}

/**
 * Parses a war3map.w3e binary buffer (little-endian, version 11 or 12).
 *
 * Bit layout verified against HiveWE (src/base/terrain.ixx) and WarRaft/w3e-rs (src/lib.rs):
 * - Bytes 0-1 (uint16): groundHeight (8192 = 0)
 * - Bytes 2-3 (uint16): bits 0-13 waterHeight (8192 = 0), bit 14 (0x4000) isMapEdge
 * - Version 11 (7 bytes/vertex):
 *   - Byte 4 (uint8): bits 0-3 groundTexture (0..15), 0x10 isRamp, 0x20 isBlight, 0x40 isWater, 0x80 isBoundary
 *   - Byte 5 (uint8): bits 0-4 groundVariation (0..31), bits 5-7 cliffVariation (0..7)
 *   - Byte 6 (uint8): bits 0-3 layerHeight (0..15), bits 4-7 cliffTexture (0..15)
 * - Version 12 (8 bytes/vertex):
 *   - Bytes 4-5 (uint16): bits 0-5 groundTexture (0..63), 0x40 isRamp, 0x80 isBlight, 0x100 isWater, 0x200 isBoundary
 *   - Byte 6 (uint8): bits 0-4 groundVariation (0..31), bits 5-7 cliffVariation (0..7)
 *   - Byte 7 (uint8): bits 0-3 layerHeight (0..15), bits 4-7 cliffTexture (0..15)
 */
export function parseW3E(input: ArrayBuffer | Uint8Array): TerrainMapData {
  const view =
    input instanceof Uint8Array
      ? new DataView(input.buffer, input.byteOffset, input.byteLength)
      : new DataView(input);

  const MIN_HEADER_BYTES = 29;
  if (view.byteLength < MIN_HEADER_BYTES) {
    throw new W3EError(
      `Archivo .w3e inválido: buffer demasiado pequeño (${view.byteLength} bytes; mínimo ${MIN_HEADER_BYTES} bytes).`
    );
  }

  let offset = 0;

  const magic = readAscii(view, offset, 4);
  offset += 4;
  if (magic !== W3E_MAGIC) {
    throw new W3EError(
      `Archivo .w3e inválido: se esperaba cabecera mágica "${W3E_MAGIC}", se recibió "${magic}".`
    );
  }

  const version = view.getInt32(offset, true);
  offset += 4;
  if (version !== W3E_VERSION_11 && version !== W3E_VERSION_12) {
    throw new W3EError(
      `Versión .w3e no soportada (${version}): solo se admiten war3map.w3e versión ${W3E_VERSION_11} y ${W3E_VERSION_12}.`
    );
  }

  const bytesPerVertex =
    version === W3E_VERSION_12 ? W3E_V12_VERTEX_BYTE_SIZE : W3E_V11_VERTEX_BYTE_SIZE;

  const tileset = readAscii(view, offset, 1);
  offset += 1;

  const customTileset = view.getInt32(offset, true);
  offset += 4;

  const groundTextureCount = view.getInt32(offset, true);
  offset += 4;
  if (
    groundTextureCount < 0 ||
    groundTextureCount > MAX_GROUND_TEXTURES ||
    offset + groundTextureCount * 4 + 4 > view.byteLength
  ) {
    throw new W3EError(
      `Archivo .w3e inválido: cantidad de texturas de suelo inválida (${groundTextureCount}, máximo ${MAX_GROUND_TEXTURES}).`
    );
  }

  const groundTextures: string[] = new Array(groundTextureCount);
  for (let i = 0; i < groundTextureCount; i++) {
    groundTextures[i] = readAscii(view, offset, 4);
    offset += 4;
  }

  const cliffTextureCount = view.getInt32(offset, true);
  offset += 4;
  if (
    cliffTextureCount < 0 ||
    cliffTextureCount > 64 ||
    offset + cliffTextureCount * 4 + 16 > view.byteLength
  ) {
    throw new W3EError(
      `Archivo .w3e inválido: cantidad de texturas de acantilado inválida (${cliffTextureCount}).`
    );
  }

  const cliffTextures: string[] = new Array(cliffTextureCount);
  for (let i = 0; i < cliffTextureCount; i++) {
    cliffTextures[i] = readAscii(view, offset, 4);
    offset += 4;
  }

  const widthInVertices = view.getInt32(offset, true);
  offset += 4;
  const heightInVertices = view.getInt32(offset, true);
  offset += 4;

  if (widthInVertices < 1 || heightInVertices < 1) {
    throw new W3EError(
      `Archivo .w3e inválido: dimensiones de vértices inválidas ${widthInVertices}x${heightInVertices}.`
    );
  }

  const offsetX = view.getFloat32(offset, true);
  offset += 4;
  const offsetY = view.getFloat32(offset, true);
  offset += 4;

  const vertexCount = widthInVertices * heightInVertices;
  const expectedTotalSize = offset + vertexCount * bytesPerVertex;
  if (view.byteLength !== expectedTotalSize) {
    throw new W3EError(
      `Tamaño de datos .w3e incompatible (versión ${version}): se esperaban exactamente ${expectedTotalSize} bytes (${widthInVertices}x${heightInVertices} vértices × ${bytesPerVertex} bytes), pero el archivo tiene ${view.byteLength} bytes.`
    );
  }

  const vertices: TerrainVertex[] = new Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    const groundHeight = view.getUint16(offset, true);
    offset += 2;

    const waterAndEdge = view.getUint16(offset, true);
    offset += 2;
    const waterHeight = waterAndEdge & 0x3fff;
    const isMapEdge = (waterAndEdge & 0x4000) !== 0;

    let groundTexture: number;
    let isRamp: boolean;
    let isBlight: boolean;
    let isWater: boolean;
    let isBoundary: boolean;

    if (version === W3E_VERSION_12) {
      const texAndFlags = view.getUint16(offset, true);
      offset += 2;
      groundTexture = texAndFlags & 0x3f;
      isRamp = (texAndFlags & 0x40) !== 0;
      isBlight = (texAndFlags & 0x80) !== 0;
      isWater = (texAndFlags & 0x100) !== 0;
      isBoundary = (texAndFlags & 0x200) !== 0;
    } else {
      const texAndFlags = view.getUint8(offset++);
      groundTexture = texAndFlags & 0x0f;
      isRamp = (texAndFlags & 0x10) !== 0;
      isBlight = (texAndFlags & 0x20) !== 0;
      isWater = (texAndFlags & 0x40) !== 0;
      isBoundary = (texAndFlags & 0x80) !== 0;
    }

    const variation = view.getUint8(offset++);
    const groundVariation = variation & 0x1f;
    const cliffVariation = (variation >>> 5) & 0x07;

    const misc = view.getUint8(offset++);
    const layerHeight = misc & 0x0f;
    const cliffTexture = (misc >>> 4) & 0x0f;

    vertices[i] = {
      groundHeight,
      waterHeight,
      isMapEdge,
      groundTexture,
      isRamp,
      isBlight,
      isWater,
      isBoundary,
      groundVariation,
      cliffVariation,
      layerHeight,
      cliffTexture,
    };
  }

  return {
    version,
    tileset,
    customTileset,
    groundTextures,
    cliffTextures,
    widthInVertices,
    heightInVertices,
    offsetX,
    offsetY,
    vertices,
  };
}

/**
 * Serializes TerrainMapData into a war3map.w3e binary buffer (little-endian, version 11 or 12).
 */
export function writeW3E(map: TerrainMapData): Uint8Array {
  if (map.version !== W3E_VERSION_11 && map.version !== W3E_VERSION_12) {
    throw new W3EError(
      `Versión .w3e no soportada (${map.version}): solo se pueden escribir versiones ${W3E_VERSION_11} y ${W3E_VERSION_12}.`
    );
  }

  if (map.groundTextures.length > MAX_GROUND_TEXTURES) {
    throw new W3EError(
      `Demasiadas texturas de suelo (${map.groundTextures.length}): máximo permitido ${MAX_GROUND_TEXTURES}.`
    );
  }

  if (map.version === W3E_VERSION_11 && map.groundTextures.length > 16) {
    throw new W3EError(
      `La versión 11 de .w3e admite como máximo 16 texturas de suelo (recibidas ${map.groundTextures.length}). Usa versión 12 para hasta 64 texturas.`
    );
  }

  const expectedVertexCount = map.widthInVertices * map.heightInVertices;
  if (map.vertices.length !== expectedVertexCount) {
    throw new W3EError(
      `Cantidad de vértices incompatible: se esperaban ${expectedVertexCount} (${map.widthInVertices}x${map.heightInVertices}), pero hay ${map.vertices.length}.`
    );
  }

  const bytesPerVertex =
    map.version === W3E_VERSION_12 ? W3E_V12_VERTEX_BYTE_SIZE : W3E_V11_VERTEX_BYTE_SIZE;

  const headerSize =
    4 + // "W3E!"
    4 + // version
    1 + // tileset
    4 + // customTileset
    4 + // groundTextureCount
    map.groundTextures.length * 4 +
    4 + // cliffTextureCount
    map.cliffTextures.length * 4 +
    4 + // widthInVertices
    4 + // heightInVertices
    4 + // offsetX
    4; // offsetY

  const totalSize = headerSize + expectedVertexCount * bytesPerVertex;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer);
  let offset = 0;

  writeAscii(view, offset, W3E_MAGIC, 4);
  offset += 4;

  view.setInt32(offset, map.version, true);
  offset += 4;

  writeAscii(view, offset, map.tileset, 1);
  offset += 1;

  view.setInt32(offset, map.customTileset, true);
  offset += 4;

  view.setInt32(offset, map.groundTextures.length, true);
  offset += 4;
  for (const id of map.groundTextures) {
    if (id.length !== 4) {
      throw new W3EError(`Identificador de textura de suelo inválido "${id}": debe tener 4 caracteres.`);
    }
    writeAscii(view, offset, id, 4);
    offset += 4;
  }

  view.setInt32(offset, map.cliffTextures.length, true);
  offset += 4;
  for (const id of map.cliffTextures) {
    if (id.length !== 4) {
      throw new W3EError(`Identificador de textura de acantilado inválido "${id}": debe tener 4 caracteres.`);
    }
    writeAscii(view, offset, id, 4);
    offset += 4;
  }

  view.setInt32(offset, map.widthInVertices, true);
  offset += 4;
  view.setInt32(offset, map.heightInVertices, true);
  offset += 4;

  view.setFloat32(offset, map.offsetX, true);
  offset += 4;
  view.setFloat32(offset, map.offsetY, true);
  offset += 4;

  for (let i = 0; i < expectedVertexCount; i++) {
    const v = map.vertices[i];

    view.setUint16(offset, v.groundHeight & 0xffff, true);
    offset += 2;

    const waterAndEdge = (v.waterHeight & 0x3fff) | (v.isMapEdge ? 0x4000 : 0);
    view.setUint16(offset, waterAndEdge, true);
    offset += 2;

    if (map.version === W3E_VERSION_12) {
      let texAndFlags = v.groundTexture & 0x3f;
      if (v.isRamp) texAndFlags |= 0x40;
      if (v.isBlight) texAndFlags |= 0x80;
      if (v.isWater) texAndFlags |= 0x100;
      if (v.isBoundary) texAndFlags |= 0x200;
      view.setUint16(offset, texAndFlags, true);
      offset += 2;
    } else {
      let texAndFlags = v.groundTexture & 0x0f;
      if (v.isRamp) texAndFlags |= 0x10;
      if (v.isBlight) texAndFlags |= 0x20;
      if (v.isWater) texAndFlags |= 0x40;
      if (v.isBoundary) texAndFlags |= 0x80;
      view.setUint8(offset++, texAndFlags);
    }

    const variation = (v.groundVariation & 0x1f) | ((v.cliffVariation & 0x07) << 5);
    view.setUint8(offset++, variation);

    const misc = (v.layerHeight & 0x0f) | ((v.cliffTexture & 0x0f) << 4);
    view.setUint8(offset++, misc);
  }

  return output;
}
