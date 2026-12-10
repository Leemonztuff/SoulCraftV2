/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AppScreenMode = 'title' | 'playing' | 'paused' | 'editor';

export type ElementType = 'Fuego' | 'Agua' | 'Planta' | 'Normal' | 'Volador' | 'Eléctrico';

export type MapId = 'pueblo_brisa' | 'ruta_1_norte' | 'sanctuary_bruma';

export type QuestStage =
  | 'talk_guide'
  | 'choose_starter'
  | 'acquire_items'
  | 'rival_battle'
  | 'discover_route_1'
  | 'wild_encounter'
  | 'completed';

export type SeedItemId =
  | 'semilla_brasa'
  | 'semilla_marea'
  | 'semilla_brote'
  | 'semilla_viento'
  | 'semilla_chispa'
  | 'semilla_alma';

export type SolutionItemId =
  | 'sol_vital'
  | 'sol_furia'
  | 'sol_coraza'
  | 'sol_eterea';

export type CreatureTemperament = 'Audaz' | 'Leal' | 'Cauto';

export interface SeedDef {
  id: SeedItemId;
  seedNumber: number;
  name: string;
  affinity: ElementType;
  description: string;
  color: string;
}

export interface SolutionDef {
  id: SolutionItemId;
  name: string;
  effectLabel: string;
  description: string;
  color: string;
  hpBonus: number;
  attackBonus: number;
  defenseBonus: number;
  speedBonus: number;
  lifespanBonus: number;
  preferredTemperament?: CreatureTemperament;
}

export interface InheritedSeedItem {
  id: string;
  name: string;
  sourceSpeciesId: string;
  generation: number;
  bonusHp: number;
  bonusAttack: number;
  bonusDefense: number;
  bonusSpeed: number;
  bonusLifespan: number;
  originNickname: string;
}

export interface MoveDef {
  id: string;
  name: string;
  type: ElementType;
  power: number;
  maxPp: number;
  range: number;
  apCost: number;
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
  baseLifespan: number;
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
  lifespan: number;
  maxLifespan: number;
  temperament: CreatureTemperament;
  generation: number;
  moves: CreatureMoveState[];
}

export interface InventoryState {
  soulpots: number;
  potions: number;
  gold: number;
  seeds: Record<SeedItemId, number>;
  solutions: Record<SolutionItemId, number>;
  inheritedSeeds: InheritedSeedItem[];
}

export interface PokedexEntryStatus {
  seen: boolean;
  caught: boolean;
}

export type DialogueAction =
  | 'none'
  | 'advance_to_starter'
  | 'open_starter_modal'
  | 'open_incubator'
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

export type FacingDir = 'N' | 'S' | 'E' | 'W';

export type TacticalTileKind = 'plain' | 'grass' | 'stone' | 'high_ground' | 'obstacle';

export interface TacticalTile {
  x: number;
  y: number;
  kind: TacticalTileKind;
  elevation: number;
}

export interface TacticalUnit {
  unitId: string;
  team: 'player' | 'enemy';
  isRuler: boolean;
  name: string;
  speciesId: string | null;
  partyUid: string | null;
  x: number;
  y: number;
  facing: FacingDir;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  level: number;
  ap: number;
  maxAp: number;
  moveCost: number;
  lifespan: number;
  maxLifespan: number;
  temperament: CreatureTemperament;
  generation: number;
  moves: CreatureMoveState[];
  hasActed: boolean;
  ultimateUsed?: boolean;
}

export interface TacticalOrb {
  orbId: string;
  team: 'player' | 'enemy';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hatchTurnsLeft: number;
  creature: CreatureInstance;
}

export interface BattleLootDrop {
  gold: number;
  xp: number;
  seeds: Partial<Record<SeedItemId, number>>;
  solutions: Partial<Record<SolutionItemId, number>>;
  rebornSeeds: InheritedSeedItem[];
}

export interface TacticalVfxCue {
  seq: number;
  kind: 'attack' | 'ultimate' | 'summon' | 'heal' | 'hatch';
  moveId: string;
  moveName: string;
  moveType: ElementType;
  attackerUnitId: string;
  attackerX: number;
  attackerY: number;
  isRuler: boolean;
  targets: Array<{
    unitId?: string;
    x: number;
    y: number;
    damage: number;
    effectiveness: number;
    angleZone: 'front' | 'flank' | 'back';
  }>;
}

export interface BattleState {
  kind: 'rival_mirror' | 'wild';
  trainerName: string | null;
  gridWidth: number;
  gridHeight: number;
  tiles: TacticalTile[];
  units: TacticalUnit[];
  orbs: TacticalOrb[];
  reservePartyUids: string[];
  enemyReserve: CreatureInstance[];
  activeTeam: 'player' | 'enemy';
  selectedUnitId: string | null;
  actionMode: 'idle' | 'move' | 'attack' | 'summon' | 'potion' | 'ultimate';
  selectedMoveIndex: number;
  selectedReserveUid: string | null;
  phase: 'command' | 'enemy_turn' | 'victory' | 'defeat' | 'fled';
  turnCount: number;
  logs: BattleLogEntry[];
  pendingDrops: BattleLootDrop;
  rebornDuringBattle: InheritedSeedItem[];
  lastVfxCue?: TacticalVfxCue;
  vfxQueue?: TacticalVfxCue[];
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
  kind:
    | 'starter_table'
    | 'supply_chest'
    | 'incubator'
    | 'portal_north'
    | 'portal_south'
    | 'heal_fountain'
    | 'signpost';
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
  incubatorModalOpen: boolean;
  dialogue: ActiveDialogue | null;
  battle: BattleState | null;
  bannerMessage: { title: string; subtitle: string } | null;
  toastMessage: string | null;
  defeatedRival: boolean;
  firstWildCaught: boolean;
  grassStepAccumulator: number;
  totalSteps: number;
}
