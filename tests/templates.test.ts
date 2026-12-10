/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { GAME_TEMPLATES } from '../src/templates/types';
import {
  createInitialZeldaState,
  createZeldaWorldBundle,
  isZeldaPositionWalkable,
  stepZeldaSimulation,
} from '../src/templates/zeldaTemplate';
import {
  createFpsWorldBundle,
  createInitialFpsState,
  isFpsPositionWalkable,
  stepFpsSimulation,
} from '../src/templates/fpsTemplate';

describe('Engine Game Templates', () => {
  it('exposes Pokemon RPG, Zelda ARPG, and FPS Arena metadata', () => {
    const ids = GAME_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual(['pokemon_rpg', 'zelda_arpg', 'fps_arena']);
    for (const tpl of GAME_TEMPLATES) {
      expect(tpl.title.length).toBeGreaterThan(2);
      expect(tpl.description.length).toBeGreaterThan(10);
      expect(tpl.controlsSummary.length).toBeGreaterThan(5);
    }
  });

  it('builds walkable Zelda ARPG world, supports sword combat, switch puzzle, and chest victory', () => {
    const bundle = createZeldaWorldBundle();
    expect(bundle.terrain.widthInVertices).toBe(33);
    expect(bundle.terrain.heightInVertices).toBe(33);
    expect(bundle.actors.some((a) => a.kind === 'player_spawn')).toBe(true);
    expect(isZeldaPositionWalkable(bundle, 0, -760)).toBe(true);
    expect(isZeldaPositionWalkable(bundle, -1800, 0)).toBe(false);

    let state = createInitialZeldaState(0, -760);

    // Move hero northward
    const moved = stepZeldaSimulation(
      state,
      {
        moveX: 0,
        moveY: 1,
        attackPressed: false,
        shieldHeld: false,
        dashPressed: false,
        castArcanePressed: false,
      },
      bundle,
      0.05
    );
    expect(moved.state.playerY).toBeGreaterThan(state.playerY);

    // Attack a nearby slime
    const slime = moved.state.enemies.find((e) => e.kind === 'slime')!;
    state = {
      ...moved.state,
      playerX: slime.x,
      playerY: slime.y - 70,
      facingRad: Math.PI / 2,
      attackCooldown: 0,
    };
    const slashed = stepZeldaSimulation(
      state,
      {
        moveX: 0,
        moveY: 0,
        attackPressed: true,
        shieldHeld: false,
        dashPressed: false,
        castArcanePressed: false,
      },
      bundle,
      0.016
    );
    const hitSlime = slashed.state.enemies.find((e) => e.id === slime.id)!;
    expect(hitSlime.hp).toBeLessThan(slime.hp);
    expect(slashed.events).toContain('sword');
    expect(slashed.events).toContain('hit');

    // Cast arcane bolt
    const arc = stepZeldaSimulation(
      { ...slashed.state, attackCooldown: 0 },
      {
        moveX: 0,
        moveY: 0,
        attackPressed: false,
        shieldHeld: false,
        dashPressed: false,
        castArcanePressed: true,
      },
      bundle,
      0.016
    );
    expect(arc.state.mana).toBeLessThan(slashed.state.mana);
    expect(arc.state.projectiles.length).toBeGreaterThan(0);

    // Activate crystal switch with sword
    const nearSwitch = stepZeldaSimulation(
      {
        ...arc.state,
        playerX: arc.state.switchX,
        playerY: arc.state.switchY - 60,
        attackCooldown: 0,
      },
      {
        moveX: 0,
        moveY: 0,
        attackPressed: true,
        shieldHeld: false,
        dashPressed: false,
        castArcanePressed: false,
      },
      bundle,
      0.016
    );
    expect(nearSwitch.state.switchActivated).toBe(true);
    expect(nearSwitch.events).toContain('switch');

    // Defeat mage boss & approach chest -> victory
    const beforeChest = {
      ...nearSwitch.state,
      playerX: nearSwitch.state.chestX,
      playerY: nearSwitch.state.chestY - 40,
      enemies: nearSwitch.state.enemies.map((e) => (e.kind === 'mage' ? { ...e, hp: 0 } : e)),
    };
    const win = stepZeldaSimulation(
      beforeChest,
      {
        moveX: 0,
        moveY: 0,
        attackPressed: false,
        shieldHeld: false,
        dashPressed: false,
        castArcanePressed: false,
      },
      bundle,
      0.016
    );
    expect(win.state.chestOpened).toBe(true);
    expect(win.state.status).toBe('victory');
    expect(win.events).toContain('victory');
  });

  it('builds FPS Arena world, handles movement, jumping, weapon switching, reload, and wave victory', () => {
    const bundle = createFpsWorldBundle();
    expect(bundle.terrain.widthInVertices).toBe(33);
    expect(isFpsPositionWalkable(bundle, 0, -680)).toBe(true);
    expect(isFpsPositionWalkable(bundle, -1800, 0)).toBe(false);

    let state = createInitialFpsState(0, -680);

    // Move forward + jump
    const jumped = stepFpsSimulation(
      state,
      {
        forward: 1,
        strafe: 0,
        lookDeltaYaw: 0,
        lookDeltaPitch: 0,
        jumpPressed: true,
        sprintHeld: false,
        fireHeld: false,
        reloadPressed: false,
      },
      bundle,
      0.05
    );
    expect(jumped.state.playerY).toBeGreaterThan(state.playerY);
    expect(jumped.state.grounded).toBe(false);
    expect(jumped.state.playerZOffset).toBeGreaterThan(0);

    // Switch weapon & fire plasma cannon
    const fired = stepFpsSimulation(
      { ...jumped.state, fireCooldown: 0 },
      {
        forward: 0,
        strafe: 0,
        lookDeltaYaw: 0.1,
        lookDeltaPitch: 0,
        jumpPressed: false,
        sprintHeld: false,
        fireHeld: true,
        reloadPressed: false,
        switchWeapon: 'plasma_cannon',
      },
      bundle,
      0.016
    );
    expect(fired.state.weapon).toBe('plasma_cannon');
    expect(fired.state.ammo).toBe(state.maxAmmo - 4);
    expect(fired.state.projectiles.length).toBe(1);
    expect(fired.events).toContain('plasma');

    // Reload back to full
    const reloading = stepFpsSimulation(
      fired.state,
      {
        forward: 0,
        strafe: 0,
        lookDeltaYaw: 0,
        lookDeltaPitch: 0,
        jumpPressed: false,
        sprintHeld: false,
        fireHeld: false,
        reloadPressed: true,
      },
      bundle,
      0.016
    );
    expect(reloading.state.reloadTimer).toBeGreaterThan(0);
    const reloaded = stepFpsSimulation(
      reloading.state,
      {
        forward: 0,
        strafe: 0,
        lookDeltaYaw: 0,
        lookDeltaPitch: 0,
        jumpPressed: false,
        sprintHeld: false,
        fireHeld: false,
        reloadPressed: false,
      },
      bundle,
      1.0
    );
    expect(reloaded.state.reloadTimer).toBe(0);
    expect(reloaded.state.ammo).toBe(reloaded.state.maxAmmo);

    // Clear wave 3 -> victory
    const finalWave = {
      ...reloaded.state,
      wave: reloaded.state.maxWaves,
      enemies: reloaded.state.enemies.map((e) => ({ ...e, hp: 0 })),
    };
    const won = stepFpsSimulation(
      finalWave,
      {
        forward: 0,
        strafe: 0,
        lookDeltaYaw: 0,
        lookDeltaPitch: 0,
        jumpPressed: false,
        sprintHeld: false,
        fireHeld: false,
        reloadPressed: false,
      },
      bundle,
      0.016
    );
    expect(won.state.status).toBe('victory');
    expect(won.events).toContain('victory');
  });
});
