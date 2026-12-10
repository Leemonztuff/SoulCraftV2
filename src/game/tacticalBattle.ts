/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createInheritedSeedFromCreature, rollWildTallGrassLoot } from './alchemy';
import {
  MOVES_DB,
  SPECIES_BY_ID,
  WILD_ROUTE_1_SPECIES,
  calculateMoveDamage,
  createCreatureInstance,
  getUltimateMoveName,
} from './pokedexData';
import {
  BattleLogEntry,
  BattleState,
  CreatureInstance,
  FacingDir,
  GameState,
  TacticalOrb,
  TacticalTile,
  TacticalUnit,
  TacticalVfxCue,
} from './types';

let tacticalLogSeq = 1000;
let vfxCueSeq = 1;
function tLog(text: string, tone: BattleLogEntry['tone'] = 'neutral'): BattleLogEntry {
  return { id: tacticalLogSeq++, text, tone };
}
function nextVfxCue(cue: Omit<TacticalVfxCue, 'seq'>): TacticalVfxCue {
  return { ...cue, seq: vfxCueSeq++ };
}

export function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function getFacingVector(facing: FacingDir): { dx: number; dy: number } {
  switch (facing) {
    case 'N':
      return { dx: 0, dy: -1 };
    case 'S':
      return { dx: 0, dy: 1 };
    case 'E':
      return { dx: 1, dy: 0 };
    case 'W':
      return { dx: -1, dy: 0 };
  }
}

export function getFacingToward(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): FacingDir {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

export function getAttackAngleInfo(
  attackerX: number,
  attackerY: number,
  defenderX: number,
  defenderY: number,
  defenderFacing: FacingDir
): { zone: 'front' | 'flank' | 'back'; multiplier: number; label: string } {
  const vx = attackerX - defenderX;
  const vy = attackerY - defenderY;
  const f = getFacingVector(defenderFacing);
  const dot = vx * f.dx + vy * f.dy;
  if (dot < 0) {
    return { zone: 'back', multiplier: 1.5, label: '¡Espalda ×1.5!' };
  }
  if (dot === 0) {
    return { zone: 'flank', multiplier: 1.25, label: '¡Flanco ×1.25!' };
  }
  return { zone: 'front', multiplier: 1.0, label: '' };
}

export function createTacticalGrid(kind: 'rival_mirror' | 'wild'): {
  width: number;
  height: number;
  tiles: TacticalTile[];
} {
  const width = 7;
  const height = 7;
  const tiles: TacticalTile[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let tileKind: TacticalTile['kind'] = 'plain';
      let elevation = 0;

      if (kind === 'rival_mirror') {
        // Stone plaza with 2 symmetrical pillars and central high ground
        if ((x === 1 && y === 3) || (x === 5 && y === 3)) {
          tileKind = 'obstacle';
        } else if (x >= 2 && x <= 4 && y === 3) {
          tileKind = 'high_ground';
          elevation = 1;
        } else if ((x + y) % 2 === 0) {
          tileKind = 'stone';
        }
      } else {
        // Ruta 1 Norte tall grass clearing with mossy stones and bushes
        if ((x === 2 && y === 2) || (x === 4 && y === 4)) {
          tileKind = 'obstacle';
        } else if ((x === 1 && y === 4) || (x === 5 && y === 2)) {
          tileKind = 'high_ground';
          elevation = 1;
        } else if (
          (x >= 1 && x <= 5 && y >= 1 && y <= 5 && (x + y) % 2 === 1) ||
          y === 2
        ) {
          tileKind = 'grass';
        }
      }

      tiles.push({ x, y, kind: tileKind, elevation });
    }
  }

  return { width, height, tiles };
}

export function getTileAt(
  battle: Pick<BattleState, 'gridWidth' | 'gridHeight' | 'tiles'>,
  x: number,
  y: number
): TacticalTile | undefined {
  if (x < 0 || y < 0 || x >= battle.gridWidth || y >= battle.gridHeight) return undefined;
  return battle.tiles[y * battle.gridWidth + x];
}

export function isCellOccupied(
  battle: Pick<BattleState, 'units' | 'orbs'>,
  x: number,
  y: number
): boolean {
  if (battle.units.some((u) => u.hp > 0 && u.x === x && u.y === y)) return true;
  if (battle.orbs.some((o) => o.hp > 0 && o.x === x && o.y === y)) return true;
  return false;
}

export function getReachableTiles(
  battle: BattleState,
  unit: TacticalUnit
): Map<string, number> {
  const maxSteps = Math.floor(unit.ap / Math.max(1, unit.moveCost));
  const visited = new Map<string, number>();
  if (maxSteps <= 0) return visited;

  const queue: Array<{ x: number; y: number; dist: number }> = [{ x: unit.x, y: unit.y, dist: 0 }];
  visited.set(`${unit.x},${unit.y}`, 0);

  const dirs = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.dist >= maxSteps) continue;

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const key = `${nx},${ny}`;
      const tile = getTileAt(battle, nx, ny);
      if (!tile || tile.kind === 'obstacle') continue;
      if (isCellOccupied(battle, nx, ny)) continue;
      const nextDist = cur.dist + 1;
      const prevDist = visited.get(key);
      if (prevDist === undefined || nextDist < prevDist) {
        visited.set(key, nextDist);
        queue.push({ x: nx, y: ny, dist: nextDist });
      }
    }
  }

  visited.delete(`${unit.x},${unit.y}`);
  return visited;
}

export function getValidSummonTiles(battle: BattleState, ruler: TacticalUnit): Array<{ x: number; y: number }> {
  const res: Array<{ x: number; y: number }> = [];
  if (!ruler.isRuler || ruler.ap < 2) return res;
  const dirs = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ];
  for (const [dx, dy] of dirs) {
    const nx = ruler.x + dx;
    const ny = ruler.y + dy;
    const tile = getTileAt(battle, nx, ny);
    if (!tile || tile.kind === 'obstacle') continue;
    if (!isCellOccupied(battle, nx, ny)) {
      res.push({ x: nx, y: ny });
    }
  }
  return res;
}

