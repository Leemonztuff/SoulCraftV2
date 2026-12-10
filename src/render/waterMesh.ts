/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';
import { getMapDimensionsInTiles } from '../terrain/grid';
import { buildWaterInstanceBatch } from '../terrain/water';
import { WATER_FRAGMENT_SHADER, WATER_VERTEX_SHADER } from './waterShaders';

/**
 * Builds a subdivided [0,1]x[0,1] water tile geometry with TL->BR diagonal triangles
 * for smooth wave displacement and corner height alignment.
 */
export function createWaterTileGeometry(segments = 4): THREE.BufferGeometry {
  const cols = segments + 1;
  const rows = segments + 1;
  const positions = new Float32Array(cols * rows * 3);

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segments;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segments;
      const idx = iy * cols + ix;
      positions[idx * 3] = u;
      positions[idx * 3 + 1] = v;
      positions[idx * 3 + 2] = 0;
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < segments; iy++) {
    for (let ix = 0; ix < segments; ix++) {
      const bl = iy * cols + ix;
      const br = iy * cols + (ix + 1);
      const tl = (iy + 1) * cols + ix;
      const tr = (iy + 1) * cols + (ix + 1);
      indices.push(tl, bl, br, tl, br, tr);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

export interface InstancedWaterResult {
  mesh: THREE.InstancedMesh;
  material: THREE.ShaderMaterial;
  tileCount: number;
  shallowTileCount: number;
  deepTileCount: number;
  dispose: () => void;
}

export interface InstancedWaterChunk {
  mesh: THREE.InstancedMesh;
  tx: number;
  ty: number;
  width: number;
  height: number;
  tileCount: number;
}

export interface ChunkedInstancedWaterResult {
  chunks: InstancedWaterChunk[];
  material: THREE.ShaderMaterial;
  tileCount: number;
  shallowTileCount: number;
  deepTileCount: number;
  dispose: () => void;
}

function createWaterMaterial(
  map: TerrainMapData,
  options?: { showGrid?: boolean; wireframe?: boolean }
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    wireframe: Boolean(options?.wireframe),
    uniforms: {
      uTileSize: { value: TILE_SIZE },
      uMapOffset: { value: new THREE.Vector2(map.offsetX, map.offsetY) },
      uTime: { value: 0 },
      uShowGrid: { value: options?.showGrid ? 1.0 : 0.0 },
      uWireframeTint: { value: options?.wireframe ? 1.0 : 0.0 },
      uSunDirection: { value: new THREE.Vector3(0.45, -0.55, 0.72).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uSkyColor: { value: new THREE.Color('#a4d4f5') },
      uShallowLightColor: { value: new THREE.Color('#3db8c4') },
      uShallowMidColor: { value: new THREE.Color('#1c739e') },
      uDeepColor: { value: new THREE.Color('#0e3d6b') },
      uSunIntensity: { value: 1.45 },
      uWaveScale: { value: 1.0 },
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

function applyWaterInstancedBounds(
  mesh: THREE.InstancedMesh,
  map: TerrainMapData,
  tileCoords: Float32Array,
  waterCornerHeights: Float32Array,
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

    const z0 = waterCornerHeights[i * 4];
    const z1 = waterCornerHeights[i * 4 + 1];
    const z2 = waterCornerHeights[i * 4 + 2];
    const z3 = waterCornerHeights[i * 4 + 3];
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

  // Water vertex shader adds wave displacement up to ±2.2 units
  mesh.boundingBox = new THREE.Box3(
    new THREE.Vector3(minX, minY, minZ - 4),
    new THREE.Vector3(maxX, maxY, maxZ + 4)
  );
  mesh.boundingSphere = new THREE.Sphere();
  mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);
  mesh.frustumCulled = true;
}

export function createInstancedWaterMesh(
  map: TerrainMapData,
  options?: { showGrid?: boolean; wireframe?: boolean }
): InstancedWaterResult {
  const batch = buildWaterInstanceBatch(map);
  const geometry = createWaterTileGeometry(4);

  const safeCount = Math.max(1, batch.tileCount);
  const tileCoords = batch.tileCount > 0 ? batch.tileCoords : new Float32Array(safeCount * 2);
  const waterCorners =
    batch.tileCount > 0 ? batch.waterCornerHeights : new Float32Array(safeCount * 4);
  const groundCorners =
    batch.tileCount > 0 ? batch.groundCornerHeights : new Float32Array(safeCount * 4);
  const layerOffsets =
    batch.tileCount > 0 ? batch.cornerLayerOffsets : new Float32Array(safeCount * 4);
  const waterFlags =
    batch.tileCount > 0 ? batch.cornerWaterFlags : new Float32Array(safeCount * 4);

  geometry.setAttribute('aTileCoord', new THREE.InstancedBufferAttribute(tileCoords, 2));
  geometry.setAttribute(
    'aWaterCornerHeights',
    new THREE.InstancedBufferAttribute(waterCorners, 4)
  );
  geometry.setAttribute(
    'aGroundCornerHeights',
    new THREE.InstancedBufferAttribute(groundCorners, 4)
  );
  geometry.setAttribute(
    'aCornerLayerOffsets',
    new THREE.InstancedBufferAttribute(layerOffsets, 4)
  );
  geometry.setAttribute(
    'aCornerWaterFlags',
    new THREE.InstancedBufferAttribute(waterFlags, 4)
  );

  const material = createWaterMaterial(map, options);

  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, batch.tileCount));
  mesh.count = batch.tileCount;
  mesh.visible = batch.tileCount > 0;
  applyWaterInstancedBounds(mesh, map, tileCoords, waterCorners, batch.tileCount);
  mesh.renderOrder = 2;

  const identity = new THREE.Matrix4();
  for (let i = 0; i < batch.tileCount; i++) {
    mesh.setMatrixAt(i, identity);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    material,
    tileCount: batch.tileCount,
    shallowTileCount: batch.shallowTileCount,
    deepTileCount: batch.deepTileCount,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Creates water terrain split into chunks for frustum culling.
 * Each chunk is a separate InstancedMesh with world-space bounding volume
 * matching the vertex shader transform (uMapOffset + aTileCoord * TILE_SIZE).
 */
export function createInstancedWaterMeshChunked(
  map: TerrainMapData,
  options?: { showGrid?: boolean; wireframe?: boolean; chunkSize?: number }
): ChunkedInstancedWaterResult {
  const { width, height } = getMapDimensionsInTiles(map);
  const chunkSize = Math.max(1, options?.chunkSize ?? 16);
  const material = createWaterMaterial(map, options);
  const geometry = createWaterTileGeometry(4);

  const chunks: InstancedWaterChunk[] = [];
  let totalTileCount = 0;
  let totalShallow = 0;
  let totalDeep = 0;

  for (let cy = 0; cy < height; cy += chunkSize) {
    for (let cx = 0; cx < width; cx += chunkSize) {
      const cw = Math.min(chunkSize, width - cx);
      const ch = Math.min(chunkSize, height - cy);

      const batch = buildWaterInstanceBatch(map, {
        chunkRect: { tx: cx, ty: cy, width: cw, height: ch },
      });

      if (batch.tileCount === 0) continue;

      const chunkGeo = geometry.clone();
      chunkGeo.setAttribute('aTileCoord', new THREE.InstancedBufferAttribute(batch.tileCoords, 2));
      chunkGeo.setAttribute(
        'aWaterCornerHeights',
        new THREE.InstancedBufferAttribute(batch.waterCornerHeights, 4)
      );
      chunkGeo.setAttribute(
        'aGroundCornerHeights',
        new THREE.InstancedBufferAttribute(batch.groundCornerHeights, 4)
      );
      chunkGeo.setAttribute(
        'aCornerLayerOffsets',
        new THREE.InstancedBufferAttribute(batch.cornerLayerOffsets, 4)
      );
      chunkGeo.setAttribute(
        'aCornerWaterFlags',
        new THREE.InstancedBufferAttribute(batch.cornerWaterFlags, 4)
      );

      // Position the chunk mesh at origin; shader uses uMapOffset + aTileCoord * TILE_SIZE
      // for world position. Assign explicit chunk bounds so frustum culling is accurate.
      const mesh = new THREE.InstancedMesh(chunkGeo, material, Math.max(1, batch.tileCount));
      mesh.count = batch.tileCount;
      mesh.renderOrder = 2;
      mesh.position.set(0, 0, 0);
      mesh.updateMatrixWorld();
      applyWaterInstancedBounds(
        mesh,
        map,
        batch.tileCoords,
        batch.waterCornerHeights,
        batch.tileCount
      );

      const identity = new THREE.Matrix4();
      for (let i = 0; i < batch.tileCount; i++) {
        mesh.setMatrixAt(i, identity);
      }
      mesh.instanceMatrix.needsUpdate = true;

      totalTileCount += batch.tileCount;
      totalShallow += batch.shallowTileCount;
      totalDeep += batch.deepTileCount;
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
    material,
    tileCount: totalTileCount,
    shallowTileCount: totalShallow,
    deepTileCount: totalDeep,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      for (const chunk of chunks) {
        chunk.mesh.geometry.dispose();
      }
    },
  };
}
