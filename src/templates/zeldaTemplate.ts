/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { sampleTerrainWorldZ } from '../game/maps';
import { MapPropPlacement } from '../game/types';
import { createEngineActorFromPreset } from '../render/engineActors';
import { createTerrainMap, getMapDimensionsInTiles, getTileCorners, isCliffTile } from '../terrain/grid';
import { BASE_LAYER_HEIGHT, TILE_SIZE, ZERO_HEIGHT } from '../terrain/types';
import { ZeldaState, ZeldaWorldBundle } from './types';

let zeldaSeq = 1;

export function createZeldaWorldBundle(): ZeldaWorldBundle {
  const map = createTerrainMap(32, 32, {
    tileset: 'L',
    customTileset: 1,
    groundTextures: ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'],
    cliffTextures: ['CLdi', 'CLgr'],
    defaultGroundTexture: 4,
  });

  const w = map.widthInVertices;
  const h = map.heightInVertices;

  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const v = map.vertices[vy * w + vx];
      v.groundVariation = (vx * 3 + vy * 7) % 16;
      v.cliffVariation = (vx * 5 + vy * 11) % 4;
      v.groundHeight = Math.round(ZERO_HEIGHT + Math.sin(vx * 0.28) * Math.cos(vy * 0.24) * 32);
      v.layerHeight = BASE_LAYER_HEIGHT;
      v.groundTexture = 4;

      // Outer mountain ring cliffs
      if (vx <= 3 || vx >= 28 || vy <= 3 || vy >= 28) {
        v.layerHeight = 3;
        v.cliffTexture = 1;
        v.groundTexture = 3;
      }

      // Central sanctuary stone courtyard at north
      if (vx >= 12 && vx <= 20 && vy >= 20 && vy <= 26) {
        v.groundTexture = 5;
        v.groundHeight = ZERO_HEIGHT + 24;
      }

      // Main temple avenue
      if (vx >= 15 && vx <= 17 && vy >= 6 && vy <= 21) {
        v.groundTexture = 0;
        v.groundHeight = ZERO_HEIGHT;
      }

      // Sacred moat / river splitting south & north with central stone bridge
      if (vy >= 13 && vy <= 14 && (vx < 14 || vx > 18) && vx > 4 && vx < 27) {
        v.waterHeight = ZERO_HEIGHT;
        v.groundTexture = 1;
        v.isWater = true;
        v.groundHeight = ZERO_HEIGHT - 150;
      }
    }
  }

  const props: MapPropPlacement[] = [
    { slotName: 'ruina_01', worldX: 0, worldY: 940, rotationDeg: 0, scale: 1.35 },
    { slotName: 'torre_01', worldX: -360, worldY: 880, rotationDeg: 0, scale: 1.0, player: 1 },
    { slotName: 'torre_01', worldX: 360, worldY: 880, rotationDeg: 0, scale: 1.0, player: 1 },
    { slotName: 'torre_01', worldX: -240, worldY: -120, rotationDeg: 0, scale: 0.9, player: 2 },
    { slotName: 'torre_01', worldX: 240, worldY: -120, rotationDeg: 0, scale: 0.9, player: 2 },
    { slotName: 'altar_01', worldX: -540, worldY: 360, rotationDeg: 45, scale: 1.1 },
    { slotName: 'fuente_01', worldX: 540, worldY: 360, rotationDeg: 0, scale: 1.0 },
    { slotName: 'antorcha_01', worldX: -175, worldY: 640, rotationDeg: 0, scale: 1.0 },
    { slotName: 'antorcha_01', worldX: 175, worldY: 640, rotationDeg: 0, scale: 1.0 },
    { slotName: 'antorcha_01', worldX: -175, worldY: -360, rotationDeg: 0, scale: 1.0 },
    { slotName: 'antorcha_01', worldX: 175, worldY: -360, rotationDeg: 0, scale: 1.0 },
    { slotName: 'arbol_otono', worldX: -780, worldY: 640, rotationDeg: 20, scale: 1.2 },
    { slotName: 'arbol_02', worldX: 780, worldY: 640, rotationDeg: 140, scale: 1.2 },
    { slotName: 'arbol_01', worldX: -760, worldY: -620, rotationDeg: 65, scale: 1.15 },
    { slotName: 'arbol_01', worldX: 760, worldY: -620, rotationDeg: 215, scale: 1.15 },
    { slotName: 'roca_01', worldX: -480, worldY: -540, rotationDeg: 15, scale: 1.1 },
    { slotName: 'roca_01', worldX: 480, worldY: -540, rotationDeg: 80, scale: 1.1 },
  ];

  const colliders = [
    { x: 0, y: 940, radius: 95 },
    { x: -360, y: 880, radius: 75 },
    { x: 360, y: 880, radius: 75 },
    { x: -240, y: -120, radius: 68 },
    { x: 240, y: -120, radius: 68 },
    { x: -540, y: 360, radius: 72 },
    { x: 540, y: 360, radius: 75 },
    { x: -480, y: -540, radius: 60 },
    { x: 480, y: -540, radius: 60 },
  ];

  const actors = [
    createEngineActorFromPreset('torch_light', -175, 640, 'zelda_torch_nw'),
    createEngineActorFromPreset('torch_light', 175, 640, 'zelda_torch_ne'),
    createEngineActorFromPreset('arcane_light', -540, 360, 'zelda_crystal_light'),
    createEngineActorFromPreset('vfx_nature_emitter', 540, 360, 'zelda_fountain_vfx'),
    createEngineActorFromPreset('player_spawn', 0, -760, 'zelda_spawn'),
  ];

  return {
    terrain: map,
    props,
    actors,
    playableBounds: { minX: -1220, maxX: 1220, minY: -1150, maxY: 1120 },
    colliders,
  };
}