export function canUnitAttackUnit(
  attacker: Pick<TacticalUnit, 'team' | 'isRuler'>,
  defender: Pick<TacticalUnit, 'team' | 'isRuler' | 'hp'>
): boolean {
  if (defender.hp <= 0 || defender.team === attacker.team) return false;
  // Rule: Souldolls cannot attack a Ruler; Rulers can attack another Ruler and Souldolls
  if (!attacker.isRuler && defender.isRuler) return false;
  return true;
}

export function canUnitAttackOrb(
  attacker: Pick<TacticalUnit, 'team' | 'isRuler'>,
  orb: Pick<TacticalOrb, 'team' | 'hp'>
): boolean {
  if (orb.hp <= 0 || orb.team === attacker.team) return false;
  // Rulers can only attack another Ruler and Souldolls (not Orbs / Soulpots)
  if (attacker.isRuler) return false;
  return true;
}

export function hasRemainingSouldolls(
  battle: Pick<BattleState, 'units' | 'orbs' | 'reservePartyUids' | 'enemyReserve'>,
  team: 'player' | 'enemy'
): boolean {
  if (battle.units.some((u) => u.team === team && !u.isRuler && u.hp > 0)) return true;
  if (battle.orbs.some((o) => o.team === team && o.hp > 0)) return true;
  return team === 'player' ? battle.reservePartyUids.length > 0 : battle.enemyReserve.length > 0;
}

export function getUnescortedRulerBonus(
  battle: Pick<BattleState, 'units' | 'orbs' | 'reservePartyUids' | 'enemyReserve'>,
  defender: Pick<TacticalUnit, 'team' | 'isRuler'>
): number {
  if (!defender.isRuler) return 1.0;
  if (hasRemainingSouldolls(battle, defender.team)) return 1.0;
  const opposingTeam = defender.team === 'player' ? 'enemy' : 'player';
  return hasRemainingSouldolls(battle, opposingTeam) ? 1.35 : 1.5;
}

export function getValidAttackTargets(
  battle: BattleState,
  attacker: TacticalUnit,
  range: number
): Array<{ kind: 'unit' | 'orb'; id: string; x: number; y: number }> {
  const targets: Array<{ kind: 'unit' | 'orb'; id: string; x: number; y: number }> = [];
  for (const u of battle.units) {
    if (!canUnitAttackUnit(attacker, u)) continue;
    if (manhattan(attacker.x, attacker.y, u.x, u.y) <= range) {
      targets.push({ kind: 'unit', id: u.unitId, x: u.x, y: u.y });
    }
  }
  for (const orb of battle.orbs) {
    if (!canUnitAttackOrb(attacker, orb)) continue;
    if (manhattan(attacker.x, attacker.y, orb.x, orb.y) <= range) {
      targets.push({ kind: 'orb', id: orb.orbId, x: orb.x, y: orb.y });
    }
  }
  return targets;
}

function creatureToTacticalUnit(
  c: CreatureInstance,
  team: 'player' | 'enemy',
  x: number,
  y: number,
  facing: FacingDir,
  unitId?: string
): TacticalUnit {
  return {
    unitId: unitId ?? `${team}_mon_${c.uid}`,
    team,
    isRuler: false,
    name: c.nickname,
    speciesId: c.speciesId,
    partyUid: team === 'player' ? c.uid : null,
    x,
    y,
    facing,
    hp: c.currentHp,
    maxHp: c.maxHp,
    attack: c.attack,
    defense: c.defense,
    speed: c.speed,
    level: c.level,
    ap: 4,
    maxAp: 4,
    moveCost: 1,
    lifespan: c.lifespan,
    maxLifespan: c.maxLifespan,
    temperament: c.temperament,
    generation: c.generation,
    moves: c.moves.map((m) => ({ ...m })),
    hasActed: false,
  };
}

export function createRivalTacticalBattle(state: GameState): BattleState {
  const { width, height, tiles } = createTacticalGrid('rival_mirror');
  const lead = state.party[0];
  const rivalMonLevel = Math.max(3, lead.level - 1);
  const mirrorEnemy = createCreatureInstance(lead.speciesId, rivalMonLevel, {
    customHp: Math.max(24, lead.maxHp - 3),
    uid: `rival_mirror_${Date.now()}`,
  });
  mirrorEnemy.nickname = `${SPECIES_BY_ID[lead.speciesId].name} Espejo`;

  const playerRuler: TacticalUnit = {
    unitId: 'player_ruler',
    team: 'player',
    isRuler: true,
    name: 'Tú (Ruler)',
    speciesId: null,
    partyUid: null,
    x: 3,
    y: 6,
    facing: 'N',
    hp: 44,
    maxHp: 44,
    attack: 12,
    defense: 11,
    speed: 12,
    level: 5,
    ap: 4,
    maxAp: 4,
    moveCost: 1,
    lifespan: 99,
    maxLifespan: 99,
    temperament: 'Leal',
    generation: 1,
    moves: [{ moveId: 'golpe_ruler', currentPp: 99, maxPp: 99 }],
    hasActed: false,
  };

  const enemyRuler: TacticalUnit = {
    unitId: 'enemy_ruler',
    team: 'enemy',
    isRuler: true,
    name: 'Rival Espejo',
    speciesId: null,
    partyUid: null,
    x: 3,
    y: 0,
    facing: 'S',
    hp: 36,
    maxHp: 36,
    attack: 11,
    defense: 10,
    speed: 11,
    level: 4,
    ap: 4,
    maxAp: 4,
    moveCost: 1,
    lifespan: 99,
    maxLifespan: 99,
    temperament: 'Audaz',
    generation: 1,
    moves: [{ moveId: 'golpe_ruler', currentPp: 99, maxPp: 99 }],
    hasActed: false,
  };

  const playerLeadUnit = creatureToTacticalUnit(lead, 'player', 2, 5, 'N');
  const enemyLeadUnit = creatureToTacticalUnit(mirrorEnemy, 'enemy', 4, 1, 'S', 'enemy_mon_1');

  const reservePartyUids = state.party.slice(1).map((p) => p.uid);

  return {
    kind: 'rival_mirror',
    trainerName: 'Rival Espejo',
    gridWidth: width,
    gridHeight: height,
    tiles,
    units: [playerRuler, playerLeadUnit, enemyRuler, enemyLeadUnit],
    orbs: [],
    reservePartyUids,
    enemyReserve: [],
    activeTeam: 'player',
    selectedUnitId: playerLeadUnit.unitId,
    actionMode: 'idle',
    selectedMoveIndex: 0,
    selectedReserveUid: reservePartyUids[0] ?? null,
    phase: 'command',
    turnCount: 1,
    logs: [
      tLog('Duelo Táctico contra Rival Espejo: ¡derrota al Ruler rival (Jaque) o rompe su escolta!', 'system'),
      tLog('Regla: el Ruler ataca a otro Ruler y souldolls; sin souldolls el Ruler recibe +35% daño.', 'player'),
    ],
    pendingDrops: { gold: 80, xp: 35, seeds: { semilla_brote: 1 }, solutions: { sol_vital: 1 }, rebornSeeds: [] },
    rebornDuringBattle: [],
  };
}

