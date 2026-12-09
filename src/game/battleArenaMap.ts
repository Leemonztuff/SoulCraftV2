/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createTerrainMap } from '../terrain/grid';
import { BASE_LAYER_HEIGHT, TILE_SIZE, TerrainMapData, ZERO_HEIGHT } from '../terrain/types';
import { BattleState, MapPropPlacement, TallGrassPatch } from './types';

export const BATTLE_ARENA_TILES = 25;
export const BATTLE_CELL_SIZE = TILE_SIZE; // 128 world units per tactical square

export interface BattleArenaSceneData {
  terrain: TerrainMapData;
  props: MapPropPlacement[];
  grassPatches: TallGrassPatch[];
}

export function tacticalCellToWorld(
  gx: number,
  gy: number
): { worldX: number; worldY: number } {
  return {
    worldX: (gx - 3) * BATTLE_CELL_SIZE,
    worldY: (3 - gy) * BATTLE_CELL_SIZE,
  };
}

export function worldToTacticalCell(
  worldX: number,
  worldY: number
): { gx: number; gy: number } | null {
  const gx = Math.round(worldX / BATTLE_CELL_SIZE + 3);
  const gy = Math.round(3 - worldY / BATTLE_CELL_SIZE);
  if (gx < 0 || gx > 6 || gy < 0 || gy > 6) return null;
  return { gx, gy };
}

/**
 * Generates a full 25x25 Warcraft III (.w3e) 3D battle arena map whose center
 * 7x7 tiles (tx 9..15, ty 9..15) align 1:1 with the tactical grid.
 */
