/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Deterministic Engine Operations Executor & QA Readiness Auditor.
 * Translates structured operations (from Gemini AI Director or Game Harness)
 * into direct mutations of terrain, props, lights, VFX emitters, triggers,
 * atmosphere/post-processing, Plug-and-Play logic rules, and quest objectives.
 */

import { applyEditorBrush, createStrokeContext } from '../editor/brush';
import { EditorBrushSettings, PlacedObjectSummary } from '../editor/types';
import { ElementType, MapPropPlacement } from '../game/types';
import { EngineActor, EngineActorPresetId, createEngineActorFromPreset } from '../render/engineActors';
import {
  AtmospherePresetId,
  ENGINE_ENVIRONMENT_PRESETS,
  EngineEnvironmentSettings,
} from '../render/engineEnvironment';
import { TILE_SIZE, TerrainMapData } from '../terrain/types';
import { GameTemplateId } from '../templates/types';
import { resolvePropAssetId } from './assetLibrary';
import {
  GameObjective,
  LogicActionKind,
  LogicTriggerKind,
  PlugAndPlayLogicRule,
  nextLogicRuleId,
} from './logicPlugAndPlay';

export type EngineOperationKind =
  | 'terrain_paint'
  | 'spawn_prop'
  | 'spawn_prop_ring'
  | 'edit_prop'
  | 'delete_prop'
  | 'spawn_actor'
  | 'edit_actor'
  | 'delete_actor'
  | 'set_atmosphere'
  | 'add_logic_rule'
  | 'remove_logic_rule'
  | 'set_objective'
  | 'switch_template';

export interface EngineOperation {
  kind: EngineOperationKind;
  description: string;

  // Terrain brush options
  terrainCategory?: 'texture' | 'cliff' | 'height' | 'flags';
  worldX?: number;
  worldY?: number;
  brushSize?: number; // 1..8
  brushShape?: 'circle' | 'square';
  strength?: number; // 1..10
  textureIndex?: number; // 0..5
  cliffMode?:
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
  heightMode?: 'raise' | 'lower' | 'plateau' | 'smooth' | 'noise';
  flagMode?: 'blight_add' | 'blight_remove' | 'boundary_add' | 'boundary_remove';
  endWorldX?: number; // optional line/path stroke end X
  endWorldY?: number; // optional line/path stroke end Y

  // Prop placement & editing
  assetId?: string; // e.g. 'slot:arbol_01', 'slot:casa_01', 'proc:hero_altar'
  scale?: number;
  rotationDeg?: number;
  player?: number;
  count?: number; // for spawn_prop_ring
  radius?: number; // for spawn_prop_ring or trigger radius
  matchLabel?: string; // for edit_prop / delete_prop / edit_actor / delete_actor

  // Engine actor options
  actorPreset?: EngineActorPresetId;
  actorName?: string;
  colorHex?: string;
  intensity?: number;
  range?: number;
  vfxElement?: ElementType;
  ratePerSec?: number;
  dialogueSpeaker?: string;
  dialogueText?: string;
  targetX?: number;
  targetY?: number;

  // Atmosphere / render tuning
  atmospherePreset?: Exclude<AtmospherePresetId, 'custom'>;
  fogDensity?: number;
  bloomEnabled?: boolean;
  bloomStrength?: number;
  shadowsEnabled?: boolean;
  sunElevationDeg?: number;
  sunAzimuthDeg?: number;
  waterWaveScale?: number;

  // Plug-and-Play logic rule
  ruleId?: string;
  ruleName?: string;
  trigger?: LogicTriggerKind;
  logicAction?: LogicActionKind;
  once?: boolean;
  cooldownSec?: number;
  intervalSec?: number;
  threshold?: number;
  message?: string;
  amount?: number;

  // Game objective
  objectiveId?: string;
  objectiveTitle?: string;
  objectiveDescription?: string;
  targetKills?: number;
  targetScore?: number;

  // Template switch
  templateId?: GameTemplateId;
}

export type HarnessPhaseId =
  | 'architecture'
  | 'terrain'
  | 'assets_lighting'
  | 'logic_objectives'
  | 'qa_polish';