export function createWildTacticalBattle(
  state: GameState,
  forcedSpeciesId?: string
): BattleState {
  const { width, height, tiles } = createTacticalGrid('wild');
  const isFirstWild = !state.firstWildCaught;
  const pool = WILD_ROUTE_1_SPECIES;

  const leaderSpecies =
    forcedSpeciesId && SPECIES_BY_ID[forcedSpeciesId]
      ? SPECIES_BY_ID[forcedSpeciesId]
      : isFirstWild
        ? pool[0]
        : pool[Math.floor(Math.random() * pool.length)];

  const flankSpecies =
    pool[(pool.findIndex((s) => s.id === leaderSpecies.id) + 1) % pool.length];

  const aliveParty = state.party.filter((p) => p.currentHp > 0);
  const avgPartyLevel =
    aliveParty.length > 0
      ? Math.round(aliveParty.reduce((acc, p) => acc + p.level, 0) / aliveParty.length)
      : 5;
  const alphaLevel = isFirstWild ? 3 : Math.min(8, Math.max(4, avgPartyLevel - 1));
  const flankLevel = isFirstWild ? 3 : Math.max(3, alphaLevel - 1);

  const leaderMon = createCreatureInstance(leaderSpecies.id, alphaLevel, {
    uid: `wild_alpha_${leaderSpecies.id}_${Date.now()}`,
  });
  leaderMon.nickname = `${leaderSpecies.name} Alfa`;

  const flankMon = createCreatureInstance(flankSpecies.id, flankLevel, {
    uid: `wild_pack_${flankSpecies.id}_${Date.now()}`,
  });

  const playerRuler: TacticalUnit = {
    unitId: 'player_ruler',
    team: 'player',
    isRuler: true,
    name: 'Tú (Ruler)',
    speciesId: null,
    partyUid: null,
    x: 3,
    y: 6,
    facing: 'N',
    hp: 44,
    maxHp: 44,
    attack: 12,
    defense: 11,
    speed: 12,
    level: 5,
    ap: 4,
    maxAp: 4,
    moveCost: 1,
    lifespan: 99,
    maxLifespan: 99,
    temperament: 'Leal',
    generation: 1,
    moves: [{ moveId: 'golpe_ruler', currentPp: 99, maxPp: 99 }],
    hasActed: false,
  };

  // Wild alpha leader is a wild souldoll (not a human Ruler) so player souldolls can battle it
  const wildAlphaUnit: TacticalUnit = {
    ...creatureToTacticalUnit(leaderMon, 'enemy', 3, 0, 'S', 'enemy_alpha'),
    isRuler: false,
    name: leaderMon.nickname,
  };

  const wildFlankUnit = creatureToTacticalUnit(flankMon, 'enemy', 1, 0, 'S', 'enemy_pack_1');

  const lead = state.party[0];
  const playerUnits: TacticalUnit[] = [playerRuler];
  if (lead && lead.currentHp > 0) {
    playerUnits.push(creatureToTacticalUnit(lead, 'player', 3, 5, 'N'));
  } else {
    const aliveReserve = state.party.find((p) => p.currentHp > 0);
    if (aliveReserve) {
      playerUnits.push(creatureToTacticalUnit(aliveReserve, 'player', 3, 5, 'N'));
    }
  }

  const deployedUids = new Set(playerUnits.map((u) => u.partyUid).filter(Boolean));
  const reservePartyUids = state.party
    .filter((p) => p.currentHp > 0 && !deployedUids.has(p.uid))
    .map((p) => p.uid);

  const drops = rollWildTallGrassLoot([leaderSpecies.id, flankSpecies.id]);

  return {
    kind: 'wild',
    trainerName: null,
    gridWidth: width,
    gridHeight: height,
    tiles,
    units: [...playerUnits, wildAlphaUnit, wildFlankUnit],
    orbs: [],
    reservePartyUids,
    enemyReserve: [],
    activeTeam: 'player',
    selectedUnitId: playerUnits[1]?.unitId ?? playerRuler.unitId,
    actionMode: 'idle',
    selectedMoveIndex: 0,
    selectedReserveUid: reservePartyUids[0] ?? null,
    phase: 'command',
    turnCount: 1,
    logs: [
      tLog(`¡Emboscada en Hierba Alta! ${leaderMon.nickname} (Nv.${alphaLevel}) y ${flankMon.nickname} (Nv.${flankLevel}).`, 'system'),
      tLog('Protege a tus souldolls: si te quedas sin escuadrón ni reservas, el Ruler debe retirarse.', 'capture'),
    ],
    pendingDrops: drops,
    rebornDuringBattle: [],
  };
}

function handleCreatureDefeatOrExpiry(
  state: GameState,
  battle: BattleState,
  unit: TacticalUnit,
  reason: 'lifespan' | 'defeated',
  logs: BattleLogEntry[]
): { nextState: GameState; nextBattle: BattleState } {
  if (unit.team !== 'player' || unit.isRuler || !unit.partyUid) {
    return { nextState: state, nextBattle: battle };
  }

  const original = state.party.find((p) => p.uid === unit.partyUid);
  if (!original) return { nextState: state, nextBattle: battle };

  const rebornSeed = createInheritedSeedFromCreature(
    { ...original, level: unit.level, lifespan: unit.lifespan },
    reason
  );

  logs.push(
    tLog(
      reason === 'lifespan'
        ? `¡${unit.name} cumplió su ciclo vital y renació en ${rebornSeed.name}!`
        : `¡${unit.name} cayó en combate y cristalizó en ${rebornSeed.name}!`,
      'capture'
    )
  );

  const nextUnits = battle.units.filter((u) => u.unitId !== unit.unitId);
  const nextBattle: BattleState = {
    ...battle,
    units: nextUnits,
    rebornDuringBattle: [...battle.rebornDuringBattle, rebornSeed],
    pendingDrops: {
      ...battle.pendingDrops,
      rebornSeeds: [...battle.pendingDrops.rebornSeeds, rebornSeed],
    },
  };

  return { nextState: state, nextBattle };
}

