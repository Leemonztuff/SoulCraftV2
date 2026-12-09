/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * GameScene - Wrapper ligero alrededor de TerrainScene que expone solo API de juego.
 * Oculta automáticamente herramientas de editor (brush, selection feedback, gizmos)
 * para que el modo de juego esté limpio y aislado.
 */

import { TerrainSceneController as TerrainScene, TerrainSceneStats } from './TerrainScene';
import { TerrainMapData } from '../terrain/types';
import { ImportedMapExtras } from '../terrain/w3xLoader';
import { TextureMappingTable } from '../terrain/textureRegistry';
import { W3xOverlayOptions } from './w3xOverlay';
import { AppScreenMode, GameState } from '../game/types';

export interface GameSceneCallbacks {
  onStats?: (stats: TerrainSceneStats) => void;
  onHoverVertex?: (info: any) => void;
  onGamePlayerStep?: (nextX: number, nextY: number, facingRad: number, distanceMoved: number) => void;
  onGameObjectClicked?: (interactId: string) => void;
  onBattleTileClicked?: (gx: number, gy: number) => void;
  onBattleTileHover?: (cell: { gx: number; gy: number } | null) => void;
  onBattleProjectedMarkers?: (markers: any[]) => void;
}

export class GameScene {
  private scene: TerrainScene;
  private container: HTMLElement;

  constructor(container: HTMLElement, initialMap: TerrainMapData, options?: {
    showGrid?: boolean;
    wireframe?: boolean;
    textureTable?: TextureMappingTable;
    extras?: ImportedMapExtras | null;
    overlayOptions?: W3xOverlayOptions;
    appMode?: AppScreenMode;
    gameState?: GameState;
    callbacks?: GameSceneCallbacks;
  }) {
    this.container = container;

    this.scene = new TerrainScene(container, initialMap, {
      showGrid: options?.showGrid,
      wireframe: options?.wireframe,
      textureTable: options?.textureTable,
      extras: options?.extras,
      overlayOptions: options?.overlayOptions,
      editorSettings: undefined, // No editor settings in game mode
      appMode: options?.appMode ?? 'title',
      gameState: options?.gameState,
      onStats: options?.callbacks?.onStats,
      onHoverVertex: options?.callbacks?.onHoverVertex,
      onGamePlayerStep: options?.callbacks?.onGamePlayerStep,
      onGameObjectClicked: options?.callbacks?.onGameObjectClicked,
      onBattleTileClicked: options?.callbacks?.onBattleTileClicked,
      onBattleTileHover: options?.callbacks?.onBattleTileHover,
      onBattleProjectedMarkers: options?.callbacks?.onBattleProjectedMarkers,
    });
  }

  public setMap(map: TerrainMapData, options?: {
    showGrid?: boolean;
    wireframe?: boolean;
    extended8x4?: boolean;
    textureTable?: TextureMappingTable;
    extras?: ImportedMapExtras | null;
    frameCamera?: boolean;
  }): void {
    this.scene.setMap(map, options);
  }

  public setGameStateSnapshot(state: GameState): void {
    this.scene.setGameStateSnapshot(state);
  }

  public setAppMode(mode: AppScreenMode): void {
    this.scene.setAppMode(mode);
  }

  public setCameraMode(mode: 'third_person' | 'isometric_25d'): void {
    this.scene.setCameraMode(mode);
  }

  public setCameraParams(distance: number, pitchDeg: number): void {
    this.scene.setCameraParams(distance, pitchDeg);
  }

  public setVirtualJoystick(vx: number, vy: number): void {
    this.scene.setVirtualJoystick(vx, vy);
  }

  public setEditorSettings(): void {
    // No-op in GameScene - editor settings not applicable
  }

  public setOverlayOptions(options: W3xOverlayOptions): void {
    this.scene.setOverlayOptions(options);
  }

  public setDisplayOptions(options: { showGrid: boolean; wireframe: boolean }): void {
    this.scene.setDisplayOptions(options);
  }

  public enterBattleMode(playerWorldX: number, playerWorldY: number): void {
    this.scene.enterBattleMode(playerWorldX, playerWorldY);
  }

  public exitBattleMode(): void {
    this.scene.exitBattleMode();
  }

  public refreshTerrainGeometry(): void {
    this.scene.refreshTerrainGeometry();
  }

  public resize(): void {
    // TerrainScene doesn't expose a public resize method yet;
    // container size changes are handled by CSS/container resize observer.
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
