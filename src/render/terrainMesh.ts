/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RgbaImage } from '../../tools/atlasGenerator';
import { buildGroundInstanceBatch, BuildGroundInstancesOptions } from '../terrain/blend';
import { generateTilesetAtlasesCached } from '../terrain/proceduralTextures';
import { TextureMappingTable } from '../terrain/textureRegistry';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';
import { getMapDimensionsInTiles } from '../terrain/grid';
import { TERRAIN_FRAGMENT_SHADER, TERRAIN_VERTEX_SHADER } from './terrainShaders';

/**
 * Triangle index layout for a unit tile quad:
 * 0: BL (0,0), 1: BR (1,0), 2: TL (0,1), 3: TR (1,1)
 * Diagonal runs from TL (2) to BR (1).
 */
export const TILE_QUAD_INDICES = [2, 0, 1, 2, 1, 3] as const;

export function createTileQuadGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0, // 0: BL
    1, 0, 0, // 1: BR
    0, 1, 0, // 2: TL
    1, 1, 0, // 3: TR
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(Array.from(TILE_QUAD_INDICES));
  return geometry;
}

export function createTerrainDataArrayTexture(
  atlases: RgbaImage[],
  atlasWidth: number,
  atlasHeight: number
): THREE.DataArrayTexture {
  const depth = Math.max(1, atlases.length);
  const layerByteSize = atlasWidth * atlasHeight * 4;
  const stacked = new Uint8Array(layerByteSize * depth);

  for (let i = 0; i < atlases.length; i++) {
    stacked.set(atlases[i].data, i * layerByteSize);
  }

  const texture = new THREE.DataArrayTexture(stacked, atlasWidth, atlasHeight, depth);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export interface InstancedGroundResult {
  mesh: THREE.InstancedMesh;
  material: THREE.ShaderMaterial;
  textureArray: THREE.DataArrayTexture;
  tileCount: number;
  dispose: () => void;
}

export interface InstancedGroundChunk {
  mesh: THREE.InstancedMesh;
  tx: number;
  ty: number;
  width: number;
  height: number;
  tileCount: number;
}

export interface ChunkedInstancedGroundResult {
  chunks: InstancedGroundChunk[];
  textureArray: THREE.DataArrayTexture;
  material: THREE.ShaderMaterial;
  atlasWidth: number;
  atlasHeight: number;
  tileCount: number;
  dispose: () => void;
}

export interface CreateInstancedGroundOptions extends BuildGroundInstancesOptions {
  tileResolution?: number;
  extended8x4?: boolean;
  showGrid?: boolean;
  wireframe?: boolean;
  textureTable?: TextureMappingTable;
  cachedTextureArray?: THREE.DataArrayTexture;
  cachedAtlasSize?: { width: number; height: number };
  /** Chunk size in tiles for frustum culling (default 16). */
  chunkSize?: number;
}

function createGroundMaterial(
  map: TerrainMapData,
  textureArray: THREE.DataArrayTexture,
  atlasWidth: number,
  atlasHeight: number,
  extended8x4: boolean,
  options: CreateInstancedGroundOptions
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: TERRAIN_VERTEX_SHADER,
    fragmentShader: TERRAIN_FRAGMENT_SHADER,
    wireframe: Boolean(options.wireframe),
    uniforms: {
      uTileSize: { value: TILE_SIZE },
      uMapOffset: { value: new THREE.Vector2(map.offsetX, map.offsetY) },
      uTerrainAtlasArray: { value: textureArray },
      uAtlasSize: { value: new THREE.Vector2(atlasWidth, atlasHeight) },
      uAtlasCols: { value: extended8x4 ? 8.0 : 4.0 },
      uShowGrid: { value: options.showGrid ? 1.0 : 0.0 },
      uWireframeTint: { value: options.wireframe ? 1.0 : 0.0 },
      uSunDirection: { value: new THREE.Vector3(0.45, -0.55, 0.72).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uSkyColor: { value: new THREE.Color('#a4d4f5') },
      uGroundAmbientColor: { value: new THREE.Color('#5a5042') },
      uSunIntensity: { value: 1.45 },
      uAmbientIntensity: { value: 0.96 },
      uFogColor: { value: new THREE.Color('#8ebcd9') },
      uFogRange: { value: new THREE.Vector2(4200, 14500) },
      uExposure: { value: 1.06 },
      uLinearOutput: { value: 0.0 },
      uShadingMode: { value: 0.0 },
      uPointLightCount: { value: 0 },
      uPointLightPositions: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
      uPointLightColors: { value: Array.from({ length: 8 }, () => new THREE.Color(0, 0, 0)) },
      uPointLightRanges: { value: new Float32Array(8) },
    },
  });
}

