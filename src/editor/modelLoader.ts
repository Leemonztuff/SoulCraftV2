/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { parseMdxModel } from './mdxLoader';

export interface PlacedPropInstance {
  id: string;
  templateId: string;
  name: string;
  object: THREE.Object3D;
  worldX: number;
  worldY: number;
  worldZ: number;
  scale: number;
  rotation: number;
}

export function createProceduralPropMesh(templateId: string): THREE.Object3D {
  const group = new THREE.Group();

  if (templateId === 'human_house') {
    // Casa humana estilizada
    const baseGeo = new THREE.BoxGeometry(64, 52, 40);
    baseGeo.translate(0, 0, 20);
    const baseMat = new THREE.MeshLambertMaterial({ color: '#8b5a2b' });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);

    const roofGeo = new THREE.ConeGeometry(50, 36, 4);
    roofGeo.rotateZ(Math.PI / 4);
    roofGeo.translate(0, 0, 58);
    const roofMat = new THREE.MeshLambertMaterial({ color: '#8b2500' });
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);

    const doorGeo = new THREE.BoxGeometry(14, 2, 22);
    doorGeo.translate(0, -26, 11);
    const doorMat = new THREE.MeshLambertMaterial({ color: '#3e2723' });
    const doorMesh = new THREE.Mesh(doorGeo, doorMat);

    group.add(baseMesh, roofMesh, doorMesh);
  } else if (templateId === 'watch_tower') {
    // Torre de vigilancia
    const towerGeo = new THREE.CylinderGeometry(18, 26, 72, 6);
    towerGeo.rotateX(Math.PI / 2);
    towerGeo.translate(0, 0, 36);
    const towerMat = new THREE.MeshLambertMaterial({ color: '#57534e' });
    const towerMesh = new THREE.Mesh(towerGeo, towerMat);

    const topGeo = new THREE.ConeGeometry(28, 24, 6);
    topGeo.rotateX(Math.PI / 2);
    topGeo.translate(0, 0, 84);
    const topMat = new THREE.MeshLambertMaterial({ color: '#b45309' });
    const topMesh = new THREE.Mesh(topGeo, topMat);

    group.add(towerMesh, topMesh);
  } else if (templateId === 'hero_altar') {
    // Altar de Héroes
    const altarBaseGeo = new THREE.CylinderGeometry(36, 42, 16, 8);
    altarBaseGeo.rotateX(Math.PI / 2);
    altarBaseGeo.translate(0, 0, 8);
    const altarMat = new THREE.MeshLambertMaterial({ color: '#cbd5e1' });
    const altarBase = new THREE.Mesh(altarBaseGeo, altarMat);

    const pillarGeo = new THREE.CylinderGeometry(6, 6, 48, 6);
    pillarGeo.rotateX(Math.PI / 2);
    pillarGeo.translate(0, 0, 32);
    const pillarMat = new THREE.MeshLambertMaterial({ color: '#38bdf8' });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);

    group.add(altarBase, pillar);
  } else if (templateId === 'gold_mine') {
    // Mina de oro
    const mineGeo = new THREE.IcosahedronGeometry(32, 1);
    const mineMat = new THREE.MeshLambertMaterial({ color: '#fbbf24', wireframe: false });
    const mineMesh = new THREE.Mesh(mineGeo, mineMat);
    mineMesh.position.set(0, 0, 24);
    group.add(mineMesh);
  } else {
    // Caja genérica / Prop por defecto
    const boxGeo = new THREE.BoxGeometry(32, 32, 32);
    boxGeo.translate(0, 0, 16);
    const boxMat = new THREE.MeshLambertMaterial({ color: '#d97706' });
    const boxMesh = new THREE.Mesh(boxGeo, boxMat);
    group.add(boxMesh);
  }

  return group;
}

export async function loadCustom3DModelFile(file: File): Promise<THREE.Object3D> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const url = URL.createObjectURL(file);

  try {
    if (ext === 'glb' || ext === 'gltf') {
      const loader = new GLTFLoader();
      const gltf = await new Promise<any>((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });
      URL.revokeObjectURL(url);
      const root = gltf.scene || gltf.scenes[0];
      if (!root) throw new Error('El archivo GLTF/GLB no contiene escenas 3D válidas.');
      return root;
    } else if (ext === 'obj') {
      const loader = new OBJLoader();
      const obj = await new Promise<THREE.Object3D>((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });
      URL.revokeObjectURL(url);
      return obj;
    } else if (ext === 'mdx') {
      const buffer = await file.arrayBuffer();
      const parsed = parseMdxModel(new Uint8Array(buffer));
      URL.revokeObjectURL(url);
      return parsed.object;
    } else {
      URL.revokeObjectURL(url);
      throw new Error(`Formato de archivo .${ext} no soportado. Usa .glb, .gltf, .obj o .mdx.`);
    }
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}
