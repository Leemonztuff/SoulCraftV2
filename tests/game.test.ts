/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  advanceDialogue,
  chooseStarter,
  collectStarterSupplies,
  createInitialGameState,
  findNearestInteractable,
  finishBattle,
  interactWithTarget,
  stepPlayerMovement,
  transitionToMap,
  usePotionOutOfBattle,
} from '../src/game/engine';
import {
  WORLD_MAPS,
  cloneTerrainMap,
  isWorldPositionWalkable,
  sampleTerrainWorldZ,
  syncGameMapFromEditor,
} from '../src/game/maps';
import { MOVES_DB } from '../src/game/pokedexData';
import {
  attackWithTacticalUnit,
  canUnitAttackUnit,
  endPlayerTacticalTurn,
  getReachableTiles,
  moveTacticalUnit,
  runEnemyTacticalTurn,
  selectTacticalUnit,
  setTacticalActionMode,
} from '../src/game/tacticalBattle';

function autoWinTactical(initialState: ReturnType<typeof createInitialGameState>) {
  let state = initialState;
  let guard = 0;
  while (
    state.battle &&
    state.battle.phase !== 'victory' &&
    state.battle.phase !== 'defeat' &&
    guard < 50
  ) {
    if (state.battle.phase === 'enemy_turn') {
      state = runEnemyTacticalTurn(state, 0.92);
      guard++;
      continue;
    }

    const battle = state.battle;
    const friendlies = battle.units.filter((u) => u.team === 'player' && u.hp > 0);
    if (friendlies.length === 0) break;

    let didAct = false;
    for (const unit of friendlies) {
      if (unit.ap < 2) continue;
      const validTargets = battle.units
        .filter((u) => u.hp > 0 && canUnitAttackUnit(unit, u))
        .sort((a, b) => {
          if (unit.isRuler && a.isRuler !== b.isRuler) return a.isRuler ? -1 : 1;
          const da = Math.abs(unit.x - a.x) + Math.abs(unit.y - a.y);
          const db = Math.abs(unit.x - b.x) + Math.abs(unit.y - b.y);
          return da - db;
        });
      const enemyTarget = validTargets[0];
      if (!enemyTarget) continue;

      state = selectTacticalUnit(state, unit.unitId);
      const bestMoveIdx = unit.moves.findIndex(
        (m) => m.currentPp > 0 && (MOVES_DB[m.moveId]?.apCost ?? 2) <= unit.ap && (MOVES_DB[m.moveId]?.range ?? 1) >= 2
      );
      const moveIdx = bestMoveIdx >= 0 ? bestMoveIdx : 0;
      const moveDef = MOVES_DB[unit.moves[moveIdx]?.moveId ?? ''];
      const moveRange = moveDef?.range ?? 1;
      const dist = Math.abs(unit.x - enemyTarget.x) + Math.abs(unit.y - enemyTarget.y);
      if (dist <= moveRange && unit.ap >= (moveDef?.apCost ?? 2)) {
        state = setTacticalActionMode(state, 'attack', { moveIndex: moveIdx });
        const afterAtk = attackWithTacticalUnit(state, enemyTarget.x, enemyTarget.y, 1.0);
        if (afterAtk !== state) {
          state = afterAtk;
          didAct = true;
          break;
        }
      }
      const reachable = Array.from(getReachableTiles(battle, unit).keys())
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
          didAct = true;
          break;
        }
      }
    }

    if (!didAct) {
      state = endPlayerTacticalTurn(state);
    }
    guard++;
  }
  return state;
}

