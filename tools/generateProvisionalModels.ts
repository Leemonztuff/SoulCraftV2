/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildProvisionalPrototypeYUp } from '../src/models/proceduralModels';
import { parseSlotsJson } from '../src/models/slotConfig';

// Polyfill FileReader for Three.js GLTFExporter binary mode in Node.js
if (typeof globalThis.FileReader === 'undefined') {
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    onload: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;

    readAsArrayBuffer(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          this.onload?.();
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }

    readAsDataURL(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          const mime = blob.type || 'application/octet-stream';
          this.result = `data:${mime};base64,${b64}`;
          this.onload?.();
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
  }
  (globalThis as unknown as { FileReader: typeof NodeFileReader }).FileReader = NodeFileReader;
}

async function exportGroupToGlb(group: THREE.Object3D): Promise<Uint8Array> {
  const exporter = new GLTFExporter();
  const ab = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      group,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          reject(new Error('GLTFExporter no devolvió ArrayBuffer binario.'));
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
  return new Uint8Array(ab);
}

async function main(): Promise<void> {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const slotsPath = path.join(rootDir, 'public', 'models', 'slots.json');
  const slotsRaw = JSON.parse(fs.readFileSync(slotsPath, 'utf-8'));
  const slots = parseSlotsJson(slotsRaw);

  let count = 0;
  for (const [slotName, def] of Object.entries(slots)) {
    if (!def.provisional) continue;
    const rel = def.provisional.replace(/^\/+/, '');
    const outPath = path.join(rootDir, 'public', rel);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const model = buildProvisionalPrototypeYUp(slotName, def.categoria);
    const bytes = await exportGroupToGlb(model);
    fs.writeFileSync(outPath, bytes);

    // Dispose geometries/materials
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    count++;
    console.log(`Generado ${rel} (${bytes.byteLength} bytes)`);
  }

  console.log(`\nListo: ${count} modelos CC0 provisionales generados en public/models/provisionales/.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
