/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { decodeTgaBytes } from '../src/editor/blpDecoder';
import { parseMdxModel } from '../src/editor/mdxLoader';
import { chooseStarter, createInitialGameState } from '../src/game/engine';
import {
  attackWithTacticalUnit,
  createRivalTacticalBattle,
  endPlayerTacticalTurn,
  runEnemyTacticalTurn,
  selectTacticalUnit,
  summonOrbOnTile,
  triggerUltimateMagic,
  usePotionTactical,
} from '../src/game/tacticalBattle';
import { GameState } from '../src/game/types';
import { getBakedAtlasUvRect } from '../src/vfx/bakedAtlas';
import { resolveVfxPerformanceProfile } from '../src/vfx/performance';
import { BakedAtlasRow } from '../src/vfx/types';

function writeAscii(buf: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    buf[offset + i] = text.charCodeAt(i);
  }
}

describe('VFX Engine Performance & Baked Atlas', () => {
  it('resolves strict low-end mobile budgets vs high-end desktop budgets', () => {
    const low = resolveVfxPerformanceProfile('low', false);
    const high = resolveVfxPerformanceProfile('high', false);
    const sw = resolveVfxPerformanceProfile('auto', true);

    expect(low.resolved).toBe('low');
    expect(low.atlasSize).toBe(512);
    expect(low.pixelRatioCap).toBeLessThanOrEqual(1);
    expect(low.enableDynamicLights).toBe(false);
    expect(low.maxAdditiveParticles).toBeLessThan(high.maxAdditiveParticles);
    expect(low.particleCountMultiplier).toBeLessThan(0.6);

    expect(high.resolved).toBe('high');
    expect(high.atlasSize).toBe(1024);
    expect(high.enableDynamicLights).toBe(true);

    expect(sw.resolved).toBe('low');
  });

  it('computes valid 8x8 baked sprite sheet UV rects for all rows and frames', () => {
    for (let row = 0; row <= BakedAtlasRow.ImpactFlareSmoke; row++) {
      for (let col = 0; col < 8; col++) {
        const [u, v, w, h] = getBakedAtlasUvRect(row, col);
        expect(u).toBeGreaterThanOrEqual(0);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(w).toBeCloseTo(1 / 8, 5);
        expect(h).toBeCloseTo(1 / 8, 5);
        expect(u + w).toBeLessThanOrEqual(1.0001);
        expect(v + h).toBeLessThanOrEqual(1.0001);
      }
    }
  });
});

describe('Tactical Battle VFX Cues', () => {
  it('emits monotonic VFX cues on attack, summon, heal, ultimate, and enemy turn', () => {
    const state = chooseStarter(createInitialGameState(), 'pyrokit');
    const battle = createRivalTacticalBattle(state);
    let cur: GameState = { ...state, battle };

    const ruler = cur.battle!.units.find((u) => u.team === 'player' && u.isRuler)!;
    cur = selectTacticalUnit(cur, ruler.unitId);

    // 1. Heal test (damage player slightly first and ensure potions > 0)
    const damaged: GameState = {
      ...cur,
      inventory: {
        ...cur.inventory,
        potions: Math.max(2, cur.inventory.potions),
      },
      battle: {
        ...cur.battle!,
        units: cur.battle!.units.map((u) =>
          u.unitId === 'player_ruler' ? { ...u, hp: 20 } : u
        ),
      },
    };
    const healed = usePotionTactical(damaged, 'player_ruler');
    expect(healed.battle?.lastVfxCue?.kind).toBe('heal');
    const seq1 = healed.battle!.lastVfxCue!.seq;

    // 2. Summon orb with reserve unit
    const withReserve: GameState = {
      ...healed,
      party: [
        ...healed.party,
        {
          ...healed.party[0],
          uid: 'reserve_test_mon',
          nickname: 'Voltar',
        },
      ],
      battle: {
        ...healed.battle!,
        reservePartyUids: ['reserve_test_mon'],
        selectedReserveUid: 'reserve_test_mon',
      },
    };
    const summoned = summonOrbOnTile(withReserve, ruler.x - 1, ruler.y);
    expect(summoned.battle?.lastVfxCue?.kind).toBe('summon');
    expect(summoned.battle!.lastVfxCue!.seq).toBeGreaterThan(seq1);
    const seq2 = summoned.battle!.lastVfxCue!.seq;

    // 3. Melee attack cue
    const lead = summoned.battle!.units.find((u) => u.team === 'player' && !u.isRuler)!;
    const enemyLead = summoned.battle!.units.find((u) => u.team === 'enemy' && !u.isRuler)!;
    const positioned: GameState = {
      ...summoned,
      battle: {
        ...summoned.battle!,
        selectedUnitId: lead.unitId,
        units: summoned.battle!.units.map((u) =>
          u.unitId === lead.unitId
            ? { ...u, x: enemyLead.x, y: enemyLead.y + 1, ap: 4, lifespan: 2 }
            : u
        ),
      },
    };
    const attacked = attackWithTacticalUnit(positioned, enemyLead.x, enemyLead.y);
    expect(attacked.battle?.lastVfxCue?.kind).toBe('attack');
    expect(attacked.battle!.lastVfxCue!.seq).toBeGreaterThan(seq2);
    expect(attacked.battle!.lastVfxCue!.targets.length).toBeGreaterThan(0);
    const seq3 = attacked.battle!.lastVfxCue!.seq;

    // 4. Ultimate magic cue (lifespan <= 3)
    const ult = triggerUltimateMagic(attacked);
    expect(ult.battle?.lastVfxCue?.kind).toBe('ultimate');
    expect(ult.battle!.lastVfxCue!.seq).toBeGreaterThan(seq3);
    expect((ult.battle!.vfxQueue?.length ?? 0)).toBeGreaterThanOrEqual(4);

    // 5. Enemy turn cue
    const ended = endPlayerTacticalTurn(ult);
    const enemyRes = runEnemyTacticalTurn(ended);
    expect(enemyRes.battle?.phase).toBe('command');
    expect(enemyRes.battle?.lastVfxCue).toBeDefined();
  });
});