function checkBattleResolution(battle: BattleState, logs: BattleLogEntry[]): BattleState {
  const playerRuler = battle.units.find((u) => u.team === 'player' && u.isRuler);
  if (!playerRuler || playerRuler.hp <= 0) {
    logs.push(tLog('Tu Ruler ha caído. Regresando a Pueblo Brisa...', 'enemy'));
    return { ...battle, phase: 'defeat', actionMode: 'idle', logs: logs.slice(-6) };
  }

  const anyEnemyLeft = battle.units.some((u) => u.team === 'enemy' && u.hp > 0);
  if (battle.kind === 'wild') {
    if (!anyEnemyLeft) {
      logs.push(tLog('¡Victoria táctica! Derrotaste a la manada salvaje.', 'system'));
      return { ...battle, phase: 'victory', actionMode: 'idle', logs: logs.slice(-6) };
    }
    // Wild souldolls cannot attack a Ruler: if the player loses all souldolls/orbs/reserves, force tactical retreat (defeat)
    if (!hasRemainingSouldolls(battle, 'player')) {
      logs.push(
        tLog(
          'Te quedaste sin souldolls ni reservas para contener a la manada. Retirada táctica a Pueblo Brisa...',
          'enemy'
        )
      );
      return { ...battle, phase: 'defeat', actionMode: 'idle', logs: logs.slice(-6) };
    }
  } else {
    const enemyRuler = battle.units.find((u) => u.team === 'enemy' && u.isRuler);
    if (!enemyRuler || enemyRuler.hp <= 0 || !anyEnemyLeft) {
      logs.push(tLog('¡Victoria táctica! El Ruler enemigo ha sido derrotado.', 'system'));
      return { ...battle, phase: 'victory', actionMode: 'idle', logs: logs.slice(-6) };
    }
  }

  return { ...battle, logs: logs.slice(-6) };
}

export function selectTacticalUnit(state: GameState, unitId: string): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command') return state;
  const unit = battle.units.find((u) => u.unitId === unitId && u.hp > 0);
  if (!unit) return state;

  return {
    ...state,
    battle: {
      ...battle,
      selectedUnitId: unitId,
      actionMode: 'idle',
    },
  };
}

export function setTacticalActionMode(
  state: GameState,
  mode: BattleState['actionMode'],
  opts?: { moveIndex?: number; reserveUid?: string | null }
): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command') return state;
  return {
    ...state,
    battle: {
      ...battle,
      actionMode: mode,
      selectedMoveIndex: opts?.moveIndex ?? battle.selectedMoveIndex,
      selectedReserveUid:
        opts?.reserveUid !== undefined ? opts.reserveUid : battle.selectedReserveUid,
    },
  };
}

export function rotateTacticalUnit(state: GameState, facing: FacingDir): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command' || !battle.selectedUnitId) return state;

  const nextUnits = battle.units.map((u) =>
    u.unitId === battle.selectedUnitId && u.team === 'player' ? { ...u, facing } : u
  );

  return {
    ...state,
    battle: {
      ...battle,
      units: nextUnits,
    },
  };
}

export function moveTacticalUnit(state: GameState, targetX: number, targetY: number): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command' || !battle.selectedUnitId) return state;

  const unit = battle.units.find((u) => u.unitId === battle.selectedUnitId);
  if (!unit || unit.team !== 'player' || unit.hp <= 0) return state;

  const reachable = getReachableTiles(battle, unit);
  const dist = reachable.get(`${targetX},${targetY}`);
  if (dist === undefined) return state;

  const cost = dist * unit.moveCost;
  const newFacing = getFacingToward(unit.x, unit.y, targetX, targetY);
  const logs = [
    ...battle.logs,
    tLog(`${unit.name} avanzó a (${targetX + 1},${targetY + 1}) (-${cost} AP).`, 'player'),
  ];

  const nextUnits = battle.units.map((u) =>
    u.unitId === unit.unitId
      ? {
          ...u,
          x: targetX,
          y: targetY,
          facing: newFacing,
          ap: Math.max(0, u.ap - cost),
          hasActed: true,
        }
      : u
  );

  return {
    ...state,
    battle: {
      ...battle,
      units: nextUnits,
      actionMode: 'idle',
      logs: logs.slice(-6),
    },
  };
}

