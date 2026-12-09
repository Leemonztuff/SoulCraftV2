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
  executeBattleMove,
  findNearestInteractable,
  finishBattle,
  interactWithTarget,
  resolvePokeballCapture,
  stepPlayerMovement,
  throwPokeballInBattle,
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

describe('RPG Vertical Slice Engine', () => {
  it('completes full tutorial -> starter -> supplies -> mirror battle -> Route 1 -> guaranteed catch flow', () => {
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

    // Collect supplies
    state = collectStarterSupplies(state);
    expect(state.inventory.pokeballs).toBe(5);
    expect(state.inventory.potions).toBe(3);
    expect(state.questStage).toBe('rival_battle');

    // Supply chest prompt now updates to Examinar
    state.player.worldX = 240;
    state.player.worldY = -80;
    const chestTarget = findNearestInteractable(state);
    expect(chestTarget?.id).toBe('obj_supply_chest');
    expect(chestTarget?.actionLabel).toBe('Examinar');

    // Battle Mirror Rival
    state.player.worldX = 0;
    state.player.worldY = 700;
    const rivalTarget = findNearestInteractable(state);
    expect(rivalTarget?.id).toBe('npc_rival_espejo');
    state = interactWithTarget(state, rivalTarget!);
    while (state.dialogue) {
      state = advanceDialogue(state);
    }
    expect(state.battle?.kind).toBe('rival_mirror');
    expect(state.battle?.enemy.speciesId).toBe('pyrokit');

    let safety = 0;
    while (state.battle && state.battle.phase === 'command' && safety < 20) {
      state = executeBattleMove(state, 1, 1.0);
      safety++;
    }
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

    // Trigger wild encounter in tall grass and use guaranteed capture
    state.player.worldX = 0;
    state.player.worldY = -120;
    state = stepPlayerMovement(state, 0, 20, Math.PI / 2, 220);
    expect(state.battle?.kind).toBe('wild');
    expect(state.battle?.guaranteedCapture).toBe(true);

    state = throwPokeballInBattle(state, { instantResolve: false });
    expect(state.battle?.phase).toBe('animating_capture');
    state = resolvePokeballCapture(state);
    expect(state.battle?.phase).toBe('caught');
    state = finishBattle(state);
    expect(state.party.length).toBe(2);
    expect(state.questStage).toBe('completed');

    // Potion healing out of battle if damaged
    if (state.party[0].currentHp < state.party[0].maxHp) {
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
