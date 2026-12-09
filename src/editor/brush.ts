/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BASE_LAYER_HEIGHT,
  CLIFF_TEXTURE_NONE,
  MAX_CLIFF_LEVEL_DELTA,
  MAX_LAYER_HEIGHT,
  MIN_LAYER_HEIGHT,
  TerrainMapData,
  TerrainVertex,
  ZERO_HEIGHT,
} from '../terrain/types';
import { BrushShape, BrushStrokeContext, EditorBrushSettings } from './types';

export interface AffectedVertex {
  vx: number;
  vy: number;
  index: number;
  /** 1 at brush center, smoothly falling off to 0 near edge */
  weight: number;
}

/**
 * Collects all vertices inside a circle or square brush centered at (centerVx, centerVy).
 * Size 1 = single vertex; Size 2 = 2x2 neighborhood; Size 3 = radius 1 (3x3), etc.
 */
export function getVerticesInBrush(
  map: TerrainMapData,
  centerVx: number,
  centerVy: number,
  size: number,
  shape: BrushShape
): AffectedVertex[] {
  const clampedSize = Math.max(1, Math.round(size));
  const half = (clampedSize - 1) * 0.5;
  // For even brush sizes (e.g. 2), offset center slightly (-0.5..+0.5) so 2x2 tiles/vertices are covered symmetrically
  const cx = clampedSize % 2 === 0 ? centerVx + 0.5 : centerVx;
  const cy = clampedSize % 2 === 0 ? centerVy + 0.5 : centerVy;
  const radius = half + 0.25;

  const minVx = Math.max(0, Math.floor(cx - radius));
  const maxVx = Math.min(map.widthInVertices - 1, Math.ceil(cx + radius));
  const minVy = Math.max(0, Math.floor(cy - radius));
  const maxVy = Math.min(map.heightInVertices - 1, Math.ceil(cy + radius));

  const out: AffectedVertex[] = [];

  for (let vy = minVy; vy <= maxVy; vy++) {
    for (let vx = minVx; vx <= maxVx; vx++) {
      const dx = Math.abs(vx - cx);
      const dy = Math.abs(vy - cy);
      if (shape === 'square') {
        if (dx <= radius && dy <= radius) {
          const norm = Math.max(dx, dy) / Math.max(0.5, radius);
          const weight = clampedSize === 1 ? 1 : Math.max(0.15, 0.5 + 0.5 * Math.cos(Math.min(1, norm) * Math.PI));
          out.push({ vx, vy, index: vy * map.widthInVertices + vx, weight });
        }
      } else {
        const dist = Math.hypot(dx, dy);
        if (dist <= radius) {
          const norm = dist / Math.max(0.5, radius);
          const weight = clampedSize === 1 ? 1 : Math.max(0.12, 0.5 + 0.5 * Math.cos(Math.min(1, norm) * Math.PI));
          out.push({ vx, vy, index: vy * map.widthInVertices + vx, weight });
        }
      }
    }
  }

  return out;
}

export function cloneVertices(vertices: readonly TerrainVertex[]): TerrainVertex[] {
  return vertices.map((v) => ({ ...v }));
}

export function createStrokeContext(
  map: TerrainMapData,
  anchorVx: number,
  anchorVy: number
): BrushStrokeContext {
  const vx = Math.max(0, Math.min(map.widthInVertices - 1, anchorVx));
  const vy = Math.max(0, Math.min(map.heightInVertices - 1, anchorVy));
  const anchor = map.vertices[vy * map.widthInVertices + vx];
  return {
    anchorVx: vx,
    anchorVy: vy,
    anchorGroundHeight: anchor.groundHeight,
    anchorLayerHeight: anchor.layerHeight,
    anchorWaterHeight: anchor.waterHeight,
    initialVertices: cloneVertices(map.vertices),
    stepCounter: 0,
  };
}

