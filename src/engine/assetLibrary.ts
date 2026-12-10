/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unified 3D Asset Library Registry for Soulcraft Engine.
 * Combines 23 GLB/WC3 slots, procedural props, custom imported models,
 * and dynamic EngineActor presets with rich tags for search & AI Director grounding.
 */

import slotsJson from '../../public/models/slots.json';
import { ENGINE_ACTOR_PRESETS, EngineActorPresetId } from '../render/engineActors';
import { ModelCategory } from '../models/types';

export type EngineAssetKind = 'slot_prop' | 'procedural_prop' | 'custom_prop' | 'engine_actor';

export interface EngineAssetEntry {
  /** Prefixed template/preset id e.g. 'slot:arbol_01', 'proc:human_house', 'custom:hero.glb', 'actor:torch_light' */
  id: string;
  rawId: string;
  kind: EngineAssetKind;
  category: 'edificio' | 'vegetacion' | 'prop' | 'luz' | 'vfx' | 'trigger' | 'spawn' | 'custom';
  label: string;
  description: string;
  tags: string[];
  footprintTiles: number;
  accentHex: string;
  actorPresetId?: EngineActorPresetId;
}

interface RawSlotEntry {
  etiqueta: string;
  categoria: ModelCategory;
  tamanoCasillas: number;
  rotacion: number;
  provisional: string;
}

const SLOT_TAGS: Record<string, string[]> = {
  arbol_01: ['bosque', 'verde', 'naturaleza', 'madera', 'aldea'],
  arbol_02: ['bosque', 'alto', 'verde', 'naturaleza'],
  arbol_03: ['pantano', 'oscuro', 'plaga', 'retorcido', 'terror'],
  arbol_04: ['sabana', 'acacia', 'seco', 'naturaleza'],
  arbol_otono: ['otono', 'naranja', 'bosque', 'atardecer'],
  pino_nevado: ['nieve', 'invierno', 'frio', 'montana', 'pino'],
  palmera_01: ['playa', 'costa', 'agua', 'tropical', 'palmera'],
  arbusto_01: ['matorral', 'verde', 'cobertura', 'jardin'],
  roca_01: ['piedra', 'montana', 'obstaculo', 'cobertura', 'mina'],
  caja_01: ['madera', 'suministros', 'aldea', 'puerto', 'cobertura'],
  barril_01: ['madera', 'taberna', 'almacen', 'puerto', 'prop'],
  ruina_01: ['antiguo', 'templo', 'columna', 'ruina', 'zelda', 'mazmorra'],
  antorcha_01: ['fuego', 'luz', 'brasero', 'noche', 'mazmorra', 'medieval'],
  ayuntamiento: ['aldea', 'castillo', 'central', 'medieval', 'ciudad'],
  cuartel: ['ejercito', 'defensa', 'militar', 'fuerte', 'medieval'],
  casa_01: ['aldea', 'granja', 'hogar', 'pueblo', 'ciudad'],
  torre_01: ['defensa', 'vigia', 'atalaya', 'fuerte', 'castillo'],
  altar_01: ['magia', 'templo', 'cristal', 'santuario', 'curacion', 'rpg'],
  herreria_01: ['forja', 'fuego', 'armas', 'taller', 'aldea'],
  aserradero_01: ['madera', 'taller', 'recursos', 'aldea'],
  tienda_01: ['comercio', 'mercado', 'pociones', 'pueblo'],
  mina_oro: ['oro', 'mina', 'piedra', 'recurso', 'montana'],
  fuente_01: ['agua', 'magia', 'plaza', 'curacion', 'ciudad'],
};

const PROCEDURAL_ASSETS: EngineAssetEntry[] = [
  {
    id: 'proc:human_house',
    rawId: 'human_house',
    kind: 'procedural_prop',
    category: 'edificio',
    label: 'Cabaña Procedural',
    description: 'Estructura modular ligera de madera y tejado rojo.',
    tags: ['aldea', 'casa', 'procedural', 'ligero'],
    footprintTiles: 1.5,
    accentHex: '#d97706',
  },
  {
    id: 'proc:watch_tower',
    rawId: 'watch_tower',
    kind: 'procedural_prop',
    category: 'edificio',
    label: 'Torre Vigía Procedural',
    description: 'Torre hexagonal rápida para perímetros y arenas.',
    tags: ['torre', 'defensa', 'arena', 'fps'],
    footprintTiles: 1.2,
    accentHex: '#b45309',
  },
  {
    id: 'proc:hero_altar',
    rawId: 'hero_altar',
    kind: 'procedural_prop',
    category: 'edificio',
    label: 'Obelisco / Altar Procedural',
    description: 'Pilar cristalino central para santuarios o puntos de control.',
    tags: ['altar', 'obelisco', 'cristal', 'objetivo'],
    footprintTiles: 1.4,
    accentHex: '#38bdf8',
  },
  {
    id: 'proc:gold_mine',
    rawId: 'gold_mine',
    kind: 'procedural_prop',
    category: 'prop',
    label: 'Cristal / Roca Dorada',
    description: 'Formación cristalina mineral brillante.',
    tags: ['cristal', 'oro', 'mineral', 'recurso'],
    footprintTiles: 1.1,
    accentHex: '#facc15',
  },
];

