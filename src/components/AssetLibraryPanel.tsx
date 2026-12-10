/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Searchable, Tag-Filtered Unified 3D Asset Library Panel for the Editor Workbench.
 */

import React, { useState } from 'react';
import { Box, Plus, Search } from 'lucide-react';
import { EngineAssetEntry, searchAssetLibrary } from '../engine/assetLibrary';

interface AssetLibraryPanelProps {
  customModelNames: string[];
  onSelectAssetToPlace: (asset: EngineAssetEntry) => void;
  onAddActorPreset?: (presetId: string) => void;
}

const CATEGORY_TABS: Array<{ id: EngineAssetEntry['category'] | 'all'; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'edificio', label: 'Edificios' },
  { id: 'vegetacion', label: 'Vegetación' },
  { id: 'prop', label: 'Props' },
  { id: 'luz', label: 'Luces' },
  { id: 'vfx', label: 'VFX' },
  { id: 'trigger', label: 'Triggers' },
  { id: 'custom', label: 'Custom' },
];

export const AssetLibraryPanel: React.FC<AssetLibraryPanelProps> = ({
  customModelNames,
  onSelectAssetToPlace,
  onAddActorPreset,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<EngineAssetEntry['category'] | 'all'>('all');

  const filteredAssets = searchAssetLibrary(query, selectedCategory, customModelNames);

  return (
    <div
      data-testid="asset-library-panel"
      className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl bg-stone-950/95 border border-stone-800 shadow-2xl text-xs text-stone-200 p-3 space-y-3 pointer-events-auto select-none"
    >
      <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-2">
        <div className="flex items-center gap-2">
          <Box className="w-4 h-4 text-amber-400" />
          <h2 className="font-bold text-stone-50">Librería Unificada de Assets 3D</h2>
        </div>
        <span className="font-mono text-[10px] text-stone-400">
          {filteredAssets.length} disp.
        </span>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-stone-400 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, tag o ID..."
          aria-label="Buscar en librería de assets"
          className="w-full rounded-lg bg-stone-900 border border-stone-700 pl-8 pr-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
        />
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
        {CATEGORY_TABS.map((tab) => {
          const active = selectedCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedCategory(tab.id)}
              className={`px-2 py-1 rounded text-[10px] font-semibold transition whitespace-nowrap ${
                active
                  ? 'bg-amber-500 text-stone-950'
                  : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Asset Catalog Grid */}
      <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
        {filteredAssets.map((asset) => (
          <div
            key={asset.id}
            onClick={() => {
              if (asset.kind === 'engine_actor' && asset.actorPresetId && onAddActorPreset) {
                onAddActorPreset(asset.actorPresetId);
              } else {
                onSelectAssetToPlace(asset);
              }
            }}
            className="group flex items-center justify-between gap-2 rounded-lg bg-stone-900/80 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/50 p-2 cursor-pointer transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                style={{ backgroundColor: asset.accentHex }}
                className="w-3 h-3 rounded-full shrink-0 shadow-sm"
              />
              <div className="min-w-0">
                <div className="font-semibold text-stone-100 truncate group-hover:text-amber-300 transition">
                  {asset.label}
                </div>
                <div className="text-[10px] font-mono text-stone-400 truncate">
                  {asset.id} · {asset.footprintTiles} casillas
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label={`Colocar ${asset.label}`}
              className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 group-hover:bg-amber-500 group-hover:text-stone-950 group-hover:border-amber-400 font-semibold text-[10px] flex items-center gap-1 transition shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Usar</span>
            </button>
          </div>
        ))}

        {filteredAssets.length === 0 && (
          <div className="py-8 text-center text-stone-400 text-xs">
            No se encontraron assets con &quot;{query}&quot;.
          </div>
        )}
      </div>
    </div>
  );
};
