/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  EngineOperation,
  SceneExecutionTarget,
  auditSceneReadiness,
  executeEngineOperations,
} from '../src/engine/sceneOperations';
import { getCatalogSummaryForAi, searchAssetLibrary } from '../src/engine/assetLibrary';
import { PREFAB_LOGIC_KITS } from '../src/engine/logicPlugAndPlay';
import { createTerrainMap } from '../src/terrain/grid';
import { createDefaultEngineEnvironment } from '../src/render/engineEnvironment';
import { createEngineActorFromPreset } from '../src/render/engineActors';

describe('AI Engine Operations & Harness Auditor', () => {
  it('searches asset library with tags and categories correctly', () => {
    const assets = searchAssetLibrary('casa', 'edificio', []);
    expect(assets.length).toBeGreaterThan(0);
    expect(assets.some((a) => a.id.includes('casa'))).toBe(true);

    const allCustom = searchAssetLibrary('', 'custom', ['dragon_model', 'orc_warrior']);
    expect(allCustom).toHaveLength(2);
    expect(allCustom[0].label).toBe('dragon_model');

    const summary = getCatalogSummaryForAi(['dragon_model']);
    expect(summary.customModels).toContain('dragon_model');
    expect(summary.slots.some((s) => s.includes('ayuntamiento'))).toBe(true);
  });

  it('installs prefab logic kits and produces valid rules', () => {
    expect(PREFAB_LOGIC_KITS.length).toBeGreaterThanOrEqual(4);
    for (const kit of PREFAB_LOGIC_KITS) {
      const rule = kit.buildRule();
      expect(rule.id).toBeDefined();
      expect(rule.name).toBeDefined();
      expect(rule.enabled).toBe(true);
      expect(rule.trigger).toBeDefined();
      expect(rule.action).toBeDefined();
    }
  });

  it('executes complex EngineOperations mutatively and deterministically', () => {
    const terrain = createTerrainMap(16, 16);
    const env = createDefaultEngineEnvironment('daylight');
    let addedPropCount = 0;
    let addedActorCount = 0;

    const target: SceneExecutionTarget = {
      terrain,
      environment: env,
      logicRules: [],
      objectives: [],
      templateId: 'pokemon_rpg',
      addProp: () => {
        addedPropCount++;
      },
      editPropsMatching: () => 2,
      deletePropsMatching: () => 1,
      addActor: () => {
        addedActorCount++;
      },
      editActorsMatching: () => 1,
      deleteActorsMatching: () => 1,
      getActorCount: () => addedActorCount,
      getPropCount: () => addedPropCount,
      getHasPlayerSpawn: () => true,
    };

    const operations: EngineOperation[] = [
      {
        kind: 'set_atmosphere',
        description: 'Cambiar a noche misteriosa',
        atmospherePreset: 'night',
        bloomEnabled: true,
        bloomStrength: 0.8,
      },
      {
        kind: 'spawn_prop',
        description: 'Colocar ayuntamiento central',
        assetId: 'slot:ayuntamiento',
        worldX: 0,
        worldY: 0,
        scale: 1.5,
      },
      {
        kind: 'spawn_prop_ring',
        description: 'Rodear con 6 abetos',
        assetId: 'slot:arbol_01',
        worldX: 0,
        worldY: 0,
        count: 6,
        radius: 300,
      },
      {
        kind: 'spawn_actor',
        description: 'Instanciar antorcha mágica',
        actorPreset: 'torch_light',
        worldX: 100,
        worldY: 100,
        colorHex: '#ffaa00',
        intensity: 2.5,
      },
      {
        kind: 'add_logic_rule',
        description: 'Añadir altar curativo',
        ruleName: 'Santuario de Vida',
        trigger: 'on_enter_zone',
        logicAction: 'heal_player',
        message: '¡El santuario arcano restaura tu energía!',
      },
      {
        kind: 'set_objective',
        description: 'Definir objetivo de misión',
        objectiveId: 'obj_main',
        objectiveTitle: 'Activar el Santuario',
        objectiveDescription: 'Explora el mapa y encuentra el altar secreto.',
      },
    ];

    const summary = executeEngineOperations(operations, target);
    expect(summary.appliedCount).toBe(6);
    expect(summary.environmentMutated).toBe(true);
    expect(summary.logicMutated).toBe(true);
    expect(summary.objectivesMutated).toBe(true);
    expect(addedPropCount).toBe(7); // 1 + 6
    expect(addedActorCount).toBe(1);
  });

  it('audits scene readiness correctly and calculates QA score', () => {
    const env = createDefaultEngineEnvironment('storm');
    const spawn = createEngineActorFromPreset('player_spawn', 0, 0);
    const torch = createEngineActorFromPreset('torch_light', 100, 100);

    const report = auditSceneReadiness({
      templateId: 'pokemon_rpg',
      propCount: 12,
      actors: [spawn, torch],
      logicRules: [
        {
          id: 'rule_1',
          name: 'Portal Mágico',
          enabled: true,
          trigger: 'on_enter_zone',
          once: false,
          action: 'teleport_player',
          zoneX: 0,
          zoneY: 0,
          zoneRadius: 150,
          cooldownSec: 2,
        },
      ],
      objectives: [
        {
          id: 'obj_1',
          title: 'Derrotar al Rival',
          description: 'Gana el duelo final en la meseta.',
          completed: false,
        },
      ],
      environment: env,
    });

    expect(report.scorePercent).toBe(100);
    expect(report.readyToPlay).toBe(true);
    expect(report.items).toHaveLength(5);
  });
});
