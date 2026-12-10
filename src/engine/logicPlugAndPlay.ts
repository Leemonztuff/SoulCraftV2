/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Plug-and-Play Visual Logic System (Trigger -> Condition -> Action)
 * Runs deterministically across Editor Simulation Preview and all 3 Play Templates.
 */

import { ElementType } from '../game/types';
import { AtmospherePresetId } from '../render/engineEnvironment';

export type LogicTriggerKind =
  | 'on_start'
  | 'on_enter_zone'
  | 'on_interval'
  | 'on_kills_reached'
  | 'on_low_hp'
  | 'on_score_reached';

export type LogicActionKind =
  | 'spawn_vfx'
  | 'set_atmosphere'
  | 'show_banner'
  | 'heal_player'
  | 'grant_score'
  | 'teleport_player'
  | 'complete_objective';

export interface PlugAndPlayLogicRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: LogicTriggerKind;
  once: boolean;
  cooldownSec: number;
  // Trigger params
  zoneX?: number;
  zoneY?: number;
  zoneRadius?: number;
  intervalSec?: number;
  threshold?: number; // kill count, score target, or HP % (e.g. 40)
  // Action
  action: LogicActionKind;
  vfxElement?: ElementType;
  targetX?: number;
  targetY?: number;
  atmospherePreset?: Exclude<AtmospherePresetId, 'custom'>;
  message?: string;
  amount?: number;
  objectiveId?: string;
}

export interface GameObjective {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  targetKills?: number;
  targetScore?: number;
}

export interface LogicRuntimeState {
  started: boolean;
  firedOnceIds: Set<string>;
  lastFiredAtByRule: Record<string, number>;
  insideZoneRuleIds: Set<string>;
}

export interface LogicEvalContext {
  timeSec: number;
  playerX: number;
  playerY: number;
  hpRatio: number; // 0..1
  kills: number;
  score: number;
}

export interface LogicActionDispatch {
  ruleId: string;
  ruleName: string;
  action: LogicActionKind;
  worldX: number;
  worldY: number;
  vfxElement?: ElementType;
  atmospherePreset?: Exclude<AtmospherePresetId, 'custom'>;
  message?: string;
  amount?: number;
  targetX?: number;
  targetY?: number;
  objectiveId?: string;
}

export interface PrefabLogicKit {
  id: string;
  name: string;
  description: string;
  accentHex: string;
  buildRule: (x?: number, y?: number) => PlugAndPlayLogicRule;
}

let logicSeq = 1;

export function nextLogicRuleId(prefix = 'rule'): string {
  return `${prefix}_${Date.now().toString(36)}_${logicSeq++}`;
}

export function createLogicRuntimeState(): LogicRuntimeState {
  return {
    started: false,
    firedOnceIds: new Set<string>(),
    lastFiredAtByRule: {},
    insideZoneRuleIds: new Set<string>(),
  };
}

export const PREFAB_LOGIC_KITS: PrefabLogicKit[] = [
  {
    id: 'portal_aura',
    name: 'Portal con Aura',
    description: 'Al entrar en el círculo oeste, teletransporta al centro con destello eléctrico.',
    accentHex: '#22d3ee',
    buildRule: (x = -380, y = 0) => ({
      id: nextLogicRuleId('kit'),
      name: 'Portal Arcano',
      enabled: true,
      trigger: 'on_enter_zone',
      once: false,
      cooldownSec: 2.5,
      zoneX: x,
      zoneY: y,
      zoneRadius: 170,
      action: 'teleport_player',
      targetX: 0,
      targetY: 0,
      vfxElement: 'Eléctrico',
      message: 'Portal arcano activado: viajaste al punto seguro.',
    }),
  },
  {
    id: 'storm_zone',
    name: 'Tormenta por Zona',
    description: 'Cambia el clima a Tormenta al cruzar la zona norte y suelta rayos.',
    accentHex: '#60a5fa',
    buildRule: (x = 0, y = 360) => ({
      id: nextLogicRuleId('kit'),
      name: 'Zona de Tormenta',
      enabled: true,
      trigger: 'on_enter_zone',
      once: true,
      cooldownSec: 4,
      zoneX: x,
      zoneY: y,
      zoneRadius: 240,
      action: 'set_atmosphere',
      atmospherePreset: 'storm',
      vfxElement: 'Eléctrico',
      message: 'Una tormenta elemental cubre la arena.',
    }),
  },
  {
    id: 'healing_altar',
    name: 'Altar Curativo',
    description: 'Restaura salud cuando el jugador entra al santuario o tiene HP bajo (<45%).',
    accentHex: '#4ade80',
    buildRule: (x = 0, y = -220) => ({
      id: nextLogicRuleId('kit'),
      name: 'Bendición del Altar',
      enabled: true,
      trigger: 'on_enter_zone',
      once: false,
      cooldownSec: 6,
      zoneX: x,
      zoneY: y,
      zoneRadius: 185,
      action: 'heal_player',
      amount: 35,
      vfxElement: 'Planta',
      message: 'El santuario ha restaurado tu energía vital.',
    }),
  },
  {
    id: 'periodic_meteor',
    name: 'Lluvia de Meteoros VFX',
    description: 'Cada 5 segundos detona una explosión de fuego cinemática en la zona.',
    accentHex: '#f97316',
    buildRule: (x = 120, y = 120) => ({
      id: nextLogicRuleId('kit'),
      name: 'Pulso de Meteoro',
      enabled: true,
      trigger: 'on_interval',
      once: false,
      cooldownSec: 5,
      intervalSec: 5,
      zoneX: x,
      zoneY: y,
      action: 'spawn_vfx',
      vfxElement: 'Fuego',
      message: 'Impacto ígneo sobre el campo de batalla.',
    }),
  },
  {
    id: 'clutch_shield',
    name: 'Rescate en Apuros (<35% HP)',
    description: 'Si la salud cae por debajo del 35%, libera un aura curativa de emergencia.',
    accentHex: '#f43f5e',
    buildRule: () => ({
      id: nextLogicRuleId('kit'),
      name: 'Segunda Oportunidad',
      enabled: true,
      trigger: 'on_low_hp',
      once: true,
      cooldownSec: 10,
      threshold: 35,
      action: 'heal_player',
      amount: 50,
      vfxElement: 'Fuego',
      message: '¡Segunda Oportunidad activada! Energía vital restaurada.',
    }),
  },
  {
    id: 'slayer_reward',
    name: 'Bono de Cazador (3 Bajas)',
    description: 'Al eliminar 3 enemigos otorga +250 puntos y anuncia la gesta.',
    accentHex: '#eab308',
    buildRule: () => ({
      id: nextLogicRuleId('kit'),
      name: 'Racha de Cazador',
      enabled: true,
      trigger: 'on_kills_reached',
      once: true,
      cooldownSec: 1,
      threshold: 3,
      action: 'grant_score',
      amount: 250,
      vfxElement: 'Eléctrico',
      message: '¡Racha de 3 bajas! +250 puntos de bonificación.',
    }),
  },
];