export function isZeldaPositionWalkable(
  bundle: ZeldaWorldBundle,
  worldX: number,
  worldY: number,
  radius = 36
): boolean {
  const { minX, maxX, minY, maxY } = bundle.playableBounds;
  if (worldX < minX || worldX > maxX || worldY < minY || worldY > maxY) return false;

  const map = bundle.terrain;
  const { width, height } = getMapDimensionsInTiles(map);
  const fx = (worldX - map.offsetX) / TILE_SIZE;
  const fy = (worldY - map.offsetY) / TILE_SIZE;
  const tx = Math.max(0, Math.min(width - 1, Math.floor(fx)));
  const ty = Math.max(0, Math.min(height - 1, Math.floor(fy)));
  const corners = getTileCorners(map, tx, ty);
  if (isCliffTile(corners)) return false;
  if (corners.bl.isWater && corners.br.isWater && corners.tl.isWater && corners.tr.isWater) {
    return false;
  }

  for (const col of bundle.colliders) {
    const d2 = (worldX - col.x) ** 2 + (worldY - col.y) ** 2;
    if (d2 < (col.radius + radius) ** 2) return false;
  }
  return true;
}

export function createInitialZeldaState(spawnX = 0, spawnY = -760): ZeldaState {
  return {
    status: 'playing',
    playerX: spawnX,
    playerY: spawnY,
    facingRad: Math.PI / 2,
    hp: 6,
    maxHp: 6,
    mana: 100,
    maxMana: 100,
    stamina: 100,
    maxStamina: 100,
    rupees: 0,
    kills: 0,
    attackTimer: 0,
    attackCooldown: 0,
    dashTimer: 0,
    dashCooldown: 0,
    shieldActive: false,
    invulnTimer: 0,
    switchActivated: false,
    switchX: -540,
    switchY: 230,
    chestOpened: false,
    chestX: 0,
    chestY: 740,
    enemies: [
      {
        id: 'z_slime_1',
        kind: 'slime',
        name: 'Slime Ígneo',
        x: -220,
        y: -420,
        vx: 0,
        vy: 0,
        facingRad: -Math.PI / 2,
        hp: 3,
        maxHp: 3,
        speed: 175,
        radius: 36,
        attackCooldown: 0.8,
        hurtFlash: 0,
        patrolOriginX: -220,
        patrolOriginY: -420,
      },
      {
        id: 'z_slime_2',
        kind: 'slime',
        name: 'Slime Ígneo',
        x: 240,
        y: -410,
        vx: 0,
        vy: 0,
        facingRad: -Math.PI / 2,
        hp: 3,
        maxHp: 3,
        speed: 180,
        radius: 36,
        attackCooldown: 0.8,
        hurtFlash: 0,
        patrolOriginX: 240,
        patrolOriginY: -410,
      },
      {
        id: 'z_knight_1',
        kind: 'knight',
        name: 'Centinela de Ruina',
        x: -340,
        y: 260,
        vx: 0,
        vy: 0,
        facingRad: 0,
        hp: 5,
        maxHp: 5,
        speed: 210,
        radius: 42,
        attackCooldown: 1.0,
        hurtFlash: 0,
        patrolOriginX: -340,
        patrolOriginY: 260,
      },
      {
        id: 'z_knight_2',
        kind: 'knight',
        name: 'Centinela de Ruina',
        x: 340,
        y: 310,
        vx: 0,
        vy: 0,
        facingRad: Math.PI,
        hp: 5,
        maxHp: 5,
        speed: 210,
        radius: 42,
        attackCooldown: 1.0,
        hurtFlash: 0,
        patrolOriginX: 340,
        patrolOriginY: 310,
      },
      {
        id: 'z_mage_boss',
        kind: 'mage',
        name: 'Hechicero del Bastión',
        x: 0,
        y: 560,
        vx: 0,
        vy: 0,
        facingRad: -Math.PI / 2,
        hp: 8,
        maxHp: 8,
        speed: 145,
        radius: 44,
        attackCooldown: 1.4,
        hurtFlash: 0,
        patrolOriginX: 0,
        patrolOriginY: 560,
      },
    ],
    destructibles: [
      { id: 'd_bush_1', kind: 'bush', x: -320, y: -640, destroyed: false },
      { id: 'd_bush_2', kind: 'bush', x: 320, y: -640, destroyed: false },
      { id: 'd_pot_1', kind: 'pot', x: -130, y: -240, destroyed: false },
      { id: 'd_pot_2', kind: 'pot', x: 130, y: -240, destroyed: false },
      { id: 'd_pot_3', kind: 'pot', x: -240, y: 520, destroyed: false },
      { id: 'd_pot_4', kind: 'pot', x: 240, y: 520, destroyed: false },
    ],
    pickups: [],
    projectiles: [],
    bannerText: 'Activa el Cristal del Oeste y derrota al Hechicero para abrir el Cofre Ancestral.',
    vfxCue: null,
    elapsedSec: 0,
  };
}

