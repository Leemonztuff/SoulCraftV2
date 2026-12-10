/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dynamic Scene Actors, Lights, Triggers, VFX Emitters, and Player Spawn
 * definitions & pure evaluation helpers (Unreal/Unity/Godot-style Engine Objects).
 */

import * as THREE from 'three';
import { ElementType } from '../game/types';
import { AtmospherePresetId } from './engineEnvironment';

export type EngineActorKind = 'point_light' | 'trigger_zone' | 'vfx_emitter' | 'player_spawn';

export type LightFlickerMode = 'none' | 'torch' | 'pulse';
export type TriggerEventMode = 'on_enter' | 'on_interact';
export type TriggerActionKind =
  | 'spawn_vfx'
  | 'set_atmosphere'
  | 'show_dialogue'
  | 'heal_party'
  | 'teleport';

export type EngineActorPresetId =
  | 'torch_light'
  | 'arcane_light'
  | 'vfx_fire_emitter'
  | 'vfx_electric_emitter'
  | 'vfx_nature_emitter'
  | 'trigger_vfx_trap'
  | 'trigger_atmosphere'
  | 'trigger_dialogue'
  | 'trigger_heal'
  | 'trigger_teleport'
  | 'player_spawn';

export interface EngineActor {
  id: string;
  kind: EngineActorKind;
  name: string;
  worldX: number;
  worldY: number;
  heightOffsetZ: number;
  enabled: boolean;

  // Point Light properties
  color?: string;
  intensity?: number;
  range?: number;
  flicker?: LightFlickerMode;

  // Trigger Zone properties
  radius?: number;
  triggerOn?: TriggerEventMode;
  once?: boolean;
  action?: TriggerActionKind;
  vfxElement?: ElementType;
  atmospherePreset?: Exclude<AtmospherePresetId, 'custom'>;
  dialogueSpeaker?: string;
  dialogueText?: string;
  targetX?: number;
  targetY?: number;

  // VFX Emitter properties
  element?: ElementType;
  ratePerSec?: number;
  scale?: number;

  // Player Spawn properties
  facingDeg?: number;
}

export interface EngineActorPresetMeta {
  id: EngineActorPresetId;
  kind: EngineActorKind;
  label: string;
  description: string;
  accentHex: string;
}

export const ENGINE_ACTOR_PRESETS: EngineActorPresetMeta[] = [
  {
    id: 'torch_light',
    kind: 'point_light',
    label: 'Luz de Antorcha',
    description: 'Luz puntual cálida con parpadeo de fuego en tiempo real',
    accentHex: '#f59e0b',
  },
  {
    id: 'arcane_light',
    kind: 'point_light',
    label: 'Cristal Arcano',
    description: 'Luz mágica cian con pulso suave e iluminación PBR',
    accentHex: '#38bdf8',
  },
  {
    id: 'vfx_fire_emitter',
    kind: 'vfx_emitter',
    label: 'Emisor de Fuego',
    description: 'Partículas 3D continuas de llamas y brasas',
    accentHex: '#fb7185',
  },
  {
    id: 'vfx_electric_emitter',
    kind: 'vfx_emitter',
    label: 'Pilón Eléctrico',
    description: 'Chispas y descargas elementales constantes',
    accentHex: '#facc15',
  },
  {
    id: 'vfx_nature_emitter',
    kind: 'vfx_emitter',
    label: 'Santuario Natural',
    description: 'Esporas y energía verde flotante',
    accentHex: '#34d399',
  },
  {
    id: 'trigger_vfx_trap',
    kind: 'trigger_zone',
    label: 'Trigger: Hechizo VFX',
    description: 'Dispara una explosión elemental al entrar el jugador',
    accentHex: '#f97316',
  },
  {
    id: 'trigger_atmosphere',
    kind: 'trigger_zone',
    label: 'Trigger: Clima / Hora',
    description: 'Cambia la atmósfera e iluminación al cruzar la zona',
    accentHex: '#60a5fa',
  },
  {
    id: 'trigger_dialogue',
    kind: 'trigger_zone',
    label: 'Trigger: Diálogo',
    description: 'Muestra un mensaje narrativo al entrar o interactuar',
    accentHex: '#c084fc',
  },
  {
    id: 'trigger_heal',
    kind: 'trigger_zone',
    label: 'Trigger: Curación',
    description: 'Restaura la salud del equipo con aura luminosa',
    accentHex: '#4ade80',
  },
  {
    id: 'trigger_teleport',
    kind: 'trigger_zone',
    label: 'Trigger: Portal',
    description: 'Teletransporta al jugador hacia unas coordenadas X/Y',
    accentHex: '#22d3ee',
  },
  {
    id: 'player_spawn',
    kind: 'player_spawn',
    label: 'Aparición de Jugador',
    description: 'Define dónde inicia el héroe al probar la escena',
    accentHex: '#eab308',
  },
];

let actorUidSeq = 1;