describe('RPG Vertical Slice Engine (Monster Seed Tactical)', () => {
  it('completes full tutorial -> starter -> supplies -> tactical mirror battle -> Route 1 -> tall grass drops', () => {
    let state = createInitialGameState();
    expect(state.questStage).toBe('talk_guide');

    // Talk to Prof. Roble
    state.player.worldX = 0;
    state.player.worldY = -280;
    const profTarget = findNearestInteractable(state);
    expect(profTarget?.id).toBe('npc_profesor');
    state = interactWithTarget(state, profTarget!);
    while (state.dialogue) {
      state = advanceDialogue(state);
    }
    expect(state.questStage).toBe('choose_starter');

    // Choose starter
    state = chooseStarter(state, 'pyrokit');
    expect(state.party.length).toBe(1);
    expect(state.questStage).toBe('acquire_items');

    // Starter table prompt now updates to Examinar
    state.player.worldX = -240;
    state.player.worldY = -80;
    const tableTarget = findNearestInteractable(state);
    expect(tableTarget?.id).toBe('obj_starter_table');
    expect(tableTarget?.actionLabel).toBe('Examinar');

    // Collect supplies (Seeds + Solutions + Potions)
    state = collectStarterSupplies(state);
    expect(state.inventory.seeds.semilla_brasa).toBeGreaterThanOrEqual(1);
    expect(state.inventory.solutions.sol_vital).toBeGreaterThanOrEqual(1);
    expect(state.inventory.potions).toBe(3);
    expect(state.questStage).toBe('rival_battle');

    // Incubator interactable present near tienda_01
    state.player.worldX = 390;
    state.player.worldY = 100;
    const incTarget = findNearestInteractable(state);
    expect(incTarget?.id).toBe('obj_incubator');

    // Battle Mirror Rival on 7x7 Tactical Grid
    state.player.worldX = 0;
    state.player.worldY = 700;
    const rivalTarget = findNearestInteractable(state);
    expect(rivalTarget?.id).toBe('npc_rival_espejo');
    state = interactWithTarget(state, rivalTarget!);
    while (state.dialogue) {
      state = advanceDialogue(state);
    }
    expect(state.battle?.kind).toBe('rival_mirror');
    expect(state.battle?.gridWidth).toBe(7);

    state = autoWinTactical(state);
    expect(state.battle?.phase).toBe('victory');
    state = finishBattle(state);
    while (state.dialogue) {
      state = advanceDialogue(state);
    }
    expect(state.questStage).toBe('discover_route_1');

    // Discover Ruta 1 Norte
    state = transitionToMap(state, 'ruta_1_norte');
    expect(state.discoveredMaps).toContain('ruta_1_norte');
    expect(state.questStage).toBe('wild_encounter');

    // Trigger wild tactical encounter in tall grass -> win -> drops seeds & solutions
    const seedsBefore = Object.values(state.inventory.seeds).reduce((a, b) => a + b, 0);
    const solsBefore = Object.values(state.inventory.solutions).reduce((a, b) => a + b, 0);

    state.player.worldX = 0;
    state.player.worldY = -120;
    state = stepPlayerMovement(state, 0, 20, Math.PI / 2, 220);
    expect(state.battle?.kind).toBe('wild');

    state = autoWinTactical(state);
    expect(state.battle?.phase).toBe('victory');
    state = finishBattle(state);
    expect(state.questStage).toBe('completed');

    const seedsAfter = Object.values(state.inventory.seeds).reduce((a, b) => a + b, 0);
    const solsAfter = Object.values(state.inventory.solutions).reduce((a, b) => a + b, 0);
    expect(seedsAfter).toBeGreaterThan(seedsBefore);
    expect(solsAfter).toBeGreaterThan(solsBefore);

    // Potion healing out of battle if damaged (or skip if starter crystallized into a Reborn Seed)
    if (state.party[0] && state.party[0].currentHp < state.party[0].maxHp) {
      const beforePotions = state.inventory.potions;
      state = usePotionOutOfBattle(state, 0);
      expect(state.inventory.potions).toBe(beforePotions - 1);
    }
  });

  it('keeps spawns walkable and samples finite terrain Z', () => {
    for (const def of Object.values(WORLD_MAPS)) {
      expect(isWorldPositionWalkable(def, def.spawnX, def.spawnY)).toBe(true);
      expect(Number.isFinite(sampleTerrainWorldZ(def.terrain, def.spawnX, def.spawnY))).toBe(true);
    }
  });

  it('clones and syncs game map terrain and props from the editor cleanly', () => {
    const originalTerrain = cloneTerrainMap(WORLD_MAPS.pueblo_brisa.terrain);
    const originalProps = WORLD_MAPS.pueblo_brisa.props.map((p) => ({ ...p }));

    const draft = cloneTerrainMap(WORLD_MAPS.pueblo_brisa.terrain);
    draft.vertices[0].groundHeight += 120;
    expect(WORLD_MAPS.pueblo_brisa.terrain.vertices[0].groundHeight).toBe(
      originalTerrain.vertices[0].groundHeight
    );

    const nextProps = [
      ...originalProps,
      { slotName: 'roca_01', worldX: 120, worldY: -120, rotationDeg: 0, scale: 1 },
      {
        slotName: null,
        customName: 'custom_tower.glb',
        worldX: 40,
        worldY: -360,
        rotationDeg: 45,
        scale: 1.5,
        scaleXYZ: [1.5, 1.5, 2.0] as [number, number, number],
        player: 0,
      },
      {
        slotName: null,
        proceduralId: 'watch_tower',
        worldX: -90,
        worldY: -320,
        rotationDeg: 90,
        scale: 1.2,
        scaleXYZ: [1.2, 1.2, 1.2] as [number, number, number],
        player: 0,
      },
    ];
    syncGameMapFromEditor('pueblo_brisa', draft, nextProps);
    expect(WORLD_MAPS.pueblo_brisa.terrain.vertices[0].groundHeight).toBe(draft.vertices[0].groundHeight);
    expect(WORLD_MAPS.pueblo_brisa.props.length).toBe(originalProps.length + 3);
    const customSaved = WORLD_MAPS.pueblo_brisa.props.find((p) => p.customName === 'custom_tower.glb');
    expect(customSaved?.scaleXYZ).toEqual([1.5, 1.5, 2.0]);
    const procSaved = WORLD_MAPS.pueblo_brisa.props.find((p) => p.proceduralId === 'watch_tower');
    expect(procSaved?.worldX).toBe(-90);

    // Restore original map cleanly
    syncGameMapFromEditor('pueblo_brisa', originalTerrain, originalProps);
  });
});