export function summonOrbOnTile(state: GameState, targetX: number, targetY: number): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command') return state;

  const ruler = battle.units.find((u) => u.team === 'player' && u.isRuler && u.hp > 0);
  if (!ruler || ruler.ap < 2) return state;

  const valid = getValidSummonTiles(battle, ruler);
  if (!valid.some((t) => t.x === targetX && t.y === targetY)) return state;

  const reserveUid = battle.selectedReserveUid ?? battle.reservePartyUids[0];
  if (!reserveUid) return state;
  const creature = state.party.find((p) => p.uid === reserveUid && p.currentHp > 0);
  if (!creature) return state;

  const activePlayerMons = battle.units.filter((u) => u.team === 'player' && !u.isRuler && u.hp > 0).length +
    battle.orbs.filter((o) => o.team === 'player' && o.hp > 0).length;
  if (activePlayerMons >= 3) {
    return {
      ...state,
      battle: {
        ...battle,
        actionMode: 'idle',
        logs: [...battle.logs, tLog('Máximo 3 souldolls/orbes activos por bando en el tablero.', 'system')].slice(-6),
      },
    };
  }

  const orb: TacticalOrb = {
    orbId: `orb_${creature.uid}_${Date.now()}`,
    team: 'player',
    x: targetX,
    y: targetY,
    hp: 18,
    maxHp: 18,
    hatchTurnsLeft: 1,
    creature: { ...creature },
  };

  const nextUnits = battle.units.map((u) =>
    u.unitId === ruler.unitId
      ? {
          ...u,
          ap: Math.max(0, u.ap - 2),
          facing: getFacingToward(u.x, u.y, targetX, targetY),
          hasActed: true,
        }
      : u
  );

  const nextReserve = battle.reservePartyUids.filter((id) => id !== reserveUid);
  const logs = [
    ...battle.logs,
    tLog(`¡Invocaste un Orbe de ${creature.nickname} en (${targetX + 1},${targetY + 1})! Eclosionará al próximo turno.`, 'player'),
  ];

  const summonCue = nextVfxCue({
    kind: 'summon',
    moveId: 'summon_orb',
    moveName: 'Invocar Orbe',
    moveType: SPECIES_BY_ID[creature.speciesId]?.type ?? 'Planta',
    attackerUnitId: ruler.unitId,
    attackerX: ruler.x,
    attackerY: ruler.y,
    isRuler: true,
    targets: [{ x: targetX, y: targetY, damage: 0, effectiveness: 1, angleZone: 'front' }],
  });

  return {
    ...state,
    battle: {
      ...battle,
      units: nextUnits,
      orbs: [...battle.orbs, orb],
      reservePartyUids: nextReserve,
      selectedReserveUid: nextReserve[0] ?? null,
      actionMode: 'idle',
      logs: logs.slice(-6),
      lastVfxCue: summonCue,
      vfxQueue: [...(battle.vfxQueue ?? []).slice(-6), summonCue],
    },
  };
}

export function attackWithTacticalUnit(
  state: GameState,
  targetX: number,
  targetY: number,
  rngRoll = 0.96
): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command' || !battle.selectedUnitId) return state;

  const attacker = battle.units.find((u) => u.unitId === battle.selectedUnitId);
  if (!attacker || attacker.team !== 'player' || attacker.hp <= 0) return state;

  const moveSlot = attacker.moves[battle.selectedMoveIndex] ?? attacker.moves[0];
  const moveDef = MOVES_DB[moveSlot.moveId];
  if (!moveDef || attacker.ap < moveDef.apCost || moveSlot.currentPp <= 0) return state;
  if (manhattan(attacker.x, attacker.y, targetX, targetY) > moveDef.range) return state;

  const targetOrb = battle.orbs.find(
    (o) => o.x === targetX && o.y === targetY && canUnitAttackOrb(attacker, o)
  );
  const targetUnit = battle.units.find(
    (u) => u.x === targetX && u.y === targetY && canUnitAttackUnit(attacker, u)
  );
  if (!targetOrb && !targetUnit) return state;

  const logs = [...battle.logs];
  const newFacing = getFacingToward(attacker.x, attacker.y, targetX, targetY);

  // Check lifespan consumption for player souldoll
  const savesLifespan = attacker.temperament === 'Cauto' && battle.turnCount % 2 === 0;
  const nextLifespan = attacker.isRuler
    ? attacker.lifespan
    : Math.max(0, attacker.lifespan - (savesLifespan ? 0 : 1));

  let nextUnits = battle.units.map((u) =>
    u.unitId === attacker.unitId
      ? {
          ...u,
          facing: newFacing,
          ap: Math.max(0, u.ap - moveDef.apCost),
          lifespan: nextLifespan,
          hasActed: true,
          moves: u.moves.map((m, i) =>
            i === battle.selectedMoveIndex ? { ...m, currentPp: Math.max(0, m.currentPp - 1) } : m
          ),
        }
      : u
  );

  let nextOrbs = [...battle.orbs];
  let gainedXp = 0;
  let cueTargetDamage = 0;
  let cueEffectiveness = 1;
  let cueAngleZone: 'front' | 'flank' | 'back' = 'front';
  let cueTargetUnitId: string | undefined;

  if (targetOrb) {
    const orbDmg = Math.max(8, Math.round(attacker.attack * 1.1));
    cueTargetDamage = orbDmg;
    const remHp = Math.max(0, targetOrb.hp - orbDmg);
    logs.push(tLog(`${attacker.name} destruyó ${remHp === 0 ? 'por completo ' : ''}el orbe enemigo (-${orbDmg} PS)!`, 'player'));
    nextOrbs = nextOrbs
      .map((o) => (o.orbId === targetOrb.orbId ? { ...o, hp: remHp } : o))
      .filter((o) => o.hp > 0);
  } else if (targetUnit) {
    const angle = getAttackAngleInfo(attacker.x, attacker.y, targetUnit.x, targetUnit.y, targetUnit.facing);
    const attackerTile = getTileAt(battle, attacker.x, attacker.y);
    const targetTile = getTileAt(battle, targetUnit.x, targetUnit.y);
    const highGroundBonus = (attackerTile?.elevation ?? 0) > (targetTile?.elevation ?? 0) ? 1.15 : 1.0;
    const boldBonus = attacker.temperament === 'Audaz' && angle.zone !== 'front' ? 1.15 : 1.0;
    const grassCover = targetTile?.kind === 'grass' ? 0.88 : 1.0;
    const unescortedBonus = getUnescortedRulerBonus(battle, targetUnit);

    const { damage, effectiveness } = calculateMoveDamage(
      attacker,
      targetUnit,
      moveDef,
      rngRoll,
      angle.multiplier * highGroundBonus * boldBonus * grassCover * unescortedBonus
    );
    cueTargetDamage = damage;
    cueEffectiveness = effectiveness;
    cueAngleZone = angle.zone;
    cueTargetUnitId = targetUnit.unitId;

    const nextHp = Math.max(0, targetUnit.hp - damage);
    const note = [
      angle.label,
      effectiveness > 1 ? '¡Muy eficaz!' : '',
      highGroundBonus > 1 ? 'Altura' : '',
      unescortedBonus >= 1.5 ? 'Duelo final' : unescortedBonus > 1 ? 'Sin escolta' : '',
    ]
      .filter(Boolean)
      .join(' ');

    logs.push(
      tLog(
        `${attacker.name} usó ${moveDef.name} sobre ${targetUnit.name}: -${damage} PS${note ? ` (${note})` : ''}.`,
        'player'
      )
    );

    nextUnits = nextUnits
      .map((u) => (u.unitId === targetUnit.unitId ? { ...u, hp: nextHp } : u))
      .filter((u) => u.hp > 0 || u.isRuler);

    if (nextHp <= 0) {
      gainedXp = targetUnit.isRuler ? 30 : 18;
      logs.push(tLog(`¡${targetUnit.name} fue derrotado!`, 'system'));
    }
  }

  // Apply XP to attacker if it gained XP
  if (gainedXp > 0 && !attacker.isRuler) {
    nextUnits = nextUnits.map((u) =>
      u.unitId === attacker.unitId ? { ...u, level: u.level } : u
    );
  }

  const attackCue = nextVfxCue({
    kind: 'attack',
    moveId: moveDef.id,
    moveName: moveDef.name,
    moveType: moveDef.type,
    attackerUnitId: attacker.unitId,
    attackerX: attacker.x,
    attackerY: attacker.y,
    isRuler: attacker.isRuler,
    targets: [
      {
        unitId: cueTargetUnitId,
        x: targetX,
        y: targetY,
        damage: cueTargetDamage,
        effectiveness: cueEffectiveness,
        angleZone: cueAngleZone,
      },
    ],
  });

  let nextBattle: BattleState = {
    ...battle,
    units: nextUnits,
    orbs: nextOrbs,
    actionMode: 'idle',
    pendingDrops: {
      ...battle.pendingDrops,
      xp: battle.pendingDrops.xp + gainedXp,
    },
    lastVfxCue: attackCue,
    vfxQueue: [...(battle.vfxQueue ?? []).slice(-6), attackCue],
  };

  let nextState: GameState = { ...state, battle: nextBattle };

  // Check if attacker hit lifespan 0 -> Rebirth into Seed!
  const updatedAttacker = nextBattle.units.find((u) => u.unitId === attacker.unitId);
  if (updatedAttacker && !updatedAttacker.isRuler && updatedAttacker.lifespan <= 0) {
    const expired = handleCreatureDefeatOrExpiry(nextState, nextBattle, updatedAttacker, 'lifespan', logs);
    nextState = expired.nextState;
    nextBattle = expired.nextBattle;
  }

  nextBattle = checkBattleResolution(nextBattle, logs);
  return { ...nextState, battle: nextBattle };
}