export interface ZeldaInput {
  moveX: number;
  moveY: number;
  attackPressed: boolean;
  shieldHeld: boolean;
  dashPressed: boolean;
  castArcanePressed: boolean;
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function stepZeldaSimulation(
  state: ZeldaState,
  input: ZeldaInput,
  bundle: ZeldaWorldBundle,
  dt: number
): { state: ZeldaState; events: Array<'sword' | 'hit' | 'pickup' | 'switch' | 'victory' | 'hurt' | 'dash'> } {
  const events: Array<'sword' | 'hit' | 'pickup' | 'switch' | 'victory' | 'hurt' | 'dash'> = [];
  if (state.status !== 'playing') {
    return { state, events };
  }

  const next: ZeldaState = {
    ...state,
    elapsedSec: state.elapsedSec + dt,
    attackTimer: Math.max(0, state.attackTimer - dt),
    attackCooldown: Math.max(0, state.attackCooldown - dt),
    dashTimer: Math.max(0, state.dashTimer - dt),
    dashCooldown: Math.max(0, state.dashCooldown - dt),
    invulnTimer: Math.max(0, state.invulnTimer - dt),
    mana: Math.min(state.maxMana, state.mana + dt * 9),
    stamina: Math.min(state.maxStamina, state.stamina + dt * 26),
    shieldActive: input.shieldHeld && state.attackTimer <= 0,
    enemies: state.enemies.map((e) => ({ ...e, hurtFlash: Math.max(0, e.hurtFlash - dt) })),
    destructibles: state.destructibles.map((d) => ({ ...d })),
    pickups: state.pickups.map((p) => ({ ...p })),
    projectiles: [],
    vfxCue: null,
  };

  // Dash / Roll
  if (input.dashPressed && next.dashCooldown <= 0 && next.stamina >= 32) {
    next.stamina -= 32;
    next.dashTimer = 0.22;
    next.dashCooldown = 0.65;
    next.invulnTimer = Math.max(next.invulnTimer, 0.24);
    events.push('dash');
  }

  // Movement
  const mag = Math.hypot(input.moveX, input.moveY);
  if (mag > 0.08) {
    const nx = input.moveX / Math.max(1, mag);
    const ny = input.moveY / Math.max(1, mag);
    next.facingRad = Math.atan2(ny, nx);
    const baseSpeed = next.dashTimer > 0 ? 860 : next.shieldActive ? 250 : 470;
    const stepX = nx * baseSpeed * dt;
    const stepY = ny * baseSpeed * dt;
    if (isZeldaPositionWalkable(bundle, next.playerX + stepX, next.playerY + stepY)) {
      next.playerX += stepX;
      next.playerY += stepY;
    } else if (isZeldaPositionWalkable(bundle, next.playerX + stepX, next.playerY)) {
      next.playerX += stepX;
    } else if (isZeldaPositionWalkable(bundle, next.playerX, next.playerY + stepY)) {
      next.playerY += stepY;
    }
  } else if (next.dashTimer > 0) {
    const nx = Math.cos(next.facingRad);
    const ny = Math.sin(next.facingRad);
    const stepX = nx * 820 * dt;
    const stepY = ny * 820 * dt;
    if (isZeldaPositionWalkable(bundle, next.playerX + stepX, next.playerY + stepY)) {
      next.playerX += stepX;
      next.playerY += stepY;
    }
  }

  // Melee Sword Slash
  if (input.attackPressed && next.attackCooldown <= 0) {
    next.attackTimer = 0.24;
    next.attackCooldown = 0.36;
    next.shieldActive = false;
    events.push('sword');

    const slashRange = 175;
    const slashHalfAngle = 1.25;

    for (const enemy of next.enemies) {
      if (enemy.hp <= 0) continue;
      const dx = enemy.x - next.playerX;
      const dy = enemy.y - next.playerY;
      const dist = Math.hypot(dx, dy);
      if (dist <= slashRange + enemy.radius) {
        const ang = Math.atan2(dy, dx);
        if (Math.abs(normalizeAngleDiff(ang, next.facingRad)) <= slashHalfAngle || dist < 68) {
          enemy.hp = Math.max(0, enemy.hp - 2);
          enemy.hurtFlash = 0.22;
          const kb = dist > 1 ? 85 : 0;
          const kbx = enemy.x + (dx / Math.max(1, dist)) * kb;
          const kby = enemy.y + (dy / Math.max(1, dist)) * kb;
          if (isZeldaPositionWalkable(bundle, kbx, kby, enemy.radius)) {
            enemy.x = kbx;
            enemy.y = kby;
          }
          events.push('hit');
          next.vfxCue = { seq: zeldaSeq++, x: enemy.x, y: enemy.y, element: 'Eléctrico' };
          if (enemy.hp === 0) {
            next.kills += 1;
            next.rupees += enemy.kind === 'mage' ? 25 : 8;
            next.pickups.push({
              id: `zp_${zeldaSeq++}`,
              kind: enemy.kind === 'mage' || next.hp < next.maxHp ? 'heart' : 'gem',
              x: enemy.x,
              y: enemy.y,
              collected: false,
            });
          }
        }
      }
    }

    // Cut bushes / pots
    for (const d of next.destructibles) {
      if (d.destroyed) continue;
      const dx = d.x - next.playerX;
      const dy = d.y - next.playerY;
      const dist = Math.hypot(dx, dy);
      if (dist <= 155) {
        d.destroyed = true;
        events.push('hit');
        next.vfxCue = { seq: zeldaSeq++, x: d.x, y: d.y, element: 'Planta' };
        next.pickups.push({
          id: `zp_${zeldaSeq++}`,
          kind: d.kind === 'pot' ? 'heart' : 'gem',
          x: d.x,
          y: d.y,
          collected: false,
        });
      }
    }

    // Activate Crystal Switch with sword
    if (!next.switchActivated) {
      const distSwitch = Math.hypot(next.switchX - next.playerX, next.switchY - next.playerY);
      if (distSwitch <= 165) {
        next.switchActivated = true;
        events.push('switch');
        next.bannerText = '¡Cristal activado! El sello del Cofre Ancestral se debilita.';
        next.vfxCue = { seq: zeldaSeq++, x: next.switchX, y: next.switchY, element: 'Agua' };
      }
    }
  }

  // Arcane Bow / Projectile Skill
  if (input.castArcanePressed && next.mana >= 25) {
    next.mana -= 25;
    events.push('sword');
    const speed = 780;
    next.projectiles.push({
      id: `zproj_${zeldaSeq++}`,
      fromPlayer: true,
      x: next.playerX + Math.cos(next.facingRad) * 44,
      y: next.playerY + Math.sin(next.facingRad) * 44,
      vx: Math.cos(next.facingRad) * speed,
      vy: Math.sin(next.facingRad) * speed,
      life: 1.4,
      color: '#38bdf8',
      element: 'Agua',
    });
  }

  // Step existing projectiles
  for (const p of state.projectiles) {
    const px = p.x + p.vx * dt;
    const py = p.y + p.vy * dt;
    const life = p.life - dt;
    if (life <= 0) continue;

    let consumed = false;
    if (p.fromPlayer) {
      for (const enemy of next.enemies) {
        if (enemy.hp <= 0) continue;
        if (Math.hypot(px - enemy.x, py - enemy.y) <= enemy.radius + 26) {
          enemy.hp = Math.max(0, enemy.hp - 2);
          enemy.hurtFlash = 0.22;
          consumed = true;
          events.push('hit');
          next.vfxCue = { seq: zeldaSeq++, x: px, y: py, element: p.element };
          if (enemy.hp === 0) {
            next.kills += 1;
            next.rupees += 10;
          }
          break;
        }
      }
      if (!consumed && !next.switchActivated && Math.hypot(px - next.switchX, py - next.switchY) <= 68) {
        next.switchActivated = true;
        consumed = true;
        events.push('switch');
        next.bannerText = '¡Cristal activado a distancia! Ve al norte por el Cofre Ancestral.';
        next.vfxCue = { seq: zeldaSeq++, x: next.switchX, y: next.switchY, element: 'Agua' };
      }
    } else {
      if (Math.hypot(px - next.playerX, py - next.playerY) <= 44) {
        consumed = true;
        if (next.shieldActive) {
          events.push('hit');
          next.vfxCue = { seq: zeldaSeq++, x: next.playerX, y: next.playerY, element: 'Eléctrico' };
        } else if (next.invulnTimer <= 0) {
          next.hp = Math.max(0, next.hp - 1);
          next.invulnTimer = 0.9;
          events.push('hurt');
        }
      }
    }

    if (!consumed) {
      next.projectiles.push({ ...p, x: px, y: py, life });
    }
  }

  // Enemy AI
  for (const enemy of next.enemies) {
    if (enemy.hp <= 0) continue;
    enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
    const dx = next.playerX - enemy.x;
    const dy = next.playerY - enemy.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 680) {
      enemy.facingRad = Math.atan2(dy, dx);
      if (enemy.kind === 'mage') {
        if (dist > 340) {
          const sx = enemy.x + (dx / dist) * enemy.speed * dt;
          const sy = enemy.y + (dy / dist) * enemy.speed * dt;
          if (isZeldaPositionWalkable(bundle, sx, sy, enemy.radius)) {
            enemy.x = sx;
            enemy.y = sy;
          }
        }
        if (enemy.attackCooldown <= 0) {
          enemy.attackCooldown = 2.0;
          const bSpeed = 480;
          next.projectiles.push({
            id: `zproj_${zeldaSeq++}`,
            fromPlayer: false,
            x: enemy.x + (dx / Math.max(1, dist)) * 48,
            y: enemy.y + (dy / Math.max(1, dist)) * 48,
            vx: (dx / Math.max(1, dist)) * bSpeed,
            vy: (dy / Math.max(1, dist)) * bSpeed,
            life: 2.2,
            color: '#c084fc',
            element: 'Fuego',
          });
        }
      } else {
        if (dist > enemy.radius + 32) {
          const sx = enemy.x + (dx / dist) * enemy.speed * dt;
          const sy = enemy.y + (dy / dist) * enemy.speed * dt;
          if (isZeldaPositionWalkable(bundle, sx, sy, enemy.radius)) {
            enemy.x = sx;
            enemy.y = sy;
          }
        }
        if (dist <= enemy.radius + 46 && enemy.attackCooldown <= 0) {
          enemy.attackCooldown = 1.15;
          if (next.shieldActive) {
            events.push('hit');
            next.vfxCue = { seq: zeldaSeq++, x: next.playerX, y: next.playerY, element: 'Eléctrico' };
          } else if (next.invulnTimer <= 0) {
            next.hp = Math.max(0, next.hp - 1);
            next.invulnTimer = 0.9;
            events.push('hurt');
          }
        }
      }
    }
  }

