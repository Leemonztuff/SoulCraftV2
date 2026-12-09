/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceDialogue,
  chooseStarter,
  collectStarterSupplies,
  createInitialGameState,
  findNearestInteractable,
  finishBattle,
  interactWithTarget,
  startWildEncounter,
  stepPlayerMovement,
  transitionToMap,
} from './engine';
import {
  WORLD_MAPS,
  isPointInTallGrass,
  isWorldPositionWalkable,
  sampleTerrainWorldZ,
} from './maps';
import { MOVES_DB } from './pokedexData';
import {
  attackWithTacticalUnit,
  canUnitAttackUnit,
  endPlayerTacticalTurn,
  getReachableTiles,
  moveTacticalUnit,
  runEnemyTacticalTurn,
  selectTacticalUnit,
  setTacticalActionMode,
} from './tacticalBattle';

function winTacticalBattleFast(initialState: ReturnType<typeof createInitialGameState>) {
  let state = initialState;
  let safety = 0;
  while (state.battle && state.battle.phase !== 'victory' && state.battle.phase !== 'defeat' && safety < 50) {
    if (state.battle.phase === 'enemy_turn') {
      state = runEnemyTacticalTurn(state, 0.9);
      safety++;
      continue;
    }

    const battle = state.battle;
    const playerUnits = battle.units.filter((u) => u.team === 'player' && u.hp > 0);
    if (playerUnits.length === 0) break;

    let acted = false;
    for (const pu of playerUnits) {
      if (pu.ap < 2) continue;
      const validTargets = battle.units
        .filter((u) => u.hp > 0 && canUnitAttackUnit(pu, u))
        .sort((a, b) => {
          if (pu.isRuler && a.isRuler !== b.isRuler) return a.isRuler ? -1 : 1;
          const da = Math.abs(pu.x - a.x) + Math.abs(pu.y - a.y);
          const db = Math.abs(pu.x - b.x) + Math.abs(pu.y - b.y);
          return da - db;
        });
      const enemyTarget = validTargets[0];
      if (!enemyTarget) continue;

      state = selectTacticalUnit(state, pu.unitId);
      const bestMoveIdx = pu.moves.findIndex(
        (m) => m.currentPp > 0 && (MOVES_DB[m.moveId]?.apCost ?? 2) <= pu.ap && (MOVES_DB[m.moveId]?.range ?? 1) >= 2
      );
      const moveIdx = bestMoveIdx >= 0 ? bestMoveIdx : 0;
      const moveDef = MOVES_DB[pu.moves[moveIdx]?.moveId ?? ''];
      const moveRange = moveDef?.range ?? 1;
      const dist = Math.abs(pu.x - enemyTarget.x) + Math.abs(pu.y - enemyTarget.y);
      if (dist <= moveRange && pu.ap >= (moveDef?.apCost ?? 2)) {
        state = setTacticalActionMode(state, 'attack', { moveIndex: moveIdx });
        const afterAtk = attackWithTacticalUnit(state, enemyTarget.x, enemyTarget.y, 1.0);
        if (afterAtk !== state) {
          state = afterAtk;
          acted = true;
          break;
        }
      }
      // Move closer toward enemyTarget using reachable tiles
      const reachable = Array.from(getReachableTiles(battle, pu).keys())
        .map((k) => {
          const [rx, ry] = k.split(',').map(Number);
          return { rx, ry, d: Math.abs(rx - enemyTarget.x) + Math.abs(ry - enemyTarget.y) };
        })
        .filter((c) => c.d < dist)
        .sort((a, b) => a.d - b.d);
      if (reachable.length > 0) {
        const moved = moveTacticalUnit(state, reachable[0].rx, reachable[0].ry);
        if (moved !== state) {
          state = moved;
          acted = true;
          break;
        }
      }
    }

    if (!acted) {
      state = endPlayerTacticalTurn(state);
    }
    safety++;
  }
  return state;
}