export interface HarnessPhaseResult {
  phase: HarnessPhaseId;
  title: string;
  designDocMarkdown: string;
  recommendedTemplate: GameTemplateId;
  qaHighlights: string[];
  operations: EngineOperation[];
}

export interface SceneContextSummary {
  templateId: GameTemplateId;
  mapName: string;
  tilesWidth: number;
  tilesHeight: number;
  worldMinX: number;
  worldMaxX: number;
  worldMinY: number;
  worldMaxY: number;
  environment: EngineEnvironmentSettings;
  propCount: number;
  propsSample: Array<{ label: string; slotName: string | null; x: number; y: number }>;
  actors: Array<{ id: string; kind: string; name: string; x: number; y: number }>;
  logicRules: Array<{ id: string; name: string; trigger: string; action: string; enabled: boolean }>;
  objectives: GameObjective[];
}

export interface SceneExecutionTarget {
  terrain: TerrainMapData;
  environment: EngineEnvironmentSettings;
  logicRules: PlugAndPlayLogicRule[];
  objectives: GameObjective[];
  templateId: GameTemplateId;
  // Scene controller hooks (can be backed by real TerrainSceneController or pure test harness)
  addProp: (placement: MapPropPlacement) => void;
  editPropsMatching: (match: string, patch: { scale?: number; rotationDeg?: number; deltaX?: number; deltaY?: number }) => number;
  deletePropsMatching: (match: string) => number;
  addActor: (actor: EngineActor) => void;
  editActorsMatching: (match: string, patch: Partial<EngineActor>) => number;
  deleteActorsMatching: (match: string) => number;
  getActorCount: () => number;
  getPropCount: () => number;
  getHasPlayerSpawn: () => boolean;
  onTerrainMutated?: () => void;
  onEnvironmentMutated?: (nextEnv: EngineEnvironmentSettings) => void;
  onLogicRulesMutated?: (nextRules: PlugAndPlayLogicRule[]) => void;
  onObjectivesMutated?: (nextObjectives: GameObjective[]) => void;
  onTemplateSwitchRequested?: (templateId: GameTemplateId) => void;
}