export function createEngineActorFromPreset(
  presetId: EngineActorPresetId,
  worldX: number,
  worldY: number,
  customId?: string
): EngineActor {
  const id = customId ?? `actor_${Date.now().toString(36)}_${actorUidSeq++}`;
  const x = Math.round(worldX);
  const y = Math.round(worldY);

  switch (presetId) {
    case 'torch_light':
      return {
        id,
        kind: 'point_light',
        name: 'Antorcha Dinámica',
        worldX: x,
        worldY: y,
        heightOffsetZ: 95,
        enabled: true,
        color: '#ff8c38',
        intensity: 3.4,
        range: 640,
        flicker: 'torch',
      };
    case 'arcane_light':
      return {
        id,
        kind: 'point_light',
        name: 'Luz Cristalina',
        worldX: x,
        worldY: y,
        heightOffsetZ: 115,
        enabled: true,
        color: '#38bdf8',
        intensity: 3.2,
        range: 720,
        flicker: 'pulse',
      };
    case 'vfx_fire_emitter':
      return {
        id,
        kind: 'vfx_emitter',
        name: 'Hoguera / Emisor Fuego',
        worldX: x,
        worldY: y,
        heightOffsetZ: 24,
        enabled: true,
        element: 'Fuego',
        radius: 50,
        ratePerSec: 16,
        scale: 1.0,
      };
    case 'vfx_electric_emitter':
      return {
        id,
        kind: 'vfx_emitter',
        name: 'Emisor Eléctrico',
        worldX: x,
        worldY: y,
        heightOffsetZ: 60,
        enabled: true,
        element: 'Eléctrico',
        radius: 65,
        ratePerSec: 14,
        scale: 1.05,
      };
    case 'vfx_nature_emitter':
      return {
        id,
        kind: 'vfx_emitter',
        name: 'Emisor Naturaleza',
        worldX: x,
        worldY: y,
        heightOffsetZ: 28,
        enabled: true,
        element: 'Planta',
        radius: 85,
        ratePerSec: 12,
        scale: 1.0,
      };
    case 'trigger_vfx_trap':
      return {
        id,
        kind: 'trigger_zone',
        name: 'Zona Explosión Elemental',
        worldX: x,
        worldY: y,
        heightOffsetZ: 6,
        enabled: true,
        radius: 170,
        triggerOn: 'on_enter',
        once: false,
        action: 'spawn_vfx',
        vfxElement: 'Fuego',
      };
    case 'trigger_atmosphere':
      return {
        id,
        kind: 'trigger_zone',
        name: 'Zona Cambio Climático',
        worldX: x,
        worldY: y,
        heightOffsetZ: 6,
        enabled: true,
        radius: 220,
        triggerOn: 'on_enter',
        once: false,
        action: 'set_atmosphere',
        atmospherePreset: 'storm',
      };
    case 'trigger_dialogue':
      return {
        id,
        kind: 'trigger_zone',
        name: 'Evento Narrativo',
        worldX: x,
        worldY: y,
        heightOffsetZ: 6,
        enabled: true,
        radius: 160,
        triggerOn: 'on_enter',
        once: true,
        action: 'show_dialogue',
        dialogueSpeaker: 'Narrador de Escena',
        dialogueText: 'Has activado un evento de diálogo creado en el motor Soulcraft.',
      };
    case 'trigger_heal':
      return {
        id,
        kind: 'trigger_zone',
        name: 'Altar de Curación',
        worldX: x,
        worldY: y,
        heightOffsetZ: 6,
        enabled: true,
        radius: 165,
        triggerOn: 'on_enter',
        once: false,
        action: 'heal_party',
      };
    case 'trigger_teleport':
      return {
        id,
        kind: 'trigger_zone',
        name: 'Portal de Teletransporte',
        worldX: x,
        worldY: y,
        heightOffsetZ: 6,
        enabled: true,
        radius: 140,
        triggerOn: 'on_enter',
        once: false,
        action: 'teleport',
        targetX: 0,
        targetY: 0,
      };
    case 'player_spawn':
      return {
        id,
        kind: 'player_spawn',
        name: 'Inicio del Jugador',
        worldX: x,
        worldY: y,
        heightOffsetZ: 4,
        enabled: true,
        facingDeg: 90,
      };
  }
}

export function evaluateLightFlickerMultiplier(
  flicker: LightFlickerMode | undefined,
  timeSec: number,
  seed: number
): number {
  if (!flicker || flicker === 'none') return 1.0;
  if (flicker === 'pulse') {
    return 0.78 + 0.28 * Math.sin(timeSec * 2.6 + seed * 1.7);
  }
  // Organic torch flicker combining layered sine harmonics
  const n1 = Math.sin(timeSec * 9.3 + seed * 3.1);
  const n2 = Math.sin(timeSec * 15.7 + seed * 5.9) * 0.5;
  const n3 = Math.cos(timeSec * 4.2 + seed * 1.3) * 0.35;
  return Math.max(0.58, Math.min(1.26, 0.96 + (n1 + n2 + n3) * 0.14));
}

