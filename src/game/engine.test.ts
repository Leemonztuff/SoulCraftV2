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
  executeBattleMove,
  findNearestInteractable,
  finishBattle,
  interactWithTarget,
  resolvePokeballCapture,
  startWildEncounter,
  stepPlayerMovement,
  throwPokeballInBattle,
  transitionToMap,
  usePotionInBattle,
} from './engine';
import {
  WORLD_MAPS,
  isPointInTallGrass,
  isWorldPositionWalkable,
  sampleTerrainWorldZ,
} from './maps';

test('Vertical slice full progression: guide -> starter -> items -> mirror battle -> Route 1 -> guaranteed capture', () => {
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

  // 3. Acquire items (Pokeball x5, Potion x3)
  state = collectStarterSupplies(state);
  assert.equal(state.inventory.pokeballs, 5);
  assert.equal(state.inventory.potions, 3);
  assert.equal(state.questStage, 'rival_battle');

  // 4. Challenge Mirror NPC (1v1)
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
  state = advanceDialogue(state); // starts battle!
  assert.ok(state.battle);
  assert.equal(state.battle.kind, 'rival_mirror');
  assert.equal(state.battle.enemy.speciesId, 'pyrokit');

  // Fight using moves and a potion until victory
  let safety = 0;
  while (state.battle && state.battle.phase === 'command' && safety < 20) {
    if (state.party[0].currentHp <= 10 && state.inventory.potions > 0) {
      state = usePotionInBattle(state);
    } else {
      state = executeBattleMove(state, 0, 1.0);
    }
    safety++;
  }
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
  assert.ok(state.bannerMessage?.title.includes('Ruta 1 Norte'));

  // 6. Step into tall grass -> first wild encounter -> guaranteed capture
  const grass = WORLD_MAPS.ruta_1_norte.tallGrass[0];
  const gx = (grass.minX + grass.maxX) / 2;
  const gy = (grass.minY + grass.maxY) / 2;
  assert.ok(isPointInTallGrass(WORLD_MAPS.ruta_1_norte, gx, gy));

  state = stepPlayerMovement(state, gx, gy, Math.PI / 2, 220);
  assert.ok(state.battle);
  assert.equal(state.battle.kind, 'wild');
  assert.equal(state.battle.guaranteedCapture, true);
  assert.equal(state.pokedex[state.battle.enemy.speciesId].seen, true);

  state = throwPokeballInBattle(state, { instantResolve: false });
  assert.equal(state.battle?.phase, 'animating_capture');
  state = resolvePokeballCapture(state);
  assert.equal(state.battle?.phase, 'caught');
  assert.equal(state.firstWildCaught, true);
  assert.equal(state.questStage, 'completed');
  assert.equal(state.party.length, 2);
  assert.equal(state.inventory.pokeballs, 4);
  assert.equal(state.pokedex[state.battle!.enemy.speciesId].caught, true);

  state = finishBattle(state);
  assert.equal(state.battle, null);
});

test('Map walkability and terrain height sampling keep spawn and paths open', () => {
  const pueblo = WORLD_MAPS.pueblo_brisa;
  assert.equal(isWorldPositionWalkable(pueblo, pueblo.spawnX, pueblo.spawnY), true);
  // Central road all the way up to gate is walkable
  for (let y = -600; y <= 1100; y += 120) {
    assert.equal(isWorldPositionWalkable(pueblo, 0, y), true, `Expected (0, ${y}) walkable`);
  }
  // Inside lab building collider is blocked
  assert.equal(isWorldPositionWalkable(pueblo, -540, 160), false);

  const z = sampleTerrainWorldZ(pueblo.terrain, 0, 0);
  assert.ok(Number.isFinite(z));

  const ruta = WORLD_MAPS.ruta_1_norte;
  assert.equal(isWorldPositionWalkable(ruta, ruta.spawnX, ruta.spawnY), true);
  const forcedWild = startWildEncounter(
    chooseStarter(createInitialGameState(), 'aquafin'),
    'chispiri'
  );
  assert.equal(forcedWild.battle?.enemy.speciesId, 'chispiri');
});
