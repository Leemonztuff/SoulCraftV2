/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { TILE_SIZE } from '../terrain/types';
import { normalizeTileSize } from './slotConfig';

export const PLAYER_COLORS = [
  '#ef4444', // 0: Rojo
  '#3b82f6', // 1: Azul
  '#14b8a6', // 2: Turquesa
  '#a855f7', // 3: Púrpura
  '#facc15', // 4: Amarillo
  '#f97316', // 5: Naranja
  '#22c55e', // 6: Verde
  '#ec4899', // 7: Rosa
  '#94a3b8', // 8: Gris
  '#38bdf8', // 9: Celeste
  '#15803d', // 10: Verde oscuro
  '#92400e', // 11: Marrón
];

export function getPlayerColorHex(player: number): string {
  if (player >= 0 && player < PLAYER_COLORS.length) {
    return PLAYER_COLORS[player];
  }
  return '#cbd5e1';
}

export function isTeamColorMaterialName(name: string | undefined | null): boolean {
  if (!name) return false;
  const normalized = name.trim().toLowerCase();
  return /^team[_ -]?color(\.\d+)?$/.test(normalized);
}

export interface NormalizeModelOptions {
  tamanoCasillas: number | [number, number];
  rotacionDeg?: number;
  yUpToZUp?: boolean;
}

/**
 * Centers a 3D model on XY = (0, 0), rests its bottom base on Z = 0,
 * applies slot Z-rotation (degrees), and scales uniformly to the slot's tile footprint.
 */
export function normalizeModelToSlot(
  rawObject: THREE.Object3D,
  options: NormalizeModelOptions
): THREE.Group {
  const [tilesX, tilesY] = normalizeTileSize(options.tamanoCasillas);
  const rotacionDeg = options.rotacionDeg ?? 0;
  const yUpToZUp = options.yUpToZUp ?? true;

  // Wrap rawObject in a fresh pivot for axis conversion and slot rotation
  const yUpPivot = new THREE.Group();
  if (yUpToZUp) {
    yUpPivot.rotation.x = Math.PI / 2;
  }
  yUpPivot.add(rawObject);

  const rotationGroup = new THREE.Group();
  rotationGroup.rotation.z = THREE.MathUtils.degToRad(rotacionDeg);
  rotationGroup.add(yUpPivot);
  rotationGroup.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rotationGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const targetW = tilesX * TILE_SIZE;
  const targetD = tilesY * TILE_SIZE;

  const hasValidExtent =
    Number.isFinite(size.x) &&
    Number.isFinite(size.y) &&
    Number.isFinite(size.z) &&
    (size.x > 1e-4 || size.y > 1e-4);

  let scale = 1;
  if (hasValidExtent) {
    const sx = size.x > 1e-4 ? targetW / size.x : Number.POSITIVE_INFINITY;
    const sy = size.y > 1e-4 ? targetD / size.y : Number.POSITIVE_INFINITY;
    scale = Math.min(sx, sy);
    if (!Number.isFinite(scale) || scale <= 0) {
      scale = 1;
    }
  }

  const minZ = Number.isFinite(box.min.z) ? box.min.z : 0;
  const cx = Number.isFinite(center.x) ? center.x : 0;
  const cy = Number.isFinite(center.y) ? center.y : 0;

  rotationGroup.scale.setScalar(scale);
  rotationGroup.position.set(-cx * scale, -cy * scale, -minZ * scale);

  const normalizedRoot = new THREE.Group();
  normalizedRoot.add(rotationGroup);
  normalizedRoot.updateMatrixWorld(true);

  return normalizedRoot;
}

/**
 * Clones and tints any material named "TeamColor" on a building instance.
 * Returns the newly cloned materials so the caller can dispose them later.
 */
export function applyTeamColorToModel(
  object: THREE.Object3D,
  colorHex: string
): THREE.Material[] {
  const clonedMaterials: THREE.Material[] = [];

  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mat = child.material;
    if (!mat) return;

    if (Array.isArray(mat)) {
      let modified = false;
      const nextMats = mat.map((m) => {
        if (m && isTeamColorMaterialName(m.name)) {
          const cloned = m.clone();
          if ('color' in cloned && cloned.color instanceof THREE.Color) {
            cloned.color.set(colorHex);
          }
          clonedMaterials.push(cloned);
          modified = true;
          return cloned;
        }
        return m;
      });
      if (modified) {
        child.material = nextMats;
      }
    } else if (isTeamColorMaterialName(mat.name)) {
      const cloned = mat.clone();
      if ('color' in cloned && cloned.color instanceof THREE.Color) {
        cloned.color.set(colorHex);
      }
      child.material = cloned;
      clonedMaterials.push(cloned);
    }
  });

  return clonedMaterials;
}

export function disposeObject3DResources(object: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry) geometries.add(child.geometry);
      if (Array.isArray(child.material)) {
        for (const m of child.material) {
          if (m) materials.add(m);
        }
      } else if (child.material) {
        materials.add(child.material);
      }
    }
  });

  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
}
