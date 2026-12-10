/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export interface MdxTextureRef {
  replaceableId: number;
  path: string;
  flags: number;
}

export interface MdxMaterialLayer {
  filterMode: number; // 0=None, 1=Transparent, 2=Blend, 3=Additive, 4=AddAlpha, 5=Modulate
  textureId: number;
  alpha: number;
}

export interface MdxEmitterMetadata {
  name: string;
  kind: 'PRE2' | 'RIBB';
  emissionRate: number;
  speed: number;
  lifeSpan: number;
}

export interface MdxParsedModel {
  name: string;
  object: THREE.Object3D;
  vertexCount: number;
  triangleCount: number;
  texturePaths: string[];
  emitters: MdxEmitterMetadata[];
}

class BinaryReader {
  private view: DataView;
  private bytes: Uint8Array;
  offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  readAscii(len: number): string {
    let out = '';
    const end = Math.min(this.bytes.byteLength, this.offset + len);
    for (let i = this.offset; i < end; i++) {
      out += String.fromCharCode(this.bytes[i]);
    }
    this.offset += len;
    return out;
  }

  peekAscii(len: number): string {
    let out = '';
    const end = Math.min(this.bytes.byteLength, this.offset + len);
    for (let i = this.offset; i < end; i++) {
      out += String.fromCharCode(this.bytes[i]);
    }
    return out;
  }

