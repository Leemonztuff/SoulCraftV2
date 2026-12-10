/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Hive Workshop Community Resource Importer & Pack Manager.
 * Decodes .zip / .mdx / .blp / .tga / .png / .glb / .obj packs downloaded from
 * hiveworkshop.com and wires textures + models directly into the VFX Engine or Map Editor.
 */

import JSZip from 'jszip';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { CustomHiveVfxOverride } from '../vfx/types';
import {
  decodeBlpBytes,
  decodeTgaBytes,
  decodedResultToThreeTexture,
} from './blpDecoder';
import { MdxEmitterMetadata, parseMdxModel } from './mdxLoader';

export interface HiveExtractedTexture {
  id: string;
  name: string;
  filename: string;
  width: number;
  height: number;
  dataUrl?: string;
  texture: THREE.Texture;
}

export interface HiveExtractedModel {
  id: string;
  name: string;
  filename: string;
  format: 'mdx' | 'glb' | 'obj';
  vertexCount: number;
  triangleCount: number;
  emitters: MdxEmitterMetadata[];
  texturePaths: string[];
  object: THREE.Object3D;
}

export interface HivePackImportResult {
  packName: string;
  models: HiveExtractedModel[];
  textures: HiveExtractedTexture[];
  warnings: string[];
}

export interface HiveDirectoryLink {
  id: string;
  title: string;
  category: string;
  description: string;
  url: string;
}

export const HIVE_DIRECTORY_LINKS: HiveDirectoryLink[] = [
  {
    id: 'hive-models',
    title: 'Modelos 3D y Efectos (.mdx / .blp)',
    category: 'Models',
    description: 'Hechizos, proyectiles, explosiones, auras y edificios WC3 en formato .mdx/.zip.',
    url: 'https://www.hiveworkshop.com/repositories/models.530/',
  },
  {
    id: 'hive-spells',
    title: 'Paquetes de Hechizos y Sistemas VFX',
    category: 'Spells',
    description: 'Efectos elementales avanzados de comunidad listos para extraer sus .mdx y texturas.',
    url: 'https://www.hiveworkshop.com/repositories/spells.569/',
  },
  {
    id: 'hive-textures',
    title: 'Texturas, Sprites y Partículas (.blp)',
    category: 'Textures',
    description: 'Sprites cocinados de llamas, rayos, círculos mágicos y hojas de partículas.',
    url: 'https://www.hiveworkshop.com/repositories/skins.552/',
  },
  {
    id: 'hive-icons',
    title: 'Iconos de Habilidades y Objetos',
    category: 'Icons',
    description: 'Iconos estilo Warcraft III (.blp / .tga) para hechizos y runas.',
    url: 'https://www.hiveworkshop.com/repositories/icons.541/',
  },
];

let assetSeq = 1;

