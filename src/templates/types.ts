/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ElementType, MapPropPlacement } from '../game/types';
import { EngineActor } from '../render/engineActors';
import { AtmospherePresetId } from '../render/engineEnvironment';
import { TerrainMapData } from '../terrain/types';

export type GameTemplateId = 'pokemon_rpg' | 'zelda_arpg' | 'fps_arena';

export interface GameTemplateMeta {
  id: GameTemplateId;
  title: string;
  genreLabel: string;
  description: string;
  controlsSummary: string;
  recommendedAtmosphere: Exclude<AtmospherePresetId, 'custom'>;
  accentHex: string;
}

export const GAME_TEMPLATES: GameTemplateMeta[] = [
  {
    id: 'pokemon_rpg',
    title: 'Soulcraft: Brisa',
    genreLabel: 'RPG de Criaturas · Táctico 3D',
    description:
      'Explora aldeas y rutas, incuba criaturas con alquimia y combate por turnos en arena táctica con VFX elementales.',
    controlsSummary: 'WASD Mover · E Interactuar · M Menú · Clic Arena',
    recommendedAtmosphere: 'daylight',
    accentHex: '#f59e0b',
  },
  {
    id: 'zelda_arpg',
    title: 'Bastión de Brasa',
    genreLabel: 'Acción RPG (Zelda) · Tiempo Real',
    description:
      'Empuña espada de luz y escudo, resuelve el sello de cristal, vence guardianes en tiempo real y abre el cofre ancestral.',
    controlsSummary: 'WASD Mover · Espacio Espada · E Escudo · Q Arco · Shift Rodar',
    recommendedAtmosphere: 'sunset',
    accentHex: '#10b981',
  },
  {
    id: 'fps_arena',
    title: 'Asalto Arcano',
    genreLabel: 'First-Person Shooter (FPS) · Arena 3D',
    description:
      'Acción en primera persona con arma 3D en mano, salto con gravedad, barriles explosivos y oleadas de drones.',
    controlsSummary: 'WASD Mover · Ratón Apuntar · Clic Disparar · Espacio Saltar · R Recargar',
    recommendedAtmosphere: 'night',
    accentHex: '#38bdf8',
  },
];

export interface ZeldaEnemy {
  id: string;
  kind: 'slime' | 'knight' | 'mage';
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingRad: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  attackCooldown: number;
  hurtFlash: number;
  patrolOriginX: number;
  patrolOriginY: number;
}

export interface ZeldaDestructible {
  id: string;
  kind: 'bush' | 'pot';
  x: number;
  y: number;
  destroyed: boolean;
}

export interface ZeldaPickup {
  id: string;
  kind: 'heart' | 'gem' | 'mana';
  x: number;
  y: number;
  collected: boolean;
}

export interface ZeldaProjectile {
  id: string;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  element: ElementType;
}

export interface ZeldaVfxCue {
  seq: number;
  x: number;
  y: number;
  element: ElementType;
}

export interface ZeldaWorldBundle {
  terrain: TerrainMapData;
  props: MapPropPlacement[];
  actors: EngineActor[];
  playableBounds: { minX: number; maxX: number; minY: number; maxY: number };
  colliders: Array<{ x: number; y: number; radius: number }>;
}

export interface ZeldaState {
  status: 'playing' | 'victory' | 'defeat';
  playerX: number;
  playerY: number;
  facingRad: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  stamina: number;
  maxStamina: number;
  rupees: number;
  kills: number;
  attackTimer: number;
  attackCooldown: number;
  dashTimer: number;
  dashCooldown: number;
  shieldActive: boolean;
  invulnTimer: number;
  switchActivated: boolean;
  switchX: number;
  switchY: number;
  chestOpened: boolean;
  chestX: number;
  chestY: number;
  enemies: ZeldaEnemy[];
  destructibles: ZeldaDestructible[];
  pickups: ZeldaPickup[];
  projectiles: ZeldaProjectile[];
  bannerText: string | null;
  vfxCue: ZeldaVfxCue | null;
  elapsedSec: number;
}

export type FpsWeaponId = 'pulse_rifle' | 'plasma_cannon';

export interface FpsEnemy {
  id: string;
  kind: 'drone' | 'golem';
  x: number;
  y: number;
  zOffset: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  shootCooldown: number;
  hurtFlash: number;
  phase: number;
}

export interface FpsBarrel {
  id: string;
  x: number;
  y: number;
  exploded: boolean;
}

export interface FpsPickup {
  id: string;
  kind: 'medkit' | 'ammo' | 'shield';
  x: number;
  y: number;
  respawnTimer: number;
}

export interface FpsProjectile {
  id: string;
  fromPlayer: boolean;
  weapon: FpsWeaponId | 'enemy_bolt';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  radius: number;
  damage: number;
  element: ElementType;
}

export interface FpsVfxCue {
  seq: number;
  x: number;
  y: number;
  z: number;
  element: ElementType;
}

export interface FpsWorldBundle {
  terrain: TerrainMapData;
  props: MapPropPlacement[];
  actors: EngineActor[];
  playableBounds: { minX: number; maxX: number; minY: number; maxY: number };
  colliders: Array<{ x: number; y: number; radius: number }>;
}

export interface FpsState {
  status: 'playing' | 'victory' | 'defeat';
  playerX: number;
  playerY: number;
  playerZOffset: number;
  velZ: number;
  grounded: boolean;
  yawRad: number;
  pitchRad: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  weapon: FpsWeaponId;
  ammo: number;
  maxAmmo: number;
  reloadTimer: number;
  fireCooldown: number;
  recoilAmount: number;
  muzzleFlashTimer: number;
  hitmarkerTimer: number;
  damageFlashTimer: number;
  wave: number;
  maxWaves: number;
  score: number;
  kills: number;
  enemies: FpsEnemy[];
  barrels: FpsBarrel[];
  pickups: FpsPickup[];
  projectiles: FpsProjectile[];
  vfxCue: FpsVfxCue | null;
  bannerText: string | null;
  elapsedSec: number;
}
