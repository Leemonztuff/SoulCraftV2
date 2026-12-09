/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { getPlayerColorHex } from '../models/modelNormalizer';
import { ModelSlotRegistry } from '../models/modelRegistry';
import { getMapDimensionsInTiles, getVertexGroundZ } from '../terrain/grid';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';
import { ImportedMapExtras } from '../terrain/w3xLoader';
import { DoodadPlacement, UnitPlacement, W3ICameraBounds, W3PMPatternData } from '../terrain/w3xParsers';

export interface W3xOverlayOptions {
  showMarkers: boolean;
  showPathability: boolean;
  showCameraBounds: boolean;
}

export interface W3xOverlayRenderResult {
  group: THREE.Group;
  dispose: () => void;
}

function sampleTerrainGroundZ(map: TerrainMapData, worldX: number, worldY: number): number {
  const fx = (worldX - map.offsetX) / TILE_SIZE;
  const fy = (worldY - map.offsetY) / TILE_SIZE;
  const vx = Math.max(0, Math.min(map.widthInVertices - 1, Math.round(fx)));
  const vy = Math.max(0, Math.min(map.heightInVertices - 1, Math.round(fy)));
  return getVertexGroundZ(map.vertices[vy * map.widthInVertices + vx]);
}

function createCameraBoundsLine(
  map: TerrainMapData,
  bounds: W3ICameraBounds,
  disposables: Array<{ dispose: () => void }>
): THREE.LineLoop {
  const pts: THREE.Vector3[] = [];
  const pushEdge = (x0: number, y0: number, x1: number, y1: number, steps = 16) => {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      const z = sampleTerrainGroundZ(map, x, y) + 14;
      pts.push(new THREE.Vector3(x, y, z));
    }
  };

  pushEdge(bounds.minX, bounds.minY, bounds.maxX, bounds.minY);
  pushEdge(bounds.maxX, bounds.minY, bounds.maxX, bounds.maxY);
  pushEdge(bounds.maxX, bounds.maxY, bounds.minX, bounds.maxY);
  pushEdge(bounds.minX, bounds.maxY, bounds.minX, bounds.minY);

  const geometry = new THREE.BufferGeometry().setFromPoints(pts);
  const material = new THREE.LineBasicMaterial({ color: '#f59e0b' });
  disposables.push(geometry, material);
  return new THREE.LineLoop(geometry, material);
}

function createPathabilityOverlay(
  map: TerrainMapData,
  wpm: W3PMPatternData,
  disposables: Array<{ dispose: () => void }>
): THREE.Mesh {
  const texData = new Uint8Array(wpm.width * wpm.height * 4);
  for (let i = 0; i < wpm.width * wpm.height; i++) {
    const flags = wpm.cells[i];
    const noWalk = (flags & 0x02) !== 0;
    const noFly = (flags & 0x04) !== 0;
    const noBuild = (flags & 0x08) !== 0;
    const idx = i * 4;
    if (noWalk) {
      texData[idx] = 239;
      texData[idx + 1] = 68;
      texData[idx + 2] = 68;
      texData[idx + 3] = 135;
    } else if (noFly) {
      texData[idx] = 168;
      texData[idx + 1] = 85;
      texData[idx + 2] = 247;
      texData[idx + 3] = 115;
    } else if (noBuild) {
      texData[idx] = 245;
      texData[idx + 1] = 158;
      texData[idx + 2] = 11;
      texData[idx + 3] = 65;
    } else {
      texData[idx + 3] = 0;
    }
  }

  const texture = new THREE.DataTexture(texData, wpm.width, wpm.height, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.flipY = false;
  texture.needsUpdate = true;

  const dims = getMapDimensionsInTiles(map);
  const worldW = Math.max(TILE_SIZE, dims.width * TILE_SIZE);
  const worldH = Math.max(TILE_SIZE, dims.height * TILE_SIZE);
  const segX = Math.min(128, Math.max(1, dims.width));
  const segY = Math.min(128, Math.max(1, dims.height));

  const geometry = new THREE.PlaneGeometry(worldW, worldH, segX, segY);
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  const centerX = map.offsetX + worldW * 0.5;
  const centerY = map.offsetY + worldH * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wy = pos.getY(i) + centerY;
    pos.setZ(i, sampleTerrainGroundZ(map, wx, wy) + 6);
  }
  pos.needsUpdate = true;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(centerX, centerY, 0);
  disposables.push(texture, geometry, material);
  return mesh;
}

