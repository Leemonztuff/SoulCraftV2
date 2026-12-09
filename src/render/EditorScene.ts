/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * EditorScene - Wrapper ligero alrededor de TerrainScene que expone solo API de editor.
 * Incluye herramientas de creación (brush, selection feedback, transform controls, gizmos)
 * y oculta elementos exclusivos de juego.
 */

import * as THREE from 'three';
import { TerrainSceneController as TerrainScene, TerrainSceneStats } from './TerrainScene';
import { TerrainMapData } from '../terrain/types';
import { ImportedMapExtras } from '../terrain/w3xLoader';
import { TextureMappingTable } from '../terrain/textureRegistry';
import { W3xOverlayOptions } from './w3xOverlay';
import { AppScreenMode } from '../game/types';
import { EditorBrushSettings, PlacedObjectSummary } from '../editor/types';

export interface EditorSceneCallbacks {
  onStats?: (stats: TerrainSceneStats) => void;
  onStrokeCommitted?: (
    beforeVertices: TerrainMapData['vertices'],
    settings: EditorBrushSettings
  ) => void;
  onHoverVertex?: (info: any) => void;
  onModelsSnapshot?: (snapshot: any) => void;
  onSelectedPlacedObjectChange?: (selected: PlacedObjectSummary | null) => void;
}

export interface MapPropPlacement {
  slotName: string | null;
  customName?: string | null;
  proceduralId?: string | null;
  worldX: number;
  worldY: number;
  rotationDeg: number;
  scale: number;
  scaleXYZ?: [number, number, number];
  player?: number;
}

export interface EditorSceneOptions {
  showGrid?: boolean;
  wireframe?: boolean;
  textureTable?: TextureMappingTable;
  extras?: ImportedMapExtras | null;
  overlayOptions?: W3xOverlayOptions;
  editorSettings?: EditorBrushSettings;
  appMode?: AppScreenMode;
  callbacks?: EditorSceneCallbacks;
}

export class EditorScene {
  private scene: TerrainScene;
  private container: HTMLElement;

  constructor(container: HTMLElement, initialMap: TerrainMapData, options?: EditorSceneOptions) {
    this.container = container;

    this.scene = new TerrainScene(container, initialMap, {
      showGrid: options?.showGrid,
      wireframe: options?.wireframe,
      textureTable: options?.textureTable,
      extras: options?.extras,
      overlayOptions: options?.overlayOptions,
      editorSettings: options?.editorSettings,
      appMode: options?.appMode ?? 'editor',
      gameState: undefined, // No game state in editor mode
      onStats: options?.callbacks?.onStats,
      onHoverVertex: options?.callbacks?.onHoverVertex,
      onGamePlayerStep: undefined, // No game steps in editor mode
      onGameObjectClicked: undefined,
      onBattleTileClicked: undefined,
      onBattleTileHover: undefined,
      onBattleProjectedMarkers: undefined,
      onStrokeCommitted: options?.callbacks?.onStrokeCommitted,
      onCustomModelsChanged: undefined,
      onModelsSnapshot: options?.callbacks?.onModelsSnapshot,
      onSelectedPlacedObjectChange: options?.callbacks?.onSelectedPlacedObjectChange,
    });
  }

  public setMap(map: TerrainMapData): void {
    this.scene.setMap(map);
  }

  public setEditorSettings(settings: EditorBrushSettings): void {
    this.scene.setEditorSettings(settings);
  }

  public setOverlayOptions(options: W3xOverlayOptions): void {
    this.scene.setOverlayOptions(options);
  }

  public setDisplayOptions(options: { showGrid: boolean; wireframe: boolean }): void {
    this.scene.setDisplayOptions(options);
  }

  public setCameraMode(_mode: 'third_person' | 'isometric_25d'): void {
    // Editor uses its own camera controls, no-op
  }

  public setCameraParams(distance: number, pitchDeg: number): void {
    this.scene.setCameraParams(distance, pitchDeg);
  }

  public setVirtualJoystick(_vx: number, _vy: number): void {
    // No-op in editor
  }

  public refreshTerrainGeometry(): void {
    this.scene.refreshTerrainGeometry();
  }

  public exportPlacedProps(): MapPropPlacement[] {
    return this.scene.exportPlacedProps ? this.scene.exportPlacedProps() : [];
  }

  public loadPlacedProps(props: MapPropPlacement[]): void {
    this.scene.loadPlacedProps?.(props);
  }

  public selectPlacedObject(id: string | null): void {
    this.scene.selectPlacedObject?.(id);
  }

  public updateSelectedPlacedObjectScale(scale: [number, number, number] | number): void {
    this.scene.updateSelectedPlacedObjectScale?.(scale);
  }

  public updateSelectedPlacedObjectRotation(rotationDeg: number): void {
    this.scene.updateSelectedPlacedObjectRotation?.(rotationDeg);
  }

  public deleteSelectedPlacedObject(): void {
    this.scene.deleteSelectedPlacedObject?.();
  }

  public registerCustomModel(name: string, rawObj: THREE.Object3D): void {
    this.scene.registerCustomModel?.(name, rawObj);
  }

  public async importCustomModel(file: File): Promise<string> {
    return this.scene.importCustomModel?.(file) ?? '';
  }

  public async importModZip(file: File): Promise<number> {
    return this.scene.importModZip?.(file) ?? 0;
  }

  public handleUndo(): void {
    // handleUndo is managed by App.tsx historyRef, not TerrainSceneController
  }

  public handleRedo(): void {
    // handleRedo is managed by App.tsx historyRef, not TerrainSceneController
  }

  public resize(): void {
    // Resize is handled by container CSS/container resize observer
  }

  public dispose(): void {
    this.scene.dispose();
  }

  // Expose raw scene for advanced use cases
  get rawScene(): TerrainScene {
    return this.scene;
  }

  get containerElement(): HTMLElement {
    return this.container;
  }
}
