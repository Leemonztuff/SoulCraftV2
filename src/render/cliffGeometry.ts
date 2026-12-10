/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  CliffAndRampLayout,
  CliffPlacement,
  RampPlacement,
  layerToWorldZ,
  parseCliffSignature,
} from '../terrain/cliffs';
import { generateCliffRockTexturesCached } from '../terrain/proceduralTextures';
import { TextureMappingTable } from '../terrain/textureRegistry';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';
import { CLIFF_FRAGMENT_SHADER, CLIFF_VERTEX_SHADER } from './cliffShaders';

export const CLIFF_LEVEL_WORLD_HEIGHT = 128;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2D(ix: number, iy: number, seed: number): number {
  const v = Math.sin(ix * 127.1 + iy * 311.7 + seed * 73.1) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Shift-invariant cliff edge profile between corner offset c0 (at t=0) and c1 (at t=1).
 * When c0 === c1, returns flat constant c0 * 128 so edges meet flat ground tiles seamlessly.
 * When c0 !== c1, evaluates a steep stepped rock profile symmetric in (c0, c1) so
 * adjacent cliff tiles sharing the edge produce identical Z coordinates.
 */
export function evaluateCliffEdgeZ(c0: number, c1: number, t: number): number {
  if (c0 === c1) {
    return c0 * CLIFF_LEVEL_WORLD_HEIGHT;
  }

  const delta = Math.abs(c1 - c0);
  // Steep S-curve cliff wall symmetric under edge reversal (evaluateCliffEdgeZ(c0,c1,t) == evaluateCliffEdgeZ(c1,c0,1-t))
  let s = smoothstep(0.16, 0.84, t);
  if (delta >= 2) {
    s = smoothstep(0.1, 0.42, t) * 0.5 + smoothstep(0.58, 0.9, t) * 0.5;
  }

  // Antisymmetric ridge bump (ridge(1 - t) == -ridge(t)) vanishing at t=0 and t=1
  const ridge = Math.sin(Math.PI * t) * Math.sin(Math.PI * 2.0 * t) * 4.5;
  return lerp(c0, c1, s) * CLIFF_LEVEL_WORLD_HEIGHT + (c1 > c0 ? ridge : -ridge);
}

/**
 * Evaluates local cliff height Z at (u, v) in [0, 1] x [0, 1] using a Coons patch
 * of the 4 boundary curves plus interior rock relief driven by cliffVariation.
 */
export function evaluateCliffSurfaceZ(
  offTL: number,
  offTR: number,
  offBR: number,
  offBL: number,
  u: number,
  v: number,
  variation = 0
): number {
  const zBot = evaluateCliffEdgeZ(offBL, offBR, u);
  const zTop = evaluateCliffEdgeZ(offTL, offTR, u);
  const zLeft = evaluateCliffEdgeZ(offBL, offTL, v);
  const zRight = evaluateCliffEdgeZ(offBR, offTR, v);

  const zBil =
    lerp(lerp(offBL, offBR, u), lerp(offTL, offTR, u), v) * CLIFF_LEVEL_WORLD_HEIGHT;

  const coons = lerp(zBot, zTop, v) + lerp(zLeft, zRight, u) - zBil;

  // Interior craggy rock protrusion (strictly 0 on all 4 edges u=0, u=1, v=0, v=1)
  const edgeMask = 16.0 * u * (1.0 - u) * v * (1.0 - v);
  const maxSpan =
    Math.max(offTL, offTR, offBR, offBL) - Math.min(offTL, offTR, offBR, offBL);
  const crag =
    (hash2D(Math.round(u * 8), Math.round(v * 8), variation + 11) - 0.5) * 18.0 +
    Math.sin(u * Math.PI * 3.0 + variation) * Math.cos(v * Math.PI * 2.0) * 6.0;

  return coons + edgeMask * (maxSpan > 0 ? 1 : 0) * crag * 0.45;
}

/**
 * Generates a gap-free procedural BufferGeometry in [0,1]x[0,1] local coordinates
 * for a given 4-character cliff signature and variation.
 */
export function buildCliffSignatureGeometry(
  signature: string,
  variation: number,
  segments = 8
): THREE.BufferGeometry {
  const [offTL, offTR, offBR, offBL] = parseCliffSignature(signature);
  const cols = segments + 1;
  const rows = segments + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const wallFactors = new Float32Array(vertCount);

  const edgeWall = (c0: number, c1: number, t: number) =>
    c0 === c1 ? 0 : smoothstep(0.05, 0.22, t) * (1 - smoothstep(0.78, 0.95, t));

  const maxSpan =
    Math.max(offTL, offTR, offBR, offBL) - Math.min(offTL, offTR, offBR, offBL);

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segments;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segments;
      const idx = iy * cols + ix;
      const z = evaluateCliffSurfaceZ(offTL, offTR, offBR, offBL, u, v, variation);

      positions[idx * 3] = u;
      positions[idx * 3 + 1] = v;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      const wBot = edgeWall(offBL, offBR, u);
      const wTop = edgeWall(offTL, offTR, u);
      const wLeft = edgeWall(offBL, offTL, v);
      const wRight = edgeWall(offBR, offTR, v);
      const interior = maxSpan > 0 ? 16 * u * (1 - u) * v * (1 - v) : 0;
      wallFactors[idx] = Math.min(
        1,
        Math.max(lerp(wBot, wTop, v), lerp(wLeft, wRight, u), interior)
      );
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < segments; iy++) {
    for (let ix = 0; ix < segments; ix++) {
      const bl = iy * cols + ix;
      const br = iy * cols + (ix + 1);
      const tl = (iy + 1) * cols + ix;
      const tr = (iy + 1) * cols + (ix + 1);
      // TL-to-BR diagonal
      indices.push(tl, bl, br, tl, br, tr);
    }
  }

  // Compute world-scaled normals cleanly before normalizing to [0, 1] x [0, 1] space
  const scaledPositions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    scaledPositions[i * 3] = positions[i * 3] * TILE_SIZE;
    scaledPositions[i * 3 + 1] = positions[i * 3 + 1] * TILE_SIZE;
    scaledPositions[i * 3 + 2] = positions[i * 3 + 2];
  }

  const worldNormGeom = new THREE.BufferGeometry();
  worldNormGeom.setAttribute('position', new THREE.BufferAttribute(scaledPositions, 3));
  worldNormGeom.setIndex(indices);
  worldNormGeom.computeVertexNormals();
  const normals = worldNormGeom.getAttribute('normal').array as Float32Array;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('aWallFactor', new THREE.BufferAttribute(wallFactors, 1));
  geometry.setIndex(indices);
  worldNormGeom.dispose();

  return geometry;
}