function deterministicHash(x: number, y: number, step: number): number {
  const v = Math.sin(x * 127.1 + y * 311.7 + step * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Marks 3-vertex ramp spans (back low -> edge low -> crest high) along cardinal
 * 1-level cliff transitions inside the brush so analyzeCliffsAndRamps detects real 2-tile ramps.
 */
function applyRampAddAtVertex(
  map: TerrainMapData,
  vx: number,
  vy: number,
  modifiedSet: Set<number>
): void {
  const w = map.widthInVertices;
  const h = map.heightInVertices;
  const centerIdx = vy * w + vx;
  const centerLayer = map.vertices[centerIdx].layerHeight;

  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (const [dx, dy] of dirs) {
    const nx = vx + dx;
    const ny = vy + dy;
    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
    const nIdx = ny * w + nx;
    const nLayer = map.vertices[nIdx].layerHeight;

    if (nLayer === centerLayer + 1) {
      // Center is the lower cliff foot; check back vertex in (-dx, -dy)
      const bx = vx - dx;
      const by = vy - dy;
      map.vertices[centerIdx].isRamp = true;
      modifiedSet.add(centerIdx);
      map.vertices[nIdx].isRamp = true;
      modifiedSet.add(nIdx);
      if (bx >= 0 && bx < w && by >= 0 && by < h) {
        const bIdx = by * w + bx;
        if (map.vertices[bIdx].layerHeight === centerLayer) {
          map.vertices[bIdx].isRamp = true;
          modifiedSet.add(bIdx);
        }
      }
    } else if (nLayer === centerLayer - 1) {
      // Center is the upper cliff crest; n is the lower cliff foot, check back beyond n
      const bx = nx - dx;
      const by = ny - dy;
      map.vertices[centerIdx].isRamp = true;
      modifiedSet.add(centerIdx);
      map.vertices[nIdx].isRamp = true;
      modifiedSet.add(nIdx);
      if (bx >= 0 && bx < w && by >= 0 && by < h) {
        const bIdx = by * w + bx;
        if (map.vertices[bIdx].layerHeight === nLayer) {
          map.vertices[bIdx].isRamp = true;
          modifiedSet.add(bIdx);
        }
      }
    }
  }
}

/**
 * Enforces Warcraft III's maximum cliff level delta (MAX_CLIFF_LEVEL_DELTA = 2)
 * softly around edited vertices by clamping immediate neighbors if delta > 2.
 */
function enforceCliffDeltaConstraint(
  map: TerrainMapData,
  editedIndices: Set<number>
): void {
  const w = map.widthInVertices;
  const h = map.heightInVertices;
  const queue = Array.from(editedIndices);

  while (queue.length > 0) {
    const idx = queue.shift()!;
    const vx = idx % w;
    const vy = Math.floor(idx / w);
    const center = map.vertices[idx];

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = vx + dx;
        const ny = vy + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nIdx = ny * w + nx;
        const neighbor = map.vertices[nIdx];
        const diff = center.layerHeight - neighbor.layerHeight;
        if (Math.abs(diff) > MAX_CLIFF_LEVEL_DELTA) {
          neighbor.layerHeight =
            diff > 0
              ? center.layerHeight - MAX_CLIFF_LEVEL_DELTA
              : center.layerHeight + MAX_CLIFF_LEVEL_DELTA;
          neighbor.layerHeight = Math.max(MIN_LAYER_HEIGHT, Math.min(MAX_LAYER_HEIGHT, neighbor.layerHeight));
          neighbor.isRamp = false;
          if (neighbor.cliffTexture >= CLIFF_TEXTURE_NONE && center.cliffTexture < CLIFF_TEXTURE_NONE) {
            neighbor.cliffTexture = center.cliffTexture;
          }
          queue.push(nIdx);
        }
      }
    }
  }
}

/**
 * Applies a terrain editor brush step to `map` at vertex (centerVx, centerVy).
 * Mutates `map.vertices` in place and returns the list of modified vertex indices.
 */