describe('Hive Workshop BLP/TGA & MDX Loaders', () => {
  it('decodes uncompressed 32-bit RGBA TGA textures', () => {
    // 18-byte header + 4 pixels (2x2 BGRA, top-origin bit set)
    const buf = new Uint8Array(18 + 16);
    buf[2] = 2; // uncompressed true-color
    buf[12] = 2; // width = 2
    buf[14] = 2; // height = 2
    buf[16] = 32; // 32 bpp
    buf[17] = 0x20; // top-left origin
    // Pixel 0: BGRA = [10, 20, 200, 255] -> RGBA = [200, 20, 10, 255]
    buf[18] = 10;
    buf[19] = 20;
    buf[20] = 200;
    buf[21] = 255;

    const decoded = decodeTgaBytes(buf);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect(decoded.rgba[0]).toBe(200);
    expect(decoded.rgba[1]).toBe(20);
    expect(decoded.rgba[2]).toBe(10);
    expect(decoded.rgba[3]).toBe(255);
  });

  it('parses Warcraft III MDLX model name, TEXS paths, and GEOS triangle geometry', () => {
    // Build minimal MDLX buffer:
    // Header "MDLX" (4)
    // Chunk "MODL" (4) + size 372 (4) + name "FireOrb\0..." (80) + rest zeros (292)
    // Chunk "TEXS" (4) + size 268 (4) + repId 0 (4) + path "Textures\\Flame.blp\0..." (260) + flags 0 (4)
    // Chunk "GEOS" (4) + size (4) + VRTX (4 + 4 + 3*12) + PVTX (4 + 4 + 3*2)
    const modlSize = 372;
    const texsSize = 268;
    const vrtxSize = 4 + 36;
    const pvtxSize = 4 + 6;
    const geosSize = 4 + vrtxSize + 4 + pvtxSize;
    const total = 4 + (8 + modlSize) + (8 + texsSize) + (8 + geosSize);
    const bytes = new Uint8Array(total);
    const dv = new DataView(bytes.buffer);
    let ptr = 0;

    writeAscii(bytes, ptr, 'MDLX');
    ptr += 4;

    writeAscii(bytes, ptr, 'MODL');
    ptr += 4;
    dv.setUint32(ptr, modlSize, true);
    ptr += 4;
    writeAscii(bytes, ptr, 'HiveFireOrb');
    ptr += modlSize;

    writeAscii(bytes, ptr, 'TEXS');
    ptr += 4;
    dv.setUint32(ptr, texsSize, true);
    ptr += 4;
    dv.setUint32(ptr + 4, 0, true); // path starts at +4
    writeAscii(bytes, ptr + 4, 'Textures\\Flame.blp');
    ptr += texsSize;

    writeAscii(bytes, ptr, 'GEOS');
    ptr += 4;
    dv.setUint32(ptr, geosSize, true);
    ptr += 4;

    writeAscii(bytes, ptr, 'VRTX');
    ptr += 4;
    dv.setUint32(ptr, 3, true);
    ptr += 4;
    // 3 vertices
    dv.setFloat32(ptr, 0, true);
    dv.setFloat32(ptr + 4, 0, true);
    dv.setFloat32(ptr + 8, 0, true);
    dv.setFloat32(ptr + 12, 10, true);
    dv.setFloat32(ptr + 16, 0, true);
    dv.setFloat32(ptr + 20, 0, true);
    dv.setFloat32(ptr + 24, 0, true);
    dv.setFloat32(ptr + 28, 10, true);
    dv.setFloat32(ptr + 32, 0, true);
    ptr += 36;

    writeAscii(bytes, ptr, 'PVTX');
    ptr += 4;
    dv.setUint32(ptr, 3, true);
    ptr += 4;
    dv.setUint16(ptr, 0, true);
    dv.setUint16(ptr + 2, 1, true);
    dv.setUint16(ptr + 4, 2, true);

    const parsed = parseMdxModel(bytes);
    expect(parsed.name).toBe('HiveFireOrb');
    expect(parsed.texturePaths).toContain('Textures\\Flame.blp');
    expect(parsed.vertexCount).toBe(3);
    expect(parsed.triangleCount).toBe(1);
    expect(parsed.object.children.length).toBeGreaterThan(0);
  });
});