export interface ExecutionSummary {
  appliedCount: number;
  terrainMutated: boolean;
  environmentMutated: boolean;
  logicMutated: boolean;
  objectivesMutated: boolean;
  switchedTemplate: GameTemplateId | null;
  logs: string[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function worldToVertexClamped(map: TerrainMapData, worldX: number, worldY: number): { vx: number; vy: number } {
  const vx = clamp(Math.round((worldX - map.offsetX) / TILE_SIZE), 0, map.widthInVertices - 1);
  const vy = clamp(Math.round((worldY - map.offsetY) / TILE_SIZE), 0, map.heightInVertices - 1);
  return { vx, vy };
}

function applyTerrainOperationToMap(map: TerrainMapData, op: EngineOperation): number {
  const startX = Number.isFinite(op.worldX) ? (op.worldX as number) : 0;
  const startY = Number.isFinite(op.worldY) ? (op.worldY as number) : 0;
  const endX = Number.isFinite(op.endWorldX) ? (op.endWorldX as number) : startX;
  const endY = Number.isFinite(op.endWorldY) ? (op.endWorldY as number) : startY;

  const category = op.terrainCategory ?? 'texture';
  const settings: EditorBrushSettings = {
    category,
    size: clamp(Math.round(op.brushSize ?? 3), 1, 8),
    shape: op.brushShape === 'square' ? 'square' : 'circle',
    strength: clamp(Math.round(op.strength ?? 5), 1, 10),
    textureIndex: clamp(Math.round(op.textureIndex ?? 0), 0, Math.max(0, map.groundTextures.length - 1)),
    cliffTextureIndex: 0,
    cliffMode: op.cliffMode ?? 'increase_1',
    heightMode: op.heightMode ?? 'raise',
    flagMode: op.flagMode ?? 'blight_add',
  };

  const dist = Math.hypot(endX - startX, endY - startY);
  const steps = dist > TILE_SIZE * 0.5 ? Math.min(28, Math.max(2, Math.ceil(dist / (TILE_SIZE * 0.8)))) : 1;

  const startV = worldToVertexClamped(map, startX, startY);
  const strokeCtx = createStrokeContext(map, startV.vx, startV.vy);
  const modifiedSet = new Set<number>();

  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const sx = startX + (endX - startX) * t;
    const sy = startY + (endY - startY) * t;
    const { vx, vy } = worldToVertexClamped(map, sx, sy);
    const touched = applyEditorBrush(map, vx, vy, settings, strokeCtx);
    for (const idx of touched) {
      modifiedSet.add(idx);
    }
  }
  return modifiedSet.size;
}

export function executeEngineOperations(
  operations: EngineOperation[],
  target: SceneExecutionTarget
): ExecutionSummary {
  let appliedCount = 0;
  let terrainMutated = false;
  let environmentMutated = false;
  let logicMutated = false;
  let objectivesMutated = false;
  let switchedTemplate: GameTemplateId | null = null;
  const logs: string[] = [];

  let nextEnv = { ...target.environment };
  let nextRules = [...target.logicRules];
  let nextObjectives = [...target.objectives];

  const halfWorldW = ((target.terrain.widthInVertices - 1) * TILE_SIZE) * 0.5;
  const halfWorldH = ((target.terrain.heightInVertices - 1) * TILE_SIZE) * 0.5;
  const clampWorldX = (x: number | undefined) => clamp(Number.isFinite(x) ? (x as number) : 0, -halfWorldW + 64, halfWorldW - 64);
  const clampWorldY = (y: number | undefined) => clamp(Number.isFinite(y) ? (y as number) : 0, -halfWorldH + 64, halfWorldH - 64);

  for (const op of operations.slice(0, 60)) {
    switch (op.kind) {
      case 'terrain_paint': {
        const count = applyTerrainOperationToMap(target.terrain, op);
        if (count > 0) {
          terrainMutated = true;
        }
        appliedCount++;
        logs.push(op.description || `Terreno editado (${count} vértices)`);
        break;
      }

      case 'spawn_prop': {
        const resolved = resolvePropAssetId(op.assetId ?? 'slot:roca_01');
        const wx = clampWorldX(op.worldX);
        const wy = clampWorldY(op.worldY);
        const scale = clamp(Number.isFinite(op.scale) ? (op.scale as number) : 1, 0.25, 3.5);
        const rotationDeg = Number.isFinite(op.rotationDeg) ? (op.rotationDeg as number) : 0;
        target.addProp({
          slotName: resolved.slotName ?? null,
          proceduralId: resolved.proceduralId,
          customName: resolved.customName,
          worldX: wx,
          worldY: wy,
          rotationDeg,
          scale,
          scaleXYZ: [scale, scale, scale],
          player: clamp(Math.round(op.player ?? 0), 0, 7),
        });
        appliedCount++;
        logs.push(op.description || `Prop ${resolved.label} colocado en (${Math.round(wx)}, ${Math.round(wy)})`);
        break;
      }

      case 'spawn_prop_ring': {
        const resolved = resolvePropAssetId(op.assetId ?? 'slot:arbol_01');
        const cx = clampWorldX(op.worldX);
        const cy = clampWorldY(op.worldY);
        const count = clamp(Math.round(op.count ?? 6), 2, 16);
        const radius = clamp(Number.isFinite(op.radius) ? (op.radius as number) : 380, 96, 1600);
        const baseScale = clamp(Number.isFinite(op.scale) ? (op.scale as number) : 1, 0.25, 3.0);
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const px = clampWorldX(cx + Math.cos(angle) * radius);
          const py = clampWorldY(cy + Math.sin(angle) * radius);
          target.addProp({
            slotName: resolved.slotName ?? null,
            proceduralId: resolved.proceduralId,
            customName: resolved.customName,
            worldX: px,
            worldY: py,
            rotationDeg: Math.round(((angle * 180) / Math.PI + 90) % 360),
            scale: baseScale,
            scaleXYZ: [baseScale, baseScale, baseScale],
            player: clamp(Math.round(op.player ?? 0), 0, 7),
          });
        }
        appliedCount++;
        logs.push(op.description || `Anillo de ${count}× ${resolved.label} creado (R${Math.round(radius)})`);
        break;
      }

      case 'edit_prop': {
        const match = (op.matchLabel ?? op.assetId ?? '').trim();
        const edited = match
          ? target.editPropsMatching(match, {
              scale: op.scale,
              rotationDeg: op.rotationDeg,
            })
          : 0;
        appliedCount++;
        logs.push(op.description || `Props actualizados (${edited})`);
        break;
      }

      case 'delete_prop': {
        const match = (op.matchLabel ?? op.assetId ?? '').trim();
        const removed = match ? target.deletePropsMatching(match) : 0;
        appliedCount++;
        logs.push(op.description || `Props eliminados (${removed})`);
        break;
      }

      case 'spawn_actor': {
        const presetId = (op.actorPreset ?? 'torch_light') as EngineActorPresetId;
        const wx = clampWorldX(op.worldX);
        const wy = clampWorldY(op.worldY);
        const actor = createEngineActorFromPreset(presetId, wx, wy);
        if (op.actorName?.trim()) actor.name = op.actorName.trim();
        if (op.colorHex) actor.color = op.colorHex;
        if (Number.isFinite(op.intensity)) actor.intensity = clamp(op.intensity as number, 0.2, 10);
        if (Number.isFinite(op.range)) actor.range = clamp(op.range as number, 80, 1800);
        if (Number.isFinite(op.radius)) actor.radius = clamp(op.radius as number, 40, 800);
        if (op.vfxElement) {
          actor.vfxElement = op.vfxElement;
          actor.element = op.vfxElement;
        }
        if (Number.isFinite(op.ratePerSec)) actor.ratePerSec = clamp(op.ratePerSec as number, 2, 40);
        if (op.atmospherePreset) actor.atmospherePreset = op.atmospherePreset;
        if (op.dialogueSpeaker) actor.dialogueSpeaker = op.dialogueSpeaker;
        if (op.dialogueText) actor.dialogueText = op.dialogueText;
        if (Number.isFinite(op.targetX)) actor.targetX = clampWorldX(op.targetX);
        if (Number.isFinite(op.targetY)) actor.targetY = clampWorldY(op.targetY);
        target.addActor(actor);
        appliedCount++;
        logs.push(op.description || `Actor ${actor.name} añadido en (${Math.round(wx)}, ${Math.round(wy)})`);
        break;
      }

      case 'edit_actor': {
        const match = (op.matchLabel ?? op.actorName ?? '').trim();
        const patch: Partial<EngineActor> = {};
        if (op.colorHex) patch.color = op.colorHex;
        if (Number.isFinite(op.intensity)) patch.intensity = clamp(op.intensity as number, 0.2, 10);
        if (Number.isFinite(op.range)) patch.range = clamp(op.range as number, 80, 1800);
        if (Number.isFinite(op.radius)) patch.radius = clamp(op.radius as number, 40, 800);
        if (op.vfxElement) {
          patch.vfxElement = op.vfxElement;
          patch.element = op.vfxElement;
        }
        if (Number.isFinite(op.worldX)) patch.worldX = clampWorldX(op.worldX);
        if (Number.isFinite(op.worldY)) patch.worldY = clampWorldY(op.worldY);
        const count = match ? target.editActorsMatching(match, patch) : 0;
        appliedCount++;
        logs.push(op.description || `Actores modificados (${count})`);
        break;
      }

      case 'delete_actor': {
        const match = (op.matchLabel ?? op.actorName ?? '').trim();
        const removed = match ? target.deleteActorsMatching(match) : 0;
        appliedCount++;
        logs.push(op.description || `Actores eliminados (${removed})`);
        break;
      }

      case 'set_atmosphere': {
        if (op.atmospherePreset && ENGINE_ENVIRONMENT_PRESETS[op.atmospherePreset]) {
          nextEnv = { ...ENGINE_ENVIRONMENT_PRESETS[op.atmospherePreset] };
        }
        if (Number.isFinite(op.fogDensity)) {
          nextEnv.fogDensity = clamp(op.fogDensity as number, 0, 1);
          nextEnv.preset = 'custom';
        }
        if (typeof op.bloomEnabled === 'boolean') {
          nextEnv.bloomEnabled = op.bloomEnabled;
        }
        if (Number.isFinite(op.bloomStrength)) {
          nextEnv.bloomStrength = clamp(op.bloomStrength as number, 0, 1.5);
        }
        if (typeof op.shadowsEnabled === 'boolean') {
          nextEnv.shadowsEnabled = op.shadowsEnabled;
        }
        if (Number.isFinite(op.sunElevationDeg)) {
          nextEnv.sunElevationDeg = clamp(op.sunElevationDeg as number, 6, 85);
        }
        if (Number.isFinite(op.sunAzimuthDeg)) {
          nextEnv.sunAzimuthDeg = ((op.sunAzimuthDeg as number) % 360 + 360) % 360;
        }
        if (Number.isFinite(op.waterWaveScale)) {
          nextEnv.waterWaveScale = clamp(op.waterWaveScale as number, 0.2, 2.5);
        }
        environmentMutated = true;
        appliedCount++;
        logs.push(op.description || `Atmósfera configurada (${nextEnv.preset})`);
        break;
      }

      case 'add_logic_rule': {
        const rule: PlugAndPlayLogicRule = {
          id: op.ruleId?.trim() || nextLogicRuleId('ai'),
          name: op.ruleName?.trim() || 'Regla IA',
          enabled: true,
          trigger: op.trigger ?? 'on_enter_zone',
          once: op.once ?? false,
          cooldownSec: clamp(op.cooldownSec ?? 3, 0.5, 60),
          zoneX: Number.isFinite(op.worldX) ? clampWorldX(op.worldX) : 0,
          zoneY: Number.isFinite(op.worldY) ? clampWorldY(op.worldY) : 0,
          zoneRadius: clamp(op.radius ?? 170, 50, 600),
          intervalSec: clamp(op.intervalSec ?? 5, 1, 60),
          threshold: op.threshold ?? 3,
          action: op.logicAction ?? 'spawn_vfx',
          vfxElement: op.vfxElement ?? 'Fuego',
          targetX: Number.isFinite(op.targetX) ? clampWorldX(op.targetX) : 0,
          targetY: Number.isFinite(op.targetY) ? clampWorldY(op.targetY) : 0,
          atmospherePreset: op.atmospherePreset,
          message: op.message ?? op.description ?? 'Evento dinámico activado.',
          amount: op.amount ?? 35,
          objectiveId: op.objectiveId,
        };
        nextRules.push(rule);
        logicMutated = true;
        appliedCount++;
        logs.push(op.description || `Regla Plug & Play "${rule.name}" añadida`);
        break;
      }

      case 'remove_logic_rule': {
        const match = (op.ruleId ?? op.matchLabel ?? op.ruleName ?? '').toLowerCase();
        const before = nextRules.length;
        nextRules = nextRules.filter(
          (r) => r.id.toLowerCase() !== match && !r.name.toLowerCase().includes(match)
        );
        if (nextRules.length !== before) {
          logicMutated = true;
        }
        appliedCount++;
        logs.push(op.description || `Regla eliminada (${before - nextRules.length})`);
        break;
      }

      case 'set_objective': {
        const id = op.objectiveId?.trim() || `obj_${Date.now().toString(36)}_${nextObjectives.length + 1}`;
        const existingIdx = nextObjectives.findIndex((o) => o.id === id);
        const obj: GameObjective = {
          id,
          title: op.objectiveTitle?.trim() || 'Objetivo de Misión',
          description: op.objectiveDescription?.trim() || op.description || 'Completa la meta en la escena.',
          completed: false,
          targetKills: op.targetKills,
          targetScore: op.targetScore,
        };
        if (existingIdx >= 0) {
          nextObjectives[existingIdx] = obj;
        } else {
          nextObjectives.push(obj);
        }
        objectivesMutated = true;
        appliedCount++;
        logs.push(op.description || `Objetivo "${obj.title}" registrado`);
        break;
      }

      case 'switch_template': {
        if (op.templateId) {
          switchedTemplate = op.templateId;
          target.onTemplateSwitchRequested?.(op.templateId);
          appliedCount++;
          logs.push(op.description || `Plantilla cambiada a ${op.templateId}`);
        }
        break;
      }
    }
  }

