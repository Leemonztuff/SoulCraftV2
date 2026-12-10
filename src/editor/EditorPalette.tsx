/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Box,
  Brush,
  ChevronDown,
  ChevronUp,
  Circle,
  Flag,
  Maximize2,
  Mountain,
  MousePointer,
  Move,
  Paintbrush,
  Plus,
  Redo2,
  RotateCw,
  Square,
  Trash2,
  TrendingUp,
  Undo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  ENGINE_ACTOR_PRESETS,
  EngineActorPresetId,
} from '../render/engineActors';
import { PLAYER_COLORS } from '../models/modelNormalizer';
import { ModelCategory, ModelLoadSource, ModelRegistrySnapshot } from '../models/types';
import { TextureMappingTable } from '../terrain/textureRegistry';
import { TerrainMapData } from '../terrain/types';
import {
  BrushShape,
  CliffToolMode,
  EditorBrushSettings,
  EditorToolCategory,
  FlagToolMode,
  GizmoTransformMode,
  HeightToolMode,
  PlacedObjectSummary,
  PropInteractionMode,
} from './types';

export interface EditorPaletteProps {
  mapData: TerrainMapData;
  textureTable: TextureMappingTable;
  settings: EditorBrushSettings;
  onChange: (next: EditorBrushSettings) => void;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onImportCustomModel: (file: File) => void;
  onImportModZip?: (file: File) => void;
  customModelNames: string[];
  modelsSnapshot?: ModelRegistrySnapshot | null;
  onOpenModelsModal?: () => void;
  selectedPlacedObject?: PlacedObjectSummary | null;
  onChangeSelectedScale?: (scale: [number, number, number]) => void;
  onChangeSelectedRotation?: (rotationDeg: number) => void;
  onDeselectPlacedObject?: () => void;
  onDeleteSelectedPlacedObject?: () => void;
  onAddActorAtCenter?: (presetId: EngineActorPresetId) => void;
}

const BRUSH_SIZES = [1, 2, 3, 5, 8] as const;

const CATEGORIES: Array<{
  id: EditorToolCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'texture', label: 'Textura', icon: Paintbrush },
  { id: 'cliff', label: 'Acantilado', icon: Mountain },
  { id: 'height', label: 'Altura', icon: TrendingUp },
  { id: 'flags', label: 'Plaga/Borde', icon: Flag },
  { id: 'props', label: 'Casas y Props', icon: Box },
  { id: 'actors', label: 'Actores/VFX', icon: Zap },
];

const CLIFF_MODES: Array<{ id: CliffToolMode; label: string }> = [
  { id: 'same', label: 'Nivelar =' },
  { id: 'increase_1', label: 'Subir +1' },
  { id: 'increase_2', label: 'Subir +2' },
  { id: 'decrease_1', label: 'Bajar -1' },
  { id: 'decrease_2', label: 'Bajar -2' },
  { id: 'shallow_water', label: 'Agua poca prof.' },
  { id: 'deep_water', label: 'Agua profunda' },
  { id: 'water_pond', label: 'Estanque suave' },
  { id: 'ramp_add', label: 'Rampa +' },
  { id: 'ramp_remove', label: 'Quitar rampa' },
];

const HEIGHT_MODES: Array<{ id: HeightToolMode; label: string }> = [
  { id: 'raise', label: 'Elevar' },
  { id: 'lower', label: 'Bajar' },
  { id: 'plateau', label: 'Meseta' },
  { id: 'smooth', label: 'Suavizar' },
  { id: 'noise', label: 'Ruido' },
];

const FLAG_MODES: Array<{ id: FlagToolMode; label: string }> = [
  { id: 'blight_add', label: 'Aplicar Plaga' },
  { id: 'blight_remove', label: 'Quitar Plaga' },
  { id: 'boundary_add', label: 'Aplicar Borde' },
  { id: 'boundary_remove', label: 'Quitar Borde' },
];

