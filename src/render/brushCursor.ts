/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { getVerticesInBrush } from '../editor/brush';
import { EditorBrushSettings } from '../editor/types';
import { getVertexGroundZ } from '../terrain/grid';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';

export class BrushCursorOverlay {
  readonly group = new THREE.Group();
  private ringLine: THREE.LineLoop | null = null;
  private dotsMesh: THREE.InstancedMesh | null = null;
  private dotGeo: THREE.SphereGeometry;
  private dotMat: THREE.MeshBasicMaterial;
  private lineMat: THREE.LineBasicMaterial;

  constructor() {
    this.dotGeo = new THREE.SphereGeometry(12, 8, 6);
    this.dotMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
    this.lineMat = new THREE.LineBasicMaterial({ color: '#38bdf8' });
    this.group.visible = false;
  }

  public update(
    map: TerrainMapData,
    hoverVx: number | null,
    hoverVy: number | null,
    settings: EditorBrushSettings
  ): void {
    if (
      hoverVx === null ||
      hoverVy === null ||
      settings.category === 'navigate' ||
      (settings.category === 'props' && settings.propInteractionMode === 'select')
    ) {
      this.group.visible = false;
      return;
    }

    const effectiveSize = settings.category === 'props' ? 1 : settings.size;
    const affected = getVerticesInBrush(map, hoverVx, hoverVy, effectiveSize, settings.shape);
    if (affected.length === 0) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;

    // Color-code cursor by tool category
    if (settings.category === 'cliff') {
      this.lineMat.color.set('#f59e0b');
      this.dotMat.color.set('#fbbf24');
    } else if (settings.category === 'height') {
      this.lineMat.color.set('#38bdf8');
      this.dotMat.color.set('#7dd3fc');
    } else if (settings.category === 'flags') {
      this.lineMat.color.set('#c084fc');
      this.dotMat.color.set('#e879f9');
    } else {
      this.lineMat.color.set('#34d399');
      this.dotMat.color.set('#6ee7b7');
    }

    // Update vertex dots
    if (this.dotsMesh) {
      this.group.remove(this.dotsMesh);
      this.dotsMesh.dispose();
      this.dotsMesh = null;
    }

    const dots = new THREE.InstancedMesh(this.dotGeo, this.dotMat, affected.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < affected.length; i++) {
      const a = affected[i];
      const v = map.vertices[a.index];
      const wx = map.offsetX + a.vx * TILE_SIZE;
      const wy = map.offsetY + a.vy * TILE_SIZE;
      const wz = getVertexGroundZ(v) + 10;
      const scale = 0.55 + a.weight * 0.55;
      dummy.position.set(wx, wy, wz);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      dots.setMatrixAt(i, dummy.matrix);
    }
    dots.instanceMatrix.needsUpdate = true;
    dots.frustumCulled = false;
    this.dotsMesh = dots;
    this.group.add(dots);

    // Update outer perimeter outline conforming to terrain heights
    if (this.ringLine) {
      this.group.remove(this.ringLine);
      this.ringLine.geometry.dispose();
      this.ringLine = null;
    }

    const clampedSize = Math.max(1, Math.round(settings.size));
    const cx = clampedSize % 2 === 0 ? hoverVx + 0.5 : hoverVx;
    const cy = clampedSize % 2 === 0 ? hoverVy + 0.5 : hoverVy;
    const radiusGrid = Math.max(0.42, (clampedSize - 1) * 0.5 + 0.35);

    const pts: THREE.Vector3[] = [];
    const sampleZ = (gx: number, gy: number) => {
      const sx = Math.max(0, Math.min(map.widthInVertices - 1, Math.round(gx)));
      const sy = Math.max(0, Math.min(map.heightInVertices - 1, Math.round(gy)));
      return getVertexGroundZ(map.vertices[sy * map.widthInVertices + sx]) + 14;
    };

    if (settings.shape === 'square') {
      const minX = cx - radiusGrid;
      const maxX = cx + radiusGrid;
      const minY = cy - radiusGrid;
      const maxY = cy + radiusGrid;
      const corners: Array<[number, number]> = [
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
      ];
      for (let e = 0; e < 4; e++) {
        const [x0, y0] = corners[e];
        const [x1, y1] = corners[(e + 1) % 4];
        for (let s = 0; s < 6; s++) {
          const t = s / 6;
          const gx = x0 + (x1 - x0) * t;
          const gy = y0 + (y1 - y0) * t;
          pts.push(new THREE.Vector3(map.offsetX + gx * TILE_SIZE, map.offsetY + gy * TILE_SIZE, sampleZ(gx, gy)));
        }
      }
    } else {
      const segments = 32;
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const gx = cx + Math.cos(a) * radiusGrid;
        const gy = cy + Math.sin(a) * radiusGrid;
        pts.push(new THREE.Vector3(map.offsetX + gx * TILE_SIZE, map.offsetY + gy * TILE_SIZE, sampleZ(gx, gy)));
      }
    }

    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this.ringLine = new THREE.LineLoop(lineGeo, this.lineMat);
    this.ringLine.frustumCulled = false;
    this.group.add(this.ringLine);
  }

  public dispose(): void {
    if (this.ringLine) {
      this.ringLine.geometry.dispose();
      this.ringLine = null;
    }
    if (this.dotsMesh) {
      this.dotsMesh.dispose();
      this.dotsMesh = null;
    }
    this.dotGeo.dispose();
    this.dotMat.dispose();
    this.lineMat.dispose();
  }
}
