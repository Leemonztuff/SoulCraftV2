/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { sampleTerrainWorldZ } from '../game/maps';
import { MapPropPlacement } from '../game/types';
import { createEngineActorFromPreset } from '../render/engineActors';
import { createTerrainMap, getMapDimensionsInTiles, getTileCorners, isCliffTile } from '../terrain/grid';
import { BASE_LAYER_HEIGHT, TILE_SIZE, ZERO_HEIGHT } from '../terrain/types';
import { FpsEnemy, FpsState, FpsWeaponId, FpsWorldBundle } from './types';

let fpsSeq = 1;

export function createFpsWorldBundle(): FpsWorldBundle {
  const map = createTerrainMap(32, 32, {
    tileset: 'L',
    customTileset: 1,
    groundTextures: ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'],
    cliffTextures: ['CLdi', 'CLgr'],
    defaultGroundTexture: 3,
  });

  const w = map.widthInVertices;
  const h = map.heightInVertices;

  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const v = map.vertices[vy * w + vx];
      v.groundVariation = (vx * 7 + vy * 3) % 16;
      v.cliffVariation = (vx * 5 + vy * 9) % 4;
      v.groundHeight = Math.round(ZERO_HEIGHT + Math.sin(vx * 0.25) * 26);
      v.layerHeight = BASE_LAYER_HEIGHT;
      v.groundTexture = 5;

      // Perimeter fortified cliffs
      if (vx <= 3 || vx >= 28 || vy <= 3 || vy >= 28) {
        v.layerHeight = 3;
        v.cliffTexture = 1;
        v.groundTexture = 3;
      }

      // Cross battle lanes
      if ((vx >= 14 && vx <= 18) || (vy >= 14 && vy <= 18)) {
        v.groundTexture = 0;
        v.groundHeight = ZERO_HEIGHT;
      }
    }
  }

  const props: MapPropPlacement[] = [
    { slotName: 'torre_01', worldX: -480, worldY: 480, rotationDeg: 0, scale: 1.05, player: 1 },
    { slotName: 'torre_01', worldX: 480, worldY: 480, rotationDeg: 0, scale: 1.05, player: 1 },
    { slotName: 'torre_01', worldX: -480, worldY: -480, rotationDeg: 0, scale: 1.05, player: 0 },
    { slotName: 'torre_01', worldX: 480, worldY: -480, rotationDeg: 0, scale: 1.05, player: 0 },
    { slotName: 'ruina_01', worldX: 0, worldY: 280, rotationDeg: 0, scale: 1.15 },
    { slotName: 'caja_01', worldX: -240, worldY: 60, rotationDeg: 15, scale: 1.4 },
    { slotName: 'caja_01', worldX: 240, worldY: -60, rotationDeg: -20, scale: 1.4 },
    { slotName: 'roca_01', worldX: -720, worldY: 0, rotationDeg: 35, scale: 1.2 },
    { slotName: 'roca_01', worldX: 720, worldY: 0, rotationDeg: 85, scale: 1.2 },
    { slotName: 'antorcha_01', worldX: -260, worldY: 420, rotationDeg: 0, scale: 1.0 },
    { slotName: 'antorcha_01', worldX: 260, worldY: 420, rotationDeg: 0, scale: 1.0 },
  ];

  const colliders = [
    { x: -480, y: 480, radius: 75 },
    { x: 480, y: 480, radius: 75 },
    { x: -480, y: -480, radius: 75 },
    { x: 480, y: -480, radius: 75 },
    { x: 0, y: 280, radius: 80 },
    { x: -240, y: 60, radius: 55 },
    { x: 240, y: -60, radius: 55 },
    { x: -720, y: 0, radius: 70 },
    { x: 720, y: 0, radius: 70 },
  ];

  const actors = [
    createEngineActorFromPreset('arcane_light', -260, 420, 'fps_light_1'),
    createEngineActorFromPreset('arcane_light', 260, 420, 'fps_light_2'),
    createEngineActorFromPreset('torch_light', 0, -240, 'fps_light_3'),
    createEngineActorFromPreset('vfx_electric_emitter', 0, 280, 'fps_pylon_vfx'),
    createEngineActorFromPreset('player_spawn', 0, -680, 'fps_spawn'),
  ];

  return {
    terrain: map,
    props,
    actors,
    playableBounds: { minX: -1180, maxX: 1180, minY: -1120, maxY: 1120 },
    colliders,
  };
}