export function triggerUltimateMagic(state: GameState): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command' || !battle.selectedUnitId) return state;

  const caster = battle.units.find((u) => u.unitId === battle.selectedUnitId);
  if (!caster || caster.team !== 'player' || caster.isRuler || caster.hp <= 0) return state;
  if (caster.lifespan > 3) return state;

  const sp = caster.speciesId ? SPECIES_BY_ID[caster.speciesId] : null;
  const ultType = sp?.type ?? 'Normal';
  const ultName = getUltimateMoveName(ultType);
  const logs = [...battle.logs];
  logs.push(tLog(`¡${caster.name} libera su Magia Definitiva: ${ultName}!`, 'capture'));

  let nextUnits = [...battle.units];
  let hitCount = 0;
  const ultTargets: TacticalVfxCue['targets'] = [];

  nextUnits = nextUnits
    .map((u) => {
      if (canUnitAttackUnit(caster, u) && manhattan(caster.x, caster.y, u.x, u.y) <= 3) {
        hitCount++;
        const dmg = Math.max(16, Math.round(caster.attack * 2.1));
        const rem = Math.max(0, u.hp - dmg);
        logs.push(tLog(`${ultName} impacta a ${u.name} (-${dmg} PS)!`, 'player'));
        ultTargets.push({
          unitId: u.unitId,
          x: u.x,
          y: u.y,
          damage: dmg,
          effectiveness: 1.5,
          angleZone: 'front',
        });
        return { ...u, hp: rem };
      }
      return u;
    })
    .filter((u) => u.hp > 0 || u.isRuler);

  if (hitCount === 0) {
    // Hit nearest valid non-Ruler enemy anywhere on board if none within 3 tiles
    const enemies = nextUnits.filter((u) => canUnitAttackUnit(caster, u));
    if (enemies.length > 0) {
      const target = enemies[0];
      const dmg = Math.max(16, Math.round(caster.attack * 2.0));
      logs.push(tLog(`${ultName} alcanza a ${target.name} a distancia (-${dmg} PS)!`, 'player'));
      ultTargets.push({
        unitId: target.unitId,
        x: target.x,
        y: target.y,
        damage: dmg,
        effectiveness: 1.5,
        angleZone: 'front',
      });
      nextUnits = nextUnits
        .map((u) => (u.unitId === target.unitId ? { ...u, hp: Math.max(0, u.hp - dmg) } : u))
        .filter((u) => u.hp > 0 || u.isRuler);
    }
  }

  const ultCue = nextVfxCue({
    kind: 'ultimate',
    moveId: `ult_${ultType.toLowerCase()}`,
    moveName: ultName,
    moveType: ultType,
    attackerUnitId: caster.unitId,
    attackerX: caster.x,
    attackerY: caster.y,
    isRuler: false,
    targets: ultTargets,
  });

  let nextBattle: BattleState = {
    ...battle,
    units: nextUnits,
    actionMode: 'idle',
    lastVfxCue: ultCue,
    vfxQueue: [...(battle.vfxQueue ?? []).slice(-6), ultCue],
  };

  // Immediately crystallizes into Inherited Seed!
  const rebornRes = handleCreatureDefeatOrExpiry(state, nextBattle, caster, 'lifespan', logs);
  nextBattle = checkBattleResolution(rebornRes.nextBattle, logs);
  return { ...rebornRes.nextState, battle: nextBattle };
}

