/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  applyEditorBrush,
  cloneVertices,
  createStrokeContext,
} from '../editor/brush';
import { createProceduralPropMesh, loadCustom3DModelFile } from '../editor/modelLoader';
import { importModZipArchive } from '../editor/zipModImporter';
import { raycastTerrainMap, TerrainHitResult } from '../editor/raycast';
import {
  BrushStrokeContext,
  EditorBrushSettings,
  GizmoTransformMode,
  PlacedObjectSummary,
} from '../editor/types';
import { disposeObject3DResources, normalizeModelToSlot } from '../models/modelNormalizer';
import { ModelSlotRegistry } from '../models/modelRegistry';
import { ModelCategory, ModelLoadSource, ModelRegistrySnapshot } from '../models/types';
import { analyzeCliffsAndRamps } from '../terrain/cliffs';
import { getVertexGroundZ } from '../terrain/grid';
import { TextureMappingTable } from '../terrain/textureRegistry';
import { TILE_SIZE, TerrainMapData, TerrainVertex } from '../terrain/types';
import { ImportedMapExtras } from '../terrain/w3xLoader';
import { W3ICameraBounds } from '../terrain/w3xParsers';
import { BrushCursorOverlay } from './brushCursor';
import { CliffAndRampRenderGroup, createCliffAndRampRenderGroup } from './cliffGeometry';
import { SelectionVisualOverlay } from './selectionFeedback';
import { createInstancedGroundMeshChunked, ChunkedInstancedGroundResult } from './terrainMesh';
import { createInstancedWaterMeshChunked, ChunkedInstancedWaterResult } from './waterMesh';
import {
  W3xOverlayOptions,
  W3xOverlayRenderResult,
  createW3xOverlayGroup,
} from './w3xOverlay';
import { GameWorldLayer } from './GameWorldLayer';
import { BattleArenaLayer, ProjectedBattleUnit } from './BattleArenaLayer';
import { WORLD_MAPS, isWorldPositionWalkable, sampleTerrainWorldZ } from '../game/maps';
import { tacticalCellToWorld } from '../game/battleArenaMap';
import { AppScreenMode, GameState, MapId, MapPropPlacement } from '../game/types';

export interface TerrainSceneStats {
  tileCount: number;
  cliffCount: number;
  rampCount: number;
  waterTileCount: number;
  shallowWaterCount: number;
  deepWaterCount: number;
  drawCalls: number;
  fps: number;
  isSoftwareGl: boolean;
}

export interface HoverVertexInfo {
  vx: number;
  vy: number;
  z: number;
  layerHeight: number;
  groundTextureCode: string;
  isWater: boolean;
  isRamp: boolean;
  isBlight: boolean;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

const DEFAULT_EDITOR_SETTINGS: EditorBrushSettings = {
  category: 'navigate',
  size: 3,
  shape: 'circle',
  strength: 4,
  textureIndex: 0,
  cliffTextureIndex: 0,
  cliffMode: 'increase_1',
  heightMode: 'raise',
  flagMode: 'blight_add',
  selectedPropTemplateId: 'slot:casa_01',
  selectedPlayerIndex: 0,
  propInteractionMode: 'place',
  gizmoMode: 'scale',
};

interface PlacedObjectRecord {
  id: string;
  label: string;
  slotName: string | null;
  customName: string | null;
  proceduralId: string | null;
  categoria: ModelCategory | 'custom';
  source: ModelLoadSource | 'custom';
  player: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  rotationZ: number;
  scale: [number, number, number];
  object: THREE.Object3D;
  disposables: Array<{ dispose: () => void }>;
}

const MIN_PLACED_SCALE = 0.15;
const MAX_PLACED_SCALE = 5.0;

/**
 * Unified hit result for both terrain (editor) and battle tile picking.
 * During battle, only gx/gy/worldX/worldY/worldZ are populated.
 * During editor, vx/vy/worldX/worldY/worldZ are populated.
 */
interface TerrainOrBattleHit {
  vx?: number;
  vy?: number;
  gx?: number;
  gy?: number;
  worldX?: number;
  worldY?: number;
  worldZ?: number;
}

export class TerrainSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly onStats?: (stats: TerrainSceneStats) => void;
  private readonly onStrokeCommitted?: (
    beforeVertices: TerrainVertex[],
    settings: EditorBrushSettings
  ) => void;
  private readonly onHoverVertex?: (info: HoverVertexInfo | null) => void;
  private readonly onCustomModelsChanged?: (names: string[]) => void;
  private readonly onModelsSnapshot?: (snapshot: ModelRegistrySnapshot) => void;
  private readonly onSelectedPlacedObjectChange?: (selected: PlacedObjectSummary | null) => void;

  private readonly modelRegistry = new ModelSlotRegistry();
  private readonly unsubscribeModels: () => void;
  private sceneEnvironmentTex: THREE.Texture | null = null;
  private placedPropsGroup = new THREE.Group();
  private placedObjectRecords: PlacedObjectRecord[] = [];
  private placedCounter = 0;
  private selectedPlacedId: string | null = null;
  private readonly selectionFeedback = new SelectionVisualOverlay();
  private readonly transformControls: TransformControls;
  private readonly raycaster = new THREE.Raycaster();
  private isGizmoDragging = false;
  private customModelTemplates = new Map<string, THREE.Object3D>();
  private customModelNames: string[] = [];

  private currentMap: TerrainMapData;
  private currentExtras: ImportedMapExtras | null = null;
  private currentTextureTable: TextureMappingTable | undefined;
  private currentShowGrid = false;
  private currentWireframe = false;
  private currentExtended8x4 = false;
  private currentCameraMode: 'third_person' | 'isometric_25d' = 'third_person';

  private overlayOptions: W3xOverlayOptions = {
    showMarkers: true,
    showPathability: false,
    showCameraBounds: true,
  };

  private editorSettings: EditorBrushSettings = { ...DEFAULT_EDITOR_SETTINGS };
  private brushCursor = new BrushCursorOverlay();
  private hoverVx: number | null = null;
  private hoverVy: number | null = null;

  private activeStroke: BrushStrokeContext | null = null;
  private strokeBeforeVertices: TerrainVertex[] | null = null;
  private lastPaintedVx = -1;
  private lastPaintedVy = -1;

  // Cached procedural texture arrays so brush strokes only rebuild geometry buffers
  private cachedGroundTexKey = '';
  private cachedGroundTexArray: THREE.DataArrayTexture | null = null;
  private cachedGroundAtlasSize: { width: number; height: number } | null = null;
  private cachedCliffTexKey = '';
  private cachedCliffTexArray: THREE.DataArrayTexture | null = null;

  private groundResult: ChunkedInstancedGroundResult | null = null;
  private cliffResult: CliffAndRampRenderGroup | null = null;
  private waterResult: ChunkedInstancedWaterResult | null = null;
  private overlayResult: W3xOverlayRenderResult | null = null;

  private readonly animStartTime = performance.now();
  private targetX = 0;
  private targetY = 0;
  private cameraDistance = 1650;
  private cameraPitchDeg = 56;
  private cameraYawDeg = 0;

  private desiredTargetX = 0;
  private desiredTargetY = 0;
  private desiredCameraDistance = 1650;
  private desiredCameraPitchDeg = 56;
  private desiredCameraYawDeg = 0;
  private playZoomDistance = 1080;
  private cameraShakeAmount = 0;
  private lastSelectedBattleUnitId: string | null = null;

  private keysHeld = new Set<string>();
  private isPanning = false;
  private isOrbitingBattle = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeTouchPointers = new Map<
    number,
    { x: number; y: number; startX: number; startY: number }
  >();
  private lastPinchDist: number | null = null;
  private touchOrbitActive = false;
  private hadMultiTouch = false;

  private frameId = 0;
  private disposed = false;
  private renderBusy = false;
  private renderDirty = false;
  private lastStatsTime = performance.now();
  private framesSinceStats = 0;
  private currentFps = 0;

  private appMode: AppScreenMode = 'title';
  private editorPreviewMapId: MapId | null = null;
  private gameWorldLayer: GameWorldLayer;
  private battleArenaLayer: BattleArenaLayer;
  private isBattleActive = false;
  private explorationUnloadedForBattle = false;
  private battleDome: THREE.Mesh | null = null;
  private lastBattleMoveRayMs = 0;

  /** Center of the tactical grid in world coordinates (player position at battle start). */
  private battleCenterX = 0;
  private battleCenterY = 0;

  // Fade transition state for entering/exiting battle dome
  private fadeAlpha = 0; // 0 = fully transparent (exploration), 1 = fully opaque (battle dome)
  private fadeTargetAlpha = 0;
  private fadeSpeed = 1.5; // alpha units per second
  private fadeMaterial: THREE.MeshBasicMaterial | null = null;
  private gameStateSnapshot: GameState | null = null;
  private virtualJoyX = 0;
  private virtualJoyY = 0;
  private lastTickTime = performance.now();
  private hoverDebounceTimer = 0;
  private readonly onGamePlayerStep?: (
    nextX: number,
    nextY: number,
    facingRad: number,
    distanceMoved: number
  ) => void;
  private readonly onGameObjectClicked?: (interactId: string) => void;
  private readonly onBattleTileClicked?: (gx: number, gy: number) => void;
  private readonly onBattleTileHover?: (cell: { gx: number; gy: number } | null) => void;
  private readonly onBattleProjectedMarkers?: (markers: ProjectedBattleUnit[]) => void;