export function isFpsPositionWalkable(
  bundle: FpsWorldBundle,
  worldX: number,
  worldY: number,
  radius = 34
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

  for (const col of bundle.colliders) {
    if ((worldX - col.x) ** 2 + (worldY - col.y) ** 2 < (col.radius + radius) ** 2) {
      return false;
    }
  }
  return true;
}

function spawnWaveEnemies(wave: number): FpsEnemy[] {
  const list: FpsEnemy[] = [];
  const droneCount = 3 + wave;
  for (let i = 0; i < droneCount; i++) {
    const angle = (i / droneCount) * Math.PI * 1.4 - Math.PI * 0.7;
    const dist = 560 + (i % 2) * 220;
    list.push({
      id: `fps_drone_${wave}_${i}`,
      kind: 'drone',
      x: Math.sin(angle) * dist,
      y: 260 + Math.cos(angle) * 320,
      zOffset: 92,
      hp: 3 + wave,
      maxHp: 3 + wave,
      speed: 195 + wave * 18,
      radius: 42,
      shootCooldown: 1.0 + i * 0.35,
      hurtFlash: 0,
      phase: i * 1.4,
    });
  }
  if (wave >= 2) {
    list.push({
      id: `fps_golem_${wave}`,
      kind: 'golem',
      x: 0,
      y: 680,
      zOffset: 54,
      hp: 8 + wave * 3,
      maxHp: 8 + wave * 3,
      speed: 165,
      radius: 54,
      shootCooldown: 1.5,
      hurtFlash: 0,
      phase: 0,
    });
  }
  return list;
}

export function createInitialFpsState(spawnX = 0, spawnY = -680): FpsState {
  return {
    status: 'playing',
    playerX: spawnX,
    playerY: spawnY,
    playerZOffset: 0,
    velZ: 0,
    grounded: true,
    yawRad: 0,
    pitchRad: 0,
    hp: 100,
    maxHp: 100,
    shield: 50,
    maxShield: 50,
    weapon: 'pulse_rifle',
    ammo: 24,
    maxAmmo: 24,
    reloadTimer: 0,
    fireCooldown: 0,
    recoilAmount: 0,
    muzzleFlashTimer: 0,
    hitmarkerTimer: 0,
    damageFlashTimer: 0,
    wave: 1,
    maxWaves: 3,
    score: 0,
    kills: 0,
    enemies: spawnWaveEnemies(1),
    barrels: [
      { id: 'bar_1', x: -190, y: 190, exploded: false },
      { id: 'bar_2', x: 190, y: 190, exploded: false },
      { id: 'bar_3', x: -340, y: 580, exploded: false },
      { id: 'bar_4', x: 340, y: 580, exploded: false },
    ],
    pickups: [
      { id: 'fp_med', kind: 'medkit', x: -580, y: -120, respawnTimer: 0 },
      { id: 'fp_shd', kind: 'shield', x: 580, y: -120, respawnTimer: 0 },
    ],
    projectiles: [],
    vfxCue: null,
    bannerText: 'Oleada 1/3 — Elimina los drones centinela. Dispara a los barriles rojos para explosiones en área.',
    elapsedSec: 0,
  };
}

export interface FpsInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  lookDeltaYaw: number;
  lookDeltaPitch: number;
  jumpPressed: boolean;
  sprintHeld: boolean;
  fireHeld: boolean;
  reloadPressed: boolean;
  switchWeapon?: FpsWeaponId;
}

