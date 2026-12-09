/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export interface MdxParsedModel {
  name: string;
  object: THREE.Object3D;
  vertexCount: number;
  triangleCount: number;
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

  readUint16(): number {
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readUint32(): number {
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readFloat32(): number {
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }
}

/**
 * Parses Warcraft III .mdx model file bytes into a Three.js Group.
 */
export function parseMdxModel(bytes: Uint8Array): MdxParsedModel {
  const r = new BinaryReader(bytes);
  const magic = r.readAscii(4);
  if (magic !== 'MDLX') {
    throw new Error(`Archivo .mdx inválido: se esperaba "MDLX", se recibió "${magic}".`);
  }

  const group = new THREE.Group();
  let totalVertices = 0;
  let totalTriangles = 0;
  let modelName = 'Modelo MDX';

  while (r.offset < bytes.byteLength) {
    if (r.offset + 8 > bytes.byteLength) break;
    const chunkTag = r.readAscii(4);
    const chunkSize = r.readUint32();
    const chunkEnd = r.offset + chunkSize;

    if (chunkTag === 'MODL') {
      const name = r.readAscii(Math.min(80, chunkSize));
      modelName = name.replace(/\0/g, '').trim() || 'Modelo MDX';
      r.offset = chunkEnd;
    } else if (chunkTag === 'GEOS') {
      let positions: Float32Array | null = null;
      let indices: Uint16Array | null = null;

      while (r.offset < chunkEnd && r.offset < bytes.byteLength) {
        if (r.offset + 8 > chunkEnd) break;
        const subTag = r.readAscii(4);
        const subLen = r.readUint32();
        const subEnd = r.offset + subLen;

        if (subTag === 'VRTX') {
          const count = Math.floor(subLen / 12);
          const posArr = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) {
            if (r.offset + 12 > bytes.byteLength) break;
            posArr[i * 3] = r.readFloat32();
            posArr[i * 3 + 1] = r.readFloat32();
            posArr[i * 3 + 2] = r.readFloat32();
          }
          positions = posArr;
        } else if (subTag === 'PRIM') {
          const indexCount = r.readUint32();
          const idxArr = new Uint16Array(indexCount);
          for (let i = 0; i < indexCount; i++) {
            if (r.offset + 2 > bytes.byteLength) break;
            idxArr[i] = r.readUint16();
          }
          indices = idxArr;
        } else {
          r.offset = Math.min(subEnd, chunkEnd);
        }
      }

      if (positions && positions.length > 0) {
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        if (indices && indices.length > 0) {
          geom.setIndex(Array.from(indices));
        } else {
          const triCount = Math.floor(positions.length / 3 / 3) * 3;
          const idx = new Uint16Array(triCount);
          for (let i = 0; i < triCount; i++) idx[i] = i;
          geom.setIndex(Array.from(idx));
        }
        geom.computeVertexNormals();

        const mat = new THREE.MeshLambertMaterial({
          color: '#38bdf8',
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geom, mat);
        group.add(mesh);

        totalVertices += positions.length / 3;
        totalTriangles += (geom.index ? geom.index.count : 0) / 3;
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
  };
}