  readUint16(): number {
    if (this.offset + 2 > this.bytes.byteLength) return 0;
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readUint32(): number {
    if (this.offset + 4 > this.bytes.byteLength) return 0;
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readFloat32(): number {
    if (this.offset + 4 > this.bytes.byteLength) return 0;
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }
}

function resolveTextureFromMap(
  texPath: string,
  textureLookup?: Map<string, THREE.Texture>
): THREE.Texture | null {
  if (!textureLookup || textureLookup.size === 0 || !texPath) return null;
  const clean = texPath.replace(/\\/g, '/').toLowerCase();
  const base = clean.split('/').pop() ?? clean;
  const baseNoExt = base.replace(/\.[^/.]+$/, '');

  for (const [k, tex] of textureLookup.entries()) {
    const kl = k.replace(/\\/g, '/').toLowerCase();
    const kb = kl.split('/').pop() ?? kl;
    const kbNoExt = kb.replace(/\.[^/.]+$/, '');
    if (kl === clean || kb === base || kbNoExt === baseNoExt) {
      return tex;
    }
  }
  return null;
}

function parseGeosetRange(
  r: BinaryReader,
  bytes: Uint8Array,
  endOffset: number
): {
  positions: Float32Array | null;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  indices: Uint16Array | null;
  materialId: number;
} {
  let positions: Float32Array | null = null;
  let normals: Float32Array | null = null;
  let uvs: Float32Array | null = null;
  let indices: Uint16Array | null = null;
  let materialId = 0;

  while (r.offset + 4 <= endOffset && r.offset < bytes.byteLength) {
    const tag = r.readAscii(4);
    if (tag === 'VRTX') {
      const count = r.readUint32();
      const safeCount = Math.min(count, Math.floor((endOffset - r.offset) / 12));
      const posArr = new Float32Array(safeCount * 3);
      for (let i = 0; i < safeCount; i++) {
        posArr[i * 3] = r.readFloat32();
        posArr[i * 3 + 1] = r.readFloat32();
        posArr[i * 3 + 2] = r.readFloat32();
      }
      positions = posArr;
    } else if (tag === 'NRMS') {
      const count = r.readUint32();
      const safeCount = Math.min(count, Math.floor((endOffset - r.offset) / 12));
      const nrmArr = new Float32Array(safeCount * 3);
      for (let i = 0; i < safeCount; i++) {
        nrmArr[i * 3] = r.readFloat32();
        nrmArr[i * 3 + 1] = r.readFloat32();
        nrmArr[i * 3 + 2] = r.readFloat32();
      }
      normals = nrmArr;
    } else if (tag === 'PTYP' || tag === 'PCNT') {
      const count = r.readUint32();
      r.offset = Math.min(endOffset, r.offset + count * 4);
    } else if (tag === 'PVTX' || tag === 'PRIM') {
      const count = r.readUint32();
      const safeCount = Math.min(count, Math.floor((endOffset - r.offset) / 2));
      const idxArr = new Uint16Array(safeCount);
      for (let i = 0; i < safeCount; i++) {
        idxArr[i] = r.readUint16();
      }
      indices = idxArr;
    } else if (tag === 'GNDX') {
      const count = r.readUint32();
      r.offset = Math.min(endOffset, r.offset + count);
    } else if (tag === 'MTGC') {
      const count = r.readUint32();
      r.offset = Math.min(endOffset, r.offset + count * 4);
    } else if (tag === 'MATS') {
      const count = r.readUint32();
      r.offset = Math.min(endOffset, r.offset + count * 4);
      if (r.offset + 4 <= endOffset) {
        materialId = r.readUint32();
      }
      // Skip selection group + flags + bounds (28 bytes) if present
      r.offset = Math.min(endOffset, r.offset + 28);
      // Skip sequence extents if any until UVAS
      while (r.offset + 4 <= endOffset) {
        const nextTag = r.peekAscii(4);
        if (nextTag === 'UVAS' || nextTag === 'UVBS') break;
        r.offset += 4;
      }
    } else if (tag === 'UVAS') {
      r.readUint32(); // uvSetCount
    } else if (tag === 'UVBS') {
      const count = r.readUint32();
      const safeCount = Math.min(count, Math.floor((endOffset - r.offset) / 8));
      const uvArr = new Float32Array(safeCount * 2);
      for (let i = 0; i < safeCount; i++) {
        uvArr[i * 2] = r.readFloat32();
        uvArr[i * 2 + 1] = 1 - r.readFloat32();
      }
      if (!uvs) uvs = uvArr;
    } else {
      // Fallback for custom chunk-style subtags
      const subLen = r.readUint32();
      if (subLen > 0 && r.offset + subLen <= endOffset) {
        r.offset += subLen;
      } else {
        break;
      }
    }
  }

  return { positions, normals, uvs, indices, materialId };
}

/**
 * Parses Warcraft III .mdx model file bytes into a Three.js Group.
 * Supports textures (TEXS), material blend modes (MTLS), multi-geoset meshes,
 * UVs (UVBS), and inspects PRE2 / RIBB emitter chunks.
 */
export function parseMdxModel(
  bytes: Uint8Array,
  options?: { textureLookup?: Map<string, THREE.Texture> }
): MdxParsedModel {
  const r = new BinaryReader(bytes);
  const magic = r.readAscii(4);
  if (magic !== 'MDLX') {
    throw new Error(`Archivo .mdx inválido: se esperaba "MDLX", se recibió "${magic}".`);
  }

  const group = new THREE.Group();
  let totalVertices = 0;
  let totalTriangles = 0;
  let modelName = 'Modelo MDX';
  const textures: MdxTextureRef[] = [];
  const materials: MdxMaterialLayer[] = [];
  const emitters: MdxEmitterMetadata[] = [];

  while (r.offset < bytes.byteLength) {
    if (r.offset + 8 > bytes.byteLength) break;
    const chunkTag = r.readAscii(4);
    const chunkSize = r.readUint32();
    const chunkEnd = Math.min(bytes.byteLength, r.offset + chunkSize);

    if (chunkTag === 'MODL') {
      const name = r.readAscii(Math.min(80, chunkSize));
      modelName = name.replace(/\0/g, '').trim() || 'Modelo MDX';
      r.offset = chunkEnd;
    } else if (chunkTag === 'TEXS') {
      // Each TEXS entry is 268 bytes: uint32 replaceableId, char[260] path, uint32 flags
      while (r.offset + 268 <= chunkEnd) {
        const replaceableId = r.readUint32();
        const rawPath = r.readAscii(260);
        const flags = r.readUint32();
        const cleanPath = rawPath.replace(/\0.*$/g, '').trim();
        textures.push({ replaceableId, path: cleanPath, flags });
      }
      r.offset = chunkEnd;
    } else if (chunkTag === 'MTLS') {
      while (r.offset + 12 <= chunkEnd) {
        const mtlStart = r.offset;
        const incSize = r.readUint32();
        const mtlEnd = Math.min(chunkEnd, mtlStart + Math.max(12, incSize));
        r.offset = Math.min(mtlEnd, mtlStart + 12); // priorityPlane + flags
        if (r.peekAscii(4) === 'LAYS') {
          r.offset += 4;
          const layerCount = r.readUint32();
          let chosenLayer: MdxMaterialLayer = { filterMode: 0, textureId: 0, alpha: 1 };
          for (let li = 0; li < layerCount && r.offset + 28 <= mtlEnd; li++) {
            const lStart = r.offset;
            const lSize = r.readUint32();
            const filterMode = r.readUint32();
            r.readUint32(); // shadingFlags
            const textureId = r.readUint32();
            r.readUint32(); // textureAnimId
            r.readUint32(); // coordId
            const alpha = r.readFloat32();
            if (li === 0) {
              chosenLayer = { filterMode, textureId, alpha };
            }
            r.offset = Math.min(mtlEnd, lStart + Math.max(28, lSize));
          }
          materials.push(chosenLayer);
        } else {
          materials.push({ filterMode: 0, textureId: 0, alpha: 1 });
        }
        r.offset = mtlEnd;
      }
      r.offset = chunkEnd;
    } else if (chunkTag === 'PRE2' || chunkTag === 'RIBB') {
      while (r.offset + 96 <= chunkEnd) {
        const itemStart = r.offset;
        const incSize = r.readUint32();
        const itemEnd = Math.min(chunkEnd, itemStart + Math.max(96, incSize));
        // Node header starts with inclusiveSize (4) + name (80)
        const nodeInc = r.readUint32();
        const nodeName = r.readAscii(80).replace(/\0.*$/g, '').trim() || chunkTag;
        r.offset = Math.min(itemEnd, itemStart + 4 + Math.max(88, nodeInc));
        const speed = r.offset + 4 <= itemEnd ? r.readFloat32() : 100;
        if (chunkTag === 'PRE2') {
          r.offset = Math.min(itemEnd, r.offset + 12); // variation, latitude, gravity
          const lifeSpan = r.offset + 4 <= itemEnd ? r.readFloat32() : 1;
          const emissionRate = r.offset + 4 <= itemEnd ? r.readFloat32() : 10;
          emitters.push({ name: nodeName, kind: 'PRE2', emissionRate, speed, lifeSpan });
        } else {
          emitters.push({ name: nodeName, kind: 'RIBB', emissionRate: 15, speed, lifeSpan: 0.6 });
        }
        r.offset = itemEnd;
      }
      r.offset = chunkEnd;
    } else if (chunkTag === 'GEOS') {
      const startPeek = r.peekAscii(4);
      const isSimpleFlatChunk = startPeek === 'VRTX';

      const buildGeosetMesh = (parsed: ReturnType<typeof parseGeosetRange>) => {
        if (!parsed.positions || parsed.positions.length === 0) return;
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3));
        if (parsed.normals && parsed.normals.length === parsed.positions.length) {
          geom.setAttribute('normal', new THREE.BufferAttribute(parsed.normals, 3));
        }
        if (parsed.uvs && parsed.uvs.length >= (parsed.positions.length / 3) * 2) {
          geom.setAttribute('uv', new THREE.BufferAttribute(parsed.uvs, 2));
        }

        if (parsed.indices && parsed.indices.length > 0) {
          geom.setIndex(Array.from(parsed.indices));
        } else {
          const triCount = Math.floor(parsed.positions.length / 3 / 3) * 3;
          const idx = new Uint16Array(triCount);
          for (let i = 0; i < triCount; i++) idx[i] = i;
          geom.setIndex(Array.from(idx));
        }
        if (!parsed.normals) {
          geom.computeVertexNormals();
        }

        const layer = materials[parsed.materialId];
        const texRef = layer ? textures[layer.textureId] : textures[0];
        const resolvedTex = texRef ? resolveTextureFromMap(texRef.path, options?.textureLookup) : null;
        const isAdditive = layer ? layer.filterMode === 3 || layer.filterMode === 4 : false;
        const isTransparent = layer ? layer.filterMode >= 1 : false;

        let mat: THREE.Material;
        if (resolvedTex) {
          mat = new THREE.MeshBasicMaterial({
            map: resolvedTex,
            transparent: isTransparent,
            blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
            depthWrite: !isAdditive,
            side: THREE.DoubleSide,
          });
        } else {
          mat = new THREE.MeshStandardMaterial({
            color: isAdditive ? '#fbbf24' : '#38bdf8',
            emissive: isAdditive ? '#f97316' : '#000000',
            emissiveIntensity: isAdditive ? 0.65 : 0,
            roughness: 0.55,
            metalness: 0.15,
            transparent: isAdditive,
            blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending,
            side: THREE.DoubleSide,
          });
        }

        const mesh = new THREE.Mesh(geom, mat);
        group.add(mesh);
        totalVertices += parsed.positions.length / 3;
        totalTriangles += (geom.index ? geom.index.count : 0) / 3;
      };

      if (isSimpleFlatChunk) {
        buildGeosetMesh(parseGeosetRange(r, bytes, chunkEnd));
      } else {
        while (r.offset + 8 < chunkEnd) {
          const geoStart = r.offset;
          const incSize = r.readUint32();
          if (incSize < 8 || geoStart + incSize > chunkEnd + 4) break;
          const geoEnd = Math.min(chunkEnd, geoStart + incSize);
          buildGeosetMesh(parseGeosetRange(r, bytes, geoEnd));
          r.offset = geoEnd;
        }
      }
      r.offset = chunkEnd;
    } else {
      r.offset = chunkEnd;
    }
  }

  if (group.children.length === 0) {
    const boxGeo = new THREE.BoxGeometry(32, 32, 32);
    boxGeo.translate(0, 0, 16);
    const boxMat = new THREE.MeshLambertMaterial({ color: '#f59e0b' });
    group.add(new THREE.Mesh(boxGeo, boxMat));
    totalVertices = 24;
    totalTriangles = 12;
  }

  return {
    name: modelName,
    object: group,
    vertexCount: totalVertices,
    triangleCount: totalTriangles,
    texturePaths: textures.map((t) => t.path).filter(Boolean),
    emitters,
  };
}
