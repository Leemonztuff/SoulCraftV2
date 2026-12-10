/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bone,
  Boxes,
  Brush,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Eye,
  FileJson,
  Flame,
  FolderOpen,
  Grid3X3,
  Layers,
  ListTree,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  Route,
  Save,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { sfx } from './audio/sfx';
import { PotionIcon, SeedIcon, SolutionIcon } from './components/CreatureArt';
import { DialogueBox } from './components/DialogueBox';
import { GameMenuModal, MenuTab } from './components/GameMenuModal';
import { IncubatorModal } from './components/IncubatorModal';
import { MobileControls } from './components/MobileControls';
import { StarterSelectionModal } from './components/StarterSelectionModal';
import { TacticalBattleOverlay } from './components/TacticalBattleOverlay';
import { TemplateHudAction, TemplateHudOverlay } from './components/TemplateHudOverlay';
import { TitleTemplateHub } from './components/TitleTemplateHub';
import { AiDirectorModal } from './components/AiDirectorModal';
import { AssetLibraryPanel } from './components/AssetLibraryPanel';
import { PlugAndPlayPanel } from './components/PlugAndPlayPanel';
import { EngineOperation, executeEngineOperations } from './engine/sceneOperations';
import { PlugAndPlayLogicRule } from './engine/logicPlugAndPlay';
import { EditorPalette } from './editor/EditorPalette';
import { EngineInspectorPanel, EngineInspectorTab } from './editor/EngineInspectorPanel';
import { EngineOutlinerPanel } from './editor/EngineOutlinerPanel';
import { HiveWorkshopModal } from './editor/HiveWorkshopModal';
import { ModelSlotsModal } from './editor/ModelSlotsModal';
import { RiggingStudioModal } from './editor/RiggingStudioModal';
import { TerrainHistoryManager } from './editor/history';
import { EngineActor } from './render/engineActors';
import {
  ENGINE_ENVIRONMENT_PRESETS,
  EngineEnvironmentSettings,
  SceneOutlinerNode,
  ViewportShadingMode,
  createDefaultEngineEnvironment,
  parseEngineSceneDocument,
} from './render/engineEnvironment';
import { loadSavedVfxQualityPreset } from './vfx/performance';
import {
  CustomHiveVfxOverride,
  ReactionBannerState,
  ScreenFlashState,
  VfxEngineMetrics,
  VfxQualityPreset,
} from './vfx/types';
import { EditorBrushSettings, EditorToolCategory, PlacedObjectSummary } from './editor/types';
import { incubateSeed, rebirthCreatureInParty } from './game/alchemy';
import {
  NearbyInteractionTarget,
  advanceDialogue,
  chooseStarter,
  createInitialGameState,
  findNearestInteractable,
  finishBattle,
  fleeWildBattle,
  getQuestObjectiveText,
  interactWithTarget,
  stepPlayerMovement,
  usePotionOutOfBattle,
} from './game/engine';
import {
  attackWithTacticalUnit,
  endPlayerTacticalTurn,
  getReachableTiles,
  getValidAttackTargets,
  getValidSummonTiles,
  manhattan,
  moveTacticalUnit,
  rotateTacticalUnit,
  runEnemyTacticalTurn,
  selectTacticalUnit,
  setTacticalActionMode,
  summonOrbOnTile,
  triggerUltimateMagic,
  usePotionTactical,
} from './game/tacticalBattle';
import {
  GAME_MAP_IDS,
  WORLD_MAPS,
  cloneTerrainMap,
  syncGameMapFromEditor,
} from './game/maps';
import {
  CREATURE_SPECIES,
  MOVES_DB,
  SPECIES_BY_ID,
  createEmptySeedsRecord,
  createEmptySolutionsRecord,
} from './game/pokedexData';
import { AppScreenMode, GameState, MapId, MapPropPlacement } from './game/types';
import { ModelRegistrySnapshot } from './models/types';
import { ProjectedBattleUnit } from './render/BattleArenaLayer';
import {
  HoverVertexInfo,
  TerrainSceneController,
  TerrainSceneStats,
} from './render/TerrainScene';
import { createTerrainMap, getMapDimensionsInTiles } from './terrain/grid';
import {
  DEFAULT_TEXTURE_MAPPING_TABLE,
  TextureMappingTable,
  parseTextureMappingJson,
  stringifyTextureMappingTable,
} from './terrain/textureRegistry';
import { TerrainMapData, TerrainVertex, ZERO_HEIGHT } from './terrain/types';
import { writeW3E } from './terrain/w3e';
import {
  ImportedMapExtras,
  MapImportReport,
  loadMapFromFileBytesAsync,
  recomputeReportTextureWarnings,
} from './terrain/w3xLoader';
import {
  FpsState,
  FpsWorldBundle,
  GAME_TEMPLATES,
  GameTemplateId,
  ZeldaState,
  ZeldaWorldBundle,
} from './templates/types';
import { createInitialZeldaState, createZeldaWorldBundle } from './templates/zeldaTemplate';
import { createFpsWorldBundle, createInitialFpsState } from './templates/fpsTemplate';

const SAVE_STORAGE_KEY = 'soulcraft_rpg_vertical_slice_v1';

type EditorMapSource =
  | { kind: 'game'; mapId: MapId }
  | { kind: 'demo'; size: 32 | 64 | 128 }
  | { kind: 'imported'; name: string }
  | { kind: 'template'; templateId: Exclude<GameTemplateId, 'pokemon_rpg'>; name: string };

function createDemoTerrainMap(size: 32 | 64 | 128): TerrainMapData {
  const map = createTerrainMap(size, size, {
    tileset: 'L',
    customTileset: 1,
    groundTextures: ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'],
    cliffTextures: ['CLdi', 'CLgr'],
    defaultGroundTexture: 4,
  });

  const w = map.widthInVertices;
  const h = map.heightInVertices;
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);

  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const v = map.vertices[vy * w + vx];
      const dx = (vx - cx) / (size * 0.35);
      const dy = (vy - cy) / (size * 0.35);
      const dist = Math.hypot(dx, dy);

      const wave =
        Math.sin(vx * 0.28) * Math.cos(vy * 0.24) * 140 +
        Math.sin((vx + vy) * 0.14) * 90;
      v.groundHeight = Math.max(2048, Math.min(14000, Math.round(ZERO_HEIGHT + wave)));
      v.groundVariation = (vx * 7 + vy * 13) % 16;
      v.cliffVariation = (vx * 3 + vy * 5) % 4;

      const roadDist = Math.abs(vy - (cy + Math.sin(vx * 0.18) * (size * 0.12)));
      if (roadDist < 1.8) {
        v.groundTexture = 0;
      } else if (roadDist < 3.4) {
        v.groundTexture = 2;
      } else if (dist < 0.48) {
        v.groundTexture = 5;
      } else if (dist > 1.15) {
        v.groundTexture = 3;
      } else if ((vx + vy) % 11 === 0 && roadDist > 5) {
        v.groundTexture = 1;
      } else {
        v.groundTexture = 4;
      }

      const inPlateau =
        vx >= cx - 10 && vx <= cx + 10 && vy >= cy + 1 && vy <= cy + 12;
      if (inPlateau) {
        v.layerHeight = 3;
        v.cliffTexture = 1;
        v.groundTexture = 4;
      }

      const inUpperTier =
        vx >= cx - 10 && vx <= cx - 5 && vy >= cy + 4 && vy <= cy + 11;
      if (inUpperTier) {
        v.layerHeight = 4;
        v.cliffTexture = 0;
        v.groundTexture = 3;
      }

      const inSheerMesa =
        vx >= cx - 11 && vx <= cx - 6 && vy >= cy - 8 && vy <= cy - 3;
      if (inSheerMesa) {
        v.layerHeight = 4;
        v.cliffTexture = 0;
        v.groundTexture = 3;
      }

      const blightDist = Math.hypot(vx - w * 0.22, vy - h * 0.76);
      if (blightDist < size * 0.1) {
        v.isBlight = true;
      }
    }
  }

  for (let vy = cy - 1; vy <= cy + 1; vy++) {
    for (let vx = cx + 1; vx <= cx + 3; vx++) {
      if (vx >= 0 && vx < w && vy >= 0 && vy < h) {
        const v = map.vertices[vy * w + vx];
        v.layerHeight = vy === cy + 1 ? 3 : 2;
        v.isRamp = true;
        v.cliffTexture = 1;
        v.groundTexture = vx === cx + 2 ? 0 : 2;
      }
    }
  }
  for (let vy = cy + 2; vy <= cy + 5; vy++) {
    map.vertices[vy * w + (cx + 2)].groundTexture = 0;
    map.vertices[vy * w + (cx + 1)].groundTexture = 2;
    map.vertices[vy * w + (cx + 3)].groundTexture = 2;
  }
  for (let vy = cy - 3; vy <= cy - 2; vy++) {
    map.vertices[vy * w + (cx + 2)].groundTexture = 0;
    map.vertices[vy * w + (cx + 1)].groundTexture = 2;
    map.vertices[vy * w + (cx + 3)].groundTexture = 2;
  }

  for (let vy = cy + 6; vy <= cy + 8; vy++) {
    for (let vx = cx - 5; vx <= cx - 3; vx++) {
      if (vx >= 0 && vx < w && vy >= 0 && vy < h) {
        const v = map.vertices[vy * w + vx];
        v.layerHeight = vx === cx - 5 ? 4 : 3;
        v.isRamp = true;
        v.cliffTexture = 0;
        v.groundTexture = vy === cy + 7 ? 0 : 2;
      }
    }
  }

  const lakeCx = cx + 9;
  const lakeCy = cy - 5;
  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const dx = (vx - lakeCx) / 4.8;
      const dy = (vy - lakeCy) / 3.8;
      const r = Math.hypot(dx, dy);
      if (r <= 1.32) {
        const v = map.vertices[vy * w + vx];
        v.waterHeight = ZERO_HEIGHT;
        if (r <= 1.15) {
          v.cliffTexture = 0;
        }
        if (r <= 0.56) {
          v.layerHeight = 0;
          v.isWater = true;
          v.groundTexture = 3;
        } else if (r <= 1.0) {
          v.layerHeight = 1;
          v.isWater = true;
          v.groundTexture = 1;
          if (r > 0.78) {
            const shoreRamp = (r - 0.78) / 0.22;
            v.groundHeight = Math.round(ZERO_HEIGHT - 40 + shoreRamp * 185);
          } else {
            v.groundHeight = Math.round(ZERO_HEIGHT - 20 + Math.sin(vx * 0.5 + vy * 0.4) * 35);
          }
        }
      }
    }
  }

  const pondCx = cx - 2;
  const pondCy = cy - 5;
  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const dx = (vx - pondCx) / 3.2;
      const dy = (vy - pondCy) / 2.8;
      const r = Math.hypot(dx, dy);
      if (r <= 1.35) {
        const v = map.vertices[vy * w + vx];
        v.layerHeight = 2;
        v.waterHeight = ZERO_HEIGHT;
        if (r <= 1.1) {
          v.groundTexture = 1;
        }
        const t = Math.max(0, Math.min(1, 1 - r / 1.35));
        const smoothBowl = t * t * (3 - 2 * t);
        const origGroundZ = (v.groundHeight - ZERO_HEIGHT) / 4;
        const bowlGroundZ = origGroundZ + (-146 - origGroundZ) * smoothBowl;
        v.groundHeight = Math.round(ZERO_HEIGHT + bowlGroundZ * 4);
        if (r <= 1.05) {
          v.isWater = true;
        }
      }
    }
  }

  return map;
}