export function evaluatePlugAndPlayRules(
  rules: PlugAndPlayLogicRule[],
  runtime: LogicRuntimeState,
  ctx: LogicEvalContext
): LogicActionDispatch[] {
  const dispatches: LogicActionDispatch[] = [];
  const firstTick = !runtime.started;
  runtime.started = true;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.once && runtime.firedOnceIds.has(rule.id)) continue;

    const cooldown = Math.max(0.25, rule.cooldownSec || 1);
    const lastAt = runtime.lastFiredAtByRule[rule.id];
    const cooldownOk = lastAt === undefined || ctx.timeSec - lastAt >= cooldown;

    let shouldFire = false;

    if (rule.trigger === 'on_start') {
      shouldFire = firstTick;
    } else if (rule.trigger === 'on_interval') {
      const interval = Math.max(1, rule.intervalSec ?? cooldown);
      shouldFire = lastAt === undefined ? ctx.timeSec >= interval : ctx.timeSec - lastAt >= interval;
    } else if (rule.trigger === 'on_enter_zone') {
      const zx = rule.zoneX ?? 0;
      const zy = rule.zoneY ?? 0;
      const radius = Math.max(40, rule.zoneRadius ?? 170);
      const inside = Math.hypot(ctx.playerX - zx, ctx.playerY - zy) <= radius;
      const wasInside = runtime.insideZoneRuleIds.has(rule.id);
      if (inside) {
        runtime.insideZoneRuleIds.add(rule.id);
        if (!wasInside && cooldownOk) {
          shouldFire = true;
        }
      } else {
        runtime.insideZoneRuleIds.delete(rule.id);
      }
    } else if (rule.trigger === 'on_kills_reached') {
      const target = Math.max(1, rule.threshold ?? 3);
      if (ctx.kills >= target && cooldownOk) {
        shouldFire = true;
      }
    } else if (rule.trigger === 'on_low_hp') {
      const ratioThreshold = Math.max(0.05, Math.min(0.95, (rule.threshold ?? 35) / 100));
      if (ctx.hpRatio > 0 && ctx.hpRatio <= ratioThreshold && cooldownOk) {
        shouldFire = true;
      }
    } else if (rule.trigger === 'on_score_reached') {
      const target = Math.max(10, rule.threshold ?? 200);
      if (ctx.score >= target && cooldownOk) {
        shouldFire = true;
      }
    }

    if (!shouldFire) continue;

    runtime.lastFiredAtByRule[rule.id] = ctx.timeSec;
    if (rule.once) {
      runtime.firedOnceIds.add(rule.id);
    }

    dispatches.push({
      ruleId: rule.id,
      ruleName: rule.name,
      action: rule.action,
      worldX: rule.zoneX ?? ctx.playerX,
      worldY: rule.zoneY ?? ctx.playerY,
      vfxElement: rule.vfxElement,
      atmospherePreset: rule.atmospherePreset,
      message: rule.message,
      amount: rule.amount,
      targetX: rule.targetX,
      targetY: rule.targetY,
      objectiveId: rule.objectiveId,
    });
  }

  return dispatches;
}

export function syncObjectivesWithProgress(
  objectives: GameObjective[],
  progress: { kills: number; score: number; completedIds?: string[] }
): { next: GameObjective[]; newlyCompleted: GameObjective[] } {
  const newlyCompleted: GameObjective[] = [];
  const next = objectives.map((obj) => {
    if (obj.completed) return obj;
    const hitByKills = obj.targetKills !== undefined && progress.kills >= obj.targetKills;
    const hitByScore = obj.targetScore !== undefined && progress.score >= obj.targetScore;
    const hitById = progress.completedIds?.includes(obj.id) ?? false;
    if (hitByKills || hitByScore || hitById) {
      const done = { ...obj, completed: true };
      newlyCompleted.push(done);
      return done;
    }
    return obj;
  });
  return { next, newlyCompleted };
}