test('Vertical slice full tactical progression: guide -> starter -> seeds/solutions -> tactical rival duel -> Route 1 -> tall grass battle & loot drops', () => {
  let state = createInitialGameState();
  assert.equal(state.questStage, 'talk_guide');
  assert.equal(state.player.mapId, 'pueblo_brisa');
  assert.equal(state.party.length, 0);

  // 1. Move near Prof. Roble and talk
  const prof = WORLD_MAPS.pueblo_brisa.npcs.find((n) => n.id === 'npc_profesor')!;
  state = {
    ...state,
    player: { ...state.player, worldX: prof.worldX, worldY: prof.worldY - 60 },
  };
  const nearProf = findNearestInteractable(state);
  assert.ok(nearProf);
  assert.equal(nearProf.id, 'npc_profesor');

  state = interactWithTarget(state, nearProf);
  assert.ok(state.dialogue);
  state = advanceDialogue(state);
  assert.ok(state.dialogue);
  state = advanceDialogue(state);
  assert.equal(state.dialogue, null);
  assert.equal(state.questStage, 'choose_starter');

  // 2. Choose one of 3 starters (Pyrokit)
  state = chooseStarter(state, 'pyrokit');
  assert.equal(state.party.length, 1);
  assert.equal(state.party[0].speciesId, 'pyrokit');
  assert.equal(state.pokedex.pyrokit.caught, true);
  assert.equal(state.questStage, 'acquire_items');

  // 3. Acquire items (Seeds, Solutions, Potions, Gold)
  state = collectStarterSupplies(state);
  assert.ok(state.inventory.seeds.semilla_brasa >= 1);
  assert.ok(state.inventory.solutions.sol_vital >= 1);
  assert.equal(state.inventory.potions, 3);
  assert.equal(state.questStage, 'rival_battle');

  // 4. Challenge Mirror NPC in Tactical 7x7 Grid Battle
  const rival = WORLD_MAPS.pueblo_brisa.npcs.find((n) => n.id === 'npc_rival_espejo')!;
  state = {
    ...state,
    player: { ...state.player, worldX: rival.worldX, worldY: rival.worldY - 60 },
  };
  const nearRival = findNearestInteractable(state);
  assert.ok(nearRival);
  assert.equal(nearRival.id, 'npc_rival_espejo');

  state = interactWithTarget(state, nearRival);
  assert.ok(state.dialogue);
  state = advanceDialogue(state); // starts tactical battle!
  assert.ok(state.battle);
  assert.equal(state.battle.kind, 'rival_mirror');
  assert.equal(state.battle.gridWidth, 7);

  state = winTacticalBattleFast(state);
  assert.equal(state.battle?.phase, 'victory');
  state = finishBattle(state);
  assert.equal(state.defeatedRival, true);
  assert.equal(state.questStage, 'discover_route_1');
  if (state.dialogue) {
    state = advanceDialogue(state);
  }

  // 5. Discover Route 1 Norte
  state = transitionToMap(state, 'ruta_1_norte');
  assert.equal(state.player.mapId, 'ruta_1_norte');
  assert.ok(state.discoveredMaps.includes('ruta_1_norte'));
  assert.equal(state.questStage, 'wild_encounter');

  // 6. Step into tall grass -> tactical wild encounter -> victory drops seeds & solutions!
  const grass = WORLD_MAPS.ruta_1_norte.tallGrass[0];
  const gx = (grass.minX + grass.maxX) / 2;
  const gy = (grass.minY + grass.maxY) / 2;
  assert.ok(isPointInTallGrass(WORLD_MAPS.ruta_1_norte, gx, gy));

  const beforeTotalSeeds = Object.values(state.inventory.seeds).reduce((a, b) => a + b, 0);
  const beforeTotalSolutions = Object.values(state.inventory.solutions).reduce((a, b) => a + b, 0);

  state = stepPlayerMovement(state, gx, gy, Math.PI / 2, 220);
  assert.ok(state.battle);
  assert.equal(state.battle.kind, 'wild');

  state = winTacticalBattleFast(state);
  assert.equal(state.battle?.phase, 'victory');
  state = finishBattle(state);
  assert.equal(state.battle, null);
  assert.equal(state.firstWildCaught, true);
  assert.equal(state.questStage, 'completed');

  const afterTotalSeeds = Object.values(state.inventory.seeds).reduce((a, b) => a + b, 0);
  const afterTotalSolutions = Object.values(state.inventory.solutions).reduce((a, b) => a + b, 0);
  assert.ok(afterTotalSeeds > beforeTotalSeeds, 'Tall grass battle must drop seeds');
  assert.ok(afterTotalSolutions > beforeTotalSolutions, 'Tall grass battle must drop solutions');
});

test('Map walkability and terrain height sampling keep spawn and paths open', () => {
  const pueblo = WORLD_MAPS.pueblo_brisa;
  assert.equal(isWorldPositionWalkable(pueblo, pueblo.spawnX, pueblo.spawnY), true);
  for (let y = -600; y <= 1100; y += 120) {
    assert.equal(isWorldPositionWalkable(pueblo, 0, y), true, `Expected (0, ${y}) walkable`);
  }
  assert.equal(isWorldPositionWalkable(pueblo, -540, 160), false);

  const z = sampleTerrainWorldZ(pueblo.terrain, 0, 0);
  assert.ok(Number.isFinite(z));

  const ruta = WORLD_MAPS.ruta_1_norte;
  assert.equal(isWorldPositionWalkable(ruta, ruta.spawnX, ruta.spawnY), true);
  const forcedWild = startWildEncounter(
    chooseStarter(createInitialGameState(), 'aquafin'),
    'chispiri'
  );
  const enemyAlpha = forcedWild.battle?.units.find((u) => u.unitId === 'enemy_alpha');
  assert.equal(enemyAlpha?.speciesId, 'chispiri');
});