const SOURCE_SHORT_BADGE: Record<ModelLoadSource | 'custom', { label: string; cls: string }> = {
  propio: { label: 'Propio', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  provisional: { label: 'Provisional', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  generado: { label: 'Generado', cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  custom: { label: 'Importado', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
};

const GIZMO_MODES: Array<{
  id: GizmoTransformMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'scale', label: 'Escalar', icon: Maximize2 },
  { id: 'rotate', label: 'Rotar', icon: RotateCw },
  { id: 'translate', label: 'Mover', icon: Move },
];

export const EditorPalette: React.FC<EditorPaletteProps> = ({
  mapData,
  textureTable,
  settings,
  onChange,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  onUndo,
  onRedo,
  onImportCustomModel,
  onImportModZip,
  customModelNames,
  modelsSnapshot,
  onOpenModelsModal,
  selectedPlacedObject,
  onChangeSelectedScale,
  onChangeSelectedRotation,
  onDeselectPlacedObject,
  onDeleteSelectedPlacedObject,
  onAddActorAtCenter,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [slotCategoryFilter, setSlotCategoryFilter] = useState<ModelCategory>('edificio');
  const showStrength =
    settings.category === 'height' ||
    (settings.category === 'cliff' && settings.cliffMode === 'water_pond');

  const update = (patch: Partial<EditorBrushSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <aside
      data-testid="editor-palette"
      aria-label="Paleta de editor de terreno"
      className="fixed bottom-14 left-3 right-3 z-30 md:absolute md:bottom-auto md:left-3 md:right-auto w-auto md:w-72 max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-10rem)] overflow-y-auto rounded-xl bg-stone-950/94 border border-stone-800 shadow-2xl text-xs text-stone-200 pointer-events-auto select-none shrink-0"
    >
      {/* Palette Header + Undo / Redo */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-stone-800">
        <div className="flex items-center gap-1.5 font-bold text-stone-100 cursor-pointer" onClick={() => setCollapsed(!collapsed)}>
          <Brush className="w-3.5 h-3.5 text-amber-400" />
          <span>Paleta de Terreno</span>
          <button type="button" aria-label={collapsed ? "Expandir" : "Minimizar"} className="p-0.5 hover:text-amber-400 transition">
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Deshacer (Ctrl+Z)"
            aria-label={`Deshacer (${undoCount})`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="tabular-nums">{undoCount}</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Rehacer (Ctrl+Y)"
            aria-label={`Rehacer (${redoCount})`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span className="tabular-nums">{redoCount}</span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-3">
        {/* Category Selector */}
        <div className="grid grid-cols-3 md:grid-cols-2 gap-1.5" role="tablist" aria-label="Herramientas de terreno">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = settings.category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => update({ category: cat.id })}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg font-medium border transition ${
                  active
                    ? 'bg-amber-500 border-amber-400 text-stone-950 font-semibold'
                    : 'bg-stone-900 border-stone-700 text-stone-300 hover:bg-stone-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Brush Shape & Size (hidden for props and actors) */}
        {settings.category !== 'props' && settings.category !== 'actors' && (
          <div className="rounded-lg bg-stone-900/90 border border-stone-800 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-stone-400">Forma y tamaño</span>
              <div className="inline-flex rounded-md bg-stone-950 border border-stone-700 p-0.5">
                {(
                  [
                    { id: 'circle' as BrushShape, label: 'Círculo', icon: Circle },
                    { id: 'square' as BrushShape, label: 'Cuadrado', icon: Square },
                  ] as const
                ).map((sh) => {
                  const Icon = sh.icon;
                  const active = settings.shape === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => update({ shape: sh.id })}
                      aria-pressed={active}
                      aria-label={`Forma ${sh.label}`}
                      title={sh.label}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition ${
                        active
                          ? 'bg-amber-500 text-stone-950 font-semibold'
                          : 'text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{sh.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {BRUSH_SIZES.map((sz) => {
                const active = settings.size === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => update({ size: sz })}
                    aria-pressed={active}
                    aria-label={`Tamaño de pincel ${sz}`}
                    className={`py-1 rounded-md font-semibold border transition ${
                      active
                        ? 'bg-amber-500 border-amber-400 text-stone-950'
                        : 'bg-stone-950 border-stone-700 text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>

            {showStrength && (
              <div className="pt-1 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="brush-strength" className="text-stone-400">
                    Intensidad
                  </label>
                  <span className="font-mono text-stone-200">{settings.strength}</span>
                </div>
                <input
                  id="brush-strength"
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={settings.strength}
                  onChange={(e) => update({ strength: Number(e.target.value) })}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            )}
          </div>
        )}

        {/* Category-Specific Subtools */}
        {settings.category === 'texture' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-stone-400">
              Texturas del suelo ({mapData.groundTextures.length})
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
              {mapData.groundTextures.map((code, index) => {
                const entry = textureTable[code];
                const isUnknown = !entry;
                const rgb = entry?.palette.base ?? [217, 70, 239];
                const active = settings.textureIndex === index;
                return (
                  <button
                    key={`${code}-${index}`}
                    type="button"
                    onClick={() => update({ textureIndex: index })}
                    aria-pressed={active}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left transition ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 text-stone-50 font-semibold'
                        : isUnknown
                          ? 'bg-fuchsia-950/60 border-fuchsia-500/70 text-yellow-200 hover:bg-fuchsia-900/70'
                          : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      aria-hidden="true"
                      className="w-4 h-4 rounded border border-white/25 shrink-0"
                    >
                      <rect
                        width="16"
                        height="16"
                        fill={`rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`}
                      />
                    </svg>
                    <div className="min-w-0 leading-tight">
                      <div className="font-mono text-[11px]">{code}</div>
                      <div className="text-[10px] text-stone-400 truncate">
                        {entry?.label ?? 'Desconocida'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {settings.category === 'cliff' && (
          <div className="space-y-2.5">
            {mapData.cliffTextures.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-stone-400">Tipo de acantilado</div>
                <div className="flex flex-wrap gap-1.5">
                  {mapData.cliffTextures.map((code, idx) => {
                    const entry = textureTable[code];
                    const active = settings.cliffTextureIndex === idx;
                    return (
                      <button
                        key={`${code}-${idx}`}
                        type="button"
                        onClick={() => update({ cliffTextureIndex: idx })}
                        aria-pressed={active}
                        className={`px-2.5 py-1 rounded-md border font-mono text-[11px] transition ${
                          active
                            ? 'bg-amber-500 border-amber-400 text-stone-950 font-semibold'
                            : 'bg-stone-900 border-stone-700 text-stone-300 hover:bg-stone-800'
                        }`}
                        title={entry?.label ?? code}
                      >
                        {code}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-medium text-stone-400">Operación de nivel y agua</div>
              <div className="grid grid-cols-2 gap-1.5">
                {CLIFF_MODES.map((m) => {
                  const active = settings.cliffMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => update({ cliffMode: m.id })}
                      aria-pressed={active}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                        active
                          ? 'bg-amber-500 border-amber-400 text-stone-950 font-semibold'
                          : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {settings.category === 'height' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-stone-400">Deformación de altura</div>
            <div className="grid grid-cols-2 gap-1.5">
              {HEIGHT_MODES.map((m) => {
                const active = settings.heightMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => update({ heightMode: m.id })}
                    aria-pressed={active}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                      active
                        ? 'bg-sky-500 border-sky-400 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {settings.category === 'flags' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-stone-400">Plaga y borde de mapa</div>
            <div className="grid grid-cols-2 gap-1.5">
              {FLAG_MODES.map((m) => {
                const active = settings.flagMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => update({ flagMode: m.id })}
                    aria-pressed={active}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                      active
                        ? 'bg-purple-500 border-purple-400 text-stone-950 font-semibold'
                        : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {settings.category === 'props' && (
          <div className="space-y-2.5">
            {/* Interaction mode: Colocar vs Seleccionar */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-900 border border-stone-800 p-0.5">
              {(
                [
                  { id: 'place' as PropInteractionMode, label: 'Colocar', icon: Plus },
                  { id: 'select' as PropInteractionMode, label: 'Seleccionar / Gizmo', icon: MousePointer },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = (settings.propInteractionMode ?? 'place') === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => update({ propInteractionMode: m.id })}
                    aria-pressed={active}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition ${
                      active
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Selected Object Inspector + Gizmo Mode + Individual Scale Controls */}
            {selectedPlacedObject ? (
              <div
                data-testid="selected-object-inspector"
                className="rounded-lg bg-stone-900/95 border border-amber-500/60 p-2.5 space-y-2 shadow-lg"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                        Selección actual
                      </span>
                    </div>
                    <div className="font-semibold text-stone-50 truncate mt-0.5">
                      {selectedPlacedObject.label}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${
                          SOURCE_SHORT_BADGE[selectedPlacedObject.source].cls
                        }`}
                      >
                        {SOURCE_SHORT_BADGE[selectedPlacedObject.source].label}
                      </span>
                      <span className="font-mono text-[10px] text-stone-400">
                        ({selectedPlacedObject.worldX}, {selectedPlacedObject.worldY})
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onDeleteSelectedPlacedObject && (
                      <button
                        type="button"
                        onClick={onDeleteSelectedPlacedObject}
                        title="Eliminar objeto (Supr)"
                        aria-label="Eliminar objeto seleccionado"
                        className="p-1 rounded bg-red-950/80 border border-red-800/70 text-red-300 hover:bg-red-900 hover:text-white transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onDeselectPlacedObject && (
                      <button
                        type="button"
                        onClick={onDeselectPlacedObject}
                        title="Deseleccionar (Esc)"
                        aria-label="Deseleccionar objeto"
                        className="p-1 rounded bg-stone-800 border border-stone-700 text-stone-300 hover:bg-stone-700 hover:text-white transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Gizmo Mode Toggle */}
                <div className="space-y-1">
                  <div className="text-[10px] text-stone-400">Modo de gizmo 3D</div>
                  <div className="grid grid-cols-3 gap-1 rounded-md bg-stone-950 border border-stone-800 p-0.5">
                    {GIZMO_MODES.map((gm) => {
                      const Icon = gm.icon;
                      const active = (settings.gizmoMode ?? 'scale') === gm.id;
                      return (
                        <button
                          key={gm.id}
                          type="button"
                          onClick={() => update({ gizmoMode: gm.id })}
                          aria-pressed={active}
                          className={`inline-flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium transition ${
                            active
                              ? 'bg-emerald-500 text-stone-950 font-semibold'
                              : 'text-stone-300 hover:bg-stone-800'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{gm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Uniform Scale Slider + 1x Reset */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <label htmlFor="selected-uniform-scale" className="text-stone-300 font-medium">
                      Escala uniforme
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-amber-300 font-semibold">
                        {(
                          (selectedPlacedObject.scale[0] +
                            selectedPlacedObject.scale[1] +
                            selectedPlacedObject.scale[2]) /
                          3
                        ).toFixed(2)}
                        ×
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeSelectedScale?.([1, 1, 1])}
                        className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[10px] text-stone-200 hover:bg-stone-700 transition"
                        title="Restablecer escala a 1×"
                      >
                        1×
                      </button>
                    </div>
                  </div>
                  <input
                    id="selected-uniform-scale"
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={Number(
                      (
                        (selectedPlacedObject.scale[0] +
                          selectedPlacedObject.scale[1] +
                          selectedPlacedObject.scale[2]) /
                        3
                      ).toFixed(2)
                    )}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onChangeSelectedScale?.([val, val, val]);
                    }}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                {/* Per-axis X / Y / Z Scale Inputs */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label key={axis} className="flex flex-col gap-0.5 text-[10px] text-stone-400">
                      <span className="font-mono text-stone-300">Escala {axis}</span>
                      <input
                        type="number"
                        min={0.15}
                        max={5.0}
                        step={0.05}
                        aria-label={`Escala eje ${axis}`}
                        value={Number(selectedPlacedObject.scale[idx].toFixed(2))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          const next: [number, number, number] = [
                            ...selectedPlacedObject.scale,
                          ] as [number, number, number];
                          next[idx] = Math.max(0.15, Math.min(5.0, v));
                          onChangeSelectedScale?.(next);
                        }}
                        className="w-full rounded bg-stone-950 border border-stone-700 px-1.5 py-1 font-mono text-[11px] text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                    </label>
                  ))}
                </div>

                {/* Rotation Z Slider */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <label htmlFor="selected-rotation-z" className="text-stone-400">
                      Rotación Z
                    </label>
                    <span className="font-mono text-stone-200">
                      {selectedPlacedObject.rotationDeg}°
                    </span>
                  </div>
                  <input
                    id="selected-rotation-z"
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={selectedPlacedObject.rotationDeg}
                    onChange={(e) => onChangeSelectedRotation?.(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-stone-900/70 border border-stone-800 px-2.5 py-2 text-[10px] text-stone-400 leading-snug">
                Haz clic sobre un modelo colocado en el mapa para seleccionarlo, ver su contorno/anillo y editar su escala con el gizmo 3D.
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-stone-400">Modelos y Ranuras</span>
                {onOpenModelsModal && (
                  <button
                    type="button"
                    onClick={onOpenModelsModal}
                    className="text-[11px] text-amber-400 hover:text-amber-300 underline"
                  >
                    Ver estado ({modelsSnapshot ? Object.keys(modelsSnapshot.statuses).length : 0})
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <label className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold cursor-pointer transition text-[11px]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importar 3D (.glb, .obj, .mdx)</span>
                  <input
                    type="file"
                    accept=".glb,.gltf,.obj,.mdx"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) onImportCustomModel(f);
                    }}
                    className="hidden"
                    aria-label="Importar archivo de modelo 3D"
                  />
                </label>

                {onImportModZip && (
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-stone-50 font-semibold cursor-pointer transition text-[11px]" title="Cargar ZIP con modelos mod de Warcraft III en lote">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Cargar ZIP Mods</span>
                    <input
                      type="file"
                      accept=".zip"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) onImportModZip(f);
                      }}
                      className="hidden"
                      aria-label="Cargar ZIP de mods"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Category filter for configured slots */}
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-stone-900 border border-stone-800 p-0.5">
              {(
                [
                  { id: 'edificio', label: 'Edificios' },
                  { id: 'vegetacion', label: 'Vegetación' },
                  { id: 'prop', label: 'Props' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSlotCategoryFilter(c.id)}
                  className={`py-1 rounded-md text-[11px] font-medium transition ${
                    slotCategoryFilter === c.id
                      ? 'bg-amber-500 text-stone-950 font-semibold'
                      : 'text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Player TeamColor picker when placing buildings */}
            {slotCategoryFilter === 'edificio' && (
              <div className="rounded-lg bg-stone-900/90 border border-stone-800 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-stone-400">
                  <span>Color jugador (TeamColor)</span>
                  <span className="font-mono text-stone-200">
                    J{(settings.selectedPlayerIndex ?? 0) + 1}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {PLAYER_COLORS.map((hex, idx) => {
                    const active = (settings.selectedPlayerIndex ?? 0) === idx;
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => update({ selectedPlayerIndex: idx })}
                        aria-label={`Color de jugador ${idx + 1}`}
                        aria-pressed={active}
                        className={`h-5 rounded border transition ${
                          active
                            ? 'border-white ring-1 ring-amber-400 scale-105'
                            : 'border-stone-700 opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[10px] text-stone-400">Ranuras disponibles:</div>
              <div className="grid grid-cols-1 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
                {modelsSnapshot &&
                  Object.values(modelsSnapshot.statuses)
                    .filter((s) => s.categoria === slotCategoryFilter)
                    .map((slot) => {
                      const id = `slot:${slot.slotName}`;
                      const active = settings.selectedPropTemplateId === id;
                      const badge = SOURCE_SHORT_BADGE[slot.source];
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => update({ selectedPropTemplateId: id })}
                          aria-pressed={active}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left text-xs transition ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 text-stone-50 font-semibold'
                              : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{slot.etiqueta}</div>
                            <div className="font-mono text-[10px] text-stone-400">
                              {slot.slotName} • {slot.tamanoCasillas[0]}×{slot.tamanoCasillas[1]} cas.
                            </div>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold shrink-0 ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </button>
                      );
                    })}

                {customModelNames.map((name) => {
                  const id = `custom:${name}`;
                  const active = settings.selectedPropTemplateId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ selectedPropTemplateId: id })}
                      aria-pressed={active}
                      className={`px-2.5 py-2 rounded-lg border text-left text-xs transition ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-stone-50 font-semibold'
                          : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      {name} (Importado)
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[10px] text-stone-400 leading-snug">
              {(settings.propInteractionMode ?? 'place') === 'select'
                ? 'Modo selección: clic sobre un objeto para editar su escala, rotarlo o moverlo.'
                : 'Clic en el terreno para colocar; clic sobre un objeto ya colocado para seleccionarlo.'}
            </p>
          </div>
        )}

        {settings.category === 'actors' && (
          <div className="space-y-2.5" data-testid="actors-palette-section">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-900 border border-stone-800 p-0.5">
              {(
                [
                  { id: 'place' as PropInteractionMode, label: 'Colocar', icon: Plus },
                  { id: 'select' as PropInteractionMode, label: 'Seleccionar', icon: MousePointer },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = (settings.propInteractionMode ?? 'place') === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => update({ propInteractionMode: m.id })}
                    aria-pressed={active}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                      active
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {onAddActorAtCenter && (
              <button
                type="button"
                data-testid="add-actor-center-button"
                onClick={() =>
                  onAddActorAtCenter(
                    (settings.selectedActorPresetId as EngineActorPresetId) ?? 'torch_light'
                  )
                }
                className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-[11px] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Colocar en centro de cámara</span>
              </button>
            )}

            <div className="space-y-1">
              <div className="text-[10px] font-medium text-stone-400">
                Prefabs de Motor (Luces, Triggers, Emisores)
              </div>
              <div className="grid grid-cols-1 gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                {ENGINE_ACTOR_PRESETS.map((preset) => {
                  const active =
                    (settings.selectedActorPresetId ?? 'torch_light') === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`actor-preset-${preset.id}`}
                      onClick={() =>
                        update({
                          selectedActorPresetId: preset.id,
                          propInteractionMode: 'place',
                        })
                      }
                      aria-pressed={active}
                      className={`flex items-start gap-2 px-2.5 py-2 rounded-lg border text-left transition ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-stone-50'
                          : 'bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm mt-1 shrink-0"
                        style={{ backgroundColor: preset.accentHex }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[11px] leading-tight">
                          {preset.label}
                        </div>
                        <div className="text-[10px] text-stone-400 leading-snug mt-0.5">
                          {preset.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-[10px] text-stone-400 leading-snug">
              Clic en el terreno para instanciar el actor seleccionado; clic en un gizmo para editar sus propiedades en el Inspector.
            </p>
          </div>
        )}

        <p className="text-[11px] text-stone-400 pt-1 border-t border-stone-800/80 leading-snug">
          Clic izq.: aplicar pincel/colocar • Clic der./medio: mover cámara • Ctrl+Z / Ctrl+Y: deshacer/rehacer
        </p>
      </div>
      )}
    </aside>
  );
};