  if (terrainMutated) target.onTerrainMutated?.();
  if (environmentMutated) target.onEnvironmentMutated?.(nextEnv);
  if (logicMutated) target.onLogicRulesMutated?.(nextRules);
  if (objectivesMutated) target.onObjectivesMutated?.(nextObjectives);

  return {
    appliedCount,
    terrainMutated,
    environmentMutated,
    logicMutated,
    objectivesMutated,
    switchedTemplate,
    logs,
  };
}

export interface QaAuditItem {
  id: string;
  label: string;
  status: 'pass' | 'warn';
  detail: string;
}

export interface QaAuditReport {
  scorePercent: number;
  readyToPlay: boolean;
  items: QaAuditItem[];
}

export function auditSceneReadiness(params: {
  templateId: GameTemplateId;
  propCount: number;
  actors: EngineActor[];
  logicRules: PlugAndPlayLogicRule[];
  objectives: GameObjective[];
  environment: EngineEnvironmentSettings;
}): QaAuditReport {
  const hasSpawn = params.actors.some((a) => a.kind === 'player_spawn' && a.enabled);
  const lightsCount = params.actors.filter((a) => a.kind === 'point_light' && a.enabled).length;
  const vfxOrTriggers = params.actors.filter(
    (a) => (a.kind === 'vfx_emitter' || a.kind === 'trigger_zone') && a.enabled
  ).length;
  const activeRules = params.logicRules.filter((r) => r.enabled).length;

  const items: QaAuditItem[] = [
    {
      id: 'spawn',
      label: 'Punto de Aparición (Player Spawn)',
      status: hasSpawn ? 'pass' : 'warn',
      detail: hasSpawn
        ? 'Spawn del jugador configurado en la escena.'
        : 'Falta un actor Player Spawn explícito (se usará posición por defecto).',
    },
    {
      id: 'props',
      label: 'Arquitectura & Props 3D',
      status: params.propCount >= 4 ? 'pass' : 'warn',
      detail: `${params.propCount} modelos 3D colocados sobre el terreno.`,
    },
    {
      id: 'lighting',
      label: 'Iluminación & Atmósfera',
      status: lightsCount >= 1 || params.environment.shadowsEnabled ? 'pass' : 'warn',
      detail: `${lightsCount} luces puntuales · Atmósfera ${params.environment.preset} · Sombras ${
        params.environment.shadowsEnabled ? 'ON' : 'OFF'
      }.`,
    },
    {
      id: 'logic',
      label: 'Lógica Plug & Play y VFX',
      status: activeRules + vfxOrTriggers >= 1 ? 'pass' : 'warn',
      detail: `${activeRules} reglas Plug & Play activas y ${vfxOrTriggers} emisores/triggers.`,
    },
    {
      id: 'objectives',
      label: 'Objetivos Jugables',
      status: params.objectives.length >= 1 ? 'pass' : 'warn',
      detail:
        params.objectives.length >= 1
          ? `${params.objectives.length} objetivos activos para la plantilla ${params.templateId}.`
          : 'Sin objetivos personalizados aún (usa la fase 4 del Harness o añade una meta).',
    },
  ];

  const passed = items.filter((i) => i.status === 'pass').length;
  const scorePercent = Math.round((passed / items.length) * 100);
  return {
    scorePercent,
    readyToPlay: scorePercent >= 60,
    items,
  };
}

export function buildPropsSummaryForAi(props: PlacedObjectSummary[]): Array<{
  label: string;
  slotName: string | null;
  x: number;
  y: number;
}> {
  return props.slice(0, 28).map((p) => ({
    label: p.label,
    slotName: p.slotName,
    x: Math.round(p.worldX),
    y: Math.round(p.worldY),
  }));
}