/**
 * Evaluates local Z for a 2-tile ramp piece (slope or flank) over normalized u, v in [0, 1].
 */
export function buildRampPieceGeometry(ramp: RampPlacement, segmentsU = 8, segmentsV = 16): THREE.BufferGeometry {
  const isVert = ramp.orientation === 'vertical';
  const segX = isVert ? segmentsU : segmentsV;
  const segY = isVert ? segmentsV : segmentsU;
  const spanX = isVert ? 1 : 2;
  const spanY = isVert ? 2 : 1;

  const cols = segX + 1;
  const rows = segY + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const wallFactors = new Float32Array(vertCount);

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix < cols; ix++) {
      const u = ix / segX;
      const idx = iy * cols + ix;

      // Normalized coordinate along the ramp travel direction (0 = low end, 1 = high end)
      let travel = isVert ? v : u;
      if (ramp.highSide === 'south' || ramp.highSide === 'west') {
        travel = 1.0 - travel;
      }

      const rampZ = smoothstep(0.04, 0.96, travel) * CLIFF_LEVEL_WORLD_HEIGHT;
      let z = rampZ;
      let wall = 0.0;

      if (ramp.kind === 'flank') {
        // Cross coordinate w = 0 on negative side, 1 on positive side
        const cross = isVert ? u : v;
        const rampWeight = ramp.rampOnPositiveSide ? cross : 1.0 - cross;

        // Cliff wall half evaluated in the positive (+v or +u) edge direction to match adjacent 1x1 cliff tiles
        const edgeCoord = isVert ? v : u;
        const [off0, off1, off2] = ramp.cliffWallOffsets;
        const cliffWallZ =
          edgeCoord < 0.5
            ? evaluateCliffEdgeZ(off0, off1, edgeCoord * 2.0)
            : evaluateCliffEdgeZ(off1, off2, (edgeCoord - 0.5) * 2.0);

        const cliffWeight = 1.0 - smoothstep(0.05, 0.95, rampWeight);
        z = lerp(cliffWallZ, rampZ, 1.0 - cliffWeight);

        const halfT = edgeCoord < 0.5 ? edgeCoord * 2.0 : (edgeCoord - 0.5) * 2.0;
        const cStart = edgeCoord < 0.5 ? off0 : off1;
        const cEnd = edgeCoord < 0.5 ? off1 : off2;
        if (cStart !== cEnd) {
          wall = cliffWeight * smoothstep(0.05, 0.22, halfT) * (1 - smoothstep(0.78, 0.95, halfT));
        }
      }

      positions[idx * 3] = u;
      positions[idx * 3 + 1] = v;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      wallFactors[idx] = wall;
    }
  }

  const indices: number[] = [];
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const bl = iy * cols + ix;
      const br = iy * cols + (ix + 1);
      const tl = (iy + 1) * cols + ix;
      const tr = (iy + 1) * cols + (ix + 1);
      indices.push(tl, bl, br, tl, br, tr);
    }
  }

  const scaledPositions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    scaledPositions[i * 3] = positions[i * 3] * spanX * TILE_SIZE;
    scaledPositions[i * 3 + 1] = positions[i * 3 + 1] * spanY * TILE_SIZE;
    scaledPositions[i * 3 + 2] = positions[i * 3 + 2];
  }

  const worldNormGeom = new THREE.BufferGeometry();
  worldNormGeom.setAttribute('position', new THREE.BufferAttribute(scaledPositions, 3));
  worldNormGeom.setIndex(indices);
  worldNormGeom.computeVertexNormals();
  const normals = worldNormGeom.getAttribute('normal').array as Float32Array;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('aWallFactor', new THREE.BufferAttribute(wallFactors, 1));
  geometry.setIndex(indices);
  worldNormGeom.dispose();

  return geometry;
}