function buildSlotAssets(): EngineAssetEntry[] {
  const raw = slotsJson as Record<string, RawSlotEntry>;
  return Object.entries(raw).map(([slotName, def]) => ({
    id: `slot:${slotName}`,
    rawId: slotName,
    kind: 'slot_prop',
    category: def.categoria,
    label: def.etiqueta,
    description: `Modelo 3D .glb (${def.tamanoCasillas} casillas) con color de facción`,
    tags: [def.categoria, slotName, ...(SLOT_TAGS[slotName] ?? [])],
    footprintTiles: def.tamanoCasillas,
    accentHex:
      def.categoria === 'edificio'
        ? '#f59e0b'
        : def.categoria === 'vegetacion'
          ? '#10b981'
          : '#94a3b8',
  }));
}

function buildActorAssets(): EngineAssetEntry[] {
  return ENGINE_ACTOR_PRESETS.map((preset) => {
    const category: EngineAssetEntry['category'] =
      preset.kind === 'point_light'
        ? 'luz'
        : preset.kind === 'vfx_emitter'
          ? 'vfx'
          : preset.kind === 'trigger_zone'
            ? 'trigger'
            : 'spawn';
    return {
      id: `actor:${preset.id}`,
      rawId: preset.id,
      kind: 'engine_actor',
      category,
      label: preset.label,
      description: preset.description,
      tags: [category, preset.kind, preset.id, ...preset.label.toLowerCase().split(/\s+/)],
      footprintTiles: 1,
      accentHex: preset.accentHex,
      actorPresetId: preset.id,
    };
  });
}

export const STATIC_ENGINE_ASSET_LIBRARY: EngineAssetEntry[] = [
  ...buildSlotAssets(),
  ...PROCEDURAL_ASSETS,
  ...buildActorAssets(),
];

export function getFullAssetLibrary(customModelNames: string[] = []): EngineAssetEntry[] {
  const customEntries: EngineAssetEntry[] = customModelNames.map((name) => ({
    id: `custom:${name}`,
    rawId: name,
    kind: 'custom_prop',
    category: 'custom',
    label: name,
    description: 'Modelo 3D importado por el usuario (.glb/.obj/.mdx)',
    tags: ['custom', 'importado', name.toLowerCase()],
    footprintTiles: 1.5,
    accentHex: '#e879f9',
  }));
  return [...customEntries, ...STATIC_ENGINE_ASSET_LIBRARY];
}

export function searchAssetLibrary(
  query: string,
  categoryFilter: EngineAssetEntry['category'] | 'all' = 'all',
  customModelNames: string[] = []
): EngineAssetEntry[] {
  const all = getFullAssetLibrary(customModelNames);
  const q = query.trim().toLowerCase();
  return all.filter((entry) => {
    if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = `${entry.id} ${entry.label} ${entry.description} ${entry.tags.join(' ')}`.toLowerCase();
    return q.split(/\s+/).every((token) => haystack.includes(token));
  });
}

export function resolvePropAssetId(rawOrPrefixedId: string): {
  slotName?: string;
  proceduralId?: string;
  customName?: string;
  label: string;
} {
  const clean = rawOrPrefixedId.trim();
  if (clean.startsWith('slot:')) {
    const slotName = clean.slice(5);
    const found = STATIC_ENGINE_ASSET_LIBRARY.find((a) => a.id === clean);
    return { slotName, label: found?.label ?? slotName };
  }
  if (clean.startsWith('proc:')) {
    const proceduralId = clean.slice(5);
    const found = STATIC_ENGINE_ASSET_LIBRARY.find((a) => a.id === clean);
    return { proceduralId, label: found?.label ?? proceduralId };
  }
  if (clean.startsWith('custom:')) {
    const customName = clean.slice(7);
    return { customName, label: customName };
  }

  // Fallback raw match
  const byRawSlot = STATIC_ENGINE_ASSET_LIBRARY.find(
    (a) => a.kind === 'slot_prop' && a.rawId === clean
  );
  if (byRawSlot) {
    return { slotName: byRawSlot.rawId, label: byRawSlot.label };
  }
  const byRawProc = STATIC_ENGINE_ASSET_LIBRARY.find(
    (a) => a.kind === 'procedural_prop' && a.rawId === clean
  );
  if (byRawProc) {
    return { proceduralId: byRawProc.rawId, label: byRawProc.label };
  }
  return { slotName: 'roca_01', label: 'Roca / Peñasco' };
}

export function getCatalogSummaryForAi(customModelNames: string[] = []): {
  slots: string[];
  proceduralProps: string[];
  customModels: string[];
  actorPresets: string[];
  groundTextures: string[];
  atmospherePresets: string[];
} {
  return {
    slots: STATIC_ENGINE_ASSET_LIBRARY.filter((a) => a.kind === 'slot_prop').map(
      (a) => `${a.rawId} (${a.label})`
    ),
    proceduralProps: PROCEDURAL_ASSETS.map((a) => `${a.rawId} (${a.label})`),
    customModels: customModelNames,
    actorPresets: ENGINE_ACTOR_PRESETS.map((p) => `${p.id} (${p.label})`),
    groundTextures: ['0:Tierra', '1:Barro/Sendero', '2:Empedrado', '3:Roca/Gris', '4:Pasto', '5:Césped oscuro'],
    atmospherePresets: ['daylight', 'sunset', 'night', 'storm'],
  };
}
