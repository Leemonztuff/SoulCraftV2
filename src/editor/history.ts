/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TerrainMapData, TerrainVertex } from '../terrain/types';
import { EditorStrokeRecord, VertexDelta } from './types';

function verticesEqual(a: TerrainVertex, b: TerrainVertex): boolean {
  return (
    a.groundHeight === b.groundHeight &&
    a.waterHeight === b.waterHeight &&
    a.isMapEdge === b.isMapEdge &&
    a.groundTexture === b.groundTexture &&
    a.isRamp === b.isRamp &&
    a.isBlight === b.isBlight &&
    a.isWater === b.isWater &&
    a.isBoundary === b.isBoundary &&
    a.groundVariation === b.groundVariation &&
    a.cliffVariation === b.cliffVariation &&
    a.layerHeight === b.layerHeight &&
    a.cliffTexture === b.cliffTexture
  );
}

/**
 * Sparse diff-based Undo / Redo stack for terrain editor strokes.
 */
export class TerrainHistoryManager {
  private readonly undoStack: EditorStrokeRecord[] = [];
  private readonly redoStack: EditorStrokeRecord[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 60) {
    this.maxEntries = maxEntries;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  /**
   * Computes a minimal vertex diff between `beforeVertices` and `afterMap.vertices`
   * and pushes it onto the undo stack (clearing redo). Returns false if nothing changed.
   */
  recordStroke(
    label: string,
    beforeVertices: readonly TerrainVertex[],
    afterMap: TerrainMapData
  ): boolean {
    const deltas: VertexDelta[] = [];
    const len = Math.min(beforeVertices.length, afterMap.vertices.length);
    for (let i = 0; i < len; i++) {
      const b = beforeVertices[i];
      const a = afterMap.vertices[i];
      if (!verticesEqual(b, a)) {
        deltas.push({
          index: i,
          before: { ...b },
          after: { ...a },
        });
      }
    }

    if (deltas.length === 0) return false;

    this.undoStack.push({ label, deltas });
    if (this.undoStack.length > this.maxEntries) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    return true;
  }

  undo(map: TerrainMapData): boolean {
    const record = this.undoStack.pop();
    if (!record) return false;
    for (const d of record.deltas) {
      if (d.index >= 0 && d.index < map.vertices.length) {
        map.vertices[d.index] = { ...d.before };
      }
    }
    this.redoStack.push(record);
    return true;
  }

  redo(map: TerrainMapData): boolean {
    const record = this.redoStack.pop();
    if (!record) return false;
    for (const d of record.deltas) {
      if (d.index >= 0 && d.index < map.vertices.length) {
        map.vertices[d.index] = { ...d.after };
      }
    }
    this.undoStack.push(record);
    return true;
  }
}