export function evaluateEnterTriggersForPosition(params: {
  actors: EngineActor[];
  playerX: number;
  playerY: number;
  currentlyInsideIds: Set<string>;
  firedOnceIds: Set<string>;
}): {
  triggered: EngineActor[];
  nextInsideIds: Set<string>;
} {
  const triggered: EngineActor[] = [];
  const nextInsideIds = new Set<string>();

  for (const actor of params.actors) {
    if (!actor.enabled || actor.kind !== 'trigger_zone') continue;
    if ((actor.triggerOn ?? 'on_enter') !== 'on_enter') continue;

    const radius = Math.max(24, actor.radius ?? 160);
    const dist = Math.hypot(params.playerX - actor.worldX, params.playerY - actor.worldY);
    if (dist <= radius) {
      nextInsideIds.add(actor.id);
      const justEntered = !params.currentlyInsideIds.has(actor.id);
      const blockedByOnce = Boolean(actor.once && params.firedOnceIds.has(actor.id));
      if (justEntered && !blockedByOnce) {
        triggered.push(actor);
      }
    }
  }

  return { triggered, nextInsideIds };
}

export function getTriggerColorHex(action: TriggerActionKind | undefined): string {
  switch (action) {
    case 'spawn_vfx':
      return '#f97316';
    case 'set_atmosphere':
      return '#60a5fa';
    case 'show_dialogue':
      return '#c084fc';
    case 'heal_party':
      return '#4ade80';
    case 'teleport':
      return '#22d3ee';
    default:
      return '#fbbf24';
  }
}

export function getElementAccentHex(element: ElementType | undefined): string {
  switch (element) {
    case 'Fuego':
      return '#fb7185';
    case 'Agua':
      return '#38bdf8';
    case 'Planta':
      return '#34d399';
    case 'Eléctrico':
      return '#facc15';
    case 'Volador':
      return '#a5f3fc';
    default:
      return '#e2e8f0';
  }
}

export function createActorEditorGizmo(actor: EngineActor): THREE.Group {
  const group = new THREE.Group();
  group.userData.engineActorId = actor.id;

  if (actor.kind === 'point_light') {
    const color = actor.color ?? '#ff8c38';
    const range = Math.max(80, actor.range ?? 640);

    const bulb = new THREE.Mesh(
      new THREE.OctahedronGeometry(24, 1),
      new THREE.MeshBasicMaterial({ color })
    );
    bulb.userData.engineActorId = actor.id;
    group.add(bulb);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5, 2.5, Math.max(10, actor.heightOffsetZ), 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45 })
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = -actor.heightOffsetZ * 0.5;
    stem.userData.engineActorId = actor.id;
    group.add(stem);

    const rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(range - 6, range, 40),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      })
    );
    rangeRing.position.z = -actor.heightOffsetZ + 4;
    rangeRing.userData.engineActorId = actor.id;
    group.add(rangeRing);
  } else if (actor.kind === 'trigger_zone') {
    const color = getTriggerColorHex(actor.action);
    const radius = Math.max(40, actor.radius ?? 160);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(12, radius - 10), radius, 36),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    ring.userData.engineActorId = actor.id;
    group.add(ring);

    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 68, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      })
    );
    wall.rotation.x = Math.PI / 2;
    wall.position.z = 34;
    wall.userData.engineActorId = actor.id;
    group.add(wall);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(20, 0),
      new THREE.MeshBasicMaterial({ color, wireframe: true })
    );
    beacon.position.z = 74;
    beacon.userData.engineActorId = actor.id;
    group.add(beacon);
  } else if (actor.kind === 'vfx_emitter') {
    const color = getElementAccentHex(actor.element);
    const radius = Math.max(25, actor.radius ?? 60);

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(22, 0),
      new THREE.MeshBasicMaterial({ color, wireframe: true })
    );
    core.userData.engineActorId = actor.id;
    group.add(core);

    const inner = new THREE.Mesh(
      new THREE.OctahedronGeometry(12, 0),
      new THREE.MeshBasicMaterial({ color })
    );
    inner.userData.engineActorId = actor.id;
    group.add(inner);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 5, radius, 28),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    ring.position.z = -actor.heightOffsetZ + 4;
    ring.userData.engineActorId = actor.id;
    group.add(ring);
  } else if (actor.kind === 'player_spawn') {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(42, 46, 10, 20),
      new THREE.MeshBasicMaterial({ color: '#eab308', wireframe: true })
    );
    pad.rotation.x = Math.PI / 2;
    pad.position.z = 6;
    pad.userData.engineActorId = actor.id;
    group.add(pad);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(16, 42, 10),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    arrow.rotation.z = -Math.PI / 2;
    arrow.position.set(28, 0, 32);
    arrow.userData.engineActorId = actor.id;
    group.add(arrow);
  }

  return group;
}