export function stepFpsSimulation(
  state: FpsState,
  input: FpsInput,
  bundle: FpsWorldBundle,
  dt: number
): { state: FpsState; events: Array<'shoot' | 'plasma' | 'hit' | 'explosion' | 'hurt' | 'reload' | 'wave' | 'victory'> } {
  const events: Array<'shoot' | 'plasma' | 'hit' | 'explosion' | 'hurt' | 'reload' | 'wave' | 'victory'> = [];
  if (state.status !== 'playing') {
    return { state, events };
  }

  const next: FpsState = {
    ...state,
    elapsedSec: state.elapsedSec + dt,
    fireCooldown: Math.max(0, state.fireCooldown - dt),
    recoilAmount: Math.max(0, state.recoilAmount - dt * 5.5),
    muzzleFlashTimer: Math.max(0, state.muzzleFlashTimer - dt),
    hitmarkerTimer: Math.max(0, state.hitmarkerTimer - dt),
    damageFlashTimer: Math.max(0, state.damageFlashTimer - dt),
    yawRad: state.yawRad + input.lookDeltaYaw,
    pitchRad: Math.max(-1.05, Math.min(1.05, state.pitchRad + input.lookDeltaPitch)),
    enemies: state.enemies.map((e) => ({ ...e, hurtFlash: Math.max(0, e.hurtFlash - dt) })),
    barrels: state.barrels.map((b) => ({ ...b })),
    pickups: state.pickups.map((p) => ({
      ...p,
      respawnTimer: Math.max(0, p.respawnTimer - dt),
    })),
    projectiles: [],
    vfxCue: null,
  };

  if (input.switchWeapon && input.switchWeapon !== next.weapon) {
    next.weapon = input.switchWeapon;
    next.reloadTimer = 0;
  }

  // Reloading
  if (input.reloadPressed && next.reloadTimer <= 0 && next.ammo < next.maxAmmo) {
    next.reloadTimer = 0.95;
    events.push('reload');
  }
  if (next.reloadTimer > 0) {
    next.reloadTimer = Math.max(0, next.reloadTimer - dt);
    if (next.reloadTimer === 0) {
      next.ammo = next.maxAmmo;
    }
  }

  // Camera-relative horizontal movement (yaw=0 -> +Y north, +X east)
  const sinY = Math.sin(next.yawRad);
  const cosY = Math.cos(next.yawRad);
  const moveX = sinY * input.forward + cosY * input.strafe;
  const moveY = cosY * input.forward - sinY * input.strafe;
  const mag = Math.hypot(moveX, moveY);
  if (mag > 0.05) {
    const speed = input.sprintHeld ? 720 : 510;
    const sx = (moveX / Math.max(1, mag)) * speed * dt;
    const sy = (moveY / Math.max(1, mag)) * speed * dt;
    if (isFpsPositionWalkable(bundle, next.playerX + sx, next.playerY + sy)) {
      next.playerX += sx;
      next.playerY += sy;
    } else if (isFpsPositionWalkable(bundle, next.playerX + sx, next.playerY)) {
      next.playerX += sx;
    } else if (isFpsPositionWalkable(bundle, next.playerX, next.playerY + sy)) {
      next.playerY += sy;
    }
  }

  // Jump & Gravity
  if (input.jumpPressed && next.grounded) {
    next.velZ = 420;
    next.grounded = false;
  }
  if (!next.grounded || next.playerZOffset > 0) {
    next.velZ -= 1100 * dt;
    next.playerZOffset += next.velZ * dt;
    if (next.playerZOffset <= 0) {
      next.playerZOffset = 0;
      next.velZ = 0;
      next.grounded = true;
    }
  }

  const playerGroundZ = sampleTerrainWorldZ(bundle.terrain, next.playerX, next.playerY);
  const eyeZ = playerGroundZ + 78 + next.playerZOffset;

  // Firing weapon
  if (input.fireHeld && next.fireCooldown <= 0 && next.reloadTimer <= 0) {
    const ammoCost = next.weapon === 'plasma_cannon' ? 4 : 1;
    if (next.ammo >= ammoCost) {
      next.ammo -= ammoCost;
      next.fireCooldown = next.weapon === 'plasma_cannon' ? 0.55 : 0.14;
      next.recoilAmount = next.weapon === 'plasma_cannon' ? 1.0 : 0.45;
      next.muzzleFlashTimer = 0.08;
      events.push(next.weapon === 'plasma_cannon' ? 'plasma' : 'shoot');

      const cp = Math.cos(next.pitchRad);
      const dirX = Math.sin(next.yawRad) * cp;
      const dirY = Math.cos(next.yawRad) * cp;
      const dirZ = Math.sin(next.pitchRad);
      const projSpeed = next.weapon === 'plasma_cannon' ? 1550 : 2400;

      next.projectiles.push({
        id: `fp_${fpsSeq++}`,
        fromPlayer: true,
        weapon: next.weapon,
        x: next.playerX + dirX * 42,
        y: next.playerY + dirY * 42,
        z: eyeZ - 6 + dirZ * 42,
        vx: dirX * projSpeed,
        vy: dirY * projSpeed,
        vz: dirZ * projSpeed,
        life: 1.4,
        radius: next.weapon === 'plasma_cannon' ? 28 : 16,
        damage: next.weapon === 'plasma_cannon' ? 6 : 2,
        element: next.weapon === 'plasma_cannon' ? 'Fuego' : 'Eléctrico',
      });

      if (next.ammo === 0) {
        next.reloadTimer = 0.95;
        events.push('reload');
      }
    } else if (next.reloadTimer <= 0) {
      next.reloadTimer = 0.95;
      events.push('reload');
    }
  }

  const triggerBarrelExplosion = (bx: number, by: number) => {
    const bz = sampleTerrainWorldZ(bundle.terrain, bx, by);
    events.push('explosion');
    next.vfxCue = { seq: fpsSeq++, x: bx, y: by, z: bz + 30, element: 'Fuego' };
    for (const enemy of next.enemies) {
      if (enemy.hp <= 0) continue;
      if (Math.hypot(enemy.x - bx, enemy.y - by) <= 290) {
        enemy.hp = Math.max(0, enemy.hp - 8);
        enemy.hurtFlash = 0.3;
        if (enemy.hp === 0) {
          next.kills += 1;
          next.score += 150;
        }
      }
    }
  };

  // Step projectiles (substepped 2x for fast bolts)
  for (const p of state.projectiles) {
    let px = p.x;
    let py = p.y;
    let pz = p.z;
    const life = p.life - dt;
    if (life <= 0) continue;

    let hit = false;
    const steps = 2;
    const subDt = dt / steps;
    for (let s = 0; s < steps && !hit; s++) {
      px += p.vx * subDt;
      py += p.vy * subDt;
      pz += p.vz * subDt;
      const gz = sampleTerrainWorldZ(bundle.terrain, px, py);
      if (pz <= gz + 4) {
        hit = true;
        if (p.weapon === 'plasma_cannon') {
          next.vfxCue = { seq: fpsSeq++, x: px, y: py, z: gz + 12, element: 'Fuego' };
          events.push('explosion');
          for (const enemy of next.enemies) {
            if (enemy.hp <= 0) continue;
            if (Math.hypot(enemy.x - px, enemy.y - py) <= 185) {
              enemy.hp = Math.max(0, enemy.hp - 4);
              enemy.hurtFlash = 0.22;
              next.hitmarkerTimer = 0.16;
              if (enemy.hp === 0) {
                next.kills += 1;
                next.score += 120;
              }
            }
          }
        }
        break;
      }

      if (p.fromPlayer) {
        for (const enemy of next.enemies) {
          if (enemy.hp <= 0) continue;
          const ez = sampleTerrainWorldZ(bundle.terrain, enemy.x, enemy.y) + enemy.zOffset;
          const dist3 = Math.hypot(px - enemy.x, py - enemy.y, pz - ez);
          if (dist3 <= enemy.radius + p.radius + 14) {
            enemy.hp = Math.max(0, enemy.hp - p.damage);
            enemy.hurtFlash = 0.2;
            next.hitmarkerTimer = 0.16;
            hit = true;
            events.push('hit');
            next.vfxCue = { seq: fpsSeq++, x: px, y: py, z: pz, element: p.element };
            if (enemy.hp === 0) {
              next.kills += 1;
              next.score += enemy.kind === 'golem' ? 250 : 100;
            }
            break;
          }
        }
        if (!hit) {
          for (const bar of next.barrels) {
            if (bar.exploded) continue;
            const bz = sampleTerrainWorldZ(bundle.terrain, bar.x, bar.y) + 34;
            if (Math.hypot(px - bar.x, py - bar.y, pz - bz) <= 46) {
              bar.exploded = true;
              hit = true;
              next.hitmarkerTimer = 0.2;
              triggerBarrelExplosion(bar.x, bar.y);
              break;
            }
          }
        }
      } else {
        if (Math.hypot(px - next.playerX, py - next.playerY, pz - (eyeZ - 18)) <= 42) {
          hit = true;
          events.push('hurt');
          next.damageFlashTimer = 0.28;
          let dmg = p.damage;
          if (next.shield > 0) {
            const absorbed = Math.min(next.shield, dmg);
            next.shield -= absorbed;
            dmg -= absorbed;
          }
          next.hp = Math.max(0, next.hp - dmg);
        }
      }
    }

    if (!hit) {
      next.projectiles.push({ ...p, x: px, y: py, z: pz, life });
    }
  }

  // Step Enemies
  for (const enemy of next.enemies) {
    if (enemy.hp <= 0) continue;
    enemy.shootCooldown = Math.max(0, enemy.shootCooldown - dt);
    enemy.phase += dt * 2.4;

    const dx = next.playerX - enemy.x;
    const dy = next.playerY - enemy.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1) {
      const desiredDist = enemy.kind === 'drone' ? 320 : 120;
      const strafeSign = enemy.kind === 'drone' ? Math.sin(enemy.phase) : 0;
      const nx = dx / dist;
      const ny = dy / dist;
      const moveScale = dist > desiredDist ? 1 : -0.3;
      const vx = (nx * moveScale - ny * strafeSign * 0.65) * enemy.speed;
      const vy = (ny * moveScale + nx * strafeSign * 0.65) * enemy.speed;
      const candX = enemy.x + vx * dt;
      const candY = enemy.y + vy * dt;
      if (isFpsPositionWalkable(bundle, candX, candY, enemy.radius)) {
        enemy.x = candX;
        enemy.y = candY;
      }
    }

    if (enemy.shootCooldown <= 0 && dist < 1100) {
      enemy.shootCooldown = enemy.kind === 'golem' ? 1.55 : 2.1;
      const ez = sampleTerrainWorldZ(bundle.terrain, enemy.x, enemy.y) + enemy.zOffset;
      const tx = next.playerX - enemy.x;
      const ty = next.playerY - enemy.y;
      const tz = eyeZ - 14 - ez;
      const len = Math.max(1, Math.hypot(tx, ty, tz));
      const bSpeed = enemy.kind === 'golem' ? 680 : 620;
      next.projectiles.push({
        id: `fp_${fpsSeq++}`,
        fromPlayer: false,
        weapon: 'enemy_bolt',
        x: enemy.x + (tx / len) * 44,
        y: enemy.y + (ty / len) * 44,
        z: ez,
        vx: (tx / len) * bSpeed,
        vy: (ty / len) * bSpeed,
        vz: (tz / len) * bSpeed,
        life: 2.4,
        radius: 14,
        damage: enemy.kind === 'golem' ? 16 : 10,
        element: 'Fuego',
      });
    }
  }

  // Pickups
  for (const p of next.pickups) {
    if (p.respawnTimer > 0) continue;
    if (Math.hypot(p.x - next.playerX, p.y - next.playerY) <= 68) {
      p.respawnTimer = 12;
      if (p.kind === 'medkit') {
        next.hp = Math.min(next.maxHp, next.hp + 35);
      } else if (p.kind === 'shield') {
        next.shield = next.maxShield;
      } else {
        next.ammo = next.maxAmmo;
      }
    }
  }

  // Wave progression
  const aliveCount = next.enemies.filter((e) => e.hp > 0).length;
  if (aliveCount === 0) {
    if (next.wave < next.maxWaves) {
      next.wave += 1;
      next.enemies = spawnWaveEnemies(next.wave);
      next.ammo = next.maxAmmo;
      next.shield = Math.min(next.maxShield, next.shield + 25);
      next.bannerText = `¡Oleada ${next.wave}/${next.maxWaves}! Nuevas fuerzas hostiles desplegadas.`;
      events.push('wave');
    } else {
      next.status = 'victory';
      next.bannerText = `¡Victoria en Asalto Arcano! Puntuación final: ${next.score}`;
      events.push('victory');
    }
  }

  if (next.hp <= 0) {
    next.status = 'defeat';
    next.bannerText = 'Escudo y salud agotados. Pulsa Reintentar para volver al combate.';
  }

  return { state: next, events };
}