function applyGroundInstancedBounds(
  mesh: THREE.InstancedMesh,
  map: TerrainMapData,
  tileCoords: Float32Array,
  cornerHeights: Float32Array,
  tileCount: number
): void {
  if (tileCount <= 0) {
    mesh.boundingBox = new THREE.Box3();
    mesh.boundingSphere = new THREE.Sphere();
    mesh.frustumCulled = true;
    return;
  }

  let minTx = Infinity;
  let maxTx = -Infinity;
  let minTy = Infinity;
  let maxTy = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < tileCount; i++) {
    const tx = tileCoords[i * 2];
    const ty = tileCoords[i * 2 + 1];
    if (tx < minTx) minTx = tx;
    if (tx > maxTx) maxTx = tx;
    if (ty < minTy) minTy = ty;
    if (ty > maxTy) maxTy = ty;

    const z0 = cornerHeights[i * 4];
    const z1 = cornerHeights[i * 4 + 1];
    const z2 = cornerHeights[i * 4 + 2];
    const z3 = cornerHeights[i * 4 + 3];
    if (z0 < minZ) minZ = z0;
    if (z1 < minZ) minZ = z1;
    if (z2 < minZ) minZ = z2;
    if (z3 < minZ) minZ = z3;
    if (z0 > maxZ) maxZ = z0;
    if (z1 > maxZ) maxZ = z1;
    if (z2 > maxZ) maxZ = z2;
    if (z3 > maxZ) maxZ = z3;
  }

  const minX = map.offsetX + minTx * TILE_SIZE;
  const maxX = map.offsetX + (maxTx + 1) * TILE_SIZE;
  const minY = map.offsetY + minTy * TILE_SIZE;
  const maxY = map.offsetY + (maxTy + 1) * TILE_SIZE;

  mesh.boundingBox = new THREE.Box3(
    new THREE.Vector3(minX, minY, minZ - 2),
    new THREE.Vector3(maxX, maxY, maxZ + 2)
  );
  mesh.boundingSphere = new THREE.Sphere();
  mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);
  mesh.frustumCulled = true;
}

export async function createInstancedGroundMesh(
  map: TerrainMapData,
  options: CreateInstancedGroundOptions = {}
): Promise<InstancedGroundResult> {
  const tileResolution =
    options.tileResolution ?? (map.groundTextures.length > 16 ? 64 : 128);
  const extended8x4 = options.extended8x4 ?? false;

  let textureArray: THREE.DataArrayTexture;
  let atlasWidth: number;
  let atlasHeight: number;
  let ownsTextureArray = true;

  if (options.cachedTextureArray && options.cachedAtlasSize) {
    textureArray = options.cachedTextureArray;
    atlasWidth = options.cachedAtlasSize.width;
    atlasHeight = options.cachedAtlasSize.height;
    ownsTextureArray = false;
  } else {
    const generated = await generateTilesetAtlasesCached(map.groundTextures, {
      tileSize: tileResolution,
      extended8x4,
      textureTable: options.textureTable,
    });
    atlasWidth = generated.atlasWidth;
    atlasHeight = generated.atlasHeight;
    textureArray = createTerrainDataArrayTexture(generated.atlases, atlasWidth, atlasHeight);
  }

  const batch = buildGroundInstanceBatch(map, {
    blightTextureIndex: options.blightTextureIndex ?? map.groundTextures.length,
    cliffGroundTextureMap: options.cliffGroundTextureMap,
    extendedAtlas: extended8x4,
    excludedTiles: options.excludedTiles,
  });

  const geometry = createTileQuadGeometry();
  geometry.setAttribute('aTileCoord', new THREE.InstancedBufferAttribute(batch.tileCoords, 2));
  geometry.setAttribute('aCornerHeights', new THREE.InstancedBufferAttribute(batch.cornerHeights, 4));
  geometry.setAttribute('aTexLayers', new THREE.InstancedBufferAttribute(batch.texLayers, 4));
  geometry.setAttribute('aTexVariants', new THREE.InstancedBufferAttribute(batch.texVariants, 4));
  geometry.setAttribute('aCornerEdgeMask', new THREE.InstancedBufferAttribute(batch.cornerEdgeMask, 4));

  const material = createGroundMaterial(map, textureArray, atlasWidth, atlasHeight, extended8x4, options);

  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, batch.tileCount));
  mesh.count = batch.tileCount;
  applyGroundInstancedBounds(mesh, map, batch.tileCoords, batch.cornerHeights, batch.tileCount);

  const identity = new THREE.Matrix4();
  for (let i = 0; i < batch.tileCount; i++) {
    mesh.setMatrixAt(i, identity);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    material,
    textureArray,
    tileCount: batch.tileCount,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      if (ownsTextureArray) {
        textureArray.dispose();
      }
    },
  };
}

