/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';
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

  const material = new THREE.ShaderMaterial({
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
      uSunColor: { value: new THREE.Color('#fff1d6') },
      uSkyColor: { value: new THREE.Color('#9ec4e8') },
      uShallowLightColor: { value: new THREE.Color('#3db8c4') },
      uShallowMidColor: { value: new THREE.Color('#1c739e') },
      uDeepColor: { value: new THREE.Color('#0e3d6b') },
    },
  });

  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, batch.tileCount));
  mesh.count = batch.tileCount;
  mesh.visible = batch.tileCount > 0;
  mesh.frustumCulled = false;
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
