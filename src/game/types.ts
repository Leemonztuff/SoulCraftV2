/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AppScreenMode = 'title' | 'playing' | 'paused' | 'editor';

export type ElementType = 'Fuego' | 'Agua' | 'Planta' | 'Normal' | 'Volador' | 'Eléctrico';

export type MapId = 'pueblo_brisa' | 'ruta_1_norte';

export type QuestStage =
  | 'talk_guide'
  | 'choose_starter'
  | 'acquire_items'
  | 'rival_battle'
  | 'discover_route_1'
  | 'wild_encounter'
  | 'completed';

export interface MoveDef {
  id: string;
  name: string;
  type: ElementType;
  power: number;
  maxPp: number;
  description: string;
}

export interface CreatureSpecies {
  id: string;
  dexNumber: number;
  name: string;
  type: ElementType;
  category: string;
  baseHp: number;
  baseAttack: number;
  baseDefense: number;
  baseSpeed: number;
  isStarter: boolean;
  habitat: string;
  description: string;
  colorPrimary: string;
  colorSecondary: string;
  moves: string[];
}

export interface CreatureMoveState {
  moveId: string;
  currentPp: number;
  maxPp: number;
}

export interface CreatureInstance {
  uid: string;
  speciesId: string;
  nickname: string;
  level: number;
  currentHp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  xp: number;
  nextLevelXp: number;
  moves: CreatureMoveState[];
}

export interface InventoryState {
  pokeballs: number;
  potions: number;
}

export interface PokedexEntryStatus {
  seen: boolean;
  caught: boolean;
}

export type DialogueAction =
  | 'none'
  | 'advance_to_starter'
  | 'open_starter_modal'
  | 'grant_supply_items'
  | 'start_rival_battle'
  | 'heal_party'
  | 'enter_route_1'
  | 'return_pueblo';

export interface DialogueLine {
  speaker: string;
  role: string;
  text: string;
}

export interface ActiveDialogue {
  lines: DialogueLine[];
  currentIndex: number;
  onFinishAction: DialogueAction;
}

export interface BattleLogEntry {
  id: number;
  text: string;
  tone: 'neutral' | 'player' | 'enemy' | 'capture' | 'system';
}

export interface BattleState {
  kind: 'rival_mirror' | 'wild';
  trainerName: string | null;
  guaranteedCapture: boolean;
  enemy: CreatureInstance;
  activePartyIndex: number;
  phase: 'command' | 'animating_capture' | 'victory' | 'defeat' | 'caught' | 'fled';
  captureStage: 'idle' | 'throwing' | 'shaking' | 'caught';
  turnCount: number;
  logs: BattleLogEntry[];
}

export interface NpcPlacement {
  id: string;
  name: string;
  role: string;
  mapId: MapId;
  worldX: number;
  worldY: number;
  facingRad: number;
  bodyColor: string;
  accentColor: string;
  hatColor: string;
  interactRadius: number;
}

export interface InteractablePlacement {
  id: string;
  kind: 'starter_table' | 'supply_chest' | 'portal_north' | 'portal_south' | 'heal_fountain' | 'signpost';
  label: string;
  mapId: MapId;
  worldX: number;
  worldY: number;
  interactRadius: number;
}

export interface TallGrassPatch {
  id: string;
  mapId: MapId;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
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

export interface GamePlayerPosition {
  mapId: MapId;
  worldX: number;
  worldY: number;
  facingRad: number;
}

export interface GameState {
  questStage: QuestStage;
  player: GamePlayerPosition;
  discoveredMaps: MapId[];
  party: CreatureInstance[];
  inventory: InventoryState;
  pokedex: Record<string, PokedexEntryStatus>;
  starterModalOpen: boolean;
  dialogue: ActiveDialogue | null;
  battle: BattleState | null;
  bannerMessage: { title: string; subtitle: string } | null;
  toastMessage: string | null;
  defeatedRival: boolean;
  firstWildCaught: boolean;
  grassStepAccumulator: number;
  totalSteps: number;
}
