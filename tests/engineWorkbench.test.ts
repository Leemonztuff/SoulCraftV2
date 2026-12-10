/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  ATMOSPHERE_PALETTES,
  ENGINE_ENVIRONMENT_PRESETS,
  computeFogDistances,
  createDefaultEngineEnvironment,
  getAtmospherePalette,
  parseEngineSceneDocument,
  serializeEngineSceneDocument,
  sunAnglesToDirection,
} from '../src/render/engineEnvironment';
import {
  ENGINE_ACTOR_PRESETS,
  createEngineActorFromPreset,
  evaluateEnterTriggersForPosition,
  evaluateLightFlickerMultiplier,
} from '../src/render/engineActors';
import { MapPropPlacement } from '../src/game/types';
import { createTerrainMap } from '../src/terrain/grid';

describe('Engine Environment & Scene Workbench', () => {
  it('provides valid defaults and distinct presets for daylight, sunset, night, and storm', () => {
    const def = createDefaultEngineEnvironment();
    expect(def.preset).toBe('daylight');
    expect(def.shadowsEnabled).toBe(true);
    expect(def.bloomEnabled).toBe(true);

    const presetIds = ['daylight', 'sunset', 'night', 'storm'] as const;
    for (const id of presetIds) {
      const env = createDefaultEngineEnvironment(id);
      expect(env).toEqual(ENGINE_ENVIRONMENT_PRESETS[id]);
      expect(env.exposure).toBeGreaterThan(0.5);
      expect(env.fogDensity).toBeGreaterThanOrEqual(0);
      expect(env.fogDensity).toBeLessThanOrEqual(1);

      const palette = getAtmospherePalette(id);
      expect(palette).toEqual(ATMOSPHERE_PALETTES[id]);
      expect(palette.skyZenith).toMatch(/^#[0-9a-f]{6}$/i);
      expect(palette.skyHorizon).toMatch(/^#[0-9a-f]{6}$/i);
    }

    // Custom falls back to daylight palette cleanly
    expect(getAtmospherePalette('custom')).toEqual(ATMOSPHERE_PALETTES.daylight);
  });

  it('computes normalized Z-up sun direction vectors across azimuth and elevation', () => {
    const d1 = sunAnglesToDirection(0, 45);
    expect(d1.length()).toBeCloseTo(1, 5);
    expect(d1.z).toBeGreaterThan(0);
    expect(d1.x).toBeGreaterThan(0);
    expect(Math.abs(d1.y)).toBeLessThan(1e-5);

    const dNorth = sunAnglesToDirection(90, 30);
    expect(dNorth.length()).toBeCloseTo(1, 5);
    expect(dNorth.y).toBeGreaterThan(0);
    expect(Math.abs(dNorth.x)).toBeLessThan(1e-5);

    // Clamps low/high elevations safely above horizon and below zenith singularity
    const dLow = sunAnglesToDirection(180, -20);
    expect(dLow.z).toBeGreaterThan(0);
    const dHigh = sunAnglesToDirection(180, 120);
    expect(dHigh.length()).toBeCloseTo(1, 5);
    expect(dHigh.z).toBeGreaterThan(0.99);
  });

  it('computes monotonic fog distances where higher density brings fog closer', () => {
    const clear = computeFogDistances(0);
    expect(clear.near).toBeGreaterThan(10000);
    expect(clear.far).toBeGreaterThan(clear.near);

    const light = computeFogDistances(0.2);
    const medium = computeFogDistances(0.5);
    const dense = computeFogDistances(0.95);

    expect(light.near).toBeLessThan(light.far);
    expect(medium.near).toBeLessThan(medium.far);
    expect(dense.near).toBeLessThan(dense.far);

    expect(light.near).toBeGreaterThan(medium.near);
    expect(medium.near).toBeGreaterThan(dense.near);
    expect(light.far).toBeGreaterThan(medium.far);
    expect(medium.far).toBeGreaterThan(dense.far);
  });

  it('round-trips .soulscene.json documents with terrain, props, atmosphere, actors, and shadingMode', () => {
    const terrain = createTerrainMap(8, 8);
    terrain.vertices[10].groundHeight = 8450;
    terrain.vertices[10].isWater = true;

    const props: MapPropPlacement[] = [
      {
        slotName: 'ayuntamiento',
        worldX: 128,
        worldY: -256,
        rotationDeg: 45,
        scale: 1.25,
        scaleXYZ: [1.25, 1.25, 1.4],
        player: 0,
      },
    ];

    const torch = createEngineActorFromPreset('torch_light', 64, 128, 'torch_test');
    const trigger = createEngineActorFromPreset('trigger_dialogue', -128, 256, 'dlg_test');

    const env = createDefaultEngineEnvironment('sunset');
    env.exposure = 1.28;
    env.waterWaveScale = 1.4;

    const json = serializeEngineSceneDocument({
      name: 'Ciudadela del Ocaso',
      environment: env,
      shadingMode: 'normals',
      terrain,
      props,
      actors: [torch, trigger],
    });

    const parsed = parseEngineSceneDocument(json);
    expect(parsed.format).toBe('soulcraft-engine-scene');
    expect(parsed.version).toBe(1);
    expect(parsed.name).toBe('Ciudadela del Ocaso');
    expect(parsed.shadingMode).toBe('normals');
    expect(parsed.environment.preset).toBe('sunset');
    expect(parsed.environment.exposure).toBeCloseTo(1.28, 4);
    expect(parsed.environment.waterWaveScale).toBeCloseTo(1.4, 4);
    expect(parsed.terrain.widthInVertices).toBe(9);
    expect(parsed.terrain.vertices[10].groundHeight).toBe(8450);
    expect(parsed.terrain.vertices[10].isWater).toBe(true);
    expect(parsed.props).toHaveLength(1);
    expect(parsed.props[0].slotName).toBe('ayuntamiento');
    expect(parsed.props[0].scaleXYZ).toEqual([1.25, 1.25, 1.4]);
    expect(parsed.actors).toHaveLength(2);
    expect(parsed.actors?.[0].id).toBe('torch_test');
    expect(parsed.actors?.[1].dialogueSpeaker).toBe('Narrador de Escena');
  });

  it('creates all engine actor presets and evaluates light flicker reliably', () => {
    expect(ENGINE_ACTOR_PRESETS.length).toBeGreaterThanOrEqual(11);
    for (const preset of ENGINE_ACTOR_PRESETS) {
      const actor = createEngineActorFromPreset(preset.id, 100.4, -200.6);
      expect(actor.kind).toBe(preset.kind);
      expect(actor.worldX).toBe(100);
      expect(actor.worldY).toBe(-201);
      expect(actor.enabled).toBe(true);
    }

    expect(evaluateLightFlickerMultiplier('none', 4.2, 1)).toBe(1.0);
    for (let t = 0; t < 10; t += 0.25) {
      const pulse = evaluateLightFlickerMultiplier('pulse', t, 2.0);
      expect(pulse).toBeGreaterThanOrEqual(0.49);
      expect(pulse).toBeLessThanOrEqual(1.1);

      const torch = evaluateLightFlickerMultiplier('torch', t, 3.5);
      expect(torch).toBeGreaterThanOrEqual(0.58);
      expect(torch).toBeLessThanOrEqual(1.26);
    }
  });

  it('evaluates trigger_zone on_enter transitions with once and re-entry semantics', () => {
    const repeatable = createEngineActorFromPreset('trigger_vfx_trap', 0, 0, 't_repeat');
    repeatable.radius = 120;
    repeatable.once = false;

    const oneShot = createEngineActorFromPreset('trigger_dialogue', 500, 0, 't_once');
    oneShot.radius = 120;
    oneShot.once = true;

    const interactOnly = createEngineActorFromPreset('trigger_heal', 0, 0, 't_interact');
    interactOnly.triggerOn = 'on_interact';

    const actors = [repeatable, oneShot, interactOnly];
    const firedOnce = new Set<string>();

    // Enter repeatable zone
    const step1 = evaluateEnterTriggersForPosition({
      actors,
      playerX: 40,
      playerY: 0,
      currentlyInsideIds: new Set(),
      firedOnceIds: firedOnce,
    });
    expect(step1.triggered.map((a) => a.id)).toEqual(['t_repeat']);
    expect(step1.nextInsideIds.has('t_repeat')).toBe(true);

    // Stay inside repeatable zone -> must NOT re-trigger
    const step2 = evaluateEnterTriggersForPosition({
      actors,
      playerX: 50,
      playerY: 10,
      currentlyInsideIds: step1.nextInsideIds,
      firedOnceIds: firedOnce,
    });
    expect(step2.triggered).toHaveLength(0);

    // Exit and enter oneShot zone
    const step3 = evaluateEnterTriggersForPosition({
      actors,
      playerX: 500,
      playerY: 0,
      currentlyInsideIds: step2.nextInsideIds,
      firedOnceIds: firedOnce,
    });
    expect(step3.triggered.map((a) => a.id)).toEqual(['t_once']);
    firedOnce.add('t_once');

    // Leave oneShot and re-enter -> blocked by firedOnceIds
    const step4 = evaluateEnterTriggersForPosition({
      actors,
      playerX: 900,
      playerY: 0,
      currentlyInsideIds: step3.nextInsideIds,
      firedOnceIds: firedOnce,
    });
    const step5 = evaluateEnterTriggersForPosition({
      actors,
      playerX: 500,
      playerY: 0,
      currentlyInsideIds: step4.nextInsideIds,
      firedOnceIds: firedOnce,
    });
    expect(step5.triggered).toHaveLength(0);
  });

  it('rejects malformed, wrong-format, or corrupted vertex count scene files', () => {
    expect(() => parseEngineSceneDocument('{not-json')).toThrow();
    expect(() => parseEngineSceneDocument(JSON.stringify({ format: 'other', version: 1 }))).toThrow();

    const terrain = createTerrainMap(4, 4);
    const broken = serializeEngineSceneDocument({
      name: 'Corrupta',
      environment: createDefaultEngineEnvironment(),
      terrain: {
        ...terrain,
        vertices: terrain.vertices.slice(0, 3),
      },
      props: [],
    });
    expect(() => parseEngineSceneDocument(broken)).toThrow();
  });
});