export function usePotionTactical(state: GameState, targetUnitId?: string): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command' || state.inventory.potions <= 0) return state;

  const ruler = battle.units.find((u) => u.team === 'player' && u.isRuler && u.hp > 0);
  if (!ruler || ruler.ap < 1) return state;

  const target = targetUnitId
    ? battle.units.find((u) => u.unitId === targetUnitId && u.team === 'player' && u.hp > 0)
    : battle.units.find((u) => u.unitId === battle.selectedUnitId && u.team === 'player' && u.hp > 0) ?? ruler;

  if (!target || target.hp >= target.maxHp || manhattan(ruler.x, ruler.y, target.x, target.y) > 2) {
    return state;
  }

  const healed = Math.min(target.maxHp, target.hp + 18);
  const nextUnits = battle.units.map((u) => {
    if (u.unitId === target.unitId) return { ...u, hp: healed };
    if (u.unitId === ruler.unitId) return { ...u, ap: Math.max(0, u.ap - 1), hasActed: true };
    return u;
  });

  const healCue = nextVfxCue({
    kind: 'heal',
    moveId: 'pocion',
    moveName: 'Poción Vital',
    moveType: 'Planta',
    attackerUnitId: ruler.unitId,
    attackerX: ruler.x,
    attackerY: ruler.y,
    isRuler: true,
    targets: [
      {
        unitId: target.unitId,
        x: target.x,
        y: target.y,
        damage: 0,
        effectiveness: 1,
        angleZone: 'front',
      },
    ],
  });

  return {
    ...state,
    inventory: { ...state.inventory, potions: state.inventory.potions - 1 },
    battle: {
      ...battle,
      units: nextUnits,
      actionMode: 'idle',
      logs: [
        ...battle.logs,
        tLog(`Usaste Poción en ${target.name} (PS ${healed}/${target.maxHp}, -1 AP).`, 'player'),
      ].slice(-6),
      lastVfxCue: healCue,
      vfxQueue: [...(battle.vfxQueue ?? []).slice(-6), healCue],
    },
  };
}

export function endPlayerTacticalTurn(state: GameState): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command') return state;

  const logs = [...battle.logs, tLog(`Fin del turno ${battle.turnCount}. Turno enemigo...`, 'system')];
  return {
    ...state,
    battle: {
      ...battle,
      activeTeam: 'enemy',
      phase: 'enemy_turn',
      actionMode: 'idle',
      units: battle.units.map((u) =>
        u.team === 'enemy' ? { ...u, ap: u.maxAp, hasActed: false } : u
      ),
      logs: logs.slice(-6),
    },
  };
}

function hatchOrbsForTeam(
  battle: BattleState,
  team: 'player' | 'enemy',
  logs: BattleLogEntry[]
): { units: TacticalUnit[]; orbs: TacticalOrb[] } {
  const nextOrbs: TacticalOrb[] = [];
  const nextUnits = [...battle.units];

  for (const orb of battle.orbs) {
    if (orb.team !== team) {
      nextOrbs.push(orb);
      continue;
    }
    const rem = orb.hatchTurnsLeft - 1;
    if (rem <= 0) {
      const hatchedUnit = creatureToTacticalUnit(
        orb.creature,
        team,
        orb.x,
        orb.y,
        team === 'player' ? 'N' : 'S'
      );
      nextUnits.push(hatchedUnit);
      logs.push(
        tLog(
          `¡El orbe en (${orb.x + 1},${orb.y + 1}) eclosionó en ${hatchedUnit.name}!`,
          team === 'player' ? 'player' : 'enemy'
        )
      );
    } else {
      nextOrbs.push({ ...orb, hatchTurnsLeft: rem });
    }
  }

  return { units: nextUnits, orbs: nextOrbs };
}