async function decodeImageBufferToTexture(
  bytes: Uint8Array,
  mimeType: string
): Promise<{ width: number; height: number; dataUrl?: string; texture: THREE.Texture }> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`No se pudo cargar imagen ${mimeType}`));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 128;
    canvas.height = img.naturalHeight || 128;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(img, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return {
      width: canvas.width,
      height: canvas.height,
      dataUrl,
      texture: tex,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function importHiveResourceFiles(files: File[]): Promise<HivePackImportResult> {
  const models: HiveExtractedModel[] = [];
  const textures: HiveExtractedTexture[] = [];
  const warnings: string[] = [];
  const textureLookup = new Map<string, THREE.Texture>();

  interface PendingModelEntry {
    path: string;
    name: string;
    ext: 'mdx' | 'glb' | 'gltf' | 'obj';
    bytes: Uint8Array;
  }
  const pendingModels: PendingModelEntry[] = [];

  const processRawEntry = async (relativePath: string, bytes: Uint8Array) => {
    const lower = relativePath.toLowerCase();
    const baseName = relativePath.split('/').pop() || relativePath;
    const cleanName = baseName.replace(/\.[^/.]+$/, '');

    try {
      if (lower.endsWith('.blp')) {
        const decoded = await decodeBlpBytes(bytes);
        const tex = decodedResultToThreeTexture(decoded);
        textureLookup.set(relativePath, tex);
        textureLookup.set(baseName, tex);
        textures.push({
          id: `hive_tex_${assetSeq++}`,
          name: cleanName,
          filename: relativePath,
          width: decoded.width,
          height: decoded.height,
          dataUrl: decoded.dataUrl,
          texture: tex,
        });
      } else if (lower.endsWith('.tga')) {
        const decoded = decodeTgaBytes(bytes);
        const tex = decodedResultToThreeTexture(decoded);
        textureLookup.set(relativePath, tex);
        textureLookup.set(baseName, tex);
        textures.push({
          id: `hive_tex_${assetSeq++}`,
          name: cleanName,
          filename: relativePath,
          width: decoded.width,
          height: decoded.height,
          dataUrl: decoded.dataUrl,
          texture: tex,
        });
      } else if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
        const mime = lower.endsWith('.png') ? 'image/png' : 'image/jpeg';
        const decoded = await decodeImageBufferToTexture(bytes, mime);
        textureLookup.set(relativePath, decoded.texture);
        textureLookup.set(baseName, decoded.texture);
        textures.push({
          id: `hive_tex_${assetSeq++}`,
          name: cleanName,
          filename: relativePath,
          width: decoded.width,
          height: decoded.height,
          dataUrl: decoded.dataUrl,
          texture: decoded.texture,
        });
      } else if (lower.endsWith('.mdx')) {
        pendingModels.push({ path: relativePath, name: cleanName, ext: 'mdx', bytes });
      } else if (lower.endsWith('.glb')) {
        pendingModels.push({ path: relativePath, name: cleanName, ext: 'glb', bytes });
      } else if (lower.endsWith('.gltf')) {
        pendingModels.push({ path: relativePath, name: cleanName, ext: 'gltf', bytes });
      } else if (lower.endsWith('.obj')) {
        pendingModels.push({ path: relativePath, name: cleanName, ext: 'obj', bytes });
      }
    } catch (err) {
      warnings.push(
        `${baseName}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.keys(zip.files);
        for (const rel of entries) {
          const entry = zip.files[rel];
          if (entry.dir) continue;
          const bytes = await entry.async('uint8array');
          await processRawEntry(rel, bytes);
        }
      } catch (err) {
        warnings.push(
          `${file.name}: No se pudo leer el .zip (${err instanceof Error ? err.message : String(err)})`
        );
      }
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await processRawEntry(file.name, bytes);
    }
  }

  // Parse models after textures are decoded so MDX TEXS references resolve automatically
  const gltfLoader = new GLTFLoader();
  const objLoader = new OBJLoader();

  for (const pm of pendingModels) {
    try {
      if (pm.ext === 'mdx') {
        const parsed = parseMdxModel(pm.bytes, { textureLookup });
        models.push({
          id: `hive_mdl_${assetSeq++}`,
          name: parsed.name || pm.name,
          filename: pm.path,
          format: 'mdx',
          vertexCount: parsed.vertexCount,
          triangleCount: parsed.triangleCount,
          emitters: parsed.emitters,
          texturePaths: parsed.texturePaths,
          object: parsed.object,
        });
      } else if (pm.ext === 'glb' || pm.ext === 'gltf') {
        const ab = new Uint8Array(pm.bytes).buffer;
        const gltf = await new Promise<{ scene?: THREE.Object3D; scenes?: THREE.Object3D[] }>(
          (resolve, reject) => gltfLoader.parse(ab, '', resolve, reject)
        );
        const root = gltf.scene || gltf.scenes?.[0];
        if (root) {
          models.push({
            id: `hive_mdl_${assetSeq++}`,
            name: pm.name,
            filename: pm.path,
            format: 'glb',
            vertexCount: 0,
            triangleCount: 0,
            emitters: [],
            texturePaths: [],
            object: root,
          });
        }
      } else if (pm.ext === 'obj') {
        const text = new TextDecoder().decode(pm.bytes);
        const obj = objLoader.parse(text);
        models.push({
          id: `hive_mdl_${assetSeq++}`,
          name: pm.name,
          filename: pm.path,
          format: 'obj',
          vertexCount: 0,
          triangleCount: 0,
          emitters: [],
          texturePaths: [],
          object: obj,
        });
      }
    } catch (err) {
      warnings.push(
        `${pm.path}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return {
    packName: files.map((f) => f.name).join(', '),
    models,
    textures,
    warnings,
  };
}

export function buildCustomProjectileFromModel(
  model: HiveExtractedModel,
  role: 'projectile' | 'impact'
): CustomHiveVfxOverride {
  const cloned = model.object.clone();
  // Normalize to ~28 world units so any WC3/Blender scale fits the tactical grid cleanly
  const box = new THREE.Box3().setFromObject(cloned);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 1);
  const normScale = 28 / maxDim;
  cloned.scale.multiplyScalar(normScale);

  return {
    id: model.id,
    name: model.name,
    sourceFile: model.filename,
    modelObject: cloned,
    role,
  };
}