function loadSavedGameState(): GameState {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('fresh') === '1') {
        return createInitialGameState();
      }
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GameState;
        if (parsed && parsed.player && parsed.pokedex && parsed.inventory) {
          const migratedParty = (parsed.party ?? []).map((c) => {
            const sp = SPECIES_BY_ID[c.speciesId];
            const baseLife = sp?.baseLifespan ?? 12;
            return {
              ...c,
              lifespan: c.lifespan ?? baseLife,
              maxLifespan: c.maxLifespan ?? baseLife,
              temperament: c.temperament ?? 'Leal',
              generation: c.generation ?? 1,
            };
          });
          return {
            ...parsed,
            party: migratedParty,
            inventory: {
              ...parsed.inventory,
              gold: parsed.inventory.gold ?? 100,
              seeds: { ...createEmptySeedsRecord(), ...(parsed.inventory.seeds ?? {}) },
              solutions: { ...createEmptySolutionsRecord(), ...(parsed.inventory.solutions ?? {}) },
              inheritedSeeds: parsed.inventory.inheritedSeeds ?? [],
            },
            dialogue: null,
            battle: null,
            starterModalOpen: false,
            incubatorModalOpen: false,
            bannerMessage: null,
            toastMessage: null,
          };
        }
      }
    } catch {
      // Ignore invalid localStorage state
    }
  }
  return createInitialGameState();
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<TerrainSceneController | null>(null);
  const isFirstMapRenderRef = useRef(true);

  const initialAutoStart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [appMode, setAppMode] = useState<AppScreenMode>(() =>
    initialAutoStart ? 'playing' : 'title'
  );
  const appModeRef = useRef<AppScreenMode>(appMode);
  appModeRef.current = appMode;

  const [gameState, setGameState] = useState<GameState>(() => loadSavedGameState());
  const gameStateRef = useRef<GameState>(gameState);

  const [nearbyTarget, setNearbyTarget] = useState<NearbyInteractionTarget | null>(() =>
    findNearestInteractable(gameState)
  );
  const nearbyTargetIdRef = useRef<string | null>(nearbyTarget?.id ?? null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuInitialTab, setMenuInitialTab] = useState<MenuTab>('party');
  const [activeTemplateId, setActiveTemplateId] = useState<GameTemplateId>('pokemon_rpg');
  const activeTemplateIdRef = useRef<GameTemplateId>('pokemon_rpg');
  activeTemplateIdRef.current = activeTemplateId;
  const [zeldaState, setZeldaState] = useState<ZeldaState | null>(null);
  const [fpsState, setFpsState] = useState<FpsState | null>(null);
  const [fpsPointerLocked, setFpsPointerLocked] = useState(false);
  const zeldaBundleRef = useRef<ZeldaWorldBundle | null>(null);
  const fpsBundleRef = useRef<FpsWorldBundle | null>(null);
  const [battleProjectedMarkers, setBattleProjectedMarkers] = useState<ProjectedBattleUnit[]>([]);
  const lastBattleMarkersSigRef = useRef('');
  const [hoveredBattleCell, setHoveredBattleCell] = useState<{ gx: number; gy: number } | null>(
    null
  );
  const [transitionFlash, setTransitionFlash] = useState<{
    id: number;
    kind: 'battle' | 'warp';
  } | null>(null);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => sfx.isMuted());
  const toggleSfxMute = useCallback(() => {
    const next = !sfx.isMuted();
    sfx.setMuted(next);
    setSfxMuted(next);
    if (!next) sfx.playUiClick();
  }, []);
  const lastGrassStepSfxMsRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const transitionSeqRef = useRef(0);

  const triggerScreenTransition = useCallback((kind: 'battle' | 'warp') => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    const id = ++transitionSeqRef.current;
    setTransitionFlash({ id, kind });
    transitionTimerRef.current = window.setTimeout(() => {
      setTransitionFlash((cur) => (cur?.id === id ? null : cur));
      transitionTimerRef.current = null;
    }, 370);
  }, []);

  // Editor state — defaults to active RPG game map rather than generic RTS demo
  const [mapSize, setMapSize] = useState<32 | 64 | 128>(32);
  const [editorSource, setEditorSource] = useState<EditorMapSource>(() => ({
    kind: 'game',
    mapId: gameState.player.mapId,
  }));
  const editorSourceRef = useRef<EditorMapSource>(editorSource);
  editorSourceRef.current = editorSource;

  const [editorMapData, setEditorMapData] = useState<TerrainMapData>(() =>
    cloneTerrainMap(WORLD_MAPS[gameState.player.mapId].terrain)
  );
  const lastSentEditorMapRef = useRef<TerrainMapData | null>(null);
  const activeTerrainMap =
    appMode === 'editor' ? editorMapData : WORLD_MAPS[gameState.player.mapId].terrain;

  const [importedExtras, setImportedExtras] = useState<ImportedMapExtras | null>(null);
  const [importReport, setImportReport] = useState<MapImportReport | null>(null);
  const [reportCollapsed, setReportCollapsed] = useState(false);
  const [frameOnNextMap, setFrameOnNextMap] = useState(false);

  const [textureTable, setTextureTable] = useState<TextureMappingTable>(
    () => DEFAULT_TEXTURE_MAPPING_TABLE
  );
  const [textureModalOpen, setTextureModalOpen] = useState(false);
  const [textureJsonDraft, setTextureJsonDraft] = useState(() =>
    stringifyTextureMappingTable(DEFAULT_TEXTURE_MAPPING_TABLE)
  );
  const [textureJsonError, setTextureJsonError] = useState<string | null>(null);

  const [showGrid, setShowGrid] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [showMarkers, setShowMarkers] = useState(true);
  const [showPathability, setShowPathability] = useState(false);
  const [cameraMode, setCameraMode] = useState<'third_person' | 'isometric_25d'>(
    'third_person'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const editorMapDataRef = useRef<TerrainMapData>(editorMapData);
  editorMapDataRef.current = editorMapData;

  const historyRef = useRef<TerrainHistoryManager>(new TerrainHistoryManager(60));
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [lastEditorCategory, setLastEditorCategory] =
    useState<Exclude<EditorToolCategory, 'navigate'>>('cliff');
  const [editorSettings, setEditorSettings] = useState<EditorBrushSettings>({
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
    selectedActorPresetId: 'torch_light',
  });
  const [hoverInfo, setHoverInfo] = useState<HoverVertexInfo | null>(null);
  const [selectedPlacedObject, setSelectedPlacedObject] =
    useState<PlacedObjectSummary | null>(null);
  const [selectedActor, setSelectedActor] = useState<EngineActor | null>(null);
  const [customModelNames, setCustomModelNames] = useState<string[]>([]);
  const [modelsSnapshot, setModelsSnapshot] = useState<ModelRegistrySnapshot | null>(null);
  const [modelsModalOpen, setModelsModalOpen] = useState(false);
  const [riggingModalOpen, setRiggingModalOpen] = useState(false);
  const [hiveModalOpen, setHiveModalOpen] = useState(false);
  const [vfxQualityPreset, setVfxQualityPreset] = useState<VfxQualityPreset>(() =>
    loadSavedVfxQualityPreset()
  );
  const [vfxHudState, setVfxHudState] = useState<{
    flash: ScreenFlashState;
    reaction: ReactionBannerState | null;
    metrics: VfxEngineMetrics;
  } | null>(null);
  const [hiveOverrides, setHiveOverrides] = useState<{
    projectile: CustomHiveVfxOverride | null;
    impact: CustomHiveVfxOverride | null;
    aura: CustomHiveVfxOverride | null;
  }>({ projectile: null, impact: null, aura: null });
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [engineEnv, setEngineEnv] = useState<EngineEnvironmentSettings>(() =>
    createDefaultEngineEnvironment('daylight')
  );
  const [viewportShadingMode, setViewportShadingMode] = useState<ViewportShadingMode>('lit');
  const [gridSnap, setGridSnap] = useState<number>(0);
  const [rotSnapDeg, setRotSnapDeg] = useState<number>(0);
  const [editorSimEnabled, setEditorSimEnabled] = useState<boolean>(true);
  const [engineNotice, setEngineNotice] = useState<string | null>(null);
  const engineNoticeTimerRef = useRef<number | null>(null);
  const [outlinerNodes, setOutlinerNodes] = useState<SceneOutlinerNode[]>([]);
  const [leftDockTab, setLeftDockTab] = useState<'brushes' | 'outliner'>('brushes');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<EngineInspectorTab>('inspector');

  const [aiDirectorOpen, setAiDirectorOpen] = useState(false);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [plugAndPlayOpen, setPlugAndPlayOpen] = useState(false);
  const [plugAndPlayRules, setPlugAndPlayRules] = useState<PlugAndPlayLogicRule[]>([]);

  const showEngineNotice = useCallback((msg: string) => {
    setEngineNotice(msg);
    if (engineNoticeTimerRef.current !== null) {
      window.clearTimeout(engineNoticeTimerRef.current);
    }
    engineNoticeTimerRef.current = window.setTimeout(() => {
      setEngineNotice(null);
    }, 3600);
  }, []);

  const handleEngineEnvChange = useCallback((next: EngineEnvironmentSettings) => {
    setEngineEnv(next);
    controllerRef.current?.setEnvironmentSettings(next);
  }, []);

  const handleApplyEngineOperations = useCallback(
    (ops: EngineOperation[]) => {
      if (!controllerRef.current) return;
      const target = {
        terrain: editorMapDataRef.current,
        environment: engineEnv,
        logicRules: plugAndPlayRules,
        objectives: [],
        templateId: activeTemplateIdRef.current,
        addProp: (placement: MapPropPlacement) => {
          controllerRef.current?.addPlacedPropProgrammatic(placement);
        },
        editPropsMatching: (match: string, patch: any) => {
          return controllerRef.current?.editPropsMatching(match, patch) ?? 0;
        },
        deletePropsMatching: (match: string) => {
          return controllerRef.current?.deletePropsMatching(match) ?? 0;
        },
        addActor: (actor: EngineActor) => {
          const presetId =
            actor.kind === 'point_light'
              ? 'torch_light'
              : actor.kind === 'trigger_zone'
                ? 'trigger_dialogue'
                : actor.kind === 'vfx_emitter'
                  ? 'vfx_flame'
                  : 'player_spawn';
          controllerRef.current?.addEngineActor(presetId as any, actor.worldX, actor.worldY);
        },
        editActorsMatching: (match: string, patch: any) => {
          return controllerRef.current?.editActorsMatching(match, patch) ?? 0;
        },
        deleteActorsMatching: (match: string) => {
          return controllerRef.current?.deleteActorsMatching(match) ?? 0;
        },
        getActorCount: () => outlinerNodes.filter((n) => Boolean(n.actorId)).length,
        getPropCount: () => outlinerNodes.filter((n) => n.kind === 'prop').length,
        getHasPlayerSpawn: () => outlinerNodes.some((n) => n.label.toLowerCase().includes('spawn')),
        onTerrainMutated: () => {
          setEditorMapData(cloneTerrainMap(editorMapDataRef.current));
        },
        onEnvironmentMutated: (env: EngineEnvironmentSettings) => {
          handleEngineEnvChange(env);
        },
        onLogicRulesMutated: (rules: PlugAndPlayLogicRule[]) => {
          setPlugAndPlayRules(rules);
        },
        onTemplateSwitchRequested: (tid: GameTemplateId) => {
          setActiveTemplateId(tid);
        },
      };

      const summary = executeEngineOperations(ops, target);
      showEngineNotice(`IA aplicada: ${summary.appliedCount} operaciones ejecutadas.`);
      sfx.playElementalReaction();
    },
    [engineEnv, plugAndPlayRules, handleEngineEnvChange, showEngineNotice]
  );

  const handleShadingModeChange = useCallback((mode: ViewportShadingMode) => {
    setViewportShadingMode(mode);
    controllerRef.current?.setViewportShadingMode(mode);
  }, []);

  const handleGridSnapChange = useCallback((snap: number) => {
    setGridSnap(snap);
    controllerRef.current?.setSnapSettings({ translationSnap: snap });
  }, []);

  const handleRotSnapChange = useCallback((deg: number) => {
    setRotSnapDeg(deg);
    controllerRef.current?.setSnapSettings({ rotationSnapDeg: deg });
  }, []);

  const handleToggleEditorSim = useCallback(() => {
    setEditorSimEnabled((prev) => {
      const next = !prev;
      controllerRef.current?.setEditorSimulationEnabled(next);
      return next;
    });
  }, []);

  const onTriggerActionRef = useRef<(actor: EngineActor) => void>(() => {});
  onTriggerActionRef.current = (actor: EngineActor) => {
    const action = actor.action ?? 'spawn_vfx';
    if (action === 'set_atmosphere') {
      const preset = actor.atmospherePreset ?? 'storm';
      handleEngineEnvChange({ ...ENGINE_ENVIRONMENT_PRESETS[preset] });
      showEngineNotice(`Atmósfera cambiada a ${preset}`);
      sfx.playUiClick();
      return;
    }
    if (action === 'show_dialogue') {
      const speaker = actor.dialogueSpeaker?.trim() || actor.name;
      const text =
        actor.dialogueText?.trim() ||
        'Evento de diálogo activado desde el motor de escena.';
      if (appModeRef.current === 'playing') {
        const next: GameState = {
          ...gameStateRef.current,
          dialogue: {
            lines: [{ speaker, role: 'Evento', text }],
            currentIndex: 0,
            onFinishAction: 'none',
          },
        };
        gameStateRef.current = next;
        controllerRef.current?.setGameStateSnapshot(next);
        setGameState(next);
      } else {
        showEngineNotice(`${speaker}: "${text}"`);
      }
      sfx.playUiClick();
      return;
    }
    if (action === 'heal_party') {
      const prev = gameStateRef.current;
      const healedParty = prev.party.map((c) => ({ ...c, currentHp: c.maxHp }));
      const next: GameState = {
        ...prev,
        party: healedParty,
        toastMessage:
          appModeRef.current === 'playing'
            ? `${actor.name}: equipo restaurado al 100%.`
            : prev.toastMessage,
      };
      gameStateRef.current = next;
      controllerRef.current?.setGameStateSnapshot(next);
      setGameState(next);
      if (appModeRef.current === 'editor') {
        showEngineNotice(`${actor.name}: equipo restaurado y aura activada.`);
      }
      sfx.playHeal();
      return;
    }
    if (action === 'teleport') {
      const tx = actor.targetX ?? 0;
      const ty = actor.targetY ?? 0;
      if (appModeRef.current === 'playing') {
        const next: GameState = {
          ...gameStateRef.current,
          player: {
            ...gameStateRef.current.player,
            worldX: tx,
            worldY: ty,
          },
          toastMessage: `Teletransportado a (${Math.round(tx)}, ${Math.round(ty)}).`,
        };
        gameStateRef.current = next;
        controllerRef.current?.setGameStateSnapshot(next);
        setGameState(next);
      } else {
        controllerRef.current?.focusCameraOnWorldPoint(tx, ty);
        showEngineNotice(`Portal -> Destino (${Math.round(tx)}, ${Math.round(ty)})`);
      }
      sfx.playSummonOrb();
      return;
    }
    if (appModeRef.current === 'editor') {
      showEngineNotice(`Trigger VFX (${actor.vfxElement ?? 'Fuego'}) ejecutado`);
    }
    sfx.playElementalReaction();
  };

  const cycleVfxQuality = useCallback(() => {
    const order: VfxQualityPreset[] = ['auto', 'low', 'medium', 'high'];
    const next = order[(order.indexOf(vfxQualityPreset) + 1) % order.length];
    setVfxQualityPreset(next);
    controllerRef.current?.setVfxQualityPreset(next);
    sfx.playUiClick();
  }, [vfxQualityPreset]);

  const displayRef = useRef({ showGrid, wireframe });
  displayRef.current = { showGrid, wireframe };

  const [stats, setStats] = useState<TerrainSceneStats>({
    tileCount: 0,
    cliffCount: 0,
    rampCount: 0,
    waterTileCount: 0,
    shallowWaterCount: 0,
    deepWaterCount: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    frameMs: 0,
    fps: 0,
    isSoftwareGl: false,
    bloomActive: false,
    shadowsActive: false,
  });

  // Mirror game state to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = appMode;
  }, [appMode]);

  const commitGameState = useCallback((next: GameState) => {
    const prev = gameStateRef.current;
    const prevMapId = prev.player.mapId;
    const prevInBattle = Boolean(prev.battle);
    const nextInBattle = Boolean(next.battle);
    gameStateRef.current = next;
    setGameState(next);
    const nearest = findNearestInteractable(next);
    nearbyTargetIdRef.current = nearest?.id ?? null;
    setNearbyTarget(nearest);
    controllerRef.current?.setGameStateSnapshot(next);

    if (prevInBattle !== nextInBattle && appModeRef.current === 'playing') {
      triggerScreenTransition('battle');
      if (nextInBattle) {
        sfx.playBattleStart();
        const p = next.player;
        void controllerRef.current?.enterBattleMode(p.worldX, p.worldY);
      } else {
        void controllerRef.current?.exitBattleMode();
      }
    } else if (prev.battle && next.battle) {
      if (prev.battle.phase !== 'victory' && next.battle.phase === 'victory') {
        sfx.playBattleVictory();
      } else if (prev.battle.phase !== 'defeat' && next.battle.phase === 'defeat') {
        sfx.playBattleDefeat();
      } else {
        const isNewUltimateCue =
          next.battle.lastVfxCue?.kind === 'ultimate' &&
          next.battle.lastVfxCue.seq !== prev.battle.lastVfxCue?.seq;
        const prevTotalHp = prev.battle.units.reduce((sum, u) => sum + Math.max(0, u.hp), 0);
        const nextTotalHp = next.battle.units.reduce((sum, u) => sum + Math.max(0, u.hp), 0);
        const prevOrbs = prev.battle.orbs.length + prev.battle.units.length;
        const nextOrbs = next.battle.orbs.length + next.battle.units.length;
        if (isNewUltimateCue) {
          sfx.playUltimateBurst();
        } else if (nextTotalHp < prevTotalHp) {
          sfx.playAttackHit(prevTotalHp - nextTotalHp >= 14);
        } else if (nextTotalHp > prevTotalHp) {
          sfx.playHeal();
        } else if (nextOrbs > prevOrbs) {
          sfx.playSummonOrb();
        } else {
          const unitMoved = next.battle.units.some((nu) => {
            const pu = prev.battle?.units.find((u) => u.unitId === nu.unitId);
            return pu && (pu.x !== nu.x || pu.y !== nu.y);
          });
          if (unitMoved) sfx.playMoveStep();
        }
      }
    } else if (prevMapId !== next.player.mapId && appModeRef.current !== 'editor') {
      triggerScreenTransition('warp');
    }

    if (prevMapId !== next.player.mapId && appModeRef.current !== 'editor') {
      void controllerRef.current?.setMap(WORLD_MAPS[next.player.mapId].terrain, {
        showGrid: false,
        wireframe: false,
        textureTable,
        extras: null,
        frameCamera: false,
      });
    }
  }, [textureTable, triggerScreenTransition]);

  // Persist save automatically on milestone changes
  useEffect(() => {
    try {
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(gameState));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    gameState.questStage,
    gameState.party.length,
    gameState.inventory.gold,
    gameState.inventory.potions,
    gameState.inventory.inheritedSeeds.length,
    gameState.defeatedRival,
    gameState.firstWildCaught,
    gameState.discoveredMaps.length,
  ]);

  // Auto-resolve enemy tactical turn after a brief visual beat
  useEffect(() => {
    if (gameState.battle?.phase !== 'enemy_turn') return;
    const timer = window.setTimeout(() => {
      commitGameState(runEnemyTacticalTurn(gameStateRef.current));
    }, 480);
    return () => window.clearTimeout(timer);
  }, [gameState.battle?.phase, gameState.battle?.turnCount, commitGameState]);

  // Auto-clear transient toast after 4.5s
  useEffect(() => {
    if (!gameState.toastMessage) return;
    const timer = window.setTimeout(() => {
      commitGameState({ ...gameStateRef.current, toastMessage: null });
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [gameState.toastMessage, commitGameState]);

  // Auto-clear discovery banner after 5.5s
  useEffect(() => {
    if (!gameState.bannerMessage) return;
    const timer = window.setTimeout(() => {
      commitGameState({ ...gameStateRef.current, bannerMessage: null });
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [gameState.bannerMessage, commitGameState]);

  // Handle 3D object click in Play Mode
  const handleGameObjectClicked = useCallback(
    (interactId: string) => {
      const current = gameStateRef.current;
      if (
        current.dialogue ||
        current.battle ||
        current.starterModalOpen ||
        current.incubatorModalOpen
      ) {
        return;
      }
      const def = WORLD_MAPS[current.player.mapId];
      const npc = def.npcs.find((n) => n.id === interactId);
      const item = def.interactables.find((i) => i.id === interactId);
      const nearest = findNearestInteractable(current);
      if (nearest && nearest.id === interactId) {
        commitGameState(interactWithTarget(current, nearest));
        return;
      }
      if (npc || item) {
        commitGameState({
          ...current,
          toastMessage: `Acércate un poco más a ${npc?.name ?? item?.label} para interactuar.`,
        });
      }
    },
    [commitGameState]
  );

  const handleBattleTileAction = useCallback(
    (gx: number, gy: number) => {
      const cur = gameStateRef.current;
      const battle = cur.battle;
      if (!battle || battle.phase !== 'command') return;

      const selectedUnit =
        battle.units.find((u) => u.unitId === battle.selectedUnitId && u.hp > 0) ??
        battle.units.find((u) => u.team === 'player' && u.hp > 0) ??
        null;

      if (battle.actionMode === 'move' && selectedUnit && selectedUnit.team === 'player') {
        const reachable = getReachableTiles(battle, selectedUnit);
        if (reachable.has(`${gx},${gy}`)) {
          commitGameState(moveTacticalUnit(cur, gx, gy));
          return;
        }
      }

      if (battle.actionMode === 'attack' && selectedUnit && selectedUnit.team === 'player') {
        const moveSlot = selectedUnit.moves[battle.selectedMoveIndex] ?? selectedUnit.moves[0];
        const moveDef = moveSlot ? MOVES_DB[moveSlot.moveId] : null;
        if (moveDef) {
          const validTargets = getValidAttackTargets(battle, selectedUnit, moveDef.range);
          if (validTargets.some((t) => t.x === gx && t.y === gy)) {
            commitGameState(attackWithTacticalUnit(cur, gx, gy));
            return;
          }
          const enemyAtTile = battle.units.find(
            (u) => u.team === 'enemy' && u.hp > 0 && u.x === gx && u.y === gy
          );
          if (enemyAtTile && !selectedUnit.isRuler && enemyAtTile.isRuler) {
            commitGameState({
              ...cur,
              toastMessage: 'Los souldolls no pueden atacar a un Ruler.',
            });
            return;
          }
          const enemyOrbAtTile = battle.orbs.find(
            (o) => o.team === 'enemy' && o.hp > 0 && o.x === gx && o.y === gy
          );
          if (enemyOrbAtTile && selectedUnit.isRuler) {
            commitGameState({
              ...cur,
              toastMessage: 'El Ruler solo puede atacar a otro Ruler y monstruos.',
            });
            return;
          }
        }
      }

      if (battle.actionMode === 'summon' && selectedUnit && selectedUnit.isRuler) {
        const validSummons = getValidSummonTiles(battle, selectedUnit);
        if (validSummons.some((t) => t.x === gx && t.y === gy)) {
          commitGameState(summonOrbOnTile(cur, gx, gy));
          return;
        }
      }

      if (battle.actionMode === 'potion') {
        const playerRuler = battle.units.find(
          (u) => u.team === 'player' && u.isRuler && u.hp > 0
        );
        const unitAtTile = battle.units.find(
          (u) =>
            u.team === 'player' &&
            u.hp > 0 &&
            u.hp < u.maxHp &&
            u.x === gx &&
            u.y === gy
        );
        if (
          playerRuler &&
          unitAtTile &&
          manhattan(playerRuler.x, playerRuler.y, unitAtTile.x, unitAtTile.y) <= 2
        ) {
          commitGameState(usePotionTactical(cur, unitAtTile.unitId));
          return;
        }
      }

      const unitAtTile = battle.units.find((u) => u.hp > 0 && u.x === gx && u.y === gy);
      if (unitAtTile) {
        commitGameState(selectTacticalUnit(cur, unitAtTile.unitId));
      }
    },
    [commitGameState]
  );

  // Mount WebGLRenderer once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialTerrain =
      appModeRef.current === 'editor'
        ? editorMapDataRef.current
        : WORLD_MAPS[gameStateRef.current.player.mapId].terrain;

    const controller = new TerrainSceneController(mount, initialTerrain, {
      showGrid,
      wireframe,
      cameraMode,
      textureTable,
      extras: importedExtras,
      overlayOptions: {
        showMarkers,
        showPathability,
        showCameraBounds: true,
      },
      editorSettings,
      appMode: appModeRef.current,
      gameState: gameStateRef.current,
      onGamePlayerStep: (nextX, nextY, facingRad, distanceMoved) => {
        const prev = gameStateRef.current;
        const next = stepPlayerMovement(prev, nextX, nextY, facingRad, distanceMoved);
        gameStateRef.current = next;
        controllerRef.current?.setGameStateSnapshot(next);

        const nextNearest = findNearestInteractable(next);
        const nextNearestId = nextNearest?.id ?? null;
        const discreteChange =
          next.player.mapId !== prev.player.mapId ||
          next.battle !== prev.battle ||
          next.dialogue !== prev.dialogue ||
          next.bannerMessage !== prev.bannerMessage ||
          next.questStage !== prev.questStage ||
          nextNearestId !== nearbyTargetIdRef.current;

        if (next.grassStepAccumulator > prev.grassStepAccumulator) {
          const nowMs = performance.now();
          if (nowMs - lastGrassStepSfxMsRef.current > 260) {
            lastGrassStepSfxMsRef.current = nowMs;
            sfx.playStepGrass();
          }
        }

        if (discreteChange) {
          nearbyTargetIdRef.current = nextNearestId;
          setNearbyTarget(nextNearest);
          setGameState(next);

          if (Boolean(next.battle) !== Boolean(prev.battle)) {
            triggerScreenTransition('battle');
            if (next.battle) {
              sfx.playBattleStart();
              void controllerRef.current?.enterBattleMode(next.player.worldX, next.player.worldY);
            } else {
              void controllerRef.current?.exitBattleMode();
            }
          } else if (next.player.mapId !== prev.player.mapId) {
            triggerScreenTransition('warp');
          }

          if (next.player.mapId !== prev.player.mapId) {
            void controllerRef.current?.setMap(WORLD_MAPS[next.player.mapId].terrain, {
              showGrid: false,
              wireframe: false,
              textureTable,
              extras: null,
              frameCamera: false,
            });
          }
        }
      },
      onGameObjectClicked: (interactId) => handleGameObjectClicked(interactId),
      onBattleTileClicked: (gx, gy) => handleBattleTileAction(gx, gy),
      onBattleTileHover: (cell) => {
        setHoveredBattleCell((prev) =>
          prev?.gx === cell?.gx && prev?.gy === cell?.gy ? prev : cell
        );
      },
      onBattleProjectedMarkers: (markers) => {
        const sig = markers
          .map(
            (m) =>
              `${m.id}:${Math.round(m.xPx)}:${Math.round(m.yPx)}:${m.flankZone ?? ''}:${m.isAttackTarget ? 1 : 0}:${m.hpDelta?.seq ?? 0}`
          )
          .join('|');
        if (sig !== lastBattleMarkersSigRef.current) {
          lastBattleMarkersSigRef.current = sig;
          setBattleProjectedMarkers(markers);
        }
      },
      onVfxHudState: (nextVfx) => setVfxHudState(nextVfx),
      onZeldaStateChange: (nextZelda) => setZeldaState(nextZelda),
      onFpsStateChange: (nextFps) => setFpsState(nextFps),
      onPointerLockChange: (locked) => setFpsPointerLocked(locked),
      onTemplateEvents: (tplId, events) => {
        if (tplId === 'zelda_arpg') {
          if (events.includes('victory')) sfx.playBattleVictory();
          else if (events.includes('switch')) sfx.playSummonOrb();
          else if (events.includes('pickup')) sfx.playHeal();
          else if (events.includes('hurt')) sfx.playAttackHit(true);
          else if (events.includes('hit')) sfx.playAttackHit(false);
          else if (events.includes('sword') || events.includes('dash')) sfx.playMoveStep();
        } else if (tplId === 'fps_arena') {
          if (events.includes('victory')) sfx.playBattleVictory();
          else if (events.includes('explosion')) sfx.playUltimateBurst();
          else if (events.includes('wave')) sfx.playSummonOrb();
          else if (events.includes('hurt')) sfx.playAttackHit(true);
          else if (events.includes('hit')) sfx.playAttackHit(false);
          else if (events.includes('plasma')) sfx.playElementalReaction();
          else if (events.includes('shoot')) sfx.playMoveStep();
          else if (events.includes('reload')) sfx.playUiClick();
        }
      },
      onStats: (nextStats) => setStats(nextStats),
      onHoverVertex: (info) => setHoverInfo(info),
      onCustomModelsChanged: (names: string[]) => setCustomModelNames(names),
      onModelsSnapshot: (snapshot: ModelRegistrySnapshot) => setModelsSnapshot(snapshot),
      onSelectedPlacedObjectChange: (selected) => {
        setSelectedPlacedObject(selected);
        if (selected) {
          setInspectorTab('inspector');
        }
      },
      onSelectedActorChange: (actor) => {
        setSelectedActor(actor);
        if (actor) {
          setInspectorTab('inspector');
        }
      },
      onTriggerAction: (actor) => onTriggerActionRef.current(actor),
      onOutlinerChange: (nodes) => setOutlinerNodes(nodes),
      onEnvironmentChange: (nextEnv) => setEngineEnv(nextEnv),
      initialEnvironment: engineEnv,
      onStrokeCommitted: (beforeVertices: TerrainVertex[], settings: EditorBrushSettings) => {
        if (historyRef.current.recordStroke(settings.category, beforeVertices, editorMapDataRef.current)) {
          setHistoryCounts({
            undo: historyRef.current.undoCount,
            redo: historyRef.current.redoCount,
          });
        }
      },
    });
    controllerRef.current = controller;

    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (engineNoticeTimerRef.current !== null) {
        window.clearTimeout(engineNoticeTimerRef.current);
      }
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncActiveGameMapFromEditor = useCallback(() => {
    const src = editorSourceRef.current;
    if (src.kind !== 'game') return;
    const editedProps = controllerRef.current?.exportPlacedProps();
    syncGameMapFromEditor(src.mapId, editorMapDataRef.current, editedProps);
  }, []);

  const loadGameMapIntoEditor = useCallback(
    (mapId: MapId) => {
      const controller = controllerRef.current;
      const nextTerrain = cloneTerrainMap(WORLD_MAPS[mapId].terrain);
      const nextSource: EditorMapSource = { kind: 'game', mapId };

      historyRef.current.clear();
      setHistoryCounts({ undo: 0, redo: 0 });
      setErrorMessage(null);
      setImportedExtras(null);
      setImportReport(null);
      setEditorSource(nextSource);
      editorSourceRef.current = nextSource;
      setEditorMapData(nextTerrain);
      editorMapDataRef.current = nextTerrain;
      lastSentEditorMapRef.current = nextTerrain;

      if (controller) {
        controller.setEditorGameMapPreview(mapId);
        controller.setAppMode('editor');
        void controller.setMap(nextTerrain, {
          showGrid: displayRef.current.showGrid,
          wireframe: displayRef.current.wireframe,
          textureTable,
          extras: null,
          frameCamera: true,
        });
        controller.loadPlacedProps(WORLD_MAPS[mapId].props);
      }
    },
    [textureTable]
  );

  const launchTemplate = useCallback(
    async (
      templateId: GameTemplateId,
      targetMode: 'playing' | 'editor',
      preserveEditedScene = false
    ) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      sfx.playUiClick();
      const controller = controllerRef.current;
      activeTemplateIdRef.current = templateId;
      setActiveTemplateId(templateId);
      setMenuOpen(false);

      if (!preserveEditedScene) {
        const meta = GAME_TEMPLATES.find((t) => t.id === templateId);
        if (meta) {
          handleEngineEnvChange({ ...ENGINE_ENVIRONMENT_PRESETS[meta.recommendedAtmosphere] });
        }
      }

      if (templateId === 'pokemon_rpg') {
        zeldaBundleRef.current = null;
        fpsBundleRef.current = null;
        setZeldaState(null);
        setFpsState(null);
        controller?.setActiveTemplateMode('pokemon_rpg');
        if (targetMode === 'editor') {
          setAppMode('editor');
          appModeRef.current = 'editor';
          loadGameMapIntoEditor(gameStateRef.current.player.mapId);
          controller?.loadEngineActors([]);
        } else {
          const mapId = gameStateRef.current.player.mapId;
          const nextSrc: EditorMapSource = { kind: 'game', mapId };
          setEditorSource(nextSrc);
          editorSourceRef.current = nextSrc;
          setAppMode('playing');
          appModeRef.current = 'playing';
          if (controller) {
            controller.loadEngineActors([]);
            controller.loadPlacedProps([]);
            await controller.setMap(WORLD_MAPS[mapId].terrain, {
              showGrid: false,
              wireframe: false,
              textureTable,
              extras: null,
              frameCamera: false,
            });
            controller.setGameStateSnapshot(gameStateRef.current);
            controller.setAppMode('playing');
          }
        }
        return;
      }

      if (templateId === 'zelda_arpg') {
        let bundle = zeldaBundleRef.current;
        if (!preserveEditedScene || !bundle) {
          bundle = createZeldaWorldBundle();
        } else if (controller) {
          bundle = {
            ...bundle,
            terrain: cloneTerrainMap(editorMapDataRef.current),
            props: controller.exportPlacedProps(),
            actors: controller.exportEngineActors(),
          };
        }
        zeldaBundleRef.current = bundle;
        const spawn = bundle.actors.find((a) => a.kind === 'player_spawn');
        const nextZelda = createInitialZeldaState(spawn?.worldX ?? 0, spawn?.worldY ?? -760);
        setZeldaState(nextZelda);
        setFpsState(null);

        const nextSrc: EditorMapSource = {
          kind: 'template',
          templateId: 'zelda_arpg',
          name: 'Bastión de Brasa (Zelda)',
        };
        setEditorSource(nextSrc);
        editorSourceRef.current = nextSrc;
        historyRef.current.clear();
        setHistoryCounts({ undo: 0, redo: 0 });
        setImportedExtras(null);
        setImportReport(null);
        lastSentEditorMapRef.current = bundle.terrain;
        setEditorMapData(bundle.terrain);
        editorMapDataRef.current = bundle.terrain;

        setAppMode(targetMode);
        appModeRef.current = targetMode;
        if (controller) {
          controller.setEditorGameMapPreview(null);
          await controller.setMap(bundle.terrain, {
            showGrid: targetMode === 'editor' ? displayRef.current.showGrid : false,
            wireframe: targetMode === 'editor' ? displayRef.current.wireframe : false,
            textureTable,
            extras: null,
            frameCamera: targetMode === 'editor',
          });
          controller.loadPlacedProps(bundle.props);
          controller.loadEngineActors(bundle.actors);
          controller.setAppMode(targetMode);
          controller.setActiveTemplateMode('zelda_arpg', {
            zeldaBundle: bundle,
            zeldaState: nextZelda,
          });
        }
        return;
      }

      if (templateId === 'fps_arena') {
        let bundle = fpsBundleRef.current;
        if (!preserveEditedScene || !bundle) {
          bundle = createFpsWorldBundle();
        } else if (controller) {
          bundle = {
            ...bundle,
            terrain: cloneTerrainMap(editorMapDataRef.current),
            props: controller.exportPlacedProps(),
            actors: controller.exportEngineActors(),
          };
        }
        fpsBundleRef.current = bundle;
        const spawn = bundle.actors.find((a) => a.kind === 'player_spawn');
        const nextFps = createInitialFpsState(spawn?.worldX ?? 0, spawn?.worldY ?? -680);
        setFpsState(nextFps);
        setZeldaState(null);

        const nextSrc: EditorMapSource = {
          kind: 'template',
          templateId: 'fps_arena',
          name: 'Asalto Arcano (FPS)',
        };
        setEditorSource(nextSrc);
        editorSourceRef.current = nextSrc;
        historyRef.current.clear();
        setHistoryCounts({ undo: 0, redo: 0 });
        setImportedExtras(null);
        setImportReport(null);
        lastSentEditorMapRef.current = bundle.terrain;
        setEditorMapData(bundle.terrain);
        editorMapDataRef.current = bundle.terrain;

        setAppMode(targetMode);
        appModeRef.current = targetMode;
        if (controller) {
          controller.setEditorGameMapPreview(null);
          await controller.setMap(bundle.terrain, {
            showGrid: targetMode === 'editor' ? displayRef.current.showGrid : false,
            wireframe: targetMode === 'editor' ? displayRef.current.wireframe : false,
            textureTable,
            extras: null,
            frameCamera: targetMode === 'editor',
          });
          controller.loadPlacedProps(bundle.props);
          controller.loadEngineActors(bundle.actors);
          controller.setAppMode(targetMode);
          controller.setActiveTemplateMode('fps_arena', {
            fpsBundle: bundle,
            fpsState: nextFps,
          });
        }
      }
    },
    [handleEngineEnvChange, loadGameMapIntoEditor, textureTable]
  );

  // Sync mode changes with Three.js scene
  const switchAppMode = useCallback(
    (nextMode: AppScreenMode) => {
      const prevMode = appModeRef.current;
      let returnNotice: string | null = null;
      const curTpl = activeTemplateIdRef.current;

      if (prevMode === 'editor' && nextMode === 'playing' && curTpl !== 'pokemon_rpg') {
        void launchTemplate(curTpl, 'playing', true);
        return;
      }

      if (prevMode === 'editor' && nextMode !== 'editor') {
        const src = editorSourceRef.current;
        syncActiveGameMapFromEditor();
        if (nextMode === 'playing') {
          const spawnActor = controllerRef.current?.getPlayerSpawnActor();
          if (spawnActor) {
            const nextState: GameState = {
              ...gameStateRef.current,
              player: {
                ...gameStateRef.current.player,
                worldX: spawnActor.worldX,
                worldY: spawnActor.worldY,
                facingRad: ((spawnActor.facingDeg ?? 90) * Math.PI) / 180,
              },
            };
            gameStateRef.current = nextState;
            setGameState(nextState);
          }
          if (src.kind === 'game' && src.mapId !== gameStateRef.current.player.mapId) {
            returnNotice = `Cambios guardados en ${WORLD_MAPS[src.mapId].name}. Estás en ${WORLD_MAPS[gameStateRef.current.player.mapId].name}.`;
          } else if (src.kind === 'demo') {
            returnNotice =
              'Los mapas Demo no forman parte del mundo de aventura; edita Pueblo Brisa o Ruta 1 Norte para ver cambios al jugar.';
          }
        }
      }

      if (nextMode === 'editor') {
        setMenuOpen(false);
      }

      if (nextMode === 'title') {
        activeTemplateIdRef.current = 'pokemon_rpg';
        setActiveTemplateId('pokemon_rpg');
        setZeldaState(null);
        setFpsState(null);
        controllerRef.current?.setActiveTemplateMode('pokemon_rpg');
        controllerRef.current?.loadEngineActors([]);
        controllerRef.current?.loadPlacedProps([]);
        setAppMode('title');
        appModeRef.current = 'title';
        if (controllerRef.current) {
          void controllerRef.current.setMap(WORLD_MAPS[gameStateRef.current.player.mapId].terrain, {
            showGrid: false,
            wireframe: false,
            textureTable,
            extras: null,
            frameCamera: false,
          });
          controllerRef.current.setGameStateSnapshot(gameStateRef.current);
          controllerRef.current.setAppMode('title');
        }
        return;
      }

      setAppMode(nextMode);
      appModeRef.current = nextMode;
      const controller = controllerRef.current;
      if (!controller) return;

      if (nextMode === 'editor') {
        if (editorSourceRef.current.kind === 'template') {
          controller.setEditorGameMapPreview(null);
          controller.setAppMode('editor');
          void controller.setMap(editorMapDataRef.current, {
            showGrid: displayRef.current.showGrid,
            wireframe: displayRef.current.wireframe,
            textureTable,
            extras: null,
            frameCamera: true,
          });
        } else if (editorSourceRef.current.kind !== 'imported') {
          loadGameMapIntoEditor(gameStateRef.current.player.mapId);
        } else {
          controller.setEditorGameMapPreview(null);
          controller.setAppMode('editor');
          void controller.setMap(editorMapDataRef.current, {
            showGrid: displayRef.current.showGrid,
            wireframe: displayRef.current.wireframe,
            textureTable,
            extras: importedExtras,
            frameCamera: true,
          });
        }
      } else {
        if (curTpl !== 'pokemon_rpg') {
          controller.setAppMode(nextMode);
          return;
        }
        if (returnNotice) {
          const nextState = { ...gameStateRef.current, toastMessage: returnNotice };
          gameStateRef.current = nextState;
          setGameState(nextState);
        }
        void controller.setMap(WORLD_MAPS[gameStateRef.current.player.mapId].terrain, {
          showGrid: false,
          wireframe: false,
          textureTable,
          extras: null,
          frameCamera: false,
        });
        controller.setGameStateSnapshot(gameStateRef.current);
        controller.setAppMode(nextMode);
      }
    },
    [importedExtras, launchTemplate, loadGameMapIntoEditor, syncActiveGameMapFromEditor, textureTable]
  );

  useEffect(() => {
    if (isFirstMapRenderRef.current) {
      isFirstMapRenderRef.current = false;
      return;
    }
    if (appModeRef.current !== 'editor') return;
    if (lastSentEditorMapRef.current === editorMapData) {
      lastSentEditorMapRef.current = null;
      return;
    }
    void controllerRef.current?.setMap(editorMapData, {
      showGrid: displayRef.current.showGrid,
      wireframe: displayRef.current.wireframe,
      textureTable,
      extras: importedExtras,
      frameCamera: frameOnNextMap,
    });
    if (frameOnNextMap) {
      setFrameOnNextMap(false);
    }
  }, [editorMapData, importedExtras, textureTable, frameOnNextMap]);

  useEffect(() => {
    if (appMode === 'editor') {
      controllerRef.current?.setDisplayOptions({ showGrid, wireframe });
    }
  }, [showGrid, wireframe, appMode]);

  useEffect(() => {
    controllerRef.current?.setOverlayOptions({
      showMarkers,
      showPathability,
      showCameraBounds: true,
    });
  }, [showMarkers, showPathability]);

  useEffect(() => {
    controllerRef.current?.setEditorSettings(editorSettings);
    if (editorSettings.category !== 'navigate') {
      setLastEditorCategory(editorSettings.category);
    } else {
      setHoverInfo(null);
    }
  }, [editorSettings]);

  useEffect(() => {
    void controllerRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  const handleStartAdventure = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    switchAppMode('playing');
  }, [switchAppMode]);

  const handleInteract = useCallback(() => {
    const cur = gameStateRef.current;
    if (cur.dialogue) {
      commitGameState(advanceDialogue(cur));
      return;
    }
    const target = findNearestInteractable(cur);
    if (target) {
      commitGameState(interactWithTarget(cur, target));
    }
  }, [commitGameState]);

  const handleUndo = useCallback(() => {
    if (historyRef.current.undo(editorMapDataRef.current)) {
      setHistoryCounts({
        undo: historyRef.current.undoCount,
        redo: historyRef.current.redoCount,
      });
      void controllerRef.current?.refreshTerrainGeometry();
    }
  }, []);

  const handleRedo = useCallback(() => {
    if (historyRef.current.redo(editorMapDataRef.current)) {
      setHistoryCounts({
        undo: historyRef.current.undoCount,
        redo: historyRef.current.redoCount,
      });
      void controllerRef.current?.refreshTerrainGeometry();
    }
  }, []);

  // Global keyboard shortcuts for Title, Playing, Paused, and Editor
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (textureModalOpen || modelsModalOpen) return;
      const activeEl = document.activeElement;
      const tag = (activeEl?.tagName ?? '').toLowerCase();
      if (tag === 'textarea') return;
      if (tag === 'input' && (activeEl as HTMLInputElement).type !== 'range') return;

      if (appModeRef.current === 'title') {
        if (e.code === 'Enter') {
          e.preventDefault();
          handleStartAdventure();
        }
        return;
      }

      if (appModeRef.current === 'playing') {
        if (activeTemplateIdRef.current !== 'pokemon_rpg') {
          if (e.code === 'KeyP') {
            e.preventDefault();
            switchAppMode('paused');
          }
          return;
        }
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          if (menuOpen) {
            setMenuOpen(false);
          } else if (gameStateRef.current.incubatorModalOpen) {
            commitGameState({ ...gameStateRef.current, incubatorModalOpen: false });
          } else if (gameStateRef.current.starterModalOpen) {
            commitGameState({ ...gameStateRef.current, starterModalOpen: false });
          } else {
            switchAppMode('paused');
          }
          return;
        }
        if (
          e.code === 'KeyM' &&
          !gameStateRef.current.battle &&
          !gameStateRef.current.starterModalOpen &&
          !gameStateRef.current.incubatorModalOpen
        ) {
          e.preventDefault();
          setMenuInitialTab('party');
          setMenuOpen((prev) => !prev);
          return;
        }
        if (
          gameStateRef.current.battle &&
          (e.code === 'KeyQ' || e.code === 'KeyE')
        ) {
          e.preventDefault();
          controllerRef.current?.orbitBattleCamera(e.code === 'KeyQ' ? -25 : 25);
          return;
        }
        if (
          (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') &&
          !menuOpen &&
          !gameStateRef.current.battle &&
          !gameStateRef.current.starterModalOpen &&
          !gameStateRef.current.incubatorModalOpen
        ) {
          e.preventDefault();
          handleInteract();
          return;
        }
      } else if (appModeRef.current === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          switchAppMode('playing');
          return;
        }
      }

      if (appModeRef.current === 'editor') {
        if (!(e.ctrlKey || e.metaKey)) {
          if (e.code === 'Digit1') {
            setEditorSettings((prev) => ({ ...prev, gizmoMode: 'translate' }));
          } else if (e.code === 'Digit2') {
            setEditorSettings((prev) => ({ ...prev, gizmoMode: 'rotate' }));
          } else if (e.code === 'Digit3') {
            setEditorSettings((prev) => ({ ...prev, gizmoMode: 'scale' }));
          }
          return;
        }
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        } else if (key === 'd') {
          e.preventDefault();
          const dupActor = controllerRef.current?.duplicateSelectedEngineActor();
          if (!dupActor) {
            controllerRef.current?.duplicateSelectedPlacedObject();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleStartAdventure,
    handleInteract,
    handleUndo,
    handleRedo,
    commitGameState,
    switchAppMode,
    menuOpen,
    textureModalOpen,
    modelsModalOpen,
  ]);

  const handleSelectGameMapInEditor = (mapId: MapId) => {
    if (editorSourceRef.current.kind === 'game' && editorSourceRef.current.mapId !== mapId) {
      syncActiveGameMapFromEditor();
    }
    loadGameMapIntoEditor(mapId);
  };

  const handleMapSizeChange = (size: 32 | 64 | 128) => {
    if (editorSourceRef.current.kind === 'game') {
      syncActiveGameMapFromEditor();
    }
    historyRef.current.clear();
    setHistoryCounts({ undo: 0, redo: 0 });
    setMapSize(size);
    const nextSrc: EditorMapSource = { kind: 'demo', size };
    setEditorSource(nextSrc);
    editorSourceRef.current = nextSrc;
    setErrorMessage(null);
    setImportedExtras(null);
    setImportReport(null);
    setFrameOnNextMap(true);
    controllerRef.current?.setEditorGameMapPreview(null);
    controllerRef.current?.loadPlacedProps([]);
    setEditorMapData(createDemoTerrainMap(size));
  };

  const handleImportMap = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      if (!(reader.result instanceof ArrayBuffer)) return;
      try {
        if (editorSourceRef.current.kind === 'game') {
          syncActiveGameMapFromEditor();
        }
        const bundle = await loadMapFromFileBytesAsync(reader.result, file.name, textureTable);
        historyRef.current.clear();
        setHistoryCounts({ undo: 0, redo: 0 });
        setErrorMessage(null);
        const nextSrc: EditorMapSource = { kind: 'imported', name: file.name };
        setEditorSource(nextSrc);
        editorSourceRef.current = nextSrc;
        setImportedExtras(bundle.extras);
        setImportReport(bundle.report);
        setReportCollapsed(false);
        setFrameOnNextMap(true);
        controllerRef.current?.setEditorGameMapPreview(null);
        controllerRef.current?.loadPlacedProps([]);
        setEditorSettings((prev) => ({
          ...prev,
          textureIndex: Math.min(
            prev.textureIndex,
            Math.max(0, bundle.map.groundTextures.length - 1)
          ),
          cliffTextureIndex: Math.min(
            prev.cliffTextureIndex,
            Math.max(0, bundle.map.cliffTextures.length - 1)
          ),
        }));
        setEditorMapData(bundle.map);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleExportW3E = () => {
    const bytes = writeW3E(editorMapData);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'war3map.w3e';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSceneProject = () => {
    const sceneName =
      editorSource.kind === 'game'
        ? WORLD_MAPS[editorSource.mapId].name
        : editorSource.kind === 'imported'
          ? editorSource.name
          : `Demo ${mapSize}x${mapSize}`;
    const json = controllerRef.current?.exportScenePackage(sceneName);
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sceneName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.soulscene.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSceneProject = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      try {
        const doc = parseEngineSceneDocument(reader.result);
        historyRef.current.clear();
        setHistoryCounts({ undo: 0, redo: 0 });
        setErrorMessage(null);
        setImportedExtras(null);
        setImportReport(null);
        const nextSrc: EditorMapSource = { kind: 'imported', name: doc.name };
        setEditorSource(nextSrc);
        editorSourceRef.current = nextSrc;
        lastSentEditorMapRef.current = doc.terrain;
        setEditorMapData(doc.terrain);
        setEngineEnv(doc.environment);
        setViewportShadingMode(doc.shadingMode ?? 'lit');
        controllerRef.current?.setEditorGameMapPreview(null);
        await controllerRef.current?.loadScenePackage(doc);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    };
    reader.readAsText(file);
  };

  const openTextureModal = () => {
    setTextureJsonDraft(stringifyTextureMappingTable(textureTable));
    setTextureJsonError(null);
    setTextureModalOpen(true);
  };

  const handleApplyTextureJson = () => {
    try {
      const nextTable = parseTextureMappingJson(textureJsonDraft);
      setTextureJsonError(null);
      setTextureTable(nextTable);
      setImportReport((prev) =>
        prev ? recomputeReportTextureWarnings(prev, nextTable) : prev
      );
      setTextureModalOpen(false);
    } catch (err) {
      setTextureJsonError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetTextureJson = () => {
    const fresh = DEFAULT_TEXTURE_MAPPING_TABLE;
    setTextureJsonDraft(stringifyTextureMappingTable(fresh));
    setTextureJsonError(null);
    setTextureTable(fresh);
    setImportReport((prev) =>
      prev ? recomputeReportTextureWarnings(prev, fresh) : prev
    );
  };

  const handleQuickAddUnknown = (code: string) => {
    try {
      const current = parseTextureMappingJson(textureJsonDraft);
      if (!current[code]) {
        current[code] = {
          label: `Textura ${code}`,
          license: 'CC0-1.0',
          source: `cc0:${code.toLowerCase()}`,
          style: 'grass',
          palette: {
            base: [84, 140, 68],
            dark: [50, 92, 42],
            light: [120, 178, 96],
            accent: [68, 118, 56],
          },
        };
        setTextureJsonDraft(stringifyTextureMappingTable(current));
        setTextureJsonError(null);
      }
    } catch (err) {
      setTextureJsonError(err instanceof Error ? err.message : String(err));
    }
  };

  const questObjective = useMemo(
    () => getQuestObjectiveText(gameState.questStage),
    [gameState.questStage]
  );
  const currentMapDef = WORLD_MAPS[gameState.player.mapId];
  const caughtCount = Object.values(gameState.pokedex).filter((p) => p.caught).length;

  const dims = getMapDimensionsInTiles(activeTerrainMap);
  const unknownSet = new Set([
    ...(importReport?.unknownGroundTextures ?? []),
    ...(importReport?.unknownCliffTextures ?? []),
  ]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Dedicated WebGL2 Canvas Mount */}
      <div
        ref={canvasMountRef}
        data-testid="terrain-viewport"
        className="absolute inset-0 select-none"
      />

      {/* ==================== TITLE SCREEN ==================== */}
      {appMode === 'title' && (
        <TitleTemplateHub
          engineEnv={engineEnv}
          sfxMuted={sfxMuted}
          onToggleMute={toggleSfxMute}
          onChangeAtmosphere={handleEngineEnvChange}
          onPlayTemplate={(tplId) => void launchTemplate(tplId, 'playing')}
          onEditTemplate={(tplId) => void launchTemplate(tplId, 'editor')}
          onOpenStudio={() => switchAppMode('editor')}
        />
      )}

      {/* ==================== TEMPLATE ACTION HUD (ZELDA & FPS) ==================== */}
      {appMode === 'playing' && activeTemplateId !== 'pokemon_rpg' && (
        <TemplateHudOverlay
          templateId={activeTemplateId}
          zeldaState={zeldaState}
          fpsState={fpsState}
          fpsPointerLocked={fpsPointerLocked}
          sfxMuted={sfxMuted}
          onToggleMute={toggleSfxMute}
          onAction={(action: TemplateHudAction) =>
            controllerRef.current?.triggerTemplateAction(action)
          }
          onJoystickMove={(vx, vy) => controllerRef.current?.setVirtualJoystick(vx, vy)}
          onRetry={() => void launchTemplate(activeTemplateId, 'playing', true)}
          onOpenEditor={() => switchAppMode('editor')}
          onBackToTitle={() => switchAppMode('title')}
          onRequestPointerLock={() => controllerRef.current?.requestFpsPointerLock()}
        />
      )}

      {/* ==================== PLAYING HUD (POKEMON RPG) ==================== */}
      {appMode === 'playing' && activeTemplateId === 'pokemon_rpg' && (
        <div className="fixed inset-0 z-20 pointer-events-none">
          {/* Compact Top Bar (hidden during 3D Tactical Battle) */}
          {!gameState.battle && (
            <div className="flex items-start justify-between gap-2 p-2.5 sm:p-4">
              {/* Top-Left: Zone + Guided Quest Objective */}
              <div
                data-testid="quest-hud"
                className="max-w-[68%] sm:max-w-md rounded-xl bg-slate-950/90 border border-slate-800 px-3 py-2 shadow-lg pointer-events-auto"
              >
                <div className="flex items-center gap-2 text-[11px] text-amber-400 font-semibold">
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{currentMapDef.name}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-slate-300 font-mono tabular-nums shrink-0">
                    Dex {caughtCount}/{CREATURE_SPECIES.length}
                  </span>
                </div>
                <div className="font-display font-bold text-xs sm:text-sm text-slate-50 truncate mt-0.5">
                  {questObjective.title}
                </div>
                <div className="hidden sm:block text-[11px] text-slate-400 truncate">
                  {questObjective.hint}
                </div>
              </div>

              {/* Top-Right: Compact Inventory & Utility Buttons */}
              <div className="flex items-center gap-1.5 pointer-events-auto">
                <div className="hidden md:flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-xs font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5" title="Semillas">
                    <SeedIcon className="w-4 h-4" />
                    <span>
                      {Object.values(gameState.inventory.seeds).reduce((a, b) => a + b, 0) +
                        gameState.inventory.inheritedSeeds.length}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5" title="Soluciones">
                    <SolutionIcon className="w-4 h-4" />
                    <span>
                      {Object.values(gameState.inventory.solutions).reduce((a, b) => a + b, 0)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5" title="Pociones">
                    <PotionIcon className="w-4 h-4" />
                    <span>{gameState.inventory.potions}</span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleSfxMute}
                  aria-label={sfxMuted ? 'Activar sonido' : 'Silenciar sonido'}
                  title={sfxMuted ? 'Activar sonido' : 'Silenciar sonido'}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition"
                >
                  {sfxMuted ? (
                    <VolumeX className="w-4 h-4 text-slate-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => switchAppMode('editor')}
                  aria-label="Abrir Editor de Mapas"
                  title="Editor de Mapas"
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center gap-1.5 text-xs font-semibold transition"
                >
                  <Brush className="w-4 h-4 text-amber-400" />
                  <span className="hidden sm:inline">Editor</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchAppMode('paused')}
                  aria-label="Pausar juego"
                  title="Pausar (Esc)"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Discovery / Milestone Banner */}
          {gameState.bannerMessage && !gameState.battle && (
            <div
              data-testid="discovery-banner"
              className="animate-fade-in-up mx-auto mt-1 max-w-md px-3 pointer-events-auto"
            >
              <div className="rounded-xl bg-slate-950/95 border-2 border-emerald-500/80 px-4 py-2.5 shadow-2xl flex items-center justify-between gap-3">
                <div>
                  <div className="font-display font-bold text-sm text-emerald-300">
                    {gameState.bannerMessage.title}
                  </div>
                  <div className="text-xs text-slate-300">
                    {gameState.bannerMessage.subtitle}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => commitGameState({ ...gameStateRef.current, bannerMessage: null })}
                  aria-label="Cerrar aviso de mapa"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Transient Toast */}
          {gameState.toastMessage && !gameState.battle && (
            <div
              role="status"
              data-testid="game-toast"
              className="animate-fade-in-up mx-auto mt-2 max-w-sm px-3 pointer-events-none"
            >
              <div className="rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs px-3.5 py-2 shadow-xl text-center">
                {gameState.toastMessage}
              </div>
            </div>
          )}

          {/* Mobile-First Thumb Controls (hidden during 3D battle) */}
          {!gameState.battle && (
            <MobileControls
              nearbyTarget={nearbyTarget}
              onJoystickMove={(vx, vy) => controllerRef.current?.setVirtualJoystick(vx, vy)}
              onInteract={handleInteract}
              onOpenMenu={() => {
                setMenuInitialTab('party');
                setMenuOpen(true);
              }}
              onOpenPokedex={() => {
                setMenuInitialTab('pokedex');
                setMenuOpen(true);
              }}
              disabled={Boolean(
                gameState.dialogue ||
                  gameState.battle ||
                  gameState.starterModalOpen ||
                  gameState.incubatorModalOpen ||
                  menuOpen
              )}
            />
          )}

          {/* NPC Dialogue Box */}
          {gameState.dialogue && (
            <DialogueBox
              dialogue={gameState.dialogue}
              onAdvance={() => commitGameState(advanceDialogue(gameStateRef.current))}
            />
          )}

          {/* 3-Starter Selection Modal */}
          <StarterSelectionModal
            open={gameState.starterModalOpen}
            onSelect={(speciesId) => {
              sfx.playIncubate();
              commitGameState(chooseStarter(gameStateRef.current, speciesId));
            }}
            onClose={() =>
              commitGameState({ ...gameStateRef.current, starterModalOpen: false })
            }
          />

          {/* Alchemical Incubator & Rebirth Modal */}
          <IncubatorModal
            open={gameState.incubatorModalOpen}
            gameState={gameState}
            onClose={() =>
              commitGameState({ ...gameStateRef.current, incubatorModalOpen: false })
            }
            onIncubate={(params) => {
              const res = incubateSeed(gameStateRef.current, params);
              if (res.error) {
                commitGameState({ ...gameStateRef.current, toastMessage: res.error });
              } else {
                sfx.playIncubate();
                commitGameState(res.nextState);
              }
            }}
            onRebirthCreature={(partyIdx) => {
              const res = rebirthCreatureInParty(gameStateRef.current, partyIdx);
              if (res.error) {
                commitGameState({ ...gameStateRef.current, toastMessage: res.error });
              } else {
                sfx.playIncubate();
                commitGameState(res.nextState);
              }
            }}
          />

          {/* 3D Tactical Grid Battle HUD */}
          {gameState.battle && (
            <TacticalBattleOverlay
              battle={gameState.battle}
              party={gameState.party}
              inventory={gameState.inventory}
              projectedMarkers={battleProjectedMarkers}
              hoveredCell={hoveredBattleCell}
              vfxHudState={vfxHudState}
              vfxQualityPreset={vfxQualityPreset}
              onCycleVfxQuality={cycleVfxQuality}
              onOpenHiveWorkshop={() => setHiveModalOpen(true)}
              onOrbitCamera={(deg) => controllerRef.current?.orbitBattleCamera(deg)}
              onResetCamera={() => controllerRef.current?.resetBattleCamera()}
              onSelectUnit={(unitId) =>
                commitGameState(selectTacticalUnit(gameStateRef.current, unitId))
              }
              onSetActionMode={(mode, opts) =>
                commitGameState(setTacticalActionMode(gameStateRef.current, mode, opts))
              }
              onTileAction={(x, y) => handleBattleTileAction(x, y)}
              onRotateUnit={(dir) =>
                commitGameState(rotateTacticalUnit(gameStateRef.current, dir))
              }
              onTriggerUltimate={() =>
                commitGameState(triggerUltimateMagic(gameStateRef.current))
              }
              onEndTurn={() =>
                commitGameState(endPlayerTacticalTurn(gameStateRef.current))
              }
              onFlee={() => commitGameState(fleeWildBattle(gameStateRef.current))}
              onFinishBattle={() => commitGameState(finishBattle(gameStateRef.current))}
            />
          )}

          {/* In-Game Menu (Party, Bestiario, Bag, Incubadora, Editor Switch) */}
          <GameMenuModal
            open={menuOpen}
            initialTab={menuInitialTab}
            gameState={gameState}
            cameraMode={cameraMode}
            onSetCameraMode={setCameraMode}
            onClose={() => setMenuOpen(false)}
            onUsePotionOnParty={(idx) =>
              commitGameState(usePotionOutOfBattle(gameStateRef.current, idx))
            }
            onRebirthCreature={(idx) => {
              const res = rebirthCreatureInParty(gameStateRef.current, idx);
              if (res.error) {
                commitGameState({ ...gameStateRef.current, toastMessage: res.error });
              } else {
                commitGameState(res.nextState);
              }
            }}
            onOpenIncubator={() =>
              commitGameState({ ...gameStateRef.current, incubatorModalOpen: true })
            }
            onOpenEditor={() => switchAppMode('editor')}
            onSaveGame={() => {
              window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(gameStateRef.current));
              commitGameState({
                ...gameStateRef.current,
                toastMessage: 'Progreso guardado localmente.',
              });
            }}
            onResetAdventure={() => {
              const fresh = createInitialGameState();
              window.localStorage.removeItem(SAVE_STORAGE_KEY);
              commitGameState(fresh);
            }}
          />
        </div>
      )}

      {/* ==================== PAUSED MODAL ==================== */}
      {appMode === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Juego en pausa"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-4 pointer-events-auto"
        >
          <div className="animate-pop-in w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-5 space-y-4">
            <h2 className="font-display text-xl font-bold text-slate-50 text-center">
              Aventura en Pausa
            </h2>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-slate-950/75 border border-slate-800 rounded-xl p-3">
              <div>
                <div className="text-slate-400">Zona</div>
                <div className="text-slate-100 font-bold truncate">{currentMapDef.name}</div>
              </div>
              <div>
                <div className="text-slate-400">Pokédex</div>
                <div className="text-emerald-400 font-bold">
                  {caughtCount}/{CREATURE_SPECIES.length} capturados
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => switchAppMode('playing')}
                className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm transition"
              >
                Reanudar Aventura
              </button>
              <button
                type="button"
                onClick={() => switchAppMode('editor')}
                className="w-full min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-sm transition"
              >
                Abrir Editor de Mapas
              </button>
              <button
                type="button"
                onClick={() => switchAppMode('title')}
                className="w-full min-h-[46px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold text-sm transition"
              >
                Volver al Título
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MAP EDITOR UI ==================== */}
      {appMode === 'editor' && (
        <>
          <div className="absolute top-3 left-3 right-3 z-20 flex flex-col gap-2.5 pointer-events-none">
            <header className="flex flex-col gap-2 px-3.5 py-2 rounded-lg bg-stone-950/95 border border-stone-800 shadow-xl pointer-events-auto select-none">
              <div className="flex items-center justify-between gap-3">
                <div
                  className="flex items-center gap-2.5 cursor-pointer min-w-0"
                  onClick={() => setHeaderCollapsed(!headerCollapsed)}
                >
                  <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <h1 className="text-sm font-bold tracking-wide text-stone-50 truncate">
                      {editorSource.kind === 'game'
                        ? `Soulcraft Engine — ${WORLD_MAPS[editorSource.mapId].name} (${dims.width}×${dims.height})`
                        : editorSource.kind === 'imported' || editorSource.kind === 'template'
                          ? `Soulcraft Engine — ${editorSource.name} (${dims.width}×${dims.height})`
                          : `Soulcraft Engine — Demo (${dims.width}×${dims.height})`}
                    </h1>
                    {!headerCollapsed && (
                      <p className="text-[11px] font-mono tabular-nums text-stone-400 truncate">
                        {stats.fps} FPS ({stats.frameMs.toFixed(1)} ms) · {stats.drawCalls} calls ·{' '}
                        {stats.triangles.toLocaleString()} tris · {stats.tileCount} suelo ·{' '}
                        {stats.waterTileCount} agua
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="return-to-game-button"
                    onClick={() => switchAppMode('playing')}
                    className="min-h-[34px] px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Probar Juego</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHeaderCollapsed(!headerCollapsed)}
                    aria-label={headerCollapsed ? 'Expandir menú superior' : 'Minimizar menú superior'}
                    className="px-2.5 py-1.5 rounded bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 text-xs font-medium flex items-center gap-1 transition"
                  >
                    <span>{headerCollapsed ? 'Menú' : 'Ocultar'}</span>
                    {headerCollapsed ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {!headerCollapsed && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-stone-800">
                  <div
                    className="inline-flex rounded bg-stone-900 border border-stone-800 p-0.5"
                    role="group"
                    aria-label="Mapas del juego"
                  >
                    {GAME_MAP_IDS.map((id) => {
                      const def = WORLD_MAPS[id];
                      const active = editorSource.kind === 'game' && editorSource.mapId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          data-testid={`editor-game-map-${id}`}
                          onClick={() => handleSelectGameMapInEditor(id)}
                          className={`px-2 py-1 rounded-sm text-xs font-semibold transition whitespace-nowrap ${
                            active
                              ? 'bg-emerald-500 text-stone-950'
                              : 'text-stone-200 hover:bg-stone-800'
                          }`}
                        >
                          {def.name}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="inline-flex rounded bg-stone-900 border border-stone-800 p-0.5"
                    role="group"
                    aria-label="Plantillas de terreno demo"
                  >
                    {([32, 64, 128] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => handleMapSizeChange(s)}
                        className={`px-2 py-1 rounded-sm text-xs font-semibold transition ${
                          editorSource.kind === 'demo' && mapSize === s
                            ? 'bg-amber-500 text-stone-950'
                            : 'text-stone-300 hover:bg-stone-800'
                        }`}
                      >
                        Demo {s}×{s}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setEditorSettings((prev) => ({
                        ...prev,
                        category: prev.category === 'navigate' ? lastEditorCategory : 'navigate',
                      }))
                    }
                    aria-pressed={editorSettings.category !== 'navigate'}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      editorSettings.category !== 'navigate'
                        ? 'bg-amber-500 border-amber-400 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Brush className="w-3.5 h-3.5" />
                    <span>Editor terreno</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowGrid((prev) => !prev)}
                    aria-pressed={showGrid}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      showGrid
                        ? 'bg-amber-600 border-amber-500 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                    <span>Rejilla</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWireframe((prev) => !prev)}
                    aria-pressed={wireframe}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      wireframe
                        ? 'bg-amber-600 border-amber-500 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Malla</span>
                  </button>

                  {/* Quick Atmosphere & Render Controls */}
                  <div
                    className="inline-flex items-center rounded bg-stone-900 border border-stone-800 p-0.5"
                    role="group"
                    aria-label="Atmósfera rápida"
                  >
                    {(
                      [
                        { id: 'daylight', label: 'Día' },
                        { id: 'sunset', label: 'Atardecer' },
                        { id: 'night', label: 'Noche' },
                        { id: 'storm', label: 'Tormenta' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          handleEngineEnvChange({ ...ENGINE_ENVIRONMENT_PRESETS[p.id] })
                        }
                        className={`px-2 py-1 rounded-sm text-xs font-medium transition ${
                          engineEnv.preset === p.id
                            ? 'bg-sky-500 text-stone-950 font-semibold'
                            : 'text-stone-300 hover:bg-stone-800'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleEngineEnvChange({
                        ...engineEnv,
                        shadowsEnabled: !engineEnv.shadowsEnabled,
                      })
                    }
                    aria-pressed={engineEnv.shadowsEnabled}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      engineEnv.shadowsEnabled
                        ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:bg-stone-800'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Sombras</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleEngineEnvChange({
                        ...engineEnv,
                        bloomEnabled: !engineEnv.bloomEnabled,
                      })
                    }
                    aria-pressed={engineEnv.bloomEnabled}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      engineEnv.bloomEnabled
                        ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:bg-stone-800'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Bloom</span>
                  </button>

                  <div
                    className="inline-flex items-center rounded bg-stone-900 border border-stone-800 p-0.5"
                    role="group"
                    aria-label="Sombreado Viewport"
                  >
                    {(
                      [
                        { id: 'lit', label: 'Lit' },
                        { id: 'unlit', label: 'Unlit' },
                        { id: 'normals', label: 'Norm' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleShadingModeChange(m.id)}
                        className={`px-2 py-1 rounded-sm text-xs font-medium transition ${
                          viewportShadingMode === m.id
                            ? 'bg-amber-500 text-stone-950 font-semibold'
                            : 'text-stone-300 hover:bg-stone-800'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAiDirectorOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold bg-amber-500 hover:bg-amber-400 text-stone-950 shadow-lg transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Creador IA &amp; Harness</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAssetLibraryOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      assetLibraryOpen
                        ? 'bg-amber-500 border-amber-400 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Boxes className="w-3.5 h-3.5 text-amber-400" />
                    <span>Librería 3D</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlugAndPlayOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                      plugAndPlayOpen
                        ? 'bg-amber-500 border-amber-400 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>Lógica P&amp;P</span>
                  </button>

                  {importedExtras && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowMarkers((prev) => !prev)}
                        aria-pressed={showMarkers}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                          showMarkers
                            ? 'bg-emerald-600 border-emerald-500 text-white font-semibold'
                            : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Marcadores</span>
                      </button>

                      {importedExtras.wpm && (
                        <button
                          type="button"
                          onClick={() => setShowPathability((prev) => !prev)}
                          aria-pressed={showPathability}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition ${
                            showPathability
                              ? 'bg-rose-600 border-rose-500 text-white font-semibold'
                              : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                          }`}
                        >
                          <Route className="w-3.5 h-3.5" />
                          <span>Paso (.wpm)</span>
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={openTextureModal}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 transition"
                  >
                    <FileJson className="w-3.5 h-3.5 text-sky-400" />
                    <span>Texturas</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModelsModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 transition"
                  >
                    <Boxes className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Modelos 3D</span>
                    {(modelsSnapshot?.warnings.length ?? 0) > 0 && (
                      <span className="px-1 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px]">
                        {modelsSnapshot!.warnings.length}!
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRiggingModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 transition"
                  >
                    <Bone className="w-3.5 h-3.5 text-amber-400" />
                    <span>Rigging</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHiveModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-amber-200 hover:bg-stone-800 transition"
                  >
                    <Flame className="w-3.5 h-3.5 text-amber-400" />
                    <span>Hive / VFX</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => controllerRef.current?.resetCamera()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Centrar</span>
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 cursor-pointer transition">
                    <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                    <span>Abrir Escena</span>
                    <input
                      type="file"
                      accept=".json,.soulscene.json"
                      onChange={handleImportSceneProject}
                      className="hidden"
                      aria-label="Abrir proyecto de escena (.soulscene.json)"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleExportSceneProject}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 transition"
                  >
                    <Save className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Guardar Escena</span>
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-stone-900 border border-stone-800 text-stone-200 hover:bg-stone-800 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5 text-amber-400" />
                    <span>Importar .w3x</span>
                    <input
                      type="file"
                      accept=".w3e,.w3m,.w3x"
                      onChange={handleImportMap}
                      className="hidden"
                      aria-label="Importar archivo de mapa (.w3e, .w3m o .w3x)"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleExportW3E}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar .w3e</span>
                  </button>
                </div>
              )}
            </header>

            <div className="flex items-start justify-between gap-3 pointer-events-none">
              {/* Left Engine Dock: Brushes / Hierarchy Outliner */}
              <div className="flex flex-col items-start gap-2 min-w-0 pointer-events-none">
                {errorMessage && (
                  <div
                    role="alert"
                    className="max-w-xl flex items-start gap-2.5 px-4 py-3 rounded-lg bg-red-950/95 border border-red-700 text-red-100 text-xs shadow-xl pointer-events-auto"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div className="flex-1 leading-relaxed">{errorMessage}</div>
                    <button
                      type="button"
                      onClick={() => setErrorMessage(null)}
                      aria-label="Cerrar mensaje de error"
                      className="text-red-300 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="inline-flex rounded-md bg-stone-950/95 border border-stone-800 p-0.5 pointer-events-auto shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setLeftDockTab('brushes');
                      if (editorSettings.category === 'navigate') {
                        setEditorSettings((prev) => ({ ...prev, category: lastEditorCategory }));
                      }
                    }}
                    className={`px-2.5 py-1 rounded-sm text-xs font-semibold flex items-center gap-1.5 transition ${
                      leftDockTab === 'brushes' && editorSettings.category !== 'navigate'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-300 hover:bg-stone-900'
                    }`}
                  >
                    <Brush className="w-3.5 h-3.5" />
                    <span>Pinceles y Prefabs</span>
                  </button>
                  <button
                    type="button"
                    data-testid="tab-engine-outliner"
                    onClick={() => setLeftDockTab('outliner')}
                    className={`px-2.5 py-1 rounded-sm text-xs font-semibold flex items-center gap-1.5 transition ${
                      leftDockTab === 'outliner'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-300 hover:bg-stone-900'
                    }`}
                  >
                    <ListTree className="w-3.5 h-3.5" />
                    <span>Jerarquía ({outlinerNodes.length})</span>
                  </button>
                </div>

                {leftDockTab === 'outliner' ? (
                  <EngineOutlinerPanel
                    nodes={outlinerNodes}
                    selectedPlacedId={selectedPlacedObject?.id ?? null}
                    selectedActorId={selectedActor?.id ?? null}
                    onSelectPlacedObject={(id) => {
                      controllerRef.current?.selectPlacedObject(id);
                      if (id) {
                        setEditorSettings((prev) => ({
                          ...prev,
                          category: 'props',
                          propInteractionMode: 'select',
                        }));
                      }
                    }}
                    onSelectActor={(id) => {
                      controllerRef.current?.selectEngineActor(id);
                      if (id) {
                        setInspectorTab('inspector');
                      }
                    }}
                    onFocusNode={(node) => {
                      if (node.actorId) {
                        controllerRef.current?.focusCameraOnActor(node.actorId);
                      } else if (node.placedId) {
                        controllerRef.current?.focusCameraOnPlacedObject(node.placedId);
                      } else if (node.worldX !== undefined && node.worldY !== undefined) {
                        controllerRef.current?.focusCameraOnWorldPoint(node.worldX, node.worldY);
                      }
                    }}
                    onToggleVisibility={(nodeId, visible) =>
                      controllerRef.current?.setNodeVisibility(nodeId, visible)
                    }
                  />
                ) : (
                  editorSettings.category !== 'navigate' && (
                    <EditorPalette
                      mapData={editorMapData}
                      textureTable={textureTable}
                      settings={editorSettings}
                      onChange={setEditorSettings}
                      canUndo={historyCounts.undo > 0}
                      canRedo={historyCounts.redo > 0}
                      undoCount={historyCounts.undo}
                      redoCount={historyCounts.redo}
                      onUndo={handleUndo}
                      onRedo={handleRedo}
                      onImportCustomModel={async (file: File) => {
                        try {
                          const importedName = await controllerRef.current?.importCustomModel(file);
                          if (importedName) {
                            setEditorSettings((prev) => ({
                              ...prev,
                              category: 'props',
                              propInteractionMode: 'place',
                              selectedPropTemplateId: `custom:${importedName}`,
                            }));
                          }
                          setErrorMessage(null);
                        } catch (err) {
                          setErrorMessage(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      onImportModZip={async (file: File) => {
                        try {
                          const count = await controllerRef.current?.importModZip(file);
                          if (count && count > 0) {
                            const selectedId = controllerRef.current?.getSelectedPropTemplateId();
                            if (selectedId) {
                              setEditorSettings((prev) => ({
                                ...prev,
                                category: 'props',
                                propInteractionMode: 'place',
                                selectedPropTemplateId: selectedId,
                              }));
                            }
                          }
                          setErrorMessage(
                            count && count > 0
                              ? null
                              : 'No se encontraron modelos 3D válidos en el archivo ZIP.'
                          );
                        } catch (err) {
                          setErrorMessage(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      customModelNames={customModelNames}
                      modelsSnapshot={modelsSnapshot}
                      onOpenModelsModal={() => setModelsModalOpen(true)}
                      selectedPlacedObject={selectedPlacedObject}
                      onChangeSelectedScale={(scale) =>
                        controllerRef.current?.updateSelectedPlacedObjectScale(scale)
                      }
                      onChangeSelectedRotation={(deg) =>
                        controllerRef.current?.updateSelectedPlacedObjectRotation(deg)
                      }
                      onDeselectPlacedObject={() => controllerRef.current?.selectPlacedObject(null)}
                      onDeleteSelectedPlacedObject={() =>
                        controllerRef.current?.deleteSelectedPlacedObject()
                      }
                      onAddActorAtCenter={(presetId) =>
                        controllerRef.current?.addEngineActor(presetId)
                      }
                    />
                  )
                )}
              </div>

              {/* Right Engine Dock: Import Report + Inspector / Atmosphere / Profiler */}
              <div className="flex flex-col items-end gap-2.5 ml-auto pointer-events-none">
                <EngineInspectorPanel
                  collapsed={inspectorCollapsed}
                  onToggleCollapse={() => setInspectorCollapsed((prev) => !prev)}
                  activeTab={inspectorTab}
                  onChangeTab={setInspectorTab}
                  selectedObject={selectedPlacedObject}
                  selectedActor={selectedActor}
                  onUpdateActor={(id, patch) =>
                    controllerRef.current?.updateEngineActor(id, patch)
                  }
                  onFocusActor={(id) => controllerRef.current?.focusCameraOnActor(id)}
                  onDuplicateActor={() =>
                    controllerRef.current?.duplicateSelectedEngineActor()
                  }
                  onDeleteActor={() =>
                    controllerRef.current?.deleteSelectedEngineActor()
                  }
                  onTestTriggerActor={(id) =>
                    controllerRef.current?.testTriggerActor(id)
                  }
                  onQuickAddActor={(presetId) =>
                    controllerRef.current?.addEngineActor(presetId)
                  }
                  gizmoMode={editorSettings.gizmoMode ?? 'scale'}
                  onChangeGizmoMode={(mode) =>
                    setEditorSettings((prev) => ({ ...prev, gizmoMode: mode }))
                  }
                  onUpdatePosition={(pos) =>
                    controllerRef.current?.updateSelectedPlacedObjectPosition(pos)
                  }
                  onUpdateRotationDeg={(deg) =>
                    controllerRef.current?.updateSelectedPlacedObjectRotation(deg)
                  }
                  onUpdateScale={(scale) =>
                    controllerRef.current?.updateSelectedPlacedObjectScale(scale)
                  }
                  onFocusSelected={() => {
                    if (selectedPlacedObject) {
                      controllerRef.current?.focusCameraOnPlacedObject(selectedPlacedObject.id);
                    }
                  }}
                  onDuplicateSelected={() =>
                    controllerRef.current?.duplicateSelectedPlacedObject()
                  }
                  onDeleteSelected={() =>
                    controllerRef.current?.deleteSelectedPlacedObject()
                  }
                  environment={engineEnv}
                  onChangeEnvironment={handleEngineEnvChange}
                  shadingMode={viewportShadingMode}
                  onChangeShadingMode={handleShadingModeChange}
                  gridSnap={gridSnap}
                  onChangeGridSnap={handleGridSnapChange}
                  rotSnapDeg={rotSnapDeg}
                  onChangeRotSnapDeg={handleRotSnapChange}
                  onSelectCameraPreset={(preset) =>
                    controllerRef.current?.setCameraPreset(preset)
                  }
                  editorSimEnabled={editorSimEnabled}
                  onToggleEditorSim={handleToggleEditorSim}
                  stats={stats}
                  vfxQualityPreset={vfxQualityPreset}
                  vfxMetrics={vfxHudState?.metrics}
                  onCycleVfxQuality={cycleVfxQuality}
                  placedCount={outlinerNodes.filter((n) => n.kind === 'prop').length}
                  actorCount={outlinerNodes.filter((n) => Boolean(n.actorId)).length}
                />

                {importReport && (
                  <aside
                    data-testid="import-report"
                    className="w-80 max-w-[calc(100vw-1.5rem)] rounded-lg bg-stone-950/95 border border-stone-800 shadow-2xl text-xs text-stone-200 pointer-events-auto shrink-0"
                  >
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-stone-800">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] uppercase">
                            .{importReport.containerType}
                          </span>
                          <h2 className="font-bold text-stone-50 truncate">{importReport.mapName}</h2>
                        </div>
                        <p className="text-[11px] text-stone-400 truncate">{importReport.fileName}</p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setReportCollapsed((prev) => !prev)}
                          aria-label={reportCollapsed ? 'Expandir resumen de mapa' : 'Contraer resumen de mapa'}
                          className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-100"
                        >
                          {reportCollapsed ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronUp className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setImportReport(null)}
                          aria-label="Cerrar resumen de mapa"
                          className="p-1 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-100"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {!reportCollapsed && (
                      <div className="p-3.5 space-y-3 max-h-[45vh] overflow-y-auto select-text">
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded bg-stone-900/90 border border-stone-800 px-2.5 py-1.5">
                            <div className="text-stone-400">Versión .w3e</div>
                            <div className="font-semibold text-stone-100">
                              v{importReport.w3eVersion} ({importReport.w3eVersion >= 12 ? '8' : '7'}{' '}
                              B/vértice)
                            </div>
                          </div>
                          <div className="rounded bg-stone-900/90 border border-stone-800 px-2.5 py-1.5">
                            <div className="text-stone-400">Tamaño</div>
                            <div className="font-semibold text-stone-100">
                              {importReport.tilesWidth}×{importReport.tilesHeight} ({importReport.tileset})
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </aside>
                )}
              </div>
            </div>
          </div>

          {textureModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Tabla JSON de texturas CC0"
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4 pointer-events-auto"
            >
              <div className="w-full max-w-3xl rounded-xl bg-stone-950 border border-stone-700 shadow-2xl flex flex-col max-h-[88vh]">
                <div className="flex items-center justify-between px-4 py-3 border-b border-stone-800">
                  <div>
                    <h2 className="text-sm font-bold text-stone-50">
                      Tabla editable de texturas CC0 (JSON)
                    </h2>
                    <p className="text-xs text-stone-400">
                      Asocia cada código de 4 letras con un material CC0 procedural.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTextureModalOpen(false)}
                    aria-label="Cerrar editor JSON de texturas"
                    className="p-1.5 rounded-lg hover:bg-stone-800 text-stone-400 hover:text-stone-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 flex-1 flex flex-col gap-3 overflow-hidden">
                  {unknownSet.size > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fuchsia-950/70 border border-fuchsia-600/70 px-3 py-2 text-xs text-fuchsia-100">
                      <span>
                        Códigos desconocidos:{' '}
                        <strong className="font-mono text-yellow-300">
                          {Array.from(unknownSet).join(', ')}
                        </strong>
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(unknownSet).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleQuickAddUnknown(code)}
                            className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-mono font-semibold text-[11px] transition"
                          >
                            + Asignar {code}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <textarea
                    value={textureJsonDraft}
                    onChange={(e) => setTextureJsonDraft(e.target.value)}
                    spellCheck={false}
                    aria-label="Contenido JSON de mapeo de texturas"
                    className="flex-1 min-h-[320px] w-full rounded-lg bg-stone-900 border border-stone-700 p-3 font-mono text-xs text-stone-100 focus:outline-none focus:border-amber-500 select-text"
                  />

                  {textureJsonError && (
                    <div
                      role="alert"
                      className="rounded-lg bg-red-950/90 border border-red-700 px-3 py-2 text-xs text-red-200"
                    >
                      {textureJsonError}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-stone-800">
                  <button
                    type="button"
                    onClick={handleResetTextureJson}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 border border-stone-700 text-stone-200 hover:bg-stone-800 transition"
                  >
                    Restablecer predeterminada
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTextureModalOpen(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 border border-stone-700 text-stone-300 hover:bg-stone-800 transition"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyTextureJson}
                      className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 transition"
                    >
                      Aplicar tabla
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <ModelSlotsModal
            open={modelsModalOpen}
            snapshot={modelsSnapshot}
            onClose={() => setModelsModalOpen(false)}
            onReload={async () => {
              await controllerRef.current?.reloadModels();
            }}
          />

          <RiggingStudioModal
            open={riggingModalOpen}
            onClose={() => setRiggingModalOpen(false)}
            onSaveToCustomModels={(name, obj) => {
              controllerRef.current?.registerCustomModel(name, obj);
            }}
          />

          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="px-3.5 py-2 rounded-lg bg-stone-950/85 border border-stone-800 text-xs text-stone-300">
              {editorSettings.category === 'navigate'
                ? 'Arrastrar / WASD / Flechas: mover cámara • Clic en objeto/actor: seleccionar • Rueda: zoom'
                : editorSettings.category === 'props'
                  ? 'Clic en terreno: colocar • Clic en objeto: seleccionar y editar escala con gizmo • Supr: eliminar'
                  : editorSettings.category === 'actors'
                    ? 'Clic en terreno: instanciar luz, trigger o emisor VFX • Clic en gizmo: editar lógica en Inspector'
                    : 'Clic izq.: aplicar pincel • Clic der. / WASD / Flechas: mover cámara • Rueda: zoom'}
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {engineNotice && (
                <div className="px-3 py-1.5 rounded-lg bg-cyan-950/95 border border-cyan-500/60 text-xs text-cyan-100 shadow-lg pointer-events-auto">
                  {engineNotice}
                </div>
              )}

              {selectedActor && (
                <div
                  data-testid="selected-actor-hud"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-950/92 border border-cyan-500/70 text-xs text-stone-100 pointer-events-auto shadow-lg"
                >
                  <span className="font-semibold text-cyan-300 truncate max-w-44">
                    {selectedActor.name}
                  </span>
                  <span className="font-mono text-[11px] text-stone-300">
                    ({Math.round(selectedActor.worldX)}, {Math.round(selectedActor.worldY)})
                  </span>
                  <button
                    type="button"
                    onClick={() => controllerRef.current?.selectEngineActor(null)}
                    aria-label="Deseleccionar actor desde barra inferior"
                    className="p-0.5 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {selectedPlacedObject && (
                <div
                  data-testid="selected-object-hud"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-950/92 border border-amber-500/70 text-xs text-stone-100 pointer-events-auto shadow-lg"
                >
                  <span className="font-semibold text-amber-300 truncate max-w-44">
                    {selectedPlacedObject.label}
                  </span>
                  <span className="font-mono text-[11px] text-stone-300">
                    Escala {(
                      (selectedPlacedObject.scale[0] +
                        selectedPlacedObject.scale[1] +
                        selectedPlacedObject.scale[2]) /
                      3
                    ).toFixed(2)}
                    ×
                  </span>
                  {editorSettings.category !== 'props' && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditorSettings((prev) => ({
                          ...prev,
                          category: 'props',
                          propInteractionMode: 'select',
                        }))
                      }
                      className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-[11px] transition"
                    >
                      Editar escala
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => controllerRef.current?.selectPlacedObject(null)}
                    aria-label="Deseleccionar objeto desde barra inferior"
                    className="p-0.5 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {editorSettings.category !== 'navigate' && hoverInfo && (
                <div
                  data-testid="hover-vertex-info"
                  className="px-3.5 py-2 rounded-lg bg-stone-950/90 border border-stone-800 text-xs font-mono text-stone-200"
                >
                  Vértice ({hoverInfo.vx}, {hoverInfo.vy}) • Z {hoverInfo.z} • Nivel{' '}
                  {hoverInfo.layerHeight} • {hoverInfo.groundTextureCode}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {assetLibraryOpen && (
        <div className="absolute top-20 left-16 z-30">
          <AssetLibraryPanel
            customModelNames={customModelNames}
            onSelectAssetToPlace={(asset) => {
              setEditorSettings((prev) => ({
                ...prev,
                category: 'props',
                propInteractionMode: 'place',
                selectedPropTemplateId: asset.id,
              }));
              setAssetLibraryOpen(false);
              showEngineNotice(`Asset seleccionado: ${asset.label}`);
            }}
            onAddActorPreset={(presetId) => {
              controllerRef.current?.addEngineActor(presetId as any);
              setAssetLibraryOpen(false);
              showEngineNotice(`Actor ${presetId} añadido al centro`);
            }}
          />
        </div>
      )}

      {plugAndPlayOpen && (
        <div className="absolute top-20 left-16 z-30">
          <PlugAndPlayPanel
            rules={plugAndPlayRules}
            onChangeRules={(nextRules) => {
              setPlugAndPlayRules(nextRules);
              showEngineNotice(`Reglas Plug & Play actualizadas (${nextRules.length})`);
            }}
          />
        </div>
      )}

      <AiDirectorModal
        open={aiDirectorOpen}
        onClose={() => setAiDirectorOpen(false)}
        onApplyOperations={(ops) => handleApplyEngineOperations(ops)}
        onSwitchTemplate={(templateId) => {
          setActiveTemplateId(templateId);
          showEngineNotice(`Plantilla cambiada a ${templateId}`);
        }}
        sceneContextSummary={{
          templateId: activeTemplateId,
          mapName: editorSource.kind === 'game' ? editorSource.mapId : 'custom_scene',
          tilesWidth: editorMapData.widthInVertices - 1,
          tilesHeight: editorMapData.heightInVertices - 1,
          worldMinX: -((editorMapData.widthInVertices - 1) * 128) / 2,
          worldMaxX: ((editorMapData.widthInVertices - 1) * 128) / 2,
          worldMinY: -((editorMapData.heightInVertices - 1) * 128) / 2,
          worldMaxY: ((editorMapData.heightInVertices - 1) * 128) / 2,
          environment: engineEnv,
          propCount: outlinerNodes.filter((n) => n.kind === 'prop').length,
          propsSample: [],
          actors: outlinerNodes
            .filter((n) => Boolean(n.actorId))
            .map((n) => ({
              id: n.actorId ?? n.id,
              kind: n.kind,
              name: n.label,
              x: n.worldX ?? 0,
              y: n.worldY ?? 0,
            })),
          logicRules: plugAndPlayRules.map((r) => ({
            id: r.id,
            name: r.name,
            trigger: r.trigger,
            action: r.action,
            enabled: r.enabled,
          })),
          objectives: [],
        }}
        customModelNames={customModelNames}
      />

      {/* Hive Workshop MDX/BLP Resource & VFX Importer */}
      <HiveWorkshopModal
        open={hiveModalOpen}
        onClose={() => setHiveModalOpen(false)}
        activeOverrides={hiveOverrides}
        onAssignVfxOverride={(override, role) => {
          setHiveOverrides((prev) => ({ ...prev, [role]: override }));
          controllerRef.current?.applyHiveVfxOverride(override, role);
        }}
        onImportModelToEditor={(name, obj) => {
          controllerRef.current?.registerCustomModel(name, obj);
        }}
      />

      {/* Non-blocking cinematic transition veil for map warps & battle entries */}
      {transitionFlash && (
        <div
          key={transitionFlash.id}
          aria-hidden="true"
          className={`fixed inset-0 z-50 pointer-events-none animate-transition-veil ${
            transitionFlash.kind === 'battle' ? 'bg-amber-950/90' : 'bg-slate-950'
          }`}
        />
      )}
    </div>
  );
}