export function runEnemyTacticalTurn(state: GameState, rngRoll = 0.94): GameState {
  if (!state.battle || state.battle.phase !== 'enemy_turn') return state;
  let battle: BattleState = state.battle;

  const logs = [...battle.logs];
  let nextState = state;

  // Hatch any enemy orbs first
  const hatchedEnemy = hatchOrbsForTeam(battle, 'enemy', logs);
  battle = { ...battle, units: hatchedEnemy.units, orbs: hatchedEnemy.orbs };

  const enemyIds = battle.units.filter((u) => u.team === 'enemy' && u.hp > 0).map((u) => u.unitId);

  for (const eId of enemyIds) {
    const enemy: TacticalUnit | undefined = battle.units.find((u) => u.unitId === eId);
    if (!enemy || enemy.hp <= 0) continue;

    type AiTarget =
      | { kind: 'unit'; x: number; y: number; unit: TacticalUnit }
      | { kind: 'orb'; x: number; y: number; orb: TacticalOrb };

    const validUnitTargets: AiTarget[] = battle.units
      .filter((u) => canUnitAttackUnit(enemy, u))
      .map((u) => ({ kind: 'unit' as const, x: u.x, y: u.y, unit: u }));
    const validOrbTargets: AiTarget[] = battle.orbs
      .filter((o) => canUnitAttackOrb(enemy, o))
      .map((o) => ({ kind: 'orb' as const, x: o.x, y: o.y, orb: o }));

    const targets: AiTarget[] = [...validUnitTargets, ...validOrbTargets];
    if (targets.length === 0) continue;

    targets.sort(
      (a, b) =>
        manhattan(enemy.x, enemy.y, a.x, a.y) - manhattan(enemy.x, enemy.y, b.x, b.y)
    );
    const primaryTarget = targets[0];

    let curX = enemy.x;
    let curY = enemy.y;
    let curAp = enemy.ap;
    const usableMoves = enemy.moves
      .map((slot) => ({ slot, def: MOVES_DB[slot.moveId] ?? MOVES_DB.placaje }))
      .filter((m) => m.slot.currentPp > 0 && m.def.apCost <= curAp);
    const preferredMove =
      usableMoves.slice().sort((a, b) => b.def.range - a.def.range || b.def.power - a.def.power)[0] ??
      { slot: enemy.moves[0], def: MOVES_DB[enemy.moves[0]?.moveId ?? 'placaje'] ?? MOVES_DB.placaje };

    // Step toward target if outside preferred range and AP allows
    const distBefore = manhattan(curX, curY, primaryTarget.x, primaryTarget.y);
    if (distBefore > preferredMove.def.range && curAp >= 1) {
      const reachable = getReachableTiles({ ...battle, units: battle.units }, enemy);
      let bestTile: { x: number; y: number; score: number } | null = null;
      for (const [key, stepDist] of reachable.entries()) {
        if (curAp - stepDist < 0) continue;
        const [tx, ty] = key.split(',').map(Number);
        const distAfter = manhattan(tx, ty, primaryTarget.x, primaryTarget.y);
        // Prefer getting within attack range with >=2 AP remaining
        const canAttackFromHere =
          distAfter <= preferredMove.def.range && curAp - stepDist >= preferredMove.def.apCost ? -10 : 0;
        const score = distAfter + canAttackFromHere;
        if (!bestTile || score < bestTile.score) {
          bestTile = { x: tx, y: ty, score };
        }
      }
      if (bestTile) {
        const steps = reachable.get(`${bestTile.x},${bestTile.y}`) ?? 1;
        curX = bestTile.x;
        curY = bestTile.y;
        curAp = Math.max(0, curAp - steps);
      }
    }

    const facing = getFacingToward(curX, curY, primaryTarget.x, primaryTarget.y);
    battle = {
      ...battle,
      units: battle.units.map((u) =>
        u.unitId === enemy.unitId ? { ...u, x: curX, y: curY, facing, ap: curAp } : u
      ),
    };

    // Pick strongest move able to hit from current position and AP
    const distNow = manhattan(curX, curY, primaryTarget.x, primaryTarget.y);
    const readyMove =
      enemy.moves
        .map((slot) => ({ slot, def: MOVES_DB[slot.moveId] ?? MOVES_DB.placaje }))
        .filter((m) => m.slot.currentPp > 0 && m.def.apCost <= curAp && distNow <= m.def.range)
        .sort((a, b) => b.def.power - a.def.power)[0] ?? null;

    if (readyMove) {
      const moveDef = readyMove.def;
      if (primaryTarget.kind === 'orb') {
        const orbDmg = Math.max(8, Math.round(enemy.attack * 1.1));
        const remHp = Math.max(0, primaryTarget.orb.hp - orbDmg);
        logs.push(
          tLog(
            `${enemy.name} golpeó tu orbe de ${primaryTarget.orb.creature.nickname} (-${orbDmg} PS)!`,
            'enemy'
          )
        );
        const enemyOrbCue = nextVfxCue({
          kind: 'attack',
          moveId: moveDef.id,
          moveName: moveDef.name,
          moveType: moveDef.type,
          attackerUnitId: enemy.unitId,
          attackerX: curX,
          attackerY: curY,
          isRuler: enemy.isRuler,
          targets: [
            {
              x: primaryTarget.orb.x,
              y: primaryTarget.orb.y,
              damage: orbDmg,
              effectiveness: 1,
              angleZone: 'front',
            },
          ],
        });
        battle = {
          ...battle,
          orbs: battle.orbs
            .map((o) => (o.orbId === primaryTarget.orb.orbId ? { ...o, hp: remHp } : o))
            .filter((o) => o.hp > 0),
          lastVfxCue: enemyOrbCue,
          vfxQueue: [...(battle.vfxQueue ?? []).slice(-6), enemyOrbCue],
        };
      } else {
        const targetUnit = primaryTarget.unit;
        const angle = getAttackAngleInfo(curX, curY, targetUnit.x, targetUnit.y, targetUnit.facing);
        // Check Leal bodyguard aura if near player ruler
        const playerRuler = battle.units.find((u) => u.team === 'player' && u.isRuler && u.hp > 0);
        const lealGuard =
          !targetUnit.isRuler &&
          targetUnit.temperament === 'Leal' &&
          playerRuler &&
          manhattan(targetUnit.x, targetUnit.y, playerRuler.x, playerRuler.y) <= 2
            ? 0.85
            : 1.0;
        const unescortedBonus = getUnescortedRulerBonus(battle, targetUnit);

        const { damage, effectiveness } = calculateMoveDamage(
          enemy,
          targetUnit,
          moveDef,
          rngRoll,
          angle.multiplier * lealGuard * unescortedBonus
        );

        const nextHp = Math.max(0, targetUnit.hp - damage);
        const note = [
          angle.label,
          unescortedBonus >= 1.5 ? 'Duelo final' : unescortedBonus > 1 ? 'Sin escolta' : '',
        ]
          .filter(Boolean)
          .join(', ');
        logs.push(
          tLog(
            `${enemy.name} atacó a ${targetUnit.name} con ${moveDef.name} (-${damage} PS${note ? `, ${note}` : ''}).`,
            'enemy'
          )
        );

        const enemyAttackCue = nextVfxCue({
          kind: 'attack',
          moveId: moveDef.id,
          moveName: moveDef.name,
          moveType: moveDef.type,
          attackerUnitId: enemy.unitId,
          attackerX: curX,
          attackerY: curY,
          isRuler: enemy.isRuler,
          targets: [
            {
              unitId: targetUnit.unitId,
              x: targetUnit.x,
              y: targetUnit.y,
              damage,
              effectiveness,
              angleZone: angle.zone,
            },
          ],
        });

        battle = {
          ...battle,
          units: battle.units.map((u) =>
            u.unitId === targetUnit.unitId ? { ...u, hp: nextHp } : u
          ),
          lastVfxCue: enemyAttackCue,
          vfxQueue: [...(battle.vfxQueue ?? []).slice(-6), enemyAttackCue],
        };

        if (nextHp <= 0) {
          if (targetUnit.isRuler) {
            break;
          }
          const reborn = handleCreatureDefeatOrExpiry(nextState, battle, targetUnit, 'defeated', logs);
          nextState = reborn.nextState;
          battle = reborn.nextBattle;
        }
      }
    }
  }

  // Check if player lost before starting next player turn
  const resolved = checkBattleResolution(battle, logs);
  if (resolved.phase !== 'enemy_turn') {
    return { ...nextState, battle: resolved };
  }

  // Start next Player Turn: hatch player orbs and refresh AP
  const hatchedPlayer = hatchOrbsForTeam(resolved, 'player', logs);
  const refreshedUnits = hatchedPlayer.units.map((u) =>
    u.team === 'player' ? { ...u, ap: u.maxAp, hasActed: false } : u
  );

  const playerLead =
    refreshedUnits.find((u) => u.team === 'player' && !u.isRuler && u.hp > 0) ??
    refreshedUnits.find((u) => u.team === 'player' && u.isRuler);

  return {
    ...nextState,
    battle: {
      ...resolved,
      units: refreshedUnits,
      orbs: hatchedPlayer.orbs,
      activeTeam: 'player',
      phase: 'command',
      turnCount: resolved.turnCount + 1,
      selectedUnitId: playerLead?.unitId ?? null,
      actionMode: 'idle',
      logs: logs.slice(-6),
    },
  };
}