/**
 * Creates ground terrain split into chunks for frustum culling.
 * Each chunk is a separate InstancedMesh with world-space bounding volume
 * matching the vertex shader transform (uMapOffset + aTileCoord * TILE_SIZE),
 * so Three.js can accurately cull chunks outside the camera frustum.
 */
export async function createInstancedGroundMeshChunked(
  map: TerrainMapData,
  options: CreateInstancedGroundOptions = {}
): Promise<ChunkedInstancedGroundResult> {
  const { width, height } = getMapDimensionsInTiles(map);
  const chunkSize = Math.max(1, options.chunkSize ?? 16);
  const tileResolution =
    options.tileResolution ?? (map.groundTextures.length > 16 ? 64 : 128);
  const extended8x4 = options.extended8x4 ?? false;

  let textureArray: THREE.DataArrayTexture;
  let atlasWidth: number;
  let atlasHeight: number;
  let ownsTextureArray = true;

  if (options.cachedTextureArray && options.cachedAtlasSize) {
    textureArray = options.cachedTextureArray;
    atlasWidth = options.cachedAtlasSize.width;
    atlasHeight = options.cachedAtlasSize.height;
    ownsTextureArray = false;
  } else {
    const generated = await generateTilesetAtlasesCached(map.groundTextures, {
      tileSize: tileResolution,
      extended8x4,
      textureTable: options.textureTable,
    });
    atlasWidth = generated.atlasWidth;
    atlasHeight = generated.atlasHeight;
    textureArray = createTerrainDataArrayTexture(generated.atlases, atlasWidth, atlasHeight);
  }

  const material = createGroundMaterial(map, textureArray, atlasWidth, atlasHeight, extended8x4, options);

  const chunks: InstancedGroundChunk[] = [];
  let totalTileCount = 0;
  const geometry = createTileQuadGeometry();

  for (let cy = 0; cy < height; cy += chunkSize) {
    for (let cx = 0; cx < width; cx += chunkSize) {
      const cw = Math.min(chunkSize, width - cx);
      const ch = Math.min(chunkSize, height - cy);

      const batch = buildGroundInstanceBatch(map, {
        blightTextureIndex: options.blightTextureIndex ?? map.groundTextures.length,
        cliffGroundTextureMap: options.cliffGroundTextureMap,
        extendedAtlas: extended8x4,
        excludedTiles: options.excludedTiles,
        chunkRect: { tx: cx, ty: cy, width: cw, height: ch },
      });

      if (batch.tileCount === 0) continue;

      const chunkGeo = geometry.clone();
      chunkGeo.setAttribute('aTileCoord', new THREE.InstancedBufferAttribute(batch.tileCoords, 2));
      chunkGeo.setAttribute('aCornerHeights', new THREE.InstancedBufferAttribute(batch.cornerHeights, 4));
      chunkGeo.setAttribute('aTexLayers', new THREE.InstancedBufferAttribute(batch.texLayers, 4));
      chunkGeo.setAttribute('aTexVariants', new THREE.InstancedBufferAttribute(batch.texVariants, 4));
      chunkGeo.setAttribute('aCornerEdgeMask', new THREE.InstancedBufferAttribute(batch.cornerEdgeMask, 4));

      // Position the chunk mesh at origin; shader uses uMapOffset + aTileCoord * TILE_SIZE
      // for world position. Assign explicit chunk bounds so frustum culling is accurate.
      const mesh = new THREE.InstancedMesh(chunkGeo, material, Math.max(1, batch.tileCount));
      mesh.count = batch.tileCount;
      mesh.position.set(0, 0, 0);
      mesh.updateMatrixWorld();
      applyGroundInstancedBounds(mesh, map, batch.tileCoords, batch.cornerHeights, batch.tileCount);

      const identity = new THREE.Matrix4();
      for (let i = 0; i < batch.tileCount; i++) {
        mesh.setMatrixAt(i, identity);
      }
      mesh.instanceMatrix.needsUpdate = true;

      totalTileCount += batch.tileCount;
      chunks.push({
        mesh,
        tx: cx,
        ty: cy,
        width: cw,
        height: ch,
        tileCount: batch.tileCount,
      });
    }
  }

  return {
    chunks,
    textureArray,
    material,
    atlasWidth,
    atlasHeight,
    tileCount: totalTileCount,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      for (const chunk of chunks) {
        chunk.mesh.geometry.dispose();
      }
      if (ownsTextureArray) {
        textureArray.dispose();
      }
    },
  };
}
