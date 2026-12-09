/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getMapDimensionsInTiles, getTileCorners, getVertexGroundZ } from '../terrain/grid';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';

export interface TerrainHitResult {
  worldX: number;
  worldY: number;
  worldZ: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
}

function intersectRayTriangle(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number
): number | null {
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;

  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;

  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-8) return null;

  const invDet = 1 / det;
  const tx = ox - ax;
  const ty = oy - ay;
  const tz = oz - az;

  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -1e-5 || u > 1 + 1e-5) return null;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;

  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < -1e-5 || u + v > 1 + 1e-5) return null;

  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return t >= 0 ? t : null;
}

/**
 * Pure TypeScript ray-terrain intersection matching the exact TL->BR triangle layout
 * of the terrain shaders. Works accurately over cliffs, hills, and water beds.
 */
export function raycastTerrainMap(
  map: TerrainMapData,
  origin: readonly [number, number, number],
  direction: readonly [number, number, number]
): TerrainHitResult | null {
  const { width, height } = getMapDimensionsInTiles(map);
  if (width <= 0 || height <= 0) return null;

  const [ox, oy, oz] = origin;
  const [dx, dy, dz] = direction;

  const minX = map.offsetX;
  const minY = map.offsetY;
  const maxX = map.offsetX + width * TILE_SIZE;
  const maxY = map.offsetY + height * TILE_SIZE;

  // Compute loose Z bounds for early ray-AABB rejection
  const minZ = -1200;
  const maxZ = 2800;

  let tMin = 0;
  let tMax = Infinity;

  const clipAxis = (o: number, d: number, bMin: number, bMax: number): boolean => {
    if (Math.abs(d) < 1e-8) {
      return o >= bMin && o <= bMax;
    }
    let t1 = (bMin - o) / d;
    let t2 = (bMax - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    return tMin <= tMax;
  };

  if (!clipAxis(ox, dx, minX, maxX)) return null;
  if (!clipAxis(oy, dy, minY, maxY)) return null;
  if (!clipAxis(oz, dz, minZ, maxZ)) return null;

  // March along ray inside XY bounds using 2D DDA over tiles
  const startT = Math.max(0, tMin - 1e-3);
  const startX = ox + dx * startT;
  const startY = oy + dy * startT;

  let tx = Math.max(0, Math.min(width - 1, Math.floor((startX - minX) / TILE_SIZE)));
  let ty = Math.max(0, Math.min(height - 1, Math.floor((startY - minY) / TILE_SIZE)));

  const stepX = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0;
  const stepY = dy > 1e-8 ? 1 : dy < -1e-8 ? -1 : 0;

  const nextTileBoundaryX = minX + (tx + (stepX > 0 ? 1 : 0)) * TILE_SIZE;
  const nextTileBoundaryY = minY + (ty + (stepY > 0 ? 1 : 0)) * TILE_SIZE;

  let tNextX = stepX !== 0 ? (nextTileBoundaryX - ox) / dx : Infinity;
  let tNextY = stepY !== 0 ? (nextTileBoundaryY - oy) / dy : Infinity;
  const tDeltaX = stepX !== 0 ? Math.abs(TILE_SIZE / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(TILE_SIZE / dy) : Infinity;

  let bestT = Infinity;
  const maxSteps = width + height + 8;

  for (let step = 0; step < maxSteps; step++) {
    if (tx < 0 || tx >= width || ty < 0 || ty >= height) break;

    const corners = getTileCorners(map, tx, ty);
    const x0 = minX + tx * TILE_SIZE;
    const x1 = x0 + TILE_SIZE;
    const y0 = minY + ty * TILE_SIZE;
    const y1 = y0 + TILE_SIZE;

    const zTL = getVertexGroundZ(corners.tl);
    const zTR = getVertexGroundZ(corners.tr);
    const zBR = getVertexGroundZ(corners.br);
    const zBL = getVertexGroundZ(corners.bl);

    // Lower-left triangle: TL -> BL -> BR
    const tA = intersectRayTriangle(ox, oy, oz, dx, dy, dz, x0, y1, zTL, x0, y0, zBL, x1, y0, zBR);
    if (tA !== null && tA < bestT) bestT = tA;

    // Upper-right triangle: TL -> BR -> TR
    const tB = intersectRayTriangle(ox, oy, oz, dx, dy, dz, x0, y1, zTL, x1, y0, zBR, x1, y1, zTR);
    if (tB !== null && tB < bestT) bestT = tB;

    if (bestT < Infinity) {
      const worldX = ox + dx * bestT;
      const worldY = oy + dy * bestT;
      const worldZ = oz + dz * bestT;
      const vx = Math.max(0, Math.min(map.widthInVertices - 1, Math.round((worldX - minX) / TILE_SIZE)));
      const vy = Math.max(0, Math.min(map.heightInVertices - 1, Math.round((worldY - minY) / TILE_SIZE)));
      return {
        worldX,
        worldY,
        worldZ,
        vx,
        vy,
        tx: Math.max(0, Math.min(width - 1, Math.floor((worldX - minX) / TILE_SIZE))),
        ty: Math.max(0, Math.min(height - 1, Math.floor((worldY - minY) / TILE_SIZE))),
      };
    }

    if (tNextX < tNextY) {
      if (tNextX > tMax + 1) break;
      tx += stepX;
      tNextX += tDeltaX;
    } else {
      if (tNextY > tMax + 1) break;
      ty += stepY;
      tNextY += tDeltaY;
    }
  }

  // Fallback plane at z = 0 if ray barely grazes boundary
  if (Math.abs(dz) > 1e-6) {
    const tPlane = -oz / dz;
    if (tPlane > 0) {
      const wx = ox + dx * tPlane;
      const wy = oy + dy * tPlane;
      if (wx >= minX && wx <= maxX && wy >= minY && wy <= maxY) {
        const vx = Math.max(0, Math.min(map.widthInVertices - 1, Math.round((wx - minX) / TILE_SIZE)));
        const vy = Math.max(0, Math.min(map.heightInVertices - 1, Math.round((wy - minY) / TILE_SIZE)));
        const v = map.vertices[vy * map.widthInVertices + vx];
        return {
          worldX: wx,
          worldY: wy,
          worldZ: getVertexGroundZ(v),
          vx,
          vy,
          tx: Math.max(0, Math.min(width - 1, Math.floor((wx - minX) / TILE_SIZE))),
          ty: Math.max(0, Math.min(height - 1, Math.floor((wy - minY) / TILE_SIZE))),
        };
      }
    }
  }

  return null;
}
