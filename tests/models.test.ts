/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyTeamColorToModel,
  getPlayerColorHex,
  normalizeModelToSlot,
} from '../src/models/modelNormalizer';
import { ModelLoaderAdapter, ModelSlotRegistry } from '../src/models/modelRegistry';
import {
  DEFAULT_OBJECTS_TABLE,
  DEFAULT_SLOTS_TABLE,
  parseObjectsJson,
  parseSlotsJson,
} from '../src/models/slotConfig';
import { createW3xOverlayGroup } from '../src/render/w3xOverlay';
import { createTerrainMap } from '../src/terrain/grid';
import { TILE_SIZE } from '../src/terrain/types';
import { ImportedMapExtras } from '../src/terrain/w3xLoader';

function makeMarkerGroup(tag: string, withTeamColor = false): THREE.Group {
  const g = new THREE.Group();
  g.name = tag;
  const mat1 = new THREE.MeshStandardMaterial({ color: '#888888', name: 'Wall' });
  const mesh1 = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), mat1);
  // Intentionally off-center and floating to test normalization
  mesh1.position.set(10, 5, -7);
  g.add(mesh1);

  if (withTeamColor) {
    const teamMat = new THREE.MeshStandardMaterial({ color: '#ffffff', name: 'TeamColor' });
    const mesh2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), teamMat);
    mesh2.position.set(10, 7, -7);
    g.add(mesh2);
  }
  return g;
}