export function buildBattleArenaSceneData(battle: BattleState): BattleArenaSceneData {
  const isRival = battle.kind === 'rival_mirror';
  const map = createTerrainMap(BATTLE_ARENA_TILES, BATTLE_ARENA_TILES, {
    tileset: 'L',
    customTileset: 1,
    groundTextures: ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'],
    cliffTextures: ['CLdi', 'CLgr'],
    defaultGroundTexture: isRival ? 5 : 4,
  });

  const w = map.widthInVertices;
  const h = map.heightInVertices;

  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const v = map.vertices[vy * w + vx];
      v.groundVariation = (vx * 7 + vy * 11) % 16;
      v.cliffVariation = (vx * 3 + vy * 5) % 4;
      v.layerHeight = BASE_LAYER_HEIGHT;

      const distFromCenter = Math.hypot(vx - 12.5, vy - 12.5);
      const gentleRipple = Math.sin(vx * 0.35) * Math.cos(vy * 0.35) * 24;
      v.groundHeight = Math.round(ZERO_HEIGHT + gentleRipple);
      v.groundTexture = isRival ? 4 : 4;

      // Outer natural cliff & mountain backdrop (never an empty box!)
      if (vx <= 5 || vx >= 20 || vy <= 5 || vy >= 20) {
        v.layerHeight = 3;
        v.cliffTexture = isRival ? 1 : 0;
        v.groundTexture = 3;
      }

      // Flanking scenic water stream / moat outside the arena ring
      if (isRival) {
        const ring = Math.abs(distFromCenter - 7.3);
        if (ring <= 1.05 && vx > 6 && vx < 19 && vy > 6 && vy < 19) {
          v.waterHeight = ZERO_HEIGHT;
          v.groundTexture = 1;
          if (ring <= 0.65) {
            v.isWater = true;
            v.groundHeight = ZERO_HEIGHT - 140;
          }
        }
      } else {
        // Wild clearing stream on east flank
        const streamDist = Math.hypot((vx - 18.2) / 1.7, (vy - 12.5) / 5.5);
        if (streamDist <= 1.25 && vx > 5 && vx < 20 && vy > 5 && vy < 20) {
          v.waterHeight = ZERO_HEIGHT;
          v.groundTexture = 1;
          if (streamDist <= 0.8) {
            v.isWater = true;
            v.groundHeight = ZERO_HEIGHT - 145;
          }
        }
      }

      // Arena floor border path (tiles surrounding the 7x7 grid: tx 8..16, ty 8..16)
      if (vx >= 8 && vx <= 17 && vy >= 8 && vy <= 17) {
        v.groundHeight = ZERO_HEIGHT;
        v.groundTexture = isRival ? 2 : 2;
      }
    }
  }

  const grassPatches: TallGrassPatch[] = [];
  const props: MapPropPlacement[] = [];

  // Paint tactical grid tiles directly onto the .w3e vertex grid
  for (const tile of battle.tiles) {
    const tx = tile.x + 9;
    const ty = 15 - tile.y;
    const { worldX, worldY } = tacticalCellToWorld(tile.x, tile.y);

    const corners = [
      map.vertices[ty * w + tx],
      map.vertices[ty * w + (tx + 1)],
      map.vertices[(ty + 1) * w + tx],
      map.vertices[(ty + 1) * w + (tx + 1)],
    ];

    let texIdx = isRival ? 5 : 4;
    if (tile.kind === 'stone') texIdx = 3;
    else if (tile.kind === 'plain') texIdx = isRival ? 0 : 2;
    else if (tile.kind === 'grass') texIdx = 4;
    else if (tile.kind === 'high_ground') texIdx = isRival ? 3 : 5;
    else if (tile.kind === 'obstacle') texIdx = 3;

    for (const c of corners) {
      c.groundTexture = texIdx;
      c.isWater = false;
      if (tile.kind === 'high_ground') {
        // Smooth raised 3D dais without breaking path visual legibility
        c.groundHeight = Math.max(c.groundHeight, ZERO_HEIGHT + 168);
      }
    }

    if (tile.kind === 'obstacle') {
      props.push({
        slotName: isRival ? 'ruina_01' : 'roca_01',
        worldX,
        worldY,
        rotationDeg: (tile.x * 55 + tile.y * 35) % 360,
        scale: isRival ? 0.72 : 0.68,
        player: 0,
      });
    } else if (tile.kind === 'grass') {
      grassPatches.push({
        id: `arena_grass_${tile.x}_${tile.y}`,
        mapId: 'ruta_1_norte',
        minX: worldX - 54,
        maxX: worldX + 54,
        minY: worldY - 54,
        maxY: worldY + 54,
      });
    }
  }

  // Surround the 7x7 battlefield with dramatic 3D Warcraft III props
  if (isRival) {
    props.push(
      { slotName: 'altar_01', worldX: 0, worldY: 640, rotationDeg: -90, scale: 0.78, player: 2 },
      { slotName: 'torre_01', worldX: -560, worldY: 560, rotationDeg: -35, scale: 0.85, player: 0 },
      { slotName: 'torre_01', worldX: 560, worldY: 560, rotationDeg: 35, scale: 0.85, player: 0 },
      { slotName: 'torre_01', worldX: -560, worldY: -560, rotationDeg: 35, scale: 0.85, player: 1 },
      { slotName: 'torre_01', worldX: 560, worldY: -560, rotationDeg: -35, scale: 0.85, player: 1 },
      { slotName: 'antorcha_01', worldX: -480, worldY: 320, rotationDeg: 0, scale: 0.9 },
      { slotName: 'antorcha_01', worldX: 480, worldY: 320, rotationDeg: 0, scale: 0.9 },
      { slotName: 'antorcha_01', worldX: -480, worldY: -320, rotationDeg: 0, scale: 0.9 },
      { slotName: 'antorcha_01', worldX: 480, worldY: -320, rotationDeg: 0, scale: 0.9 },
      { slotName: 'arbol_01', worldX: -720, worldY: 120, rotationDeg: 15, scale: 1.05 },
      { slotName: 'arbol_01', worldX: 720, worldY: -80, rotationDeg: 110, scale: 1.05 },
      { slotName: 'arbol_otono', worldX: -680, worldY: -220, rotationDeg: 60, scale: 1.0 },
      { slotName: 'arbol_otono', worldX: 680, worldY: 220, rotationDeg: 210, scale: 1.0 }
    );
  } else {
    props.push(
      { slotName: 'arbol_02', worldX: -620, worldY: 520, rotationDeg: 20, scale: 1.15 },
      { slotName: 'arbol_01', worldX: 600, worldY: 540, rotationDeg: 95, scale: 1.1 },
      { slotName: 'arbol_otono', worldX: -660, worldY: -420, rotationDeg: 40, scale: 1.1 },
      { slotName: 'arbol_02', worldX: 640, worldY: -460, rotationDeg: 150, scale: 1.15 },
      { slotName: 'arbol_01', worldX: 0, worldY: 680, rotationDeg: 10, scale: 1.1 },
      { slotName: 'ruina_01', worldX: -520, worldY: 60, rotationDeg: 35, scale: 0.85 },
      { slotName: 'roca_01', worldX: 540, worldY: -40, rotationDeg: 80, scale: 0.95 },
      { slotName: 'arbusto_01', worldX: -500, worldY: -260, rotationDeg: 12, scale: 0.95 },
      { slotName: 'arbusto_01', worldX: 510, worldY: 280, rotationDeg: 135, scale: 0.95 },
      { slotName: 'antorcha_01', worldX: -480, worldY: -480, rotationDeg: 0, scale: 0.85 },
      { slotName: 'antorcha_01', worldX: 480, worldY: -480, rotationDeg: 0, scale: 0.85 }
    );
  }

  return { terrain: map, props, grassPatches };
}
