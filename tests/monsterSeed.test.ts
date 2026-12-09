/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { incubateSeed, previewIncubation, rebirthCreatureInParty } from '../src/game/alchemy';
import {
  chooseStarter,
  collectStarterSupplies,
  createInitialGameState,
  finishBattle,
  startRivalBattle,
} from '../src/game/engine';
import {
  buildBattleArenaSceneData,
  tacticalCellToWorld,
  worldToTacticalCell,
} from '../src/game/battleArenaMap';
import { createCreatureInstance } from '../src/game/pokedexData';
import {
  attackWithTacticalUnit,
  canUnitAttackOrb,
  canUnitAttackUnit,
  createRivalTacticalBattle,
  createWildTacticalBattle,
  endPlayerTacticalTurn,
  getAttackAngleInfo,
  getUnescortedRulerBonus,
  getValidAttackTargets,
  hasRemainingSouldolls,
  runEnemyTacticalTurn,
  selectTacticalUnit,
  setTacticalActionMode,
  summonOrbOnTile,
  triggerUltimateMagic,
} from '../src/game/tacticalBattle';

describe('Monster Seed Mechanics (Tactical Grid, Alchemy, Rebirth)', () => {
  it('calculates directional facing multipliers for Front (1.0), Flank (1.25), and Back (1.5)', () => {
    // Defender at (3,3) facing North (N -> looking at y=2)
    expect(getAttackAngleInfo(3, 2, 3, 3, 'N').zone).toBe('front');
    expect(getAttackAngleInfo(3, 2, 3, 3, 'N').multiplier).toBe(1.0);

    expect(getAttackAngleInfo(4, 3, 3, 3, 'N').zone).toBe('flank');
    expect(getAttackAngleInfo(4, 3, 3, 3, 'N').multiplier).toBe(1.25);

    expect(getAttackAngleInfo(3, 4, 3, 3, 'N').zone).toBe('back');
    expect(getAttackAngleInfo(3, 4, 3, 3, 'N').multiplier).toBe(1.5);
  });

  it('incubates seeds with Temperature (1-9) and Solutions, and supports Rebirth into Gen+1 Seed', () => {
    let state = chooseStarter(createInitialGameState(), 'pyrokit');
    state = collectStarterSupplies(state);

    // Resonant Fire Seed at Temp 8 + Solución Ígnea
    const preview = previewIncubation(state, {
      seedId: 'semilla_brasa',
      solutionId: 'sol_furia',
      temperature: 8,
    });
    expect(preview?.speciesId).toBe('pyrokit');
    expect(preview?.resonant).toBe(true);
    expect(preview?.temperament).toBe('Audaz');

    const hatchRes = incubateSeed(state, {
      seedId: 'semilla_brasa',
      solutionId: 'sol_furia',
      temperature: 8,
    });
    expect(hatchRes.error).toBeUndefined();
    expect(hatchRes.hatched?.generation).toBe(1);
    state = hatchRes.nextState;
    expect(state.party.length).toBe(2);

    // Rebirth the first creature into an Inherited Seed
    const rebirthRes = rebirthCreatureInParty(state, 0);
    expect(rebirthRes.error).toBeUndefined();
    expect(rebirthRes.seed).not.toBeNull();
    state = rebirthRes.nextState;
    expect(state.party.length).toBe(1);
    expect(state.inventory.inheritedSeeds.length).toBe(1);

    // Incubate the Inherited Seed -> produces Gen 2 creature with inherited stats
    const gen2Hatch = incubateSeed(state, {
      inheritedSeedId: state.inventory.inheritedSeeds[0].id,
      solutionId: 'sol_vital',
      temperature: 5,
    });
    expect(gen2Hatch.hatched?.generation).toBe(2);
    expect(gen2Hatch.nextState.inventory.inheritedSeeds.length).toBe(0);
    expect(gen2Hatch.nextState.party.length).toBe(2);
  });

  it('summons an Orb on the tactical grid and hatches it on the next player turn', () => {
    let state = chooseStarter(createInitialGameState(), 'aquafin');
    state = collectStarterSupplies(state);
    state = incubateSeed(state, {
      seedId: 'semilla_brote',
      solutionId: null,
      temperature: 5,
    }).nextState;

    expect(state.party.length).toBe(2);
    state = startRivalBattle(state);
    expect(state.battle?.reservePartyUids.length).toBe(1);

    // Select Player Ruler at (3,6) and summon Orb at (4,6)
    state = selectTacticalUnit(state, 'player_ruler');
    state = setTacticalActionMode(state, 'summon', {
      reserveUid: state.battle!.reservePartyUids[0],
    });
    state = summonOrbOnTile(state, 4, 6);
    expect(state.battle?.orbs.length).toBe(1);
    expect(state.battle?.orbs[0].hatchTurnsLeft).toBe(1);

    // End player turn -> enemy turn -> next player turn hatches orb into active unit!
    state = endPlayerTacticalTurn(state);
    state = runEnemyTacticalTurn(state, 0.9);
    expect(state.battle?.orbs.length).toBe(0);
    const playerMons = state.battle?.units.filter((u) => u.team === 'player' && !u.isRuler);
    expect(playerMons?.length).toBe(2);
  });

  it('triggers Ultimate Magic when lifespan <= 3 and crystallizes into a Reborn Seed', () => {
    let state = chooseStarter(createInitialGameState(), 'verdillo');
    state = collectStarterSupplies(state);
    state = startRivalBattle(state);

    // Simulate creature at critical lifespan (2)
    const mon = state.battle!.units.find((u) => u.team === 'player' && !u.isRuler)!;
    state = {
      ...state,
      battle: {
        ...state.battle!,
        selectedUnitId: mon.unitId,
        units: state.battle!.units.map((u) =>
          u.unitId === mon.unitId ? { ...u, lifespan: 2, x: 3, y: 2 } : u
        ),
      },
    };

    state = triggerUltimateMagic(state);
    expect(state.battle?.rebornDuringBattle.length).toBe(1);
    expect(state.battle?.units.some((u) => u.unitId === mon.unitId)).toBe(false);

    // Finish battle (whether victory or retreat/end) preserves reborn seed in inventory
    if (state.battle?.phase !== 'victory') {
      state = {
        ...state,
        battle: { ...state.battle!, phase: 'victory' },
      };
    }
    state = finishBattle(state);
    expect(state.inventory.inheritedSeeds.length).toBe(1);
  });

  it('builds 25x25 .w3e 3D battle arena terrain aligned 1:1 with the 7x7 tactical grid', () => {
    let state = chooseStarter(createInitialGameState(), 'pyrokit');
    const rivalBattle = createRivalTacticalBattle(state);
    const rivalArena = buildBattleArenaSceneData(rivalBattle);
    expect(rivalArena.terrain.widthInVertices).toBe(26);
    expect(rivalArena.terrain.heightInVertices).toBe(26);
    expect(rivalArena.props.length).toBeGreaterThan(8);

    const centerWorld = tacticalCellToWorld(3, 3);
    expect(centerWorld).toEqual({ worldX: 0, worldY: 0 });
    expect(worldToTacticalCell(centerWorld.worldX, centerWorld.worldY)).toEqual({ gx: 3, gy: 3 });

    const wildBattle = createWildTacticalBattle(state);
    const wildArena = buildBattleArenaSceneData(wildBattle);
    expect(wildArena.grassPatches.length).toBeGreaterThan(0);
    expect(wildArena.props.some((p) => p.slotName === 'roca_01')).toBe(true);
  });

  it('enforces Ruler vs Monster attack rules: Ruler attacks Ruler/Monsters only; Monsters never attack Rulers', () => {
    let state = chooseStarter(createInitialGameState(), 'pyrokit');
    state = collectStarterSupplies(state);
    state = startRivalBattle(state);

    const baseBattle = state.battle!;
    const playerRuler = baseBattle.units.find((u) => u.team === 'player' && u.isRuler)!;
    const playerMon = baseBattle.units.find((u) => u.team === 'player' && !u.isRuler)!;
    const enemyRuler = baseBattle.units.find((u) => u.team === 'enemy' && u.isRuler)!;
    const enemyMons = baseBattle.units.filter((u) => u.team === 'enemy' && !u.isRuler);
    const enemyMon = enemyMons[0];
    const enemyMon2 = enemyMons[1] ?? enemyMon;

    // Place units within range 1 so golpe_ruler (range 1) and basic monster attacks can test legality cleanly
    const enemyOrb = {
      orbId: 'orb_enemy_test',
      team: 'enemy' as const,
      creature: state.party[0],
      x: 4,
      y: 1,
      hp: 24,
      maxHp: 24,
      hatchTurnsLeft: 1,
    };

    const arrangedUnits = baseBattle.units.map((u) => {
      if (u.unitId === playerRuler.unitId) return { ...u, x: 3, y: 1, ap: 6 };
      if (u.unitId === playerMon.unitId) return { ...u, x: 4, y: 0, ap: 6, lifespan: 2 };
      if (u.unitId === enemyRuler.unitId) return { ...u, x: 3, y: 0 };
      if (u.unitId === enemyMon.unitId) return { ...u, x: 2, y: 1 };
      if (u.unitId === enemyMon2.unitId) return { ...u, x: 4, y: 2 };
      return u;
    });

    const arrangedState = {
      ...state,
      battle: {
        ...baseBattle,
        units: arrangedUnits,
        orbs: [enemyOrb],
      },
    };

    const b = arrangedState.battle!;
    const pRuler = b.units.find((u) => u.unitId === playerRuler.unitId)!;
    const pMon = b.units.find((u) => u.unitId === playerMon.unitId)!;
    const eRuler = b.units.find((u) => u.unitId === enemyRuler.unitId)!;
    const eMon = b.units.find((u) => u.unitId === enemyMon.unitId)!;
    const eMon2 = b.units.find((u) => u.unitId === enemyMon2.unitId)!;

    // Predicate checks
    expect(canUnitAttackUnit(pRuler, eRuler)).toBe(true);
    expect(canUnitAttackUnit(pRuler, eMon)).toBe(true);
    expect(canUnitAttackOrb(pRuler, enemyOrb)).toBe(false);

    expect(canUnitAttackUnit(pMon, eRuler)).toBe(false);
    expect(canUnitAttackUnit(pMon, eMon)).toBe(true);
    expect(canUnitAttackOrb(pMon, enemyOrb)).toBe(true);

    // Valid target list for Ruler (range 1): includes enemyRuler and enemyMon, excludes enemyOrb
    const rulerTargets = getValidAttackTargets(b, pRuler, 1);
    expect(rulerTargets.some((t) => t.id === eRuler.unitId)).toBe(true);
    expect(rulerTargets.some((t) => t.id === eMon.unitId)).toBe(true);
    expect(rulerTargets.some((t) => t.id === enemyOrb.orbId)).toBe(false);

    // Ruler attacking enemy orb is blocked, Ruler attacking enemy Ruler deals damage
    let rulerTest = selectTacticalUnit(arrangedState, pRuler.unitId);
    rulerTest = setTacticalActionMode(rulerTest, 'attack', { moveIndex: 0 });
    expect(attackWithTacticalUnit(rulerTest, enemyOrb.x, enemyOrb.y, 1.0)).toBe(rulerTest);

    const afterRulerHitsEnemyRuler = attackWithTacticalUnit(rulerTest, eRuler.x, eRuler.y, 1.0);
    const damagedEnemyRuler = afterRulerHitsEnemyRuler.battle!.units.find(
      (u) => u.unitId === eRuler.unitId
    )!;
    expect(damagedEnemyRuler.hp).toBeLessThan(eRuler.hp);

    // Valid target list for Monster (range 1): excludes enemyRuler, includes enemyOrb
    const monTargets = getValidAttackTargets(b, pMon, 1);
    expect(monTargets.some((t) => t.id === eRuler.unitId)).toBe(false);
    expect(monTargets.some((t) => t.id === enemyOrb.orbId)).toBe(true);

    // Monster basic attack against enemy Ruler is blocked
    let monTest = selectTacticalUnit(arrangedState, pMon.unitId);
    monTest = setTacticalActionMode(monTest, 'attack', { moveIndex: 0 });
    expect(attackWithTacticalUnit(monTest, eRuler.x, eRuler.y, 1.0)).toBe(monTest);

    // Monster basic attack against enemy Orb succeeds
    const afterMonHitsOrb = attackWithTacticalUnit(monTest, enemyOrb.x, enemyOrb.y, 1.0);
    const damagedOrb = afterMonHitsOrb.battle!.orbs.find((o) => o.orbId === enemyOrb.orbId)!;
    expect(damagedOrb.hp).toBeLessThan(enemyOrb.hp);

    // Monster Ultimate Magic spares enemy Ruler (1 tile away) while hitting enemy Monster (2 tiles away)
    const afterUlt = triggerUltimateMagic(monTest);
    const enemyRulerAfterUlt = afterUlt.battle!.units.find((u) => u.unitId === eRuler.unitId)!;
    const enemyMon2AfterUlt = afterUlt.battle!.units.find((u) => u.unitId === eMon2.unitId);
    expect(enemyRulerAfterUlt.hp).toBe(eRuler.hp);
    expect((enemyMon2AfterUlt?.hp ?? 0) < eMon2.hp).toBe(true);

    // Enemy Monster AI never attacks player_ruler even when adjacent and no player monsters remain
    const aiTestState = {
      ...arrangedState,
      battle: {
        ...b,
        phase: 'enemy_turn' as const,
        activeTeam: 'enemy' as const,
        orbs: [],
        units: [
          { ...pRuler, x: 3, y: 5, hp: 100, maxHp: 100 },
          { ...eMon, x: 3, y: 4, ap: 6 },
        ],
      },
    };
    const afterEnemyTurn = runEnemyTacticalTurn(aiTestState, 1.0);
    const pRulerAfterAi = afterEnemyTurn.battle!.units.find((u) => u.unitId === pRuler.unitId)!;
    expect(pRulerAfterAi.hp).toBe(100);

    // Wild encounter enemies are non-Ruler monsters so player monsters can attack them
    const wildBattle = createWildTacticalBattle(state);
    expect(wildBattle.units.filter((u) => u.team === 'enemy').every((u) => !u.isRuler)).toBe(true);
  });

  it('scales level curve smoothly, applies unescorted Ruler duel bonus, and ends wild battles if player loses all monsters', () => {
    const lv3 = createCreatureInstance('brizave', 3);
    const lv5 = createCreatureInstance('brizave', 5);
    expect(lv3.maxHp).toBeLessThan(lv5.maxHp);
    expect(lv3.attack).toBeLessThan(lv5.attack);

    let state = chooseStarter(createInitialGameState(), 'pyrokit');
    state = collectStarterSupplies(state);
    state = startRivalBattle(state);

    const b = state.battle!;
    const pRuler = b.units.find((u) => u.team === 'player' && u.isRuler)!;
    const eRuler = b.units.find((u) => u.team === 'enemy' && u.isRuler)!;

    // While monsters remain, unescorted bonus is 1.0
    expect(hasRemainingSouldolls(b, 'enemy')).toBe(true);
    expect(getUnescortedRulerBonus(b, eRuler)).toBe(1.0);

    // If enemy loses all monsters while player has monsters -> 1.35x bonus; if both lose all -> 1.5x
    const enemyUnescorted = {
      ...b,
      units: b.units.filter((u) => u.team === 'player' || u.isRuler),
      orbs: [],
    };
    expect(getUnescortedRulerBonus(enemyUnescorted, eRuler)).toBe(1.35);

    const bothUnescorted = {
      ...b,
      units: [pRuler, eRuler],
      orbs: [],
      reservePartyUids: [],
    };
    expect(getUnescortedRulerBonus(bothUnescorted, eRuler)).toBe(1.5);

    // Wild battle defeat when player's last monster falls (no orbs, no reserve)
    const wild = createWildTacticalBattle(state, 'brizave');
    const wildPlayerMon = wild.units.find((u) => u.team === 'player' && !u.isRuler)!;
    const wildAlpha = wild.units.find((u) => u.unitId === 'enemy_alpha')!;
    const wildDoomedState = {
      ...state,
      battle: {
        ...wild,
        phase: 'enemy_turn' as const,
        activeTeam: 'enemy' as const,
        reservePartyUids: [],
        orbs: [],
        units: wild.units.map((u) => {
          if (u.unitId === wildPlayerMon.unitId) return { ...u, hp: 1, x: 3, y: 1 };
          if (u.unitId === wildAlpha.unitId) return { ...u, x: 3, y: 0, ap: 4 };
          return u;
        }),
      },
    };
    const afterWildKo = runEnemyTacticalTurn(wildDoomedState, 1.0);
    expect(afterWildKo.battle?.phase).toBe('defeat');
    expect(afterWildKo.battle?.rebornDuringBattle.length).toBe(1);
  });
});