describe('Sistema de ranuras de modelos 3D (objects.json + slots.json)', () => {
  it('valida los archivos public/models/objects.json, slots.json y sus .glb provisionales CC0', () => {
    const rootDir = path.resolve(import.meta.dirname, '..');
    const objectsRaw = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'public', 'models', 'objects.json'), 'utf-8')
    );
    const slotsRaw = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'public', 'models', 'slots.json'), 'utf-8')
    );

    const objects = parseObjectsJson(objectsRaw);
    const slots = parseSlotsJson(slotsRaw);

    expect(Object.keys(objects).length).toBeGreaterThan(20);
    expect(Object.keys(slots).length).toBeGreaterThanOrEqual(20);

    for (const [code, slotName] of Object.entries(objects)) {
      expect(slots[slotName], `Ranura "${slotName}" para "${code}" debe existir en slots.json`).toBeDefined();
    }

    // Verify all referenced provisional CC0 .glb files exist and start with "glTF" magic
    for (const [slotName, def] of Object.entries(slots)) {
      expect(def.provisional, `Ranura "${slotName}" debe definir archivo provisional`).toBeTruthy();
      const glbPath = path.join(rootDir, 'public', def.provisional);
      expect(fs.existsSync(glbPath), `Falta archivo provisional ${glbPath}`).toBe(true);
      const header = fs.readFileSync(glbPath).subarray(0, 4).toString('ascii');
      expect(header).toBe('glTF');
    }
  });

  it('centra cada modelo en XY, lo apoya en su base Z=0 y lo escala al tamaño de la ranura', () => {
    const raw = makeMarkerGroup('offcenter_box', false);
    const normalized = normalizeModelToSlot(raw, {
      tamanoCasillas: 2,
      rotacionDeg: 90,
      yUpToZUp: true,
    });

    const box = new THREE.Box3().setFromObject(normalized);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    expect(center.x).toBeCloseTo(0, 3);
    expect(center.y).toBeCloseTo(0, 3);
    expect(box.min.z).toBeCloseTo(0, 3);
    expect(Math.max(size.x, size.y)).toBeCloseTo(2 * TILE_SIZE, 2);
  });

  it('aplica el color del jugador solo al material llamado TeamColor sin mutar otras instancias', () => {
    const template = normalizeModelToSlot(makeMarkerGroup('barracks', true), {
      tamanoCasillas: 3,
      rotacionDeg: 0,
      yUpToZUp: true,
    });

    const instRed = template.clone();
    const instBlue = template.clone();
    applyTeamColorToModel(instRed, getPlayerColorHex(0));
    applyTeamColorToModel(instBlue, getPlayerColorHex(1));

    const getTeamColors = (obj: THREE.Object3D) => {
      const colors: string[] = [];
      obj.traverse((c) => {
        if (c instanceof THREE.Mesh && !Array.isArray(c.material) && c.material.name === 'TeamColor') {
          colors.push('#' + (c.material as THREE.MeshStandardMaterial).color.getHexString());
        }
      });
      return colors;
    };

    expect(getTeamColors(instRed)).toEqual([getPlayerColorHex(0)]);
    expect(getTeamColors(instBlue)).toEqual([getPlayerColorHex(1)]);
    // Template stays untinted
    expect(getTeamColors(template)).toEqual(['#ffffff']);
  });

  it('respeta el orden de carga propio -> provisional -> generado y avisa ante fallos', async () => {
    const fakeAdapter: ModelLoaderAdapter = {
      async fetchBinary(url: string) {
        if (url === '/models/propios/arbol_01.glb') {
          return { status: 'ok', buffer: new TextEncoder().encode('PROPIO_OK').buffer };
        }
        if (url === '/models/propios/cuartel.glb') {
          // Simula archivo propio corrupto
          return { status: 'ok', buffer: new TextEncoder().encode('CORRUPT').buffer };
        }
        if (url === '/models/provisionales/cuartel.glb') {
          return { status: 'ok', buffer: new TextEncoder().encode('PROV_OK').buffer };
        }
        if (url === '/models/propios/roca_01.glb') {
          return { status: 'not_found' };
        }
        if (url === '/models/provisionales/roca_01.glb') {
          // Simula provisional faltante para probar salto a nivel 3
          return { status: 'not_found' };
        }
        return { status: 'not_found' };
      },
      async parseGlb(buffer: ArrayBuffer) {
        const text = new TextDecoder().decode(buffer);
        if (text === 'CORRUPT') {
          throw new Error('GLB corrupto simulado');
        }
        if (text === 'PROV_OK') {
          return makeMarkerGroup('prov_cuartel', true);
        }
        return makeMarkerGroup('propio_arbol', false);
      },
    };

    const registry = new ModelSlotRegistry({
      adapter: fakeAdapter,
      objects: DEFAULT_OBJECTS_TABLE,
      slots: DEFAULT_SLOTS_TABLE,
    });

    // 1. arbol_01 usa propio
    const arbol = await registry.loadSlot('arbol_01');
    expect(arbol.status.source).toBe('propio');
    expect(arbol.status.warnings).toHaveLength(0);

    // 2. cuartel falla en propio -> avisa y pasa a provisional
    const cuartel = await registry.loadSlot('cuartel');
    expect(cuartel.status.source).toBe('provisional');
    expect(cuartel.status.warnings.length).toBe(1);
    expect(cuartel.status.warnings[0]).toMatch(/cuartel\.glb/i);

    // 3. roca_01 sin propio y sin provisional -> avisa y pasa a generado
    const roca = await registry.loadSlot('roca_01');
    expect(roca.status.source).toBe('generado');
    expect(roca.status.warnings.length).toBe(1);
    expect(roca.status.warnings[0]).toMatch(/roca_01\.glb/i);
  });

  it('renderiza vegetación, props y edificios con TeamColor pero deja las unidades como marcadores', async () => {
    const fakeAdapter: ModelLoaderAdapter = {
      async fetchBinary(url: string) {
        if (url.includes('provisionales/')) {
          return { status: 'ok', buffer: new TextEncoder().encode(url).buffer };
        }
        return { status: 'not_found' };
      },
      async parseGlb(buffer: ArrayBuffer) {
        const tag = new TextDecoder().decode(buffer);
        return makeMarkerGroup(tag, tag.includes('cuartel'));
      },
    };

    const registry = new ModelSlotRegistry({
      adapter: fakeAdapter,
      objects: { LTlt: 'arbol_01', LOrk: 'roca_01', hbar: 'cuartel' },
      slots: {
        arbol_01: DEFAULT_SLOTS_TABLE.arbol_01,
        roca_01: DEFAULT_SLOTS_TABLE.roca_01,
        cuartel: DEFAULT_SLOTS_TABLE.cuartel,
      },
    });
    await registry.preloadAllSlots();

    const map = createTerrainMap(8, 8);
    const extras: ImportedMapExtras = {
      w3i: null,
      wpm: null,
      hm3wMapName: null,
      ignoredScripts: [],
      doo: {
        version: 8,
        subversion: 11,
        terrainDoodads: [],
        doodads: [
          {
            id: 'LTlt',
            variation: 0,
            location: [0, 0, 0],
            angle: 0,
            scale: [1, 1, 1],
            skin: 'LTlt',
            flags: 2,
            life: 100,
            editorId: 1,
            isTree: true,
          },
          {
            id: 'LOrk',
            variation: 0,
            location: [128, 0, 0],
            angle: 0,
            scale: [1, 1, 1],
            skin: 'LOrk',
            flags: 2,
            life: 100,
            editorId: 2,
            isTree: false,
          },
        ],
      },
      unitsDoo: {
        version: 8,
        subversion: 11,
        units: [
          {
            id: 'hbar', // Edificio mapeado -> modelo 3D con TeamColor jugador 1 (azul)
            variation: 0,
            location: [-128, 0, 0],
            angle: 0,
            scale: [1, 1, 1],
            skin: 'hbar',
            flags: 0,
            player: 1,
            hp: -1,
            mana: -1,
            gold: 0,
            heroLevel: 1,
            creationNumber: 1,
          },
          {
            id: 'hpea', // Unidad -> permanece como marcador InstancedMesh
            variation: 0,
            location: [0, 128, 0],
            angle: 0,
            scale: [1, 1, 1],
            skin: 'hpea',
            flags: 0,
            player: 0,
            hp: -1,
            mana: -1,
            gold: 0,
            heroLevel: 1,
            creationNumber: 2,
          },
        ],
      },
    };

    const overlay = createW3xOverlayGroup(
      map,
      extras,
      { showMarkers: true, showPathability: false, showCameraBounds: false },
      registry
    );

    let teamColorHex: string | null = null;
    let instancedMarkerCount = 0;
    overlay.group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh && obj.instanceColor) {
        instancedMarkerCount += obj.count;
      }
      if (obj instanceof THREE.Mesh && !Array.isArray(obj.material) && obj.material.name === 'TeamColor') {
        teamColorHex = '#' + (obj.material as THREE.MeshStandardMaterial).color.getHexString();
      }
    });

    expect(teamColorHex).toBe(getPlayerColorHex(1));
    expect(instancedMarkerCount).toBe(1); // Only hpea stayed as a unit marker
    overlay.dispose();
    registry.dispose();
  });
});