function appendInstancedSlotGroup(
  group: THREE.Group,
  map: TerrainMapData,
  template: THREE.Group,
  placements: DoodadPlacement[],
  isTemporary: boolean,
  disposables: Array<{ dispose: () => void }>
): void {
  template.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  let hasArrayMaterial = false;
  template.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      meshes.push(child);
      if (Array.isArray(child.material)) {
        hasArrayMaterial = true;
      }
    }
  });

  if (meshes.length === 0) return;

  if (hasArrayMaterial) {
    // Fallback to cloned Group instances if a custom GLB uses multi-material primitives
    for (const d of placements) {
      const [x, y, rawZ] = d.location;
      const groundZ = sampleTerrainGroundZ(map, x, y);
      const z = Number.isFinite(rawZ) && Math.abs(rawZ) > 0.01 ? Math.max(groundZ, rawZ) : groundZ;
      const sx = Math.max(0.55, Math.min(2.0, d.scale[0] || 1));
      const sy = Math.max(0.55, Math.min(2.0, d.scale[1] || sx));
      const sz = Math.max(0.55, Math.min(2.0, d.scale[2] || sx));
      const clone = template.clone();
      clone.position.set(x, y, z);
      clone.rotation.set(0, 0, d.angle || 0);
      clone.scale.set(sx, sy, sz);
      group.add(clone);
    }
    return;
  }

  const dummy = new THREE.Object3D();
  const instanceWorldMatrix = new THREE.Matrix4();
  const finalMatrix = new THREE.Matrix4();

  for (const srcMesh of meshes) {
    const inst = new THREE.InstancedMesh(srcMesh.geometry, srcMesh.material, placements.length);
    for (let i = 0; i < placements.length; i++) {
      const d = placements[i];
      const [x, y, rawZ] = d.location;
      const groundZ = sampleTerrainGroundZ(map, x, y);
      const z = Number.isFinite(rawZ) && Math.abs(rawZ) > 0.01 ? Math.max(groundZ, rawZ) : groundZ;
      const sx = Math.max(0.55, Math.min(2.0, d.scale[0] || 1));
      const sy = Math.max(0.55, Math.min(2.0, d.scale[1] || sx));
      const sz = Math.max(0.55, Math.min(2.0, d.scale[2] || sx));

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, d.angle || 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      instanceWorldMatrix.copy(dummy.matrix);

      finalMatrix.multiplyMatrices(instanceWorldMatrix, srcMesh.matrixWorld);
      inst.setMatrixAt(i, finalMatrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    disposables.push(inst);
  }

  if (isTemporary) {
    disposables.push({
      dispose: () => {
        for (const m of meshes) {
          m.geometry.dispose();
          if (!Array.isArray(m.material)) {
            m.material.dispose();
          }
        }
      },
    });
  }
}

export function createW3xOverlayGroup(
  map: TerrainMapData,
  extras: ImportedMapExtras | null,
  options: W3xOverlayOptions,
  modelRegistry?: ModelSlotRegistry
): W3xOverlayRenderResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  if (!extras) {
    return { group, dispose: () => {} };
  }

  if (options.showCameraBounds && extras.w3i?.cameraBounds) {
    group.add(createCameraBoundsLine(map, extras.w3i.cameraBounds, disposables));
  }

  if (options.showPathability && extras.wpm) {
    group.add(createPathabilityOverlay(map, extras.wpm, disposables));
  }

  if (options.showMarkers) {
    const doodads = extras.doo?.doodads ?? [];
    const units = extras.unitsDoo?.units ?? [];

    if (modelRegistry) {
      // 1. Vegetación y Props desde war3map.doo mediante ranuras (objects.json -> slots.json)
      const doodadsBySlot = new Map<string, { items: DoodadPlacement[]; isTree: boolean }>();
      for (const d of doodads) {
        const slotName = modelRegistry.resolveSlotNameForDoodad(d.id, d.isTree);
        const existing = doodadsBySlot.get(slotName);
        if (existing) {
          existing.items.push(d);
        } else {
          doodadsBySlot.set(slotName, { items: [d], isTree: d.isTree });
        }
      }

      for (const [slotName, batch] of doodadsBySlot.entries()) {
        const { template, isTemporary } = modelRegistry.getOrRequestTemplate(
          slotName,
          batch.isTree ? 'vegetacion' : 'prop'
        );
        appendInstancedSlotGroup(group, map, template, batch.items, isTemporary, disposables);
      }

      // 2. Separar Edificios (con modelo 3D + TeamColor) de Unidades (marcadores)
      const buildingUnits: Array<{ unit: UnitPlacement; slotName: string }> = [];
      const markerUnits: UnitPlacement[] = [];

      for (const u of units) {
        const slotName = modelRegistry.resolveSlotNameForUnitEntry(u.id);
        if (slotName) {
          buildingUnits.push({ unit: u, slotName });
        } else {
          markerUnits.push(u);
        }
      }

      for (const { unit, slotName } of buildingUnits) {
        const [x, y, rawZ] = unit.location;
        const groundZ = sampleTerrainGroundZ(map, x, y);
        const z = Number.isFinite(rawZ) && Math.abs(rawZ) > 0.01 ? Math.max(groundZ, rawZ) : groundZ;
        const inst = modelRegistry.instantiateSlotObject(slotName, {
          fallbackCategory: 'edificio',
          player: unit.player,
        });
        const sx = Math.max(0.6, Math.min(1.8, unit.scale[0] || 1));
        const sy = Math.max(0.6, Math.min(1.8, unit.scale[1] || sx));
        const sz = Math.max(0.6, Math.min(1.8, unit.scale[2] || sx));
        inst.object.position.set(x, y, z);
        inst.object.rotation.set(0, 0, unit.angle || 0);
        inst.object.scale.set(sx, sy, sz);
        group.add(inst.object);
        disposables.push(...inst.disposables);
      }

      if (markerUnits.length > 0) {
        appendUnitMarkers(group, map, markerUnits, disposables);
      }
    } else {
      // Legacy fallback when no registry is supplied
      const dummy = new THREE.Object3D();
      const trees = doodads.filter((d) => d.isTree);
      const props = doodads.filter((d) => !d.isTree);

      if (trees.length > 0) {
        const trunkGeo = new THREE.CylinderGeometry(7, 10, 48, 6);
        trunkGeo.rotateX(Math.PI / 2);
        trunkGeo.translate(0, 0, 24);
        const trunkMat = new THREE.MeshLambertMaterial({ color: '#6b4423' });
        const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);

        const canopyGeo = new THREE.ConeGeometry(28, 76, 7);
        canopyGeo.rotateX(Math.PI / 2);
        canopyGeo.translate(0, 0, 74);
        const canopyMat = new THREE.MeshLambertMaterial({ color: '#227a42' });
        const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, trees.length);

        trees.forEach((tree, i) => {
          const [x, y, rawZ] = tree.location;
          const groundZ = sampleTerrainGroundZ(map, x, y);
          const z = Number.isFinite(rawZ) && Math.abs(rawZ) > 0.01 ? Math.max(groundZ, rawZ) : groundZ;
          const s = Math.max(0.5, Math.min(2.2, tree.scale[0] || 1));
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, 0, tree.angle || 0);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          trunkMesh.setMatrixAt(i, dummy.matrix);
          canopyMesh.setMatrixAt(i, dummy.matrix);
        });
        trunkMesh.instanceMatrix.needsUpdate = true;
        canopyMesh.instanceMatrix.needsUpdate = true;
        group.add(trunkMesh, canopyMesh);
        disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat);
      }

      if (props.length > 0) {
        const propGeo = new THREE.BoxGeometry(24, 24, 28);
        propGeo.translate(0, 0, 14);
        const propMat = new THREE.MeshLambertMaterial({ color: '#d97706' });
        const propMesh = new THREE.InstancedMesh(propGeo, propMat, props.length);

        props.forEach((prop, i) => {
          const [x, y, rawZ] = prop.location;
          const groundZ = sampleTerrainGroundZ(map, x, y);
          const z = Number.isFinite(rawZ) && Math.abs(rawZ) > 0.01 ? Math.max(groundZ, rawZ) : groundZ;
          const s = Math.max(0.45, Math.min(2.0, prop.scale[0] || 1));
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, 0, prop.angle || 0);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          propMesh.setMatrixAt(i, dummy.matrix);
        });
        propMesh.instanceMatrix.needsUpdate = true;
        group.add(propMesh);
        disposables.push(propGeo, propMat);
      }

      if (units.length > 0) {
        appendUnitMarkers(group, map, units, disposables);
      }
    }
  }

  return {
    group,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

function appendUnitMarkers(
  group: THREE.Group,
  map: TerrainMapData,
  units: UnitPlacement[],
  disposables: Array<{ dispose: () => void }>
): void {
  const dummy = new THREE.Object3D();
  const unitGeo = new THREE.CylinderGeometry(14, 18, 56, 8);
  unitGeo.rotateX(Math.PI / 2);
  unitGeo.translate(0, 0, 28);
  const unitMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const unitMesh = new THREE.InstancedMesh(unitGeo, unitMat, units.length);
  const color = new THREE.Color();

  units.forEach((unit, i) => {
    const [x, y, rawZ] = unit.location;
    const groundZ = sampleTerrainGroundZ(map, x, y);
    const z = Number.isFinite(rawZ) && Math.abs(rawZ) > 0.01 ? Math.max(groundZ, rawZ) : groundZ;
    const s = Math.max(0.7, Math.min(1.8, unit.scale[0] || 1));
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, unit.angle || 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    unitMesh.setMatrixAt(i, dummy.matrix);

    color.set(getPlayerColorHex(unit.player));
    unitMesh.setColorAt(i, color);
  });
  unitMesh.instanceMatrix.needsUpdate = true;
  if (unitMesh.instanceColor) unitMesh.instanceColor.needsUpdate = true;
  group.add(unitMesh);
  disposables.push(unitGeo, unitMat, unitMesh);
}