  constructor(
    container: HTMLElement,
    initialMap: TerrainMapData,
    options?: {
      onStats?: (stats: TerrainSceneStats) => void;
      onStrokeCommitted?: (
        beforeVertices: TerrainVertex[],
        settings: EditorBrushSettings
      ) => void;
      onHoverVertex?: (info: HoverVertexInfo | null) => void;
      onCustomModelsChanged?: (names: string[]) => void;
      onModelsSnapshot?: (snapshot: ModelRegistrySnapshot) => void;
      onSelectedPlacedObjectChange?: (selected: PlacedObjectSummary | null) => void;
      showGrid?: boolean;
      wireframe?: boolean;
      textureTable?: TextureMappingTable;
      extras?: ImportedMapExtras | null;
      overlayOptions?: W3xOverlayOptions;
      editorSettings?: EditorBrushSettings;
      appMode?: AppScreenMode;
      gameState?: GameState;
      cameraMode?: 'third_person' | 'isometric_25d';
      onGamePlayerStep?: (
        nextX: number,
        nextY: number,
        facingRad: number,
        distanceMoved: number
      ) => void;
      onGameObjectClicked?: (interactId: string) => void;
      onBattleTileClicked?: (gx: number, gy: number) => void;
      onBattleTileHover?: (cell: { gx: number; gy: number } | null) => void;
      onBattleProjectedMarkers?: (markers: ProjectedBattleUnit[]) => void;
    }
  ) {
    this.container = container;
    this.onStats = options?.onStats;
    this.onStrokeCommitted = options?.onStrokeCommitted;
    this.onHoverVertex = options?.onHoverVertex;
    this.onModelsSnapshot = options?.onModelsSnapshot;
    this.onSelectedPlacedObjectChange = options?.onSelectedPlacedObjectChange;
    this.onGamePlayerStep = options?.onGamePlayerStep;
    this.onGameObjectClicked = options?.onGameObjectClicked;
    this.onBattleTileClicked = options?.onBattleTileClicked;
    this.onBattleTileHover = options?.onBattleTileHover;
    this.onBattleProjectedMarkers = options?.onBattleProjectedMarkers;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.currentMap = initialMap;
    this.currentTextureTable = options?.textureTable;
    this.currentShowGrid = options?.showGrid ?? false;
    this.currentWireframe = options?.wireframe ?? false;
    this.currentCameraMode = options?.cameraMode ?? 'third_person';
    this.appMode = options?.appMode ?? 'title';
    this.gameStateSnapshot = options?.gameState ?? null;

    if (options?.overlayOptions) {
      this.overlayOptions = { ...options.overlayOptions };
    }
    if (options?.editorSettings) {
      this.editorSettings = { ...options.editorSettings };
    }
    if (options?.onCustomModelsChanged) {
      this.onCustomModelsChanged = options.onCustomModelsChanged;
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#141a21');
    this.scene.fog = new THREE.Fog('#141a21', 4200, 14000);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.sceneEnvironmentTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.sceneEnvironmentTex;
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight('#d6ecff', '#584e42', 0.95);
    const dirLight = new THREE.DirectionalLight('#fff2d6', 1.35);
    dirLight.position.set(450, -550, 720);
    this.scene.add(hemiLight, dirLight);

    this.scene.add(this.brushCursor.group);
    this.scene.add(this.placedPropsGroup);
    this.scene.add(this.selectionFeedback.group);

    this.gameWorldLayer = new GameWorldLayer(this.modelRegistry, (name) =>
      this.customModelTemplates.get(name)
    );
    this.gameWorldLayer.group.visible = this.appMode !== 'editor';
    this.scene.add(this.gameWorldLayer.group);

    this.battleArenaLayer = new BattleArenaLayer(this.modelRegistry);
    this.scene.add(this.battleArenaLayer.group);

    // Battle dome: hemisphere enclosing the battle arena in Z-up space.
    // Rotated +PI/2 around X so the dome pole faces +Z (sky), with thetaLength = 0.65*PI
    // so depressed terrain edges never show gaps at the horizon.
    this.fadeMaterial = new THREE.MeshBasicMaterial({
      color: '#1a2533',
      transparent: true,
      opacity: 0,
      depthWrite: true,
      depthTest: true,
      side: THREE.BackSide, // render from inside so the player is enclosed
    });
    // Radius ~3000 fully covers the tactical grid centered on the player with margin.
    const domeGeo = new THREE.SphereGeometry(3000, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.65);
    domeGeo.rotateX(Math.PI / 2);
    this.battleDome = new THREE.Mesh(domeGeo, this.fadeMaterial);
    const initDomeX = this.gameStateSnapshot?.player.worldX ?? 0;
    const initDomeY = this.gameStateSnapshot?.player.worldY ?? 0;
    const initDomeZ = sampleTerrainWorldZ(this.currentMap, initDomeX, initDomeY);
    this.battleDome.position.set(initDomeX, initDomeY, initDomeZ);
    this.battleDome.visible = false;
    this.scene.add(this.battleDome);

    this.camera = new THREE.PerspectiveCamera(45, width / height, 20, 26000);
    this.camera.up.set(0, 0, 1);
    this.updateCameraTransform();

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setMode(this.editorSettings.gizmoMode ?? 'scale');
    this.transformControls.setSize(0.95);
    this.transformControls.enabled = false;
    this.transformControls.getHelper().visible = false;
    this.transformControls.addEventListener('dragging-changed', (event) => {
      this.isGizmoDragging = Boolean((event as { value?: boolean }).value);
      if (!this.isGizmoDragging) {
        this.emitSelectedPlacedObject();
      }
      this.requestRender();
    });
    this.transformControls.addEventListener('objectChange', () => {
      this.handleGizmoObjectChange();
    });
    this.scene.add(this.transformControls.getHelper());

    this.unsubscribeModels = this.modelRegistry.subscribe((snapshot) => {
      if (this.disposed) return;
      this.onModelsSnapshot?.(snapshot);
      this.refreshPlacedPropsFromRegistry();
      if (this.isBattleActive && this.gameStateSnapshot?.battle) {
        this.battleArenaLayer.setupBattleOnWorld(
          this.currentMap,
          this.gameStateSnapshot.battle,
          this.gameStateSnapshot.player.worldX,
          this.gameStateSnapshot.player.worldY
        );
      } else {
        this.gameWorldLayer.rebuildMapProps();
        if (this.currentExtras) {
          this.rebuildOverlay();
        }
      }
      this.requestRender();
    });
    this.onModelsSnapshot?.(this.modelRegistry.getSnapshot());
    void this.modelRegistry.initialize({ preload: true });

    void this.setMap(initialMap, {
      showGrid: this.currentShowGrid,
      wireframe: this.currentWireframe,
      textureTable: options?.textureTable,
      extras: options?.extras ?? null,
    });

    if (this.gameStateSnapshot) {
      this.gameWorldLayer.syncFromGameState(this.gameStateSnapshot, 0, false);
      this.snapCameraToGameMode();
    }

    this.bindEvents();
    this.requestRender();
  }

  private snapCameraToGameMode(): void {
    if (!this.gameStateSnapshot) return;
    if (this.appMode === 'title') {
      this.targetX = 0;
      this.targetY = -120;
      this.cameraDistance = 1350;
      this.cameraPitchDeg = 38;
      this.cameraYawDeg = 0;
    } else if (this.appMode === 'playing' || this.appMode === 'paused') {
      this.targetX = this.gameStateSnapshot.player.worldX;
      this.targetY = this.gameStateSnapshot.player.worldY + 40;
      this.cameraDistance = this.playZoomDistance;
      this.cameraPitchDeg = 46;
      this.cameraYawDeg = 0;
    }
    this.syncDesiredCameraToCurrent();
    this.updateCameraTransform();
  }

  private syncDesiredCameraToCurrent(): void {
    this.desiredTargetX = this.targetX;
    this.desiredTargetY = this.targetY;
    this.desiredCameraDistance = this.cameraDistance;
    this.desiredCameraPitchDeg = this.cameraPitchDeg;
    this.desiredCameraYawDeg = this.cameraYawDeg;
  }

  public setAppMode(mode: AppScreenMode): void {
    const prevMode = this.appMode;
    this.appMode = mode;
    this.keysHeld.clear();
    this.virtualJoyX = 0;
    this.virtualJoyY = 0;
    this.isPanning = false;
    this.isOrbitingBattle = false;
    this.activeTouchPointers.clear();
    this.lastPinchDist = null;
    this.touchOrbitActive = false;
    this.hadMultiTouch = false;

    const isEditor = mode === 'editor';
    this.placedPropsGroup.visible = isEditor;
    this.brushCursor.group.visible = isEditor;

    if (isEditor && this.isBattleActive) {
      this.isBattleActive = false;
      this.fadeTargetAlpha = 0;
      this.battleArenaLayer.clearArenaMeshes();
      this.battleArenaLayer.group.visible = false;
      this.restoreExplorationWorld();
      this.cameraYawDeg = 0;
      this.desiredCameraYawDeg = 0;
    }

    this.gameWorldLayer.setEditorPreview(
      isEditor,
      this.editorPreviewMapId,
      this.gameStateSnapshot?.player.mapId ?? null
    );
    if (!isEditor) {
      this.selectPlacedObject(null);
      if (this.gameStateSnapshot) {
        this.setGameStateSnapshot(this.gameStateSnapshot);
      }
      if (!this.isBattleActive && (prevMode === 'editor' || mode === 'title' || prevMode === 'title')) {
        this.cameraYawDeg = 0;
        this.snapCameraToGameMode();
      }
    } else {
      this.cameraYawDeg = 0;
      this.desiredCameraYawDeg = 0;
      this.frameCameraToBounds(this.currentExtras?.w3i?.cameraBounds);
    }
    this.requestRender();
  }

  public setEditorGameMapPreview(mapId: MapId | null): void {
    this.editorPreviewMapId = mapId;
    this.gameWorldLayer.setEditorPreview(
      this.appMode === 'editor',
      mapId,
      this.gameStateSnapshot?.player.mapId ?? null
    );
    this.requestRender();
  }

  public orbitBattleCamera(deltaYawDeg: number): void {
    if (!this.isBattleActive) return;
    this.desiredCameraYawDeg += deltaYawDeg;
    this.requestRender();
  }

  public resetBattleCamera(): void {
    if (!this.isBattleActive) return;
    this.desiredTargetX = this.battleCenterX;
    this.desiredTargetY = this.battleCenterY - 20;
    this.desiredCameraDistance = 1140;
    this.desiredCameraPitchDeg = 42;
    this.desiredCameraYawDeg = -20;
    this.requestRender();
  }

  public setGameStateSnapshot(state: GameState): void {
    const prevMapId = this.gameStateSnapshot?.player.mapId;
    this.gameStateSnapshot = state;

    const shouldBeBattle = Boolean(state.battle && this.appMode === 'playing');
    if (shouldBeBattle && state.battle) {
      if (!this.isBattleActive) {
        this.isBattleActive = true;
        this.lastSelectedBattleUnitId = state.battle.selectedUnitId;
        // Remember the player position as the tactical grid center
        this.battleCenterX = state.player.worldX;
        this.battleCenterY = state.player.worldY;
        // Completely deactivate/unload the exploration world while in battle
        this.deactivateExplorationWorld();
        if (this.battleDome) {
          const domeZ = sampleTerrainWorldZ(this.currentMap, this.battleCenterX, this.battleCenterY);
          this.battleDome.position.set(this.battleCenterX, this.battleCenterY, domeZ);
          this.battleDome.visible = true;
        }
        // Project the tactical grid on top of the current world terrain at the player's position
        this.battleArenaLayer.setupBattleOnWorld(
          this.currentMap,
          state.battle,
          this.battleCenterX,
          this.battleCenterY
        );
        this.battleArenaLayer.group.visible = true;
        // Camera is positioned by enterBattleMode (fade-in dome handles the transition)
      } else {
        this.battleArenaLayer.syncBattleState(state.battle);
        if (state.battle.selectedUnitId !== this.lastSelectedBattleUnitId) {
          this.lastSelectedBattleUnitId = state.battle.selectedUnitId;
          const focusPos = this.battleArenaLayer.getSelectedUnitWorldPos();
          if (focusPos) {
            // focusPos is already in absolute world coordinates (includes battleCenterX/Y)
            this.desiredTargetX = focusPos.x;
            this.desiredTargetY = focusPos.y;
          }
        }
      }
      this.requestRender();
      return;
    }

    if (this.isBattleActive && !shouldBeBattle) {
      this.isBattleActive = false;
      this.fadeTargetAlpha = 0;
      this.lastSelectedBattleUnitId = null;
      this.cameraShakeAmount = 0;
      this.battleArenaLayer.clearArenaMeshes();
      this.battleArenaLayer.group.visible = false;
      this.cameraYawDeg = 0;
      this.desiredCameraYawDeg = 0;
      this.onBattleProjectedMarkers?.([]);
      this.onBattleTileHover?.(null);

      this.restoreExplorationWorld(state.player.mapId);
      if (this.appMode !== 'editor') {
        this.snapCameraToGameMode();
      }
      this.requestRender();
      return;
    }

    if (this.gameWorldLayer.group.parent !== this.scene) {
      this.scene.add(this.gameWorldLayer.group);
    }
    this.gameWorldLayer.syncFromGameState(
      state,
      (performance.now() - this.animStartTime) * 0.001,
      false
    );
    if (prevMapId !== state.player.mapId && this.appMode !== 'editor') {
      this.snapCameraToGameMode();
    }
    this.requestRender();
  }

  public setVirtualJoystick(vx: number, vy: number): void {
    this.virtualJoyX = vx;
    this.virtualJoyY = vy;
    if (vx !== 0 || vy !== 0) {
      this.requestRender();
    }
  }

  private updateCameraTransform(shakeX = 0, shakeY = 0): void {
    const pitchRad = THREE.MathUtils.degToRad(this.cameraPitchDeg);
    const yawRad = THREE.MathUtils.degToRad(this.cameraYawDeg);
    const horizDist = Math.cos(pitchRad) * this.cameraDistance;
    const vertDist = Math.sin(pitchRad) * this.cameraDistance;

    const offsetX = Math.sin(yawRad) * horizDist;
    const offsetY = -Math.cos(yawRad) * horizDist;

    this.camera.position.set(
      this.targetX + shakeX + offsetX,
      this.targetY + shakeY + offsetY,
      vertDist
    );
    this.camera.lookAt(this.targetX + shakeX, this.targetY + shakeY, 0);
    this.camera.updateMatrixWorld();
  }

  private rebuildOverlay(): void {
    if (this.overlayResult) {
      this.scene.remove(this.overlayResult.group);
      this.overlayResult.dispose();
      this.overlayResult = null;
    }

    if (this.currentExtras) {
      this.overlayResult = createW3xOverlayGroup(
        this.currentMap,
        this.currentExtras,
        this.overlayOptions,
        this.modelRegistry
      );
      this.scene.add(this.overlayResult.group);
    }
  }

  private disposeMeshesOnly(): void {
    if (this.waterResult) {
      for (const chunk of this.waterResult.chunks) {
        this.scene.remove(chunk.mesh);
      }
      this.waterResult.dispose();
      this.waterResult = null;
    }

    if (this.cliffResult) {
      this.scene.remove(this.cliffResult.group);
      this.cliffResult.dispose();
      this.cliffResult = null;
    }

    if (this.groundResult) {
      for (const chunk of this.groundResult.chunks) {
        this.scene.remove(chunk.mesh);
      }
      this.groundResult.dispose();
      this.groundResult = null;
    }
  }

  private invalidateTextureCaches(): void {
    if (this.cachedGroundTexArray) {
      this.cachedGroundTexArray.dispose();
      this.cachedGroundTexArray = null;
      this.cachedGroundAtlasSize = null;
      this.cachedGroundTexKey = '';
    }
    if (this.cachedCliffTexArray) {
      this.cachedCliffTexArray.dispose();
      this.cachedCliffTexArray = null;
      this.cachedCliffTexKey = '';
    }
  }

  private deactivateExplorationWorld(): void {
    if (this.explorationUnloadedForBattle) return;
    this.explorationUnloadedForBattle = true;

    // Clear and detach exploration NPCs, interactables, props, and tall grass
    this.gameWorldLayer.clearWorld();
    if (this.gameWorldLayer.group.parent === this.scene) {
      this.scene.remove(this.gameWorldLayer.group);
    }

    // Hide editor helpers / placed props
    this.placedPropsGroup.visible = false;
    this.brushCursor.group.visible = false;
    this.selectionFeedback.group.visible = false;

    // Unload W3X overlay and exploration terrain meshes + GPU procedural texture caches
    if (this.overlayResult) {
      this.scene.remove(this.overlayResult.group);
      this.overlayResult.dispose();
      this.overlayResult = null;
    }
    this.disposeMeshesOnly();
    this.invalidateTextureCaches();
  }

  private restoreExplorationWorld(targetMapId?: MapId): void {
    const wasUnloaded = this.explorationUnloadedForBattle;
    this.explorationUnloadedForBattle = false;

    const isEditor = this.appMode === 'editor';
    this.placedPropsGroup.visible = isEditor;
    this.brushCursor.group.visible = isEditor;
    this.selectionFeedback.group.visible = isEditor;

    if (this.gameWorldLayer.group.parent !== this.scene) {
      this.scene.add(this.gameWorldLayer.group);
    }

    const mapId = targetMapId ?? this.gameStateSnapshot?.player.mapId;
    if (!isEditor && this.gameStateSnapshot && mapId) {
      this.gameWorldLayer.group.visible = true;
      this.gameWorldLayer.rebuildMapEntities(mapId);
      this.gameWorldLayer.syncFromGameState(
        this.gameStateSnapshot,
        (performance.now() - this.animStartTime) * 0.001,
        false
      );
    }

    if (wasUnloaded || !this.groundResult) {
      if (!isEditor && mapId) {
        void this.setMap(WORLD_MAPS[mapId].terrain, {
          showGrid: false,
          wireframe: false,
          textureTable: this.currentTextureTable,
          extras: null,
          frameCamera: false,
        });
      } else {
        void this.buildTerrainMeshes(false).then(() => {
          this.rebuildOverlay();
          this.requestRender();
        });
      }
    }
  }

  /**
   * Enters battle mode over the current world terrain heightmap. A dark dome
   * encloses the player's position and the tactical grid is projected at
   * real terrain heights while the exploration world and its GPU textures are unloaded.
   */
  public enterBattleMode(playerWorldX: number, playerWorldY: number): void {
    this.isBattleActive = true;
    this.battleCenterX = playerWorldX;
    this.battleCenterY = playerWorldY;
    this.fadeTargetAlpha = 1;

    if (this.battleDome && this.fadeMaterial) {
      const domeZ = sampleTerrainWorldZ(this.currentMap, playerWorldX, playerWorldY);
      this.battleDome.position.set(playerWorldX, playerWorldY, domeZ);
      this.battleDome.visible = true;
    }

    // Completely deactivate exploration world, NPCs, props, colliders, and GPU textures
    this.deactivateExplorationWorld();

    // Position the battle camera at the player location, looking down at the arena
    this.desiredTargetX = playerWorldX;
    this.desiredTargetY = playerWorldY;
    this.desiredCameraDistance = 1500;
    this.desiredCameraPitchDeg = 55;
    this.desiredCameraYawDeg = 0;
    this.updateCameraTransform();

    this.requestRender();
  }

  /**
   * Exits battle mode. The dome fades out and the exploration world is rebuilt cleanly.
   */
  public exitBattleMode(): void {
    const wasActive = this.isBattleActive;
    const wasUnloaded = this.explorationUnloadedForBattle;
    this.isBattleActive = false;
    this.fadeTargetAlpha = 0;

    if (wasActive || wasUnloaded) {
      this.restoreExplorationWorld();
    }

    this.requestRender();
  }

  private async buildTerrainMeshes(preserveCachedTextures: boolean): Promise<void> {
    const map = this.currentMap;
    const groundKey = `${map.groundTextures.join(',')}:${map.groundTextures.length > 16 ? 64 : 128}:${this.currentExtended8x4 ? 1 : 0}`;
    const cliffKey = map.cliffTextures.join(',');

    if (!preserveCachedTextures || groundKey !== this.cachedGroundTexKey) {
      if (this.cachedGroundTexArray) {
        this.cachedGroundTexArray.dispose();
        this.cachedGroundTexArray = null;
        this.cachedGroundAtlasSize = null;
      }
      this.cachedGroundTexKey = groundKey;
    }

    if (!preserveCachedTextures || cliffKey !== this.cachedCliffTexKey) {
      if (this.cachedCliffTexArray) {
        this.cachedCliffTexArray.dispose();
        this.cachedCliffTexArray = null;
      }
      this.cachedCliffTexKey = cliffKey;
    }

    this.disposeMeshesOnly();

    const layout = analyzeCliffsAndRamps(map);

    const hasGroundCache = Boolean(this.cachedGroundTexArray && this.cachedGroundAtlasSize);
    this.groundResult = await createInstancedGroundMeshChunked(map, {
      showGrid: this.currentShowGrid,
      wireframe: this.currentWireframe,
      extended8x4: this.currentExtended8x4,
      excludedTiles: layout.excludedGroundTiles,
      textureTable: this.currentTextureTable,
      cachedTextureArray: hasGroundCache ? this.cachedGroundTexArray! : undefined,
      cachedAtlasSize: hasGroundCache ? this.cachedGroundAtlasSize! : undefined,
      chunkSize: 16,
    });

    if (!hasGroundCache) {
      this.cachedGroundTexArray = this.groundResult.textureArray;
      const atlasSizeUniform = this.groundResult.material.uniforms.uAtlasSize.value as THREE.Vector2;
      this.cachedGroundAtlasSize = { width: atlasSizeUniform.x, height: atlasSizeUniform.y };
      // Transfer ownership to scene cache by preventing double-dispose until cache invalidated:
      const originalDispose = this.groundResult.dispose;
      const texRef = this.groundResult.textureArray;
      this.groundResult.dispose = () => {
        if (this.cachedGroundTexArray === texRef) {
          // Keep cached TextureArray alive across geometry rebuilds; manually dispose chunk geometries/materials
          for (const chunk of this.groundResult?.chunks ?? []) {
            chunk.mesh.geometry.dispose();
          }
          this.groundResult?.material.dispose();
        } else {
          originalDispose();
        }
      };
    }
    for (const chunk of this.groundResult.chunks) {
      this.scene.add(chunk.mesh);
    }

    const hasCliffCache = Boolean(this.cachedCliffTexArray);
    this.cliffResult = await createCliffAndRampRenderGroup(
      map,
      layout,
      this.groundResult.textureArray,
      {
        showGrid: this.currentShowGrid,
        wireframe: this.currentWireframe,
        groundCapLayer: 0,
        textureTable: this.currentTextureTable,
        cachedCliffRockArray: hasCliffCache ? this.cachedCliffTexArray! : undefined,
      }
    );

    if (!hasCliffCache) {
      this.cachedCliffTexArray = this.cliffResult.cliffRockArray;
      const cliffTexRef = this.cliffResult.cliffRockArray;
      const origCliffDispose = this.cliffResult.dispose;
      this.cliffResult.dispose = () => {
        if (this.cachedCliffTexArray === cliffTexRef) {
          // Dispose geometries & material only; keep cached cliff array
          for (const child of this.cliffResult?.group.children ?? []) {
            if (child instanceof THREE.Mesh) {
              child.geometry.dispose();
            }
          }
          this.cliffResult?.material.dispose();
        } else {
          origCliffDispose();
        }
      };
    }
    this.scene.add(this.cliffResult.group);

    this.waterResult = createInstancedWaterMeshChunked(map, {
      showGrid: this.currentShowGrid,
      wireframe: this.currentWireframe,
      chunkSize: 16,
    });
    for (const chunk of this.waterResult.chunks) {
      this.scene.add(chunk.mesh);
    }
  }

  public async setMap(
    map: TerrainMapData,
    options?: {
      showGrid?: boolean;
      wireframe?: boolean;
      extended8x4?: boolean;
      textureTable?: TextureMappingTable;
      extras?: ImportedMapExtras | null;
      frameCamera?: boolean;
    }
  ): Promise<void> {
    const tableChanged =
      options?.textureTable !== undefined && options.textureTable !== this.currentTextureTable;

    this.currentMap = map;
    if (options?.showGrid !== undefined) this.currentShowGrid = options.showGrid;
    if (options?.wireframe !== undefined) this.currentWireframe = options.wireframe;
    if (options?.extended8x4 !== undefined) this.currentExtended8x4 = options.extended8x4;
    if (options?.textureTable !== undefined) this.currentTextureTable = options.textureTable;
    if (options && 'extras' in options) {
      this.currentExtras = options.extras ?? null;
    }

    await this.buildTerrainMeshes(!tableChanged);
    this.rebuildOverlay();
    this.brushCursor.update(this.currentMap, this.hoverVx, this.hoverVy, this.editorSettings);

    if (options?.frameCamera) {
      this.frameCameraToBounds(this.currentExtras?.w3i?.cameraBounds);
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.requestRender();
  }

  /**
   * Rebuilds terrain ground, cliff, ramp, and water geometry instantaneously after
   * brush edits or undo/redo while reusing cached texture arrays.
   */
  public async refreshTerrainGeometry(): Promise<void> {
    await this.buildTerrainMeshes(true);
    this.rebuildOverlay();
    for (const rec of this.placedObjectRecords) {
      rec.worldZ = sampleTerrainWorldZ(this.currentMap, rec.worldX, rec.worldY);
      rec.object.position.z = rec.worldZ;
    }
    const sel = this.getSelectedPlacedRecord();
    if (sel) {
      this.selectionFeedback.update(sel.object);
    }
    this.brushCursor.update(this.currentMap, this.hoverVx, this.hoverVy, this.editorSettings);
    this.emitHoverInfo();
    this.requestRender();
  }

  public loadPlacedProps(props: MapPropPlacement[]): void {
    this.selectPlacedObject(null);
    for (const rec of this.placedObjectRecords) {
      this.placedPropsGroup.remove(rec.object);
      for (const d of rec.disposables) d.dispose();
    }
    this.placedObjectRecords = [];

    for (const p of props) {
      const id = `placed_${++this.placedCounter}`;
      const player = p.player ?? 0;
      const worldZ = sampleTerrainWorldZ(this.currentMap, p.worldX, p.worldY);
      const rotationZ = THREE.MathUtils.degToRad(p.rotationDeg);
      const baseScale = p.scale || 1;
      const [sx, sy, sz] = p.scaleXYZ ?? [baseScale, baseScale, baseScale];

      if (p.slotName) {
        const inst = this.modelRegistry.instantiateSlotObject(p.slotName, { player });
        const def = this.modelRegistry.getSlotDefinition(p.slotName);
        inst.object.position.set(p.worldX, p.worldY, worldZ);
        inst.object.rotation.set(0, 0, rotationZ);
        inst.object.scale.set(sx, sy, sz);
        inst.object.userData.placedObjectId = id;
        this.placedPropsGroup.add(inst.object);
        this.placedObjectRecords.push({
          id,
          label: def.etiqueta ?? p.slotName,
          slotName: p.slotName,
          customName: null,
          proceduralId: null,
          categoria: inst.categoria,
          source: inst.source,
          player,
          worldX: p.worldX,
          worldY: p.worldY,
          worldZ,
          rotationZ,
          scale: [sx, sy, sz],
          object: inst.object,
          disposables: inst.disposables,
        });
      } else {
        const customName = p.customName ?? null;
        const proceduralId = p.proceduralId ?? null;
        let propObj: THREE.Object3D;
        let disposables: Array<{ dispose: () => void }> = [];
        let label = customName ?? proceduralId ?? 'Prop';
        let categoria: ModelCategory | 'custom' = 'custom';
        let source: ModelLoadSource | 'custom' = 'custom';

        if (customName) {
          const tmpl = this.customModelTemplates.get(customName);
          if (tmpl) {
            propObj = tmpl.clone();
          } else {
            propObj = createProceduralPropMesh('human_house');
            disposables = [{ dispose: () => disposeObject3DResources(propObj) }];
          }
        } else {
          const procId = proceduralId ?? 'human_house';
          label = procId;
          categoria = 'prop';
          source = 'generado';
          propObj = createProceduralPropMesh(procId);
          disposables = [{ dispose: () => disposeObject3DResources(propObj) }];
        }

        propObj.position.set(p.worldX, p.worldY, worldZ);
        propObj.rotation.set(0, 0, rotationZ);
        propObj.scale.set(sx, sy, sz);
        propObj.userData.placedObjectId = id;
        this.placedPropsGroup.add(propObj);
        this.placedObjectRecords.push({
          id,
          label,
          slotName: null,
          customName,
          proceduralId,
          categoria,
          source,
          player,
          worldX: p.worldX,
          worldY: p.worldY,
          worldZ,
          rotationZ,
          scale: [sx, sy, sz],
          object: propObj,
          disposables,
        });
      }
    }
    this.requestRender();
  }

  public exportPlacedProps(): MapPropPlacement[] {
    const out: MapPropPlacement[] = [];
    for (const rec of this.placedObjectRecords) {
      if (!rec.slotName && !rec.customName && !rec.proceduralId) continue;
      const sx = Number(rec.scale[0].toFixed(2));
      const sy = Number(rec.scale[1].toFixed(2));
      const sz = Number(rec.scale[2].toFixed(2));
      out.push({
        slotName: rec.slotName,
        customName: rec.customName ?? undefined,
        proceduralId: rec.proceduralId ?? undefined,
        worldX: Math.round(rec.worldX),
        worldY: Math.round(rec.worldY),
        rotationDeg: Math.round(THREE.MathUtils.radToDeg(rec.rotationZ)),
        scale: sx,
        scaleXYZ: [sx, sy, sz],
        player: rec.player,
      });
    }
    return out;
  }

  public getSelectedPropTemplateId(): string {
    return this.editorSettings.selectedPropTemplateId ?? 'slot:casa_01';
  }

  public async reloadModels(): Promise<ModelRegistrySnapshot> {
    return await this.modelRegistry.reload();
  }

  private refreshPlacedPropsFromRegistry(): void {
    for (const rec of this.placedObjectRecords) {
      if (!rec.slotName) continue;
      const isSelected = rec.id === this.selectedPlacedId;
      if (isSelected) {
        this.transformControls.detach();
      }
      this.placedPropsGroup.remove(rec.object);
      for (const d of rec.disposables) d.dispose();
      const inst = this.modelRegistry.instantiateSlotObject(rec.slotName, {
        player: rec.player,
      });
      const def = this.modelRegistry.getSlotDefinition(rec.slotName);
      inst.object.position.set(rec.worldX, rec.worldY, rec.worldZ);
      inst.object.rotation.set(0, 0, rec.rotationZ);
      inst.object.scale.set(rec.scale[0], rec.scale[1], rec.scale[2]);
      inst.object.userData.placedObjectId = rec.id;
      this.placedPropsGroup.add(inst.object);
      rec.object = inst.object;
      rec.disposables = inst.disposables;
      rec.source = inst.source;
      rec.categoria = inst.categoria;
      rec.label = def.etiqueta ?? rec.slotName;

      if (isSelected) {
        this.syncSelectionGizmoVisibility(rec);
        this.emitSelectedPlacedObject();
      }
    }
  }

  private getSelectedPlacedRecord(): PlacedObjectRecord | null {
    if (!this.selectedPlacedId) return null;
    return this.placedObjectRecords.find((r) => r.id === this.selectedPlacedId) ?? null;
  }

  private isGizmoAllowedInCurrentCategory(): boolean {
    return (
      this.editorSettings.category === 'props' ||
      this.editorSettings.category === 'navigate'
    );
  }

  private syncSelectionGizmoVisibility(rec: PlacedObjectRecord | null): void {
    if (!rec) {
      this.transformControls.detach();
      this.transformControls.enabled = false;
      this.transformControls.getHelper().visible = false;
      this.selectionFeedback.update(null);
      return;
    }

    if (!this.isGizmoAllowedInCurrentCategory()) {
      this.transformControls.detach();
      this.transformControls.enabled = false;
      this.transformControls.getHelper().visible = false;
      this.selectionFeedback.update(null);
      return;
    }

    this.transformControls.setMode((this.editorSettings.gizmoMode ?? 'scale') as GizmoTransformMode);
    this.transformControls.attach(rec.object);
    this.transformControls.enabled = true;
    this.transformControls.getHelper().visible = true;
    this.selectionFeedback.update(rec.object);
  }

  private buildPlacedObjectSummary(rec: PlacedObjectRecord): PlacedObjectSummary {
    const rotDegRaw = THREE.MathUtils.radToDeg(rec.rotationZ) % 360;
    const normalizedDeg = rotDegRaw > 180 ? rotDegRaw - 360 : rotDegRaw < -180 ? rotDegRaw + 360 : rotDegRaw;
    return {
      id: rec.id,
      label: rec.label,
      slotName: rec.slotName,
      categoria: rec.categoria,
      source: rec.source,
      player: rec.player,
      scale: [rec.scale[0], rec.scale[1], rec.scale[2]],
      rotationDeg: Math.round(normalizedDeg),
      worldX: Math.round(rec.worldX),
      worldY: Math.round(rec.worldY),
      worldZ: Math.round(rec.worldZ),
    };
  }

  private emitSelectedPlacedObject(): void {
    const rec = this.getSelectedPlacedRecord();
    this.onSelectedPlacedObjectChange?.(rec ? this.buildPlacedObjectSummary(rec) : null);
  }

  private handleGizmoObjectChange(): void {
    const rec = this.getSelectedPlacedRecord();
    if (!rec) return;

    const sx = THREE.MathUtils.clamp(rec.object.scale.x, MIN_PLACED_SCALE, MAX_PLACED_SCALE);
    const sy = THREE.MathUtils.clamp(rec.object.scale.y, MIN_PLACED_SCALE, MAX_PLACED_SCALE);
    const sz = THREE.MathUtils.clamp(rec.object.scale.z, MIN_PLACED_SCALE, MAX_PLACED_SCALE);
    rec.object.scale.set(sx, sy, sz);
    rec.scale = [sx, sy, sz];

    rec.worldX = rec.object.position.x;
    rec.worldY = rec.object.position.y;
    rec.worldZ = rec.object.position.z;
    rec.rotationZ = rec.object.rotation.z;

    this.selectionFeedback.update(rec.object);
    this.emitSelectedPlacedObject();
    this.requestRender();
  }

  public selectPlacedObject(id: string | null): void {
    this.selectedPlacedId = id;
    const rec = this.getSelectedPlacedRecord();
    if (!rec) {
      this.selectedPlacedId = null;
    }
    this.syncSelectionGizmoVisibility(rec);
    this.emitSelectedPlacedObject();
    this.requestRender();
  }

  public updateSelectedPlacedObjectScale(scale: [number, number, number] | number): void {
    const rec = this.getSelectedPlacedRecord();
    if (!rec) return;

    const next: [number, number, number] =
      typeof scale === 'number'
        ? [
            THREE.MathUtils.clamp(scale, MIN_PLACED_SCALE, MAX_PLACED_SCALE),
            THREE.MathUtils.clamp(scale, MIN_PLACED_SCALE, MAX_PLACED_SCALE),
            THREE.MathUtils.clamp(scale, MIN_PLACED_SCALE, MAX_PLACED_SCALE),
          ]
        : [
            THREE.MathUtils.clamp(scale[0], MIN_PLACED_SCALE, MAX_PLACED_SCALE),
            THREE.MathUtils.clamp(scale[1], MIN_PLACED_SCALE, MAX_PLACED_SCALE),
            THREE.MathUtils.clamp(scale[2], MIN_PLACED_SCALE, MAX_PLACED_SCALE),
          ];

    rec.scale = next;
    rec.object.scale.set(next[0], next[1], next[2]);
    this.selectionFeedback.update(rec.object);
    this.emitSelectedPlacedObject();
    this.requestRender();
  }

  public registerCustomModel(name: string, rawObj: THREE.Object3D): void {
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    const obj = normalizeModelToSlot(rawObj, {
      tamanoCasillas: 2,
      rotacionDeg: 0,
      yUpToZUp: ext === 'glb' || ext === 'gltf' || ext === 'obj',
    });
    this.customModelTemplates.set(name, obj);
    if (!this.customModelNames.includes(name)) {
      this.customModelNames.push(name);
    }
    this.editorSettings.selectedPropTemplateId = `custom:${name}`;
    this.onCustomModelsChanged?.([...this.customModelNames]);
    this.brushCursor.update(this.currentMap, this.hoverVx, this.hoverVy, this.editorSettings);
  }

  public updateSelectedPlacedObjectRotation(rotationDeg: number): void {
    const rec = this.getSelectedPlacedRecord();
    if (!rec) return;
    const rad = THREE.MathUtils.degToRad(rotationDeg);
    rec.rotationZ = rad;
    rec.object.rotation.set(0, 0, rad);
    this.selectionFeedback.update(rec.object);
    this.emitSelectedPlacedObject();
    this.requestRender();
  }

  public deleteSelectedPlacedObject(): void {
    const idx = this.placedObjectRecords.findIndex((r) => r.id === this.selectedPlacedId);
    if (idx < 0) return;

    const [rec] = this.placedObjectRecords.splice(idx, 1);
    this.transformControls.detach();
    this.transformControls.enabled = false;
    this.transformControls.getHelper().visible = false;
    this.selectionFeedback.update(null);

    this.placedPropsGroup.remove(rec.object);
    for (const d of rec.disposables) d.dispose();

    this.selectedPlacedId = null;
    this.emitSelectedPlacedObject();
    this.requestRender();
  }

  public async importCustomModel(file: File): Promise<string> {
    const rawObj = await loadCustom3DModelFile(file);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const obj = normalizeModelToSlot(rawObj, {
      tamanoCasillas: 1.5,
      rotacionDeg: 0,
      yUpToZUp: ext === 'glb' || ext === 'gltf' || ext === 'obj',
    });
    this.customModelTemplates.set(file.name, obj);
    if (!this.customModelNames.includes(file.name)) {
      this.customModelNames.push(file.name);
    }
    this.editorSettings.selectedPropTemplateId = `custom:${file.name}`;
    this.onCustomModelsChanged?.([...this.customModelNames]);
    this.brushCursor.update(this.currentMap, this.hoverVx, this.hoverVy, this.editorSettings);
    return file.name;
  }

  public async importModZip(file: File): Promise<number> {
    const assets = await importModZipArchive(file);
    let count = 0;
    for (const asset of assets) {
      const ext = asset.filename.split('.').pop()?.toLowerCase() ?? '';
      const normalized = normalizeModelToSlot(asset.object, {
        tamanoCasillas: 1.5,
        rotacionDeg: 0,
        yUpToZUp: ext === 'glb' || ext === 'gltf' || ext === 'obj',
      });
      this.customModelTemplates.set(asset.filename, normalized);
      if (!this.customModelNames.includes(asset.filename)) {
        this.customModelNames.push(asset.filename);
      }
      count++;
    }
    if (count > 0) {
      this.editorSettings.selectedPropTemplateId = `custom:${this.customModelNames[this.customModelNames.length - 1]}`;
      this.onCustomModelsChanged?.([...this.customModelNames]);
      this.brushCursor.update(this.currentMap, this.hoverVx, this.hoverVy, this.editorSettings);
    }
    return count;
  }

  public setEditorSettings(settings: EditorBrushSettings): void {
    this.editorSettings = { ...settings };
    this.syncSelectionGizmoVisibility(this.getSelectedPlacedRecord());
    this.brushCursor.update(this.currentMap, this.hoverVx, this.hoverVy, this.editorSettings);
    this.requestRender();
  }

  public setOverlayOptions(options: W3xOverlayOptions): void {
    this.overlayOptions = { ...options };
    this.rebuildOverlay();
    this.requestRender();
  }

  public setDisplayOptions(options: { showGrid: boolean; wireframe: boolean }): void {
    this.currentShowGrid = options.showGrid;
    this.currentWireframe = options.wireframe;
    if (this.groundResult) {
      this.groundResult.material.uniforms.uShowGrid.value = options.showGrid ? 1.0 : 0.0;
      this.groundResult.material.uniforms.uWireframeTint.value = options.wireframe ? 1.0 : 0.0;
      this.groundResult.material.wireframe = options.wireframe;
    }
    if (this.cliffResult) {
      this.cliffResult.material.uniforms.uShowGrid.value = options.showGrid ? 1.0 : 0.0;
      this.cliffResult.material.uniforms.uWireframeTint.value = options.wireframe ? 1.0 : 0.0;
      this.cliffResult.material.wireframe = options.wireframe;
    }
    if (this.waterResult) {
      this.waterResult.material.uniforms.uShowGrid.value = options.showGrid ? 1.0 : 0.0;
      this.waterResult.material.uniforms.uWireframeTint.value = options.wireframe ? 1.0 : 0.0;
      this.waterResult.material.wireframe = options.wireframe;
    }
    this.requestRender();
  }

  public setCameraParams(distance: number, pitchDeg: number): void {
    this.cameraDistance = Math.max(450, Math.min(8000, distance));
    this.cameraPitchDeg = Math.max(25, Math.min(82, pitchDeg));
    this.syncDesiredCameraToCurrent();
    this.updateCameraTransform();
    this.requestRender();
  }

  public setCameraMode(mode: 'third_person' | 'isometric_25d'): void {
    this.currentCameraMode = mode;
    this.syncDesiredCameraToCurrent();
    this.updateCameraTransform();
    this.requestRender();
  }

  public frameCameraToBounds(bounds?: W3ICameraBounds | null): void {
    if (bounds && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX)) {
      this.targetX = (bounds.minX + bounds.maxX) * 0.5;
      this.targetY = (bounds.minY + bounds.maxY) * 0.5;
      const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
      this.cameraDistance = Math.max(1200, Math.min(5500, span * 0.52 || 1650));
    } else {
      const worldW = Math.max(1, this.currentMap.widthInVertices - 1) * TILE_SIZE;
      const worldH = Math.max(1, this.currentMap.heightInVertices - 1) * TILE_SIZE;
      this.targetX = this.currentMap.offsetX + worldW * 0.5;
      this.targetY = this.currentMap.offsetY + worldH * 0.5;
      this.cameraDistance = Math.max(1200, Math.min(4500, Math.max(worldW, worldH) * 0.42));
    }
    this.cameraPitchDeg = 56;
    this.syncDesiredCameraToCurrent();
    this.updateCameraTransform();
    this.requestRender();
  }

  public resetCamera(): void {
    this.frameCameraToBounds(this.currentExtras?.w3i?.cameraBounds);
  }

  private pickTerrainFromClientXY(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    const farPoint = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(this.camera);
    const dir = farPoint.sub(this.camera.position).normalize();

    return raycastTerrainMap(
      this.currentMap,
      [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      [dir.x, dir.y, dir.z]
    );
  }

  private emitHoverInfo(): void {
    if (this.hoverVx === null || this.hoverVy === null) {
      this.onHoverVertex?.(null);
      return;
    }
    const v =
      this.currentMap.vertices[this.hoverVy * this.currentMap.widthInVertices + this.hoverVx];
    if (!v) return;
    this.onHoverVertex?.({
      vx: this.hoverVx,
      vy: this.hoverVy,
      z: Math.round(getVertexGroundZ(v)),
      layerHeight: v.layerHeight,
      groundTextureCode: this.currentMap.groundTextures[v.groundTexture] ?? '?',
      isWater: v.isWater,
      isRamp: v.isRamp,
      isBlight: v.isBlight,
    });
  }

  /**
   * Unified hit result for both terrain (editor) and battle tile picking.
   * During battle, only gx/gy/worldX/worldY/worldZ are populated.
   * During editor, vx/vy/worldX/worldY/worldZ are populated.
   */

  private updateHoverAtPointer(clientX: number, clientY: number): TerrainOrBattleHit | null {
    // During battle, pick tactical grid tiles instead of underlying terrain
    const hit: TerrainOrBattleHit | null = this.isBattleActive
      ? this.pickBattleTileAtClientXY(clientX, clientY)
      : this.pickTerrainFromClientXY(clientX, clientY);
    if (!hit) {
      if (this.isBattleActive) {
        this.battleArenaLayer.setHoveredCell(null);
        this.onBattleTileHover?.(null);
        this.requestRender();
      }
      if (this.hoverVx !== null || this.hoverVy !== null) {
        this.hoverVx = null;
        this.hoverVy = null;
        this.brushCursor.update(this.currentMap, null, null, this.editorSettings);
        this.emitHoverInfo();
        this.requestRender();
      }
      return null;
    }

    // Normalize hit to world coordinates
    let worldX = 0;
    let worldY = 0;
    let worldZ = 0;
    let hitVx: number | null = null;
    let hitVy: number | null = null;

    if (this.isBattleActive && hit.gx !== undefined && hit.gy !== undefined) {
      // Battle tile: convert grid coords to world position using battleCenterX/Y
      const { worldX: wx, worldY: wy } = tacticalCellToWorld(hit.gx, hit.gy);
      worldX = this.battleCenterX + wx;
      worldY = this.battleCenterY + wy;
      worldZ = sampleTerrainWorldZ(this.currentMap, worldX, worldY);
      const cell = { gx: hit.gx, gy: hit.gy };
      this.battleArenaLayer.setHoveredCell(cell);
      this.onBattleTileHover?.(cell);
      this.requestRender();
    } else {
      // Editor/terrain vertex: read terrain hit coordinates directly
      const th = hit as TerrainHitResult;
      worldX = th.worldX ?? 0;
      worldY = th.worldY ?? 0;
      worldZ = th.worldZ ?? 0;
      hitVx = th.vx ?? null;
      hitVy = th.vy ?? null;
    }

    if (hitVx !== this.hoverVx || hitVy !== this.hoverVy) {
      this.hoverVx = hitVx;
      this.hoverVy = hitVy;
      this.brushCursor.update(this.currentMap, hitVx, hitVy, this.editorSettings);
      this.emitHoverInfo();
      this.requestRender();
    }
    return { ...hit, worldX, worldY, worldZ };
  }

  /**
   * Debounced wrapper around {@link updateHoverAtPointer} to limit raycast
   * calls while the pointer moves continuously over the terrain.
   */
  private handlePointerMoveDebounced(clientX: number, clientY: number): void {
    if (this.hoverDebounceTimer) {
      window.clearTimeout(this.hoverDebounceTimer);
    }
    this.hoverDebounceTimer = window.setTimeout(() => {
      this.hoverDebounceTimer = 0;
      this.updateHoverAtPointer(clientX, clientY);
    }, 16); // ~60fps cap for raycasting while moving
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed || document.hidden) {
        // Pausa el loop cuando la pestaña está oculta para ahorrar CPU/batería
        this.renderBusy = false;
        return;
      }
      this.renderDirty = false;

      const nowMs = performance.now();
      const rawDt = (nowMs - this.lastTickTime) * 0.001;
      this.lastTickTime = nowMs;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const timeSec = (nowMs - this.animStartTime) * 0.001;
      let keepSteppingGame = false;
      if (this.appMode === 'editor') {
        this.applyKeyboardPan();
        const edDamp = 1 - Math.exp(-12 * dt);
        if (Math.abs(this.desiredCameraDistance - this.cameraDistance) > 0.5) {
          this.cameraDistance += (this.desiredCameraDistance - this.cameraDistance) * edDamp;
          this.updateCameraTransform();
          keepSteppingGame = true;
        }
      } else if (this.appMode === 'title') {
        const damp = 1 - Math.exp(-3.5 * dt);
        this.desiredTargetX = Math.sin(timeSec * 0.16) * 60;
        this.desiredTargetY = -120 + Math.cos(timeSec * 0.12) * 28;
        this.desiredCameraYawDeg = Math.sin(timeSec * 0.14) * 14;
        this.targetX += (this.desiredTargetX - this.targetX) * damp;
        this.targetY += (this.desiredTargetY - this.targetY) * damp;
        this.cameraYawDeg += (this.desiredCameraYawDeg - this.cameraYawDeg) * damp;
        this.cameraDistance += (this.desiredCameraDistance - this.cameraDistance) * damp;
        this.cameraPitchDeg += (this.desiredCameraPitchDeg - this.cameraPitchDeg) * damp;
        this.updateCameraTransform();
        keepSteppingGame = true;
      } else if (this.appMode === 'playing' && this.gameStateSnapshot) {
        keepSteppingGame = this.stepPlayingMode(dt, timeSec);
      }

      if (this.waterResult && this.waterResult.tileCount > 0) {
        this.waterResult.material.uniforms.uTime.value = timeSec;
      }

      // Update battle dome fade (smooth phase in/out)
      if (this.fadeMaterial && this.battleDome) {
        const diff = this.fadeTargetAlpha - this.fadeAlpha;
        if (Math.abs(diff) > 0.001) {
          this.fadeAlpha += diff * Math.min(1, this.fadeSpeed * dt);
          this.fadeMaterial.opacity = this.fadeAlpha;
          this.fadeMaterial.transparent = this.fadeAlpha < 0.99;
          this.battleDome.visible = this.fadeAlpha > 0.01;
        } else {
          this.fadeAlpha = this.fadeTargetAlpha;
          this.fadeMaterial.opacity = this.fadeAlpha;
          this.fadeMaterial.transparent = this.fadeAlpha < 0.99;
          if (!this.isBattleActive && this.fadeAlpha <= 0.01) {
            this.battleDome.visible = false;
          }
        }
      }

      this.renderer.render(this.scene, this.camera);

      this.framesSinceStats++;
      const now = performance.now();
      if (now - this.lastStatsTime >= 250) {
        this.currentFps = Math.round((this.framesSinceStats * 1000) / (now - this.lastStatsTime));
        this.framesSinceStats = 0;
        this.lastStatsTime = now;
      }

      if (this.onStats) {
        this.onStats({
          tileCount: this.groundResult?.tileCount ?? 0,
          cliffCount: this.cliffResult?.cliffCount ?? 0,
          rampCount: this.cliffResult?.rampCount ?? 0,
          waterTileCount: this.waterResult?.tileCount ?? 0,
          shallowWaterCount: this.waterResult?.shallowTileCount ?? 0,
          deepWaterCount: this.waterResult?.deepTileCount ?? 0,
          drawCalls: this.renderer.info.render.calls,
          fps: this.currentFps,
          isSoftwareGl: this.isSoftwareGl,
        });
      }

      const hasAnimatedWater = (this.waterResult?.tileCount ?? 0) > 0;
      const hasInputHeld =
        this.keysHeld.size > 0 ||
        Math.abs(this.virtualJoyX) > 0.05 ||
        Math.abs(this.virtualJoyY) > 0.05;

      const done = () => {
        this.renderBusy = false;
        const fadeActive = this.fadeAlpha > 0.01 && this.fadeAlpha < 0.99;
        if (this.renderDirty || hasInputHeld || keepSteppingGame || hasAnimatedWater || fadeActive) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  private stepPlayingMode(dt: number, timeSec: number): boolean {
    const state = this.gameStateSnapshot;
    if (!state) return false;

    if (this.isBattleActive && !state.battle) {
      this.exitBattleMode();
    }

    if (this.isBattleActive && state.battle) {
      const anim = this.battleArenaLayer.stepAnimation(dt, timeSec);
      const newShake = this.battleArenaLayer.consumeCameraShake();
      if (newShake > 0) {
        this.cameraShakeAmount = Math.min(1, this.cameraShakeAmount + newShake);
      }

      const damp = 1 - Math.exp(-10 * dt);
      const dx = this.desiredTargetX - this.targetX;
      const dy = this.desiredTargetY - this.targetY;
      const dDist = this.desiredCameraDistance - this.cameraDistance;
      const dPitch = this.desiredCameraPitchDeg - this.cameraPitchDeg;
      const dYaw = this.desiredCameraYawDeg - this.cameraYawDeg;

      this.targetX += dx * damp;
      this.targetY += dy * damp;
      this.cameraDistance += dDist * damp;
      this.cameraPitchDeg += dPitch * damp;
      this.cameraYawDeg += dYaw * damp;

      let shakeX = 0;
      let shakeY = 0;
      if (this.cameraShakeAmount > 0.01) {
        const amp = this.cameraShakeAmount * 14;
        shakeX = Math.sin(timeSec * 64) * amp;
        shakeY = Math.cos(timeSec * 52) * amp * 0.7;
        this.cameraShakeAmount = Math.max(0, this.cameraShakeAmount - dt * 3.4);
      }

      this.updateCameraTransform(shakeX, shakeY);

      const width = Math.max(1, this.container.clientWidth);
      const height = Math.max(1, this.container.clientHeight);
      this.onBattleProjectedMarkers?.(
        this.battleArenaLayer.getProjectedMarkers(this.camera, width, height)
      );

      const camStillSettling =
        Math.abs(dx) > 0.4 ||
        Math.abs(dy) > 0.4 ||
        Math.abs(dDist) > 0.6 ||
        Math.abs(dPitch) > 0.05 ||
        Math.abs(dYaw) > 0.05 ||
        this.cameraShakeAmount > 0.01;
      return anim || camStillSettling;
    }

    // Never run exploration collision/movement while battle is active
    if (this.isBattleActive) {
      return false;
    }

    const modalBlocking = Boolean(
      state.dialogue || state.battle || state.starterModalOpen || state.incubatorModalOpen
    );
    let moveX = this.virtualJoyX;
    let moveY = this.virtualJoyY;

    if (!modalBlocking) {
      if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) moveX -= 1;
      if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) moveX += 1;
      if (this.keysHeld.has('ArrowUp') || this.keysHeld.has('KeyW')) moveY += 1;
      if (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS')) moveY -= 1;
    } else {
      moveX = 0;
      moveY = 0;
    }

    const mag = Math.hypot(moveX, moveY);
    let isMoving = false;
    if (mag > 0.08) {
      const nx = moveX / Math.max(1, mag);
      const ny = moveY / Math.max(1, mag);
      const speed = 470;
      const stepX = nx * speed * dt;
      const stepY = ny * speed * dt;
      const def = WORLD_MAPS[state.player.mapId];

      let targetPx = state.player.worldX;
      let targetPy = state.player.worldY;
      const candidateX = targetPx + stepX;
      const candidateY = targetPy + stepY;

      if (isWorldPositionWalkable(def, candidateX, candidateY)) {
        targetPx = candidateX;
        targetPy = candidateY;
      } else if (isWorldPositionWalkable(def, candidateX, targetPy)) {
        targetPx = candidateX;
      } else if (isWorldPositionWalkable(def, targetPx, candidateY)) {
        targetPy = candidateY;
      }

      const distMoved = Math.hypot(targetPx - state.player.worldX, targetPy - state.player.worldY);
      const facingRad = Math.atan2(ny, nx);
      isMoving = distMoved > 0.01;
      this.onGamePlayerStep?.(targetPx, targetPy, facingRad, distMoved);
    }

    this.gameWorldLayer.syncFromGameState(state, timeSec, isMoving);

    // Exponential damping camera follow + subtle look-ahead along facing direction
    const lookAheadX = Math.cos(state.player.facingRad) * 34;
    const lookAheadY = Math.sin(state.player.facingRad) * 24;
    let desiredX = state.player.worldX + lookAheadX;
    let desiredY = state.player.worldY + 40 + lookAheadY;
    let camDistance = this.playZoomDistance;
    let camPitch = 46;
    let camYaw = 0;

    if (this.currentCameraMode === 'isometric_25d') {
      // Octopath Traveler style: fixed high angle, limited yaw, closer distance
      desiredX = state.player.worldX;
      desiredY = state.player.worldY + 20;
      camDistance = 950;
      camPitch = 35;
      camYaw = 45;
    }

    const dampFactor = 1 - Math.exp(-8.5 * dt);
    this.targetX += (desiredX - this.targetX) * dampFactor;
    this.targetY += (desiredY - this.targetY) * dampFactor;
    this.cameraDistance += (camDistance - this.cameraDistance) * dampFactor;
    this.cameraPitchDeg += (camPitch - this.cameraPitchDeg) * dampFactor;
    this.cameraYawDeg += (camYaw - this.cameraYawDeg) * dampFactor;
    this.updateCameraTransform();

    const camDiff =
      Math.abs(desiredX - this.targetX) +
      Math.abs(desiredY - this.targetY) +
      Math.abs(this.playZoomDistance - this.cameraDistance);
    return isMoving || camDiff > 1.2;
  }

  private applyKeyboardPan(): void {
    if (this.keysHeld.size === 0) return;
    const step = (this.cameraDistance / 1650) * 32;
    let moved = false;
    if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) {
      this.targetX -= step;
      moved = true;
    }
    if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) {
      this.targetX += step;
      moved = true;
    }
    if (this.keysHeld.has('ArrowUp') || this.keysHeld.has('KeyW')) {
      this.targetY += step;
      moved = true;
    }
    if (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS')) {
      this.targetY -= step;
      moved = true;
    }
    if (moved) {
      this.desiredTargetX = this.targetX;
      this.desiredTargetY = this.targetY;
      this.updateCameraTransform();
    }
  }