export function applyEditorBrush(
  map: TerrainMapData,
  centerVx: number,
  centerVy: number,
  settings: EditorBrushSettings,
  context: BrushStrokeContext
): number[] {
  if (settings.category === 'navigate') return [];

  context.stepCounter++;
  const affected = getVerticesInBrush(map, centerVx, centerVy, settings.size, settings.shape);
  if (affected.length === 0) return [];

  const modifiedIndices: number[] = [];
  const w = map.widthInVertices;
  const h = map.heightInVertices;

  if (settings.category === 'texture') {
    const texIdx = Math.max(0, Math.min(Math.max(0, map.groundTextures.length - 1), settings.textureIndex));
    for (const item of affected) {
      const v = map.vertices[item.index];
      v.groundTexture = texIdx;
      v.groundVariation = Math.floor(deterministicHash(item.vx, item.vy, texIdx + 3) * 16);
      modifiedIndices.push(item.index);
    }
    return modifiedIndices;
  }

  if (settings.category === 'flags') {
    for (const item of affected) {
      const v = map.vertices[item.index];
      if (settings.flagMode === 'blight_add') {
        v.isBlight = true;
      } else if (settings.flagMode === 'blight_remove') {
        v.isBlight = false;
      } else if (settings.flagMode === 'boundary_add') {
        v.isBoundary = true;
      } else if (settings.flagMode === 'boundary_remove') {
        v.isBoundary = false;
      }
      modifiedIndices.push(item.index);
    }
    return modifiedIndices;
  }

  if (settings.category === 'height') {
    const stepBase = Math.max(8, Math.round(settings.strength * 24));
    const snapshot =
      settings.heightMode === 'smooth' ? cloneVertices(map.vertices) : null;

    for (const item of affected) {
      const v = map.vertices[item.index];
      if (settings.heightMode === 'raise') {
        v.groundHeight = Math.min(65535, Math.round(v.groundHeight + stepBase * item.weight));
      } else if (settings.heightMode === 'lower') {
        v.groundHeight = Math.max(0, Math.round(v.groundHeight - stepBase * item.weight));
      } else if (settings.heightMode === 'plateau') {
        const blend = Math.min(1, 0.45 + 0.55 * item.weight);
        v.groundHeight = Math.round(
          v.groundHeight + (context.anchorGroundHeight - v.groundHeight) * blend
        );
      } else if (settings.heightMode === 'noise') {
        const r = deterministicHash(item.vx, item.vy, context.stepCounter) * 2 - 1;
        v.groundHeight = Math.max(
          0,
          Math.min(65535, Math.round(v.groundHeight + r * stepBase * 1.15 * item.weight))
        );
      } else if (settings.heightMode === 'smooth' && snapshot) {
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = item.vx + dx;
            const ny = item.vy + dy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              sum += snapshot[ny * w + nx].groundHeight;
              count++;
            }
          }
        }
        const avg = count > 0 ? sum / count : v.groundHeight;
        v.groundHeight = Math.round(
          v.groundHeight + (avg - v.groundHeight) * Math.min(0.85, 0.35 + item.weight * 0.45)
        );
      }
      modifiedIndices.push(item.index);
    }
    return modifiedIndices;
  }

  // Category === 'cliff' (cliffs, water, ramps)
  const cliffTex = Math.max(
    0,
    Math.min(Math.max(0, map.cliffTextures.length - 1), settings.cliffTextureIndex)
  );
  const editedSet = new Set<number>();

  if (settings.cliffMode === 'ramp_add' || settings.cliffMode === 'ramp_remove') {
    if (settings.cliffMode === 'ramp_add') {
      for (const item of affected) {
        applyRampAddAtVertex(map, item.vx, item.vy, editedSet);
      }
      return Array.from(editedSet);
    } else {
      for (const item of affected) {
        map.vertices[item.index].isRamp = false;
        editedSet.add(item.index);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = item.vx + dx;
            const ny = item.vy + dy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const nIdx = ny * w + nx;
              if (map.vertices[nIdx].isRamp) {
                map.vertices[nIdx].isRamp = false;
                editedSet.add(nIdx);
              }
            }
          }
        }
      }
      return Array.from(editedSet);
    }
  }

  if (settings.cliffMode === 'water_pond') {
    for (const item of affected) {
      const v = map.vertices[item.index];
      v.waterHeight = context.anchorWaterHeight || ZERO_HEIGHT;
      v.isWater = true;
      // Carve smooth depression below waterZ without changing layerHeight
      const targetGround = Math.max(0, v.waterHeight - 540);
      v.groundHeight = Math.round(
        v.groundHeight + (targetGround - v.groundHeight) * Math.min(1, 0.45 + 0.55 * item.weight)
      );
      modifiedIndices.push(item.index);
    }
    return modifiedIndices;
  }

  for (const item of affected) {
    const v = map.vertices[item.index];
    const orig = context.initialVertices[item.index];

    if (settings.cliffMode === 'same') {
      v.layerHeight = context.anchorLayerHeight;
      v.cliffTexture = cliffTex;
      v.isRamp = false;
    } else if (settings.cliffMode === 'increase_1') {
      v.layerHeight = Math.min(MAX_LAYER_HEIGHT, orig.layerHeight + 1);
      v.cliffTexture = cliffTex;
      v.isRamp = false;
      if (v.layerHeight >= BASE_LAYER_HEIGHT && v.isWater) {
        v.isWater = false;
      }
    } else if (settings.cliffMode === 'increase_2') {
      v.layerHeight = Math.min(MAX_LAYER_HEIGHT, orig.layerHeight + 2);
      v.cliffTexture = cliffTex;
      v.isRamp = false;
      if (v.layerHeight >= BASE_LAYER_HEIGHT && v.isWater) {
        v.isWater = false;
      }
    } else if (settings.cliffMode === 'decrease_1') {
      v.layerHeight = Math.max(MIN_LAYER_HEIGHT, orig.layerHeight - 1);
      v.cliffTexture = cliffTex;
      v.isRamp = false;
    } else if (settings.cliffMode === 'decrease_2') {
      v.layerHeight = Math.max(MIN_LAYER_HEIGHT, orig.layerHeight - 2);
      v.cliffTexture = cliffTex;
      v.isRamp = false;
    } else if (settings.cliffMode === 'shallow_water') {
      v.layerHeight = Math.max(MIN_LAYER_HEIGHT, Math.min(orig.layerHeight - 1, BASE_LAYER_HEIGHT - 1));
      v.waterHeight = context.anchorWaterHeight || ZERO_HEIGHT;
      v.isWater = true;
      v.cliffTexture = cliffTex;
      v.isRamp = false;
      v.groundHeight = ZERO_HEIGHT;
    } else if (settings.cliffMode === 'deep_water') {
      v.layerHeight = Math.max(MIN_LAYER_HEIGHT, Math.min(orig.layerHeight - 2, BASE_LAYER_HEIGHT - 2));
      v.waterHeight = context.anchorWaterHeight || ZERO_HEIGHT;
      v.isWater = true;
      v.cliffTexture = cliffTex;
      v.isRamp = false;
      v.groundHeight = ZERO_HEIGHT;
    }

    v.cliffVariation = Math.floor(deterministicHash(item.vx, item.vy, 91) * 4);
    editedSet.add(item.index);
    modifiedIndices.push(item.index);
  }

  enforceCliffDeltaConstraint(map, editedSet);
  return modifiedIndices;
}
