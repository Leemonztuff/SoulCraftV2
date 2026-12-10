/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { TerrainVertex } from '../terrain/types';

export type BrushShape = 'circle' | 'square';

export type EditorToolCategory =
  | 'navigate'
  | 'texture'
  | 'cliff'
  | 'height'
  | 'flags'
  | 'props'
  | 'actors';

export type CliffToolMode =
  | 'same'
  | 'increase_1'
  | 'increase_2'
  | 'decrease_1'
  | 'decrease_2'
  | 'shallow_water'
  | 'deep_water'
  | 'water_pond'
  | 'ramp_add'
  | 'ramp_remove';

export type HeightToolMode = 'raise' | 'lower' | 'plateau' | 'smooth' | 'noise';

export type FlagToolMode =
  | 'blight_add'
  | 'blight_remove'
  | 'boundary_add'
  | 'boundary_remove';

export type PropInteractionMode = 'place' | 'select';
export type GizmoTransformMode = 'scale' | 'rotate' | 'translate';

export interface PlacedObjectSummary {
  id: string;
  label: string;
  slotName: string | null;
  categoria: 'vegetacion' | 'prop' | 'edificio' | 'custom';
  source: 'propio' | 'provisional' | 'generado' | 'custom';
  player: number;
  scale: [number, number, number];
  rotationDeg: number;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface EditorBrushSettings {
  category: EditorToolCategory;
  size: number; // 1, 2, 3, 5, 8
  shape: BrushShape;
  strength: number; // 1..10 for continuous height tools
  textureIndex: number;
  cliffTextureIndex: number;
  cliffMode: CliffToolMode;
  heightMode: HeightToolMode;
  flagMode: FlagToolMode;
  selectedPropTemplateId?: string;
  selectedPlayerIndex?: number;
  propInteractionMode?: PropInteractionMode;
  gizmoMode?: GizmoTransformMode;
  selectedActorPresetId?: string;
}

export interface VertexDelta {
  index: number;
  before: TerrainVertex;
  after: TerrainVertex;
}

export interface EditorStrokeRecord {
  label: string;
  deltas: VertexDelta[];
}

export interface BrushStrokeContext {
  anchorVx: number;
  anchorVy: number;
  anchorGroundHeight: number;
  anchorLayerHeight: number;
  anchorWaterHeight: number;
  /** Initial snapshot of vertices at stroke start for relative cliff +/-1/+/-2 clamping */
  initialVertices: TerrainVertex[];
  stepCounter: number;
}