  private readonly onResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  };

  private pickPlacedObjectFromClientXY(clientX: number, clientY: number): PlacedObjectRecord | null {
    if (this.placedObjectRecords.length === 0) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.placedPropsGroup.children, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur && cur !== this.placedPropsGroup) {
        const id = cur.userData?.placedObjectId as string | undefined;
        if (id) {
          const rec = this.placedObjectRecords.find((r) => r.id === id);
          if (rec) return rec;
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  private pickBattleTileAtClientXY(
    clientX: number,
    clientY: number
  ): { gx: number; gy: number; worldX: number; worldY: number; worldZ: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.battleArenaLayer.getRaycastHitMeshes(), false);
    if (hits.length > 0) {
      const data = hits[0].object.userData?.battleTile as { gx: number; gy: number } | undefined;
      if (data) {
        const { worldX: wx, worldY: wy } = tacticalCellToWorld(data.gx, data.gy);
        const worldX = this.battleCenterX + wx;
        const worldY = this.battleCenterY + wy;
        const worldZ = sampleTerrainWorldZ(this.currentMap, worldX, worldY);
        return {
          gx: data.gx,
          gy: data.gy,
          worldX,
          worldY,
          worldZ,
        };
      }
    }
    return null;
  }

  private tryClickPlayInteractable(clientX: number, clientY: number): boolean {
    if (this.isBattleActive) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(
      this.gameWorldLayer.getInteractableHitObjects(),
      true
    );
    for (const h of hits) {
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        const interactId = cur.userData?.gameInteractId as string | undefined;
        if (interactId) {
          this.onGameObjectClicked?.(interactId);
          return true;
        }
        cur = cur.parent;
      }
    }
    return false;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.activeTouchPointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
      });
      if (this.activeTouchPointers.size === 2) {
        const pts = Array.from(this.activeTouchPointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.hadMultiTouch = true;
        this.touchOrbitActive = false;
        this.isOrbitingBattle = false;
      } else if (this.activeTouchPointers.size === 1) {
        this.hadMultiTouch = false;
        this.touchOrbitActive = false;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      return;
    }

    if (this.appMode === 'playing' && this.isBattleActive) {
      if (e.button === 1 || e.button === 2) {
        this.isOrbitingBattle = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        return;
      }
      if (e.button === 0) {
        const hitCell = this.pickBattleTileAtClientXY(e.clientX, e.clientY);
        if (hitCell) {
          this.onBattleTileClicked?.(hitCell.gx, hitCell.gy);
        }
      }
      return;
    }

    if (this.appMode === 'playing' && e.button === 0) {
      this.tryClickPlayInteractable(e.clientX, e.clientY);
      return;
    }

    if (this.appMode !== 'editor') {
      return;
    }

    if (this.isGizmoDragging || (this.transformControls.enabled && this.transformControls.axis !== null)) {
      return;
    }

    const inEditor = this.editorSettings.category !== 'navigate';

    if (e.button === 0 && this.editorSettings.category === 'navigate') {
      const hitPlaced = this.pickPlacedObjectFromClientXY(e.clientX, e.clientY);
      if (hitPlaced) {
        this.selectPlacedObject(hitPlaced.id);
        return;
      }
    }

    if (inEditor && e.button === 0) {
      if (this.editorSettings.category === 'props') {
        const hitPlaced = this.pickPlacedObjectFromClientXY(e.clientX, e.clientY);
        if (hitPlaced) {
          this.selectPlacedObject(hitPlaced.id);
          return;
        }

        if (this.editorSettings.propInteractionMode === 'select') {
          this.selectPlacedObject(null);
          return;
        }

        const hit = this.updateHoverAtPointer(e.clientX, e.clientY);
        if (!hit) return;

        const templateId = this.editorSettings.selectedPropTemplateId || 'slot:casa_01';
        const player = this.editorSettings.selectedPlayerIndex ?? 0;
        const id = `placed_${++this.placedCounter}`;

        // During editor, hit always has worldX/worldY/worldZ (TerrainHitResult)
        const worldX = hit.worldX ?? 0;
        const worldY = hit.worldY ?? 0;
        const worldZ = hit.worldZ ?? 0;

        if (templateId.startsWith('slot:')) {
          const slotName = templateId.slice('slot:'.length);
          const rotationZ = Math.random() * Math.PI * 2;
          const inst = this.modelRegistry.instantiateSlotObject(slotName, { player });
          const def = this.modelRegistry.getSlotDefinition(slotName);
          inst.object.position.set(worldX, worldY, worldZ);
          inst.object.rotation.set(0, 0, rotationZ);
          inst.object.scale.set(1, 1, 1);
          inst.object.userData.placedObjectId = id;
          this.placedPropsGroup.add(inst.object);
          this.placedObjectRecords.push({
            id,
            label: def.etiqueta ?? slotName,
            slotName,
            customName: null,
            proceduralId: null,
            categoria: inst.categoria,
            source: inst.source,
            player,
            worldX,
            worldY,
            worldZ,
            rotationZ,
            scale: [1, 1, 1],
            object: inst.object,
            disposables: inst.disposables,
          });
          this.selectPlacedObject(id);
          return;
        }

        const rotationZ = Math.random() * Math.PI * 2;
        let propObj: THREE.Object3D;
        let label = templateId;
        let customName: string | null = null;
        let proceduralId: string | null = null;
        let categoria: ModelCategory | 'custom' = 'custom';
        let source: ModelLoadSource | 'custom' = 'custom';

        if (templateId.startsWith('custom:')) {
          customName = templateId.slice('custom:'.length);
          label = customName;
          const tmpl = this.customModelTemplates.get(customName);
          propObj = tmpl ? tmpl.clone() : createProceduralPropMesh('human_house');
        } else {
          proceduralId = templateId;
          label = templateId;
          categoria = 'prop';
          source = 'generado';
          propObj = createProceduralPropMesh(templateId);
        }

        const isProcedural = !templateId.startsWith('custom:');
        const terrainHit = hit as TerrainHitResult;
        propObj.position.set(terrainHit.worldX, terrainHit.worldY, terrainHit.worldZ);
        propObj.rotation.set(0, 0, rotationZ);
        propObj.scale.set(1, 1, 1);
        propObj.userData.placedObjectId = id;
        this.placedPropsGroup.add(propObj);
        this.placedObjectRecords.push({
          id,
          label,
          slotName: null,
          customName,
          proceduralId,
          categoria,
          source,
          player,
          worldX: terrainHit.worldX,
          worldY: terrainHit.worldY,
          worldZ: terrainHit.worldZ,
          rotationZ,
          scale: [1, 1, 1],
          object: propObj,
          disposables: isProcedural ? [{ dispose: () => disposeObject3DResources(propObj) }] : [],
        });
        this.selectPlacedObject(id);
        return;
      }

      const hit = this.updateHoverAtPointer(e.clientX, e.clientY);
      if (hit) {
        const terrainHit = hit as TerrainHitResult;
        this.strokeBeforeVertices = cloneVertices(this.currentMap.vertices);
        this.activeStroke = createStrokeContext(this.currentMap, terrainHit.vx, terrainHit.vy);
        this.lastPaintedVx = terrainHit.vx;
        this.lastPaintedVy = terrainHit.vy;
        const changed = applyEditorBrush(
          this.currentMap,
          terrainHit.vx,
          terrainHit.vy,
          this.editorSettings,
          this.activeStroke
        );
        if (changed.length > 0) {
          void this.refreshTerrainGeometry();
        }
      }
      return;
    }

    if (e.button === 0 || e.button === 1 || e.button === 2) {
      this.isPanning = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' && this.activeTouchPointers.has(e.pointerId)) {
      const rec = this.activeTouchPointers.get(e.pointerId)!;
      rec.x = e.clientX;
      rec.y = e.clientY;

      if (this.activeTouchPointers.size >= 2) {
        const pts = Array.from(this.activeTouchPointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist !== null && dist > 10) {
          const delta = (this.lastPinchDist - dist) * 3.2;
          if (this.isBattleActive && this.appMode === 'playing') {
            this.desiredCameraDistance = Math.max(680, Math.min(2000, this.desiredCameraDistance + delta));
          } else if (this.appMode === 'playing') {
            this.playZoomDistance = Math.max(740, Math.min(1650, this.playZoomDistance + delta));
          } else if (this.appMode === 'editor') {
            this.desiredCameraDistance = Math.max(450, Math.min(8000, this.desiredCameraDistance + delta));
          }
          this.requestRender();
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.activeTouchPointers.size === 1 && !this.hadMultiTouch) {
        const movedFromStart = Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY);
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;

        if (this.isBattleActive && this.appMode === 'playing' && movedFromStart > 10) {
          this.touchOrbitActive = true;
          this.desiredCameraYawDeg -= dx * 0.42;
          this.desiredCameraPitchDeg = Math.max(
            26,
            Math.min(72, this.desiredCameraPitchDeg + dy * 0.28)
          );
          this.requestRender();
        } else if (this.appMode === 'editor' && movedFromStart > 8 && !this.isGizmoDragging) {
          const scale = this.cameraDistance / 700;
          this.targetX -= dx * scale;
          this.targetY += dy * scale;
          this.desiredTargetX = this.targetX;
          this.desiredTargetY = this.targetY;
          this.updateCameraTransform();
          this.requestRender();
        }
      }
      return;
    }

    if (this.isBattleActive && this.appMode === 'playing') {
      if (this.isOrbitingBattle) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.desiredCameraYawDeg -= dx * 0.35;
        this.desiredCameraPitchDeg = Math.max(
          26,
          Math.min(72, this.desiredCameraPitchDeg + dy * 0.25)
        );
        this.requestRender();
        return;
      }
      const now = performance.now();
      if (now - this.lastBattleMoveRayMs >= 45) {
        this.lastBattleMoveRayMs = now;
        const hitCell = this.pickBattleTileAtClientXY(e.clientX, e.clientY);
        const cell = hitCell ? { gx: hitCell.gx, gy: hitCell.gy } : null;
        this.battleArenaLayer.setHoveredCell(cell);
        this.onBattleTileHover?.(cell);
        this.requestRender();
      }
      return;
    }

    if (this.isGizmoDragging) {
      return;
    }

    if (this.isPanning) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const scale = this.cameraDistance / 700;
      this.targetX -= dx * scale;
      this.targetY += dy * scale;
      this.desiredTargetX = this.targetX;
      this.desiredTargetY = this.targetY;
      this.updateCameraTransform();
      this.requestRender();
      return;
    }

    if (this.editorSettings.category === 'navigate') {
      // Debounce pure navigation hover raycasting to avoid excessive CPU
      this.handlePointerMoveDebounced(e.clientX, e.clientY);
      return;
    }

    const hit = this.updateHoverAtPointer(e.clientX, e.clientY);
    if (this.activeStroke && hit) {
      const terrainHit = hit as TerrainHitResult;
      const isContinuousHeight = this.editorSettings.category === 'height';
      if (
        isContinuousHeight ||
        terrainHit.vx !== this.lastPaintedVx ||
        terrainHit.vy !== this.lastPaintedVy
      ) {
        this.lastPaintedVx = terrainHit.vx;
        this.lastPaintedVy = terrainHit.vy;
        const changed = applyEditorBrush(
          this.currentMap,
          terrainHit.vx,
          terrainHit.vy,
          this.editorSettings,
          this.activeStroke
        );
        if (changed.length > 0) {
          void this.refreshTerrainGeometry();
        }
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      const rec = this.activeTouchPointers.get(e.pointerId);
      const wasSingleTap =
        rec &&
        !this.hadMultiTouch &&
        !this.touchOrbitActive &&
        Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY) <= 12;

      this.activeTouchPointers.delete(e.pointerId);
      if (this.activeTouchPointers.size < 2) {
        this.lastPinchDist = null;
      }
      if (this.activeTouchPointers.size === 0) {
        this.touchOrbitActive = false;
        this.hadMultiTouch = false;
      }

      if (wasSingleTap && this.appMode === 'playing') {
        if (this.isBattleActive) {
          const hitCell = this.pickBattleTileAtClientXY(e.clientX, e.clientY);
          if (hitCell) {
            this.onBattleTileClicked?.(hitCell.gx, hitCell.gy);
          }
        } else {
          this.tryClickPlayInteractable(e.clientX, e.clientY);
        }
      }
    }

    this.isPanning = false;
    this.isOrbitingBattle = false;
    if (this.isGizmoDragging) return;
    if (this.activeStroke && this.strokeBeforeVertices) {
      this.onStrokeCommitted?.(this.strokeBeforeVertices, { ...this.editorSettings });
      this.activeStroke = null;
      this.strokeBeforeVertices = null;
      this.lastPaintedVx = -1;
      this.lastPaintedVy = -1;
    }
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    this.activeTouchPointers.delete(e.pointerId);
    if (this.activeTouchPointers.size < 2) {
      this.lastPinchDist = null;
    }
    if (this.activeTouchPointers.size === 0) {
      this.touchOrbitActive = false;
      this.hadMultiTouch = false;
    }
    this.isPanning = false;
    this.isOrbitingBattle = false;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.appMode === 'playing' && !this.isBattleActive) {
      this.playZoomDistance = Math.max(740, Math.min(1650, this.playZoomDistance + e.deltaY * 0.65));
      this.requestRender();
      return;
    }
    const minDist = this.isBattleActive ? 680 : 450;
    const maxDist = this.isBattleActive ? 2000 : 8000;
    this.desiredCameraDistance = Math.max(
      minDist,
      Math.min(maxDist, this.desiredCameraDistance + e.deltaY * 0.9)
    );
    this.requestRender();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onWebGLContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onWebGLContextRestored = (): void => {
    if (this.disposed) return;
    this.invalidateTextureCaches();
    this.buildTerrainMeshes(false);
    this.requestRender();
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const activeEl = document.activeElement;
    const activeTag = (activeEl?.tagName ?? '').toLowerCase();
    if (activeTag === 'textarea') return;
    if (activeTag === 'input' && (activeEl as HTMLInputElement).type !== 'range') return;
    if (e.ctrlKey || e.metaKey) return;

    if ((e.code === 'Delete' || e.code === 'Backspace') && this.selectedPlacedId) {
      e.preventDefault();
      this.deleteSelectedPlacedObject();
      return;
    }

    if (e.code === 'Escape' && this.selectedPlacedId) {
      e.preventDefault();
      this.selectPlacedObject(null);
      return;
    }

    if (
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD'
    ) {
      this.keysHeld.add(e.code);
      this.requestRender();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private readonly onWindowBlur = (): void => {
    this.keysHeld.clear();
    this.virtualJoyX = 0;
    this.virtualJoyY = 0;
    this.isPanning = false;
    this.isOrbitingBattle = false;
    this.activeTouchPointers.clear();
    this.lastPinchDist = null;
    this.touchOrbitActive = false;
    this.hadMultiTouch = false;
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.onWindowBlur();
    }
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onWebGLContextLost);
    dom.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    dom.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);

    if (this.overlayResult) {
      this.overlayResult.dispose();
      this.overlayResult = null;
    }

    this.transformControls.detach();
    this.transformControls.dispose();
    this.selectionFeedback.dispose();
    this.gameWorldLayer.dispose();
    this.battleArenaLayer.dispose();

    for (const rec of this.placedObjectRecords) {
      for (const d of rec.disposables) d.dispose();
    }
    this.placedObjectRecords = [];

    for (const tmpl of this.customModelTemplates.values()) {
      disposeObject3DResources(tmpl);
    }
    this.customModelTemplates.clear();

    this.unsubscribeModels();
    this.modelRegistry.dispose();

    if (this.sceneEnvironmentTex) {
      this.sceneEnvironmentTex.dispose();
      this.sceneEnvironmentTex = null;
    }

    this.disposeMeshesOnly();
    this.invalidateTextureCaches();
    this.brushCursor.dispose();

    if (this.battleDome) {
      this.scene.remove(this.battleDome);
      this.battleDome.geometry.dispose();
      this.battleDome = null;
    }
    if (this.fadeMaterial) {
      this.fadeMaterial.dispose();
      this.fadeMaterial = null;
    }

    this.renderer.dispose();
    if (dom.parentNode) {
      dom.parentNode.removeChild(dom);
    }
  }
}
