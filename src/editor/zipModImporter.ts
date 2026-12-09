/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import JSZip from 'jszip';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { parseMdxModel } from './mdxLoader';

export interface ImportedModAsset {
  filename: string;
  name: string;
  object: THREE.Object3D;
}

export async function importModZipArchive(file: File): Promise<ImportedModAsset[]> {
  const zip = new JSZip();
  const loadedZip = await zip.loadAsync(file);
  const results: ImportedModAsset[] = [];

  const entries = Object.keys(loadedZip.files);

  for (const relativePath of entries) {
    const zipEntry = loadedZip.files[relativePath];
    if (zipEntry.dir) continue;

    const lowerName = relativePath.toLowerCase();
    const baseName = relativePath.split('/').pop() || relativePath;

    try {
      if (lowerName.endsWith('.mdx')) {
        const buffer = await zipEntry.async('uint8array');
        const parsed = parseMdxModel(buffer);
        results.push({
          filename: relativePath,
          name: baseName.replace(/\.[^/.]+$/, ''),
          object: parsed.object,
        });
      } else if (lowerName.endsWith('.obj')) {
        const text = await zipEntry.async('text');
        const loader = new OBJLoader();
        const obj = loader.parse(text);
        results.push({
          filename: relativePath,
          name: baseName.replace(/\.[^/.]+$/, ''),
          object: obj,
        });
      } else if (lowerName.endsWith('.glb') || lowerName.endsWith('.gltf')) {
        const arrayBuffer = await zipEntry.async('arraybuffer');
        const loader = new GLTFLoader();
        const gltf = await new Promise<any>((resolve, reject) => {
          loader.parse(arrayBuffer, '', resolve, reject);
        });
        const root = gltf.scene || gltf.scenes[0];
        if (root) {
          results.push({
            filename: relativePath,
            name: baseName.replace(/\.[^/.]+$/, ''),
            object: root,
          });
        }
      }
    } catch (e) {
      console.warn(`No se pudo procesar el archivo de modelo del mod ${relativePath}:`, e);
    }
  }

  return results;
}