  // Pickups
  for (const p of next.pickups) {
    if (p.collected) continue;
    if (Math.hypot(p.x - next.playerX, p.y - next.playerY) <= 68) {
      p.collected = true;
      events.push('pickup');
      if (p.kind === 'heart') {
        next.hp = Math.min(next.maxHp, next.hp + 2);
      } else if (p.kind === 'mana') {
        next.mana = next.maxMana;
      } else {
        next.rupees += 5;
      }
    }
  }

  // Chest win condition (requires switch activated + boss defeated)
  const bossAlive = next.enemies.some((e) => e.kind === 'mage' && e.hp > 0);
  if (!next.chestOpened && next.switchActivated && !bossAlive) {
    if (Math.hypot(next.chestX - next.playerX, next.chestY - next.playerY) <= 110) {
      next.chestOpened = true;
      next.rupees += 100;
      next.status = 'victory';
      next.bannerText = '¡Has obtenido la Reliquia del Bastión de Brasa!';
      next.vfxCue = { seq: zeldaSeq++, x: next.chestX, y: next.chestY, element: 'Eléctrico' };
      events.push('victory');
    }
  }

  if (next.hp <= 0) {
    next.status = 'defeat';
    next.bannerText = 'Has caído en el Bastión. Puedes reintentar al instante.';
  }

  // Keep player Z height helper evaluated smoothly if needed by callers
  void sampleTerrainWorldZ;

  return { state: next, events };
}