export async function createCliffRockDataArrayTexture(
  cliffTextureIds: string[],
  textureTable?: TextureMappingTable
): Promise<THREE.DataArrayTexture> {
  const { textures, size } = await generateCliffRockTexturesCached(
    cliffTextureIds,
    128,
    textureTable
  );
  const depth = Math.max(1, textures.length);
  const layerByteSize = size * size * 4;
  const stacked = new Uint8Array(layerByteSize * depth);

  for (let i = 0; i < textures.length; i++) {
    stacked.set(textures[i].data, i * layerByteSize);
  }

  const texture = new THREE.DataArrayTexture(stacked, size, size, depth);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export interface CliffAndRampRenderGroup {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  cliffRockArray: THREE.DataArrayTexture;
  cliffCount: number;
  rampCount: number;
  drawCallCount: number;
  dispose: () => void;
}

export async function createCliffAndRampRenderGroup(
  map: TerrainMapData,
  layout: CliffAndRampLayout,
  groundAtlasArray: THREE.DataArrayTexture,
  options?: {
    showGrid?: boolean;
    wireframe?: boolean;
    groundCapLayer?: number;
    textureTable?: TextureMappingTable;
    cachedCliffRockArray?: THREE.DataArrayTexture;
  }
): Promise<CliffAndRampRenderGroup> {
  const ownsCliffArray = !options?.cachedCliffRockArray;
  const cliffRockArray =
    options?.cachedCliffRockArray ??
    (await createCliffRockDataArrayTexture(map.cliffTextures, options?.textureTable));
  const group = new THREE.Group();

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: CLIFF_VERTEX_SHADER,
    fragmentShader: CLIFF_FRAGMENT_SHADER,
    wireframe: Boolean(options?.wireframe),
    uniforms: {
      uTileSize: { value: TILE_SIZE },
      uUseInstanceAttrs: { value: 1.0 },
      uCliffRockArray: { value: cliffRockArray },
      uGroundAtlasArray: { value: groundAtlasArray },
      uGroundLayerIndex: { value: options?.groundCapLayer ?? 0.0 },
      uShowGrid: { value: options?.showGrid ? 1.0 : 0.0 },
      uWireframeTint: { value: options?.wireframe ? 1.0 : 0.0 },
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

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const identity = new THREE.Matrix4();
  let drawCallCount = 0;

  // 1. Group cliff placements by (signature, variation) -> 1 InstancedMesh per unique piece
  const groupedCliffs = new Map<string, CliffPlacement[]>();
  for (const cliff of layout.cliffs) {
    const key = `${cliff.signature}:${cliff.cliffVariation}`;
    const list = groupedCliffs.get(key);
    if (list) list.push(cliff);
    else groupedCliffs.set(key, [cliff]);
  }

  for (const [key, list] of groupedCliffs) {
    const [sig, varStr] = key.split(':');
    const geom = buildCliffSignatureGeometry(sig, Number(varStr), 8);
    geometriesToDispose.push(geom);

    const n = list.length;
    const placements = new Float32Array(n * 4);
    const cornerDevs = new Float32Array(n * 4);
    const midDevs = new Float32Array(n * 2);
    const spanScales = new Float32Array(n * 2);
    const isSlopeFlags = new Float32Array(n);
    const cornerGroundTex = new Float32Array(n * 4);
    const midGroundTex = new Float32Array(n * 2);
    const maxGroundIdx = Math.max(0, map.groundTextures.length - 1);

    for (let i = 0; i < n; i++) {
      const c = list[i];
      placements[i * 4] = map.offsetX + c.tx * TILE_SIZE;
      placements[i * 4 + 1] = map.offsetY + c.ty * TILE_SIZE;
      placements[i * 4 + 2] = layerToWorldZ(c.baseLayer);
      placements[i * 4 + 3] = Math.min(c.cliffTexture, Math.max(0, map.cliffTextures.length - 1));

      cornerDevs[i * 4] = c.devTL;
      cornerDevs[i * 4 + 1] = c.devTR;
      cornerDevs[i * 4 + 2] = c.devBR;
      cornerDevs[i * 4 + 3] = c.devBL;

      midDevs[i * 2] = 0.0;
      midDevs[i * 2 + 1] = 0.0;
      spanScales[i * 2] = 1.0;
      spanScales[i * 2 + 1] = 1.0;
      isSlopeFlags[i] = 0.0;

      cornerGroundTex[i * 4] = Math.min(c.texTL, maxGroundIdx);
      cornerGroundTex[i * 4 + 1] = Math.min(c.texTR, maxGroundIdx);
      cornerGroundTex[i * 4 + 2] = Math.min(c.texBR, maxGroundIdx);
      cornerGroundTex[i * 4 + 3] = Math.min(c.texBL, maxGroundIdx);
      midGroundTex[i * 2] = Math.min(c.topGroundTexture, maxGroundIdx);
      midGroundTex[i * 2 + 1] = Math.min(c.topGroundTexture, maxGroundIdx);
    }

    geom.setAttribute('aPlacement', new THREE.InstancedBufferAttribute(placements, 4));
    geom.setAttribute('aCornerDevs', new THREE.InstancedBufferAttribute(cornerDevs, 4));
    geom.setAttribute('aMidDevs', new THREE.InstancedBufferAttribute(midDevs, 2));
    geom.setAttribute('aSpanScale', new THREE.InstancedBufferAttribute(spanScales, 2));
    geom.setAttribute('aIsInstanced', new THREE.InstancedBufferAttribute(isSlopeFlags, 1));
    geom.setAttribute('aCornerGroundTex', new THREE.InstancedBufferAttribute(cornerGroundTex, 4));
    geom.setAttribute('aMidGroundTex', new THREE.InstancedBufferAttribute(midGroundTex, 2));

    const mesh = new THREE.InstancedMesh(geom, material, n);
    mesh.count = n;
    mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, identity);
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    drawCallCount++;
  }

  // 2. Render 2-tile ramps (slopes and flanks) instanced by orientation/kind/side/wallOffsets
  const groupedRamps = new Map<string, RampPlacement[]>();
  for (const r of layout.ramps) {
    const key = `${r.orientation}:${r.kind}:${r.highSide}:${r.rampOnPositiveSide ? 1 : 0}:${r.cliffWallOffsets.join('')}`;
    const list = groupedRamps.get(key);
    if (list) list.push(r);
    else groupedRamps.set(key, [r]);
  }

  for (const list of groupedRamps.values()) {
    const sample = list[0];
    const geom = buildRampPieceGeometry(sample);
    geometriesToDispose.push(geom);

    const n = list.length;
    const placements = new Float32Array(n * 4);
    const cornerDevs = new Float32Array(n * 4);
    const midDevs = new Float32Array(n * 2);
    const spanScales = new Float32Array(n * 2);
    const isSlopeFlags = new Float32Array(n);
    const cornerGroundTex = new Float32Array(n * 4);
    const midGroundTex = new Float32Array(n * 2);
    const maxGroundIdx = Math.max(0, map.groundTextures.length - 1);

    for (let i = 0; i < n; i++) {
      const r = list[i];
      placements[i * 4] = map.offsetX + r.tx * TILE_SIZE;
      placements[i * 4 + 1] = map.offsetY + r.ty * TILE_SIZE;
      placements[i * 4 + 2] = layerToWorldZ(r.baseLayer);
      placements[i * 4 + 3] = Math.min(r.cliffTexture, Math.max(0, map.cliffTextures.length - 1));

      cornerDevs[i * 4] = r.cornerDevTL;
      cornerDevs[i * 4 + 1] = r.cornerDevTR;
      cornerDevs[i * 4 + 2] = r.cornerDevBR;
      cornerDevs[i * 4 + 3] = r.cornerDevBL;

      midDevs[i * 2] = r.midDevA;
      midDevs[i * 2 + 1] = r.midDevB;
      spanScales[i * 2] = r.orientation === 'vertical' ? 1.0 : 2.0;
      spanScales[i * 2 + 1] = r.orientation === 'vertical' ? 2.0 : 1.0;
      isSlopeFlags[i] = r.kind === 'slope' ? 1.0 : 0.0;

      cornerGroundTex[i * 4] = Math.min(r.texTL, maxGroundIdx);
      cornerGroundTex[i * 4 + 1] = Math.min(r.texTR, maxGroundIdx);
      cornerGroundTex[i * 4 + 2] = Math.min(r.texBR, maxGroundIdx);
      cornerGroundTex[i * 4 + 3] = Math.min(r.texBL, maxGroundIdx);
      midGroundTex[i * 2] = Math.min(r.midTexA, maxGroundIdx);
      midGroundTex[i * 2 + 1] = Math.min(r.midTexB, maxGroundIdx);
    }

    geom.setAttribute('aPlacement', new THREE.InstancedBufferAttribute(placements, 4));
    geom.setAttribute('aCornerDevs', new THREE.InstancedBufferAttribute(cornerDevs, 4));
    geom.setAttribute('aMidDevs', new THREE.InstancedBufferAttribute(midDevs, 2));
    geom.setAttribute('aSpanScale', new THREE.InstancedBufferAttribute(spanScales, 2));
    geom.setAttribute('aIsInstanced', new THREE.InstancedBufferAttribute(isSlopeFlags, 1));
    geom.setAttribute('aCornerGroundTex', new THREE.InstancedBufferAttribute(cornerGroundTex, 4));
    geom.setAttribute('aMidGroundTex', new THREE.InstancedBufferAttribute(midGroundTex, 2));

    const mesh = new THREE.InstancedMesh(geom, material, n);
    mesh.count = n;
    mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, identity);
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    drawCallCount++;
  }

  return {
    group,
    material,
    cliffRockArray,
    cliffCount: layout.cliffs.length,
    rampCount: layout.ramps.length,
    drawCallCount,
    dispose: () => {
      for (const g of geometriesToDispose) g.dispose();
      material.dispose();
      if (ownsCliffArray) {
        cliffRockArray.dispose();
      }
    },
  };
}
