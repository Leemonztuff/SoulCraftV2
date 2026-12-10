/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Activity,
  Camera,
  ChevronRight,
  Copy,
  Crosshair,
  Flame,
  Lightbulb,
  Magnet,
  MapPin,
  Move,
  Play,
  Plus,
  RotateCw,
  Scaling,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Zap,
} from 'lucide-react';
import { ElementType } from '../game/types';
import {
  EngineActor,
  EngineActorPresetId,
  LightFlickerMode,
  TriggerActionKind,
  TriggerEventMode,
} from '../render/engineActors';
import {
  AtmospherePresetId,
  ENGINE_ENVIRONMENT_PRESETS,
  EngineEnvironmentSettings,
  ViewportShadingMode,
} from '../render/engineEnvironment';
import { TerrainSceneStats } from '../render/TerrainScene';
import { VfxEngineMetrics, VfxQualityPreset } from '../vfx/types';
import { GizmoTransformMode, PlacedObjectSummary } from './types';

export type EngineInspectorTab = 'inspector' | 'atmosphere' | 'profiler';

interface EngineInspectorPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: EngineInspectorTab;
  onChangeTab: (tab: EngineInspectorTab) => void;
  selectedObject: PlacedObjectSummary | null;
  selectedActor?: EngineActor | null;
  onUpdateActor?: (id: string, patch: Partial<EngineActor>) => void;
  onFocusActor?: (id: string) => void;
  onDuplicateActor?: () => void;
  onDeleteActor?: () => void;
  onTestTriggerActor?: (id: string) => void;
  onQuickAddActor?: (presetId: EngineActorPresetId) => void;
  gizmoMode: GizmoTransformMode;
  onChangeGizmoMode: (mode: GizmoTransformMode) => void;
  onUpdatePosition: (pos: { worldX: number; worldY: number; worldZ: number }) => void;
  onUpdateRotationDeg: (deg: number) => void;
  onUpdateScale: (scale: [number, number, number] | number) => void;
  onFocusSelected: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  environment: EngineEnvironmentSettings;
  onChangeEnvironment: (next: EngineEnvironmentSettings) => void;
  shadingMode?: ViewportShadingMode;
  onChangeShadingMode?: (mode: ViewportShadingMode) => void;
  gridSnap?: number;
  onChangeGridSnap?: (snap: number) => void;
  rotSnapDeg?: number;
  onChangeRotSnapDeg?: (deg: number) => void;
  onSelectCameraPreset?: (preset: 'perspective' | 'top' | 'cinematic') => void;
  editorSimEnabled?: boolean;
  onToggleEditorSim?: () => void;
  stats: TerrainSceneStats;
  vfxQualityPreset: VfxQualityPreset;
  vfxMetrics?: VfxEngineMetrics | null;
  onCycleVfxQuality: () => void;
  placedCount: number;
  actorCount?: number;
}

const PRESET_CARDS: Array<{ id: Exclude<AtmospherePresetId, 'custom'>; label: string }> = [
  { id: 'daylight', label: 'Mediodía' },
  { id: 'sunset', label: 'Atardecer' },
  { id: 'night', label: 'Noche' },
  { id: 'storm', label: 'Tormenta' },
];

const VFX_ELEMENTS: ElementType[] = ['Fuego', 'Agua', 'Planta', 'Eléctrico', 'Volador'];

export const EngineInspectorPanel: React.FC<EngineInspectorPanelProps> = ({
  collapsed,
  onToggleCollapse,
  activeTab,
  onChangeTab,
  selectedObject,
  selectedActor = null,
  onUpdateActor,
  onFocusActor,
  onDuplicateActor,
  onDeleteActor,
  onTestTriggerActor,
  onQuickAddActor,
  gizmoMode,
  onChangeGizmoMode,
  onUpdatePosition,
  onUpdateRotationDeg,
  onUpdateScale,
  onFocusSelected,
  onDuplicateSelected,
  onDeleteSelected,
  environment,
  onChangeEnvironment,
  shadingMode = 'lit',
  onChangeShadingMode,
  gridSnap = 0,
  onChangeGridSnap,
  rotSnapDeg = 0,
  onChangeRotSnapDeg,
  onSelectCameraPreset,
  editorSimEnabled = true,
  onToggleEditorSim,
  stats,
  vfxQualityPreset,
  vfxMetrics,
  onCycleVfxQuality,
  placedCount,
  actorCount = 0,
}) => {
  const [uniformScale, setUniformScale] = useState(true);

  if (collapsed) {
    return (
      <button
        type="button"
        data-testid="expand-engine-inspector"
        onClick={onToggleCollapse}
        className="px-3 py-2 rounded-lg bg-stone-950/95 border border-stone-800 hover:border-amber-500/70 text-xs font-semibold text-stone-200 flex items-center gap-2 shadow-xl pointer-events-auto"
      >
        <Sliders className="w-3.5 h-3.5 text-amber-400" />
        <span>Inspector &amp; Render</span>
        <span className="font-mono tabular-nums text-[11px] text-emerald-400">
          {stats.fps} FPS
        </span>
      </button>
    );
  }

  const updateEnvField = <K extends keyof EngineEnvironmentSettings>(
    key: K,
    value: EngineEnvironmentSettings[K],
    keepPreset = false
  ) => {
    onChangeEnvironment({
      ...environment,
      preset: keepPreset ? environment.preset : 'custom',
      [key]: value,
    });
  };

  const renderActorIcon = (kind: EngineActor['kind']) => {
    if (kind === 'point_light') return <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
    if (kind === 'trigger_zone') return <Zap className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
    if (kind === 'vfx_emitter') return <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
    return <MapPin className="w-3.5 h-3.5 text-yellow-300 shrink-0" />;
  };

  return (
    <aside
      data-testid="engine-inspector-panel"
      className="w-80 max-w-[calc(100vw-1.5rem)] rounded-lg bg-stone-950/95 border border-stone-800 shadow-2xl flex flex-col max-h-[calc(100vh-12.5rem)] pointer-events-auto select-none overflow-hidden shrink-0"
    >
      {/* Panel Header */}
      <div className="px-3 py-2 border-b border-stone-800 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-200">
          Estudio del Motor
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Contraer panel de inspector"
          className="p-1 text-stone-400 hover:text-stone-100 transition"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Underline Tab Bar */}
      <div className="grid grid-cols-3 border-b border-stone-800 bg-stone-900/60 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => onChangeTab('inspector')}
          className={`py-2 flex items-center justify-center gap-1 border-b-2 transition ${
            activeTab === 'inspector'
              ? 'border-amber-400 text-amber-300 bg-stone-950/60'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Inspector</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('atmosphere')}
          className={`py-2 flex items-center justify-center gap-1 border-b-2 transition ${
            activeTab === 'atmosphere'
              ? 'border-amber-400 text-amber-300 bg-stone-950/60'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <Sun className="w-3.5 h-3.5" />
          <span>Atmósfera</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('profiler')}
          className={`py-2 flex items-center justify-center gap-1 border-b-2 transition ${
            activeTab === 'profiler'
              ? 'border-amber-400 text-amber-300 bg-stone-950/60'
              : 'border-transparent text-stone-400 hover:text-stone-200'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Motor</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
        {activeTab === 'inspector' && (
          <>
            {selectedActor ? (
              <div className="space-y-3" data-testid="selected-actor-inspector">
                <div className="pb-2 border-b border-stone-800 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      {renderActorIcon(selectedActor.kind)}
                      <input
                        type="text"
                        value={selectedActor.name}
                        aria-label="Nombre del actor"
                        onChange={(e) => onUpdateActor?.(selectedActor.id, { name: e.target.value })}
                        className="w-full bg-stone-900 border border-stone-800 rounded px-1.5 py-0.5 text-xs font-bold text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase text-stone-400">
                        {selectedActor.kind}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateActor?.(selectedActor.id, { enabled: !selectedActor.enabled })
                        }
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold transition ${
                          selectedActor.enabled
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            : 'bg-stone-900 border-stone-700 text-stone-400'
                        }`}
                      >
                        {selectedActor.enabled ? 'Activo' : 'Desactivado'}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onFocusActor?.(selectedActor.id)}
                      title="Enfocar cámara (F)"
                      className="p-1.5 rounded border border-stone-800 bg-stone-900 hover:border-amber-500 text-stone-300 hover:text-amber-300 transition"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDuplicateActor}
                      title="Duplicar actor (Ctrl+D)"
                      className="p-1.5 rounded border border-stone-800 bg-stone-900 hover:border-emerald-500 text-stone-300 hover:text-emerald-300 transition"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteActor}
                      title="Eliminar actor (Supr)"
                      className="p-1.5 rounded border border-stone-800 bg-stone-900 hover:border-red-500 text-stone-300 hover:text-red-400 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Transform */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                    Posición &amp; Altura Z (u)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { axis: 'X', key: 'worldX', color: 'text-rose-400', val: selectedActor.worldX },
                        { axis: 'Y', key: 'worldY', color: 'text-emerald-400', val: selectedActor.worldY },
                        { axis: 'Z+', key: 'heightOffsetZ', color: 'text-sky-400', val: selectedActor.heightOffsetZ },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.axis}
                        className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded px-1.5 py-1"
                      >
                        <span className={`font-mono font-bold text-[10px] ${item.color}`}>
                          {item.axis}
                        </span>
                        <input
                          type="number"
                          value={Math.round(item.val)}
                          step={16}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (!Number.isFinite(num)) return;
                            onUpdateActor?.(selectedActor.id, { [item.key]: num });
                          }}
                          className="w-full bg-transparent font-mono tabular-nums text-[11px] text-stone-100 focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Point Light Inspector */}
                {selectedActor.kind === 'point_light' && (
                  <div className="space-y-2.5 pt-2 border-t border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-stone-300">Color de Luz</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-stone-400">
                          {selectedActor.color ?? '#ff8c38'}
                        </span>
                        <input
                          type="color"
                          value={selectedActor.color ?? '#ff8c38'}
                          aria-label="Color de luz puntual"
                          onChange={(e) =>
                            onUpdateActor?.(selectedActor.id, { color: e.target.value })
                          }
                          className="w-7 h-5 rounded border border-stone-700 bg-transparent cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Intensidad PBR</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {(selectedActor.intensity ?? 3.2).toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={8.0}
                        step={0.1}
                        value={selectedActor.intensity ?? 3.2}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { intensity: Number(e.target.value) })
                        }
                        className="w-full accent-amber-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Alcance (Radio)</span>
                        <span className="font-mono tabular-nums text-stone-200">
                          {Math.round(selectedActor.range ?? 640)} u
                        </span>
                      </div>
                      <input
                        type="range"
                        min={160}
                        max={1600}
                        step={32}
                        value={selectedActor.range ?? 640}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { range: Number(e.target.value) })
                        }
                        className="w-full accent-amber-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Animación de Luz
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'none', label: 'Estática' },
                            { id: 'torch', label: 'Antorcha' },
                            { id: 'pulse', label: 'Pulso' },
                          ] as const satisfies ReadonlyArray<{ id: LightFlickerMode; label: string }>
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => onUpdateActor?.(selectedActor.id, { flicker: f.id })}
                            className={`py-1 rounded border text-[10px] font-semibold transition ${
                              (selectedActor.flicker ?? 'none') === f.id
                                ? 'bg-amber-500 border-amber-400 text-stone-950'
                                : 'bg-stone-900 border-stone-800 text-stone-300 hover:bg-stone-800'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Trigger Zone Inspector */}
                {selectedActor.kind === 'trigger_zone' && (
                  <div className="space-y-2.5 pt-2 border-t border-stone-800">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Radio de Activación</span>
                        <span className="font-mono tabular-nums text-cyan-300">
                          {Math.round(selectedActor.radius ?? 160)} u
                        </span>
                      </div>
                      <input
                        type="range"
                        min={64}
                        max={480}
                        step={16}
                        value={selectedActor.radius ?? 160}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { radius: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-400"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'on_enter', label: 'Al Entrar' },
                          { id: 'on_interact', label: 'Al Interactuar' },
                        ] as const satisfies ReadonlyArray<{ id: TriggerEventMode; label: string }>
                      ).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => onUpdateActor?.(selectedActor.id, { triggerOn: ev.id })}
                          className={`py-1 rounded border text-[10px] font-semibold transition ${
                            (selectedActor.triggerOn ?? 'on_enter') === ev.id
                              ? 'bg-cyan-500 border-cyan-400 text-stone-950'
                              : 'bg-stone-900 border-stone-800 text-stone-300 hover:bg-stone-800'
                          }`}
                        >
                          {ev.label}
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center justify-between text-[11px] text-stone-300 cursor-pointer">
                      <span>Ejecutar una sola vez</span>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedActor.once)}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { once: e.target.checked })
                        }
                        className="accent-cyan-400"
                      />
                    </label>

                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Acción de Blueprint
                      </span>
                      <select
                        value={selectedActor.action ?? 'spawn_vfx'}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, {
                            action: e.target.value as TriggerActionKind,
                          })
                        }
                        className="w-full rounded bg-stone-900 border border-stone-800 px-2 py-1.5 text-xs text-stone-100 focus:outline-none focus:border-cyan-400"
                      >
                        <option value="spawn_vfx">Disparar Explosión VFX</option>
                        <option value="set_atmosphere">Cambiar Atmósfera</option>
                        <option value="show_dialogue">Mostrar Diálogo</option>
                        <option value="heal_party">Curar Equipo + Aura</option>
                        <option value="teleport">Teletransportar Jugador</option>
                      </select>
                    </div>

                    {(selectedActor.action ?? 'spawn_vfx') === 'spawn_vfx' && (
                      <div className="space-y-1">
                        <span className="text-[10px] text-stone-400">Elemento del Hechizo</span>
                        <select
                          value={selectedActor.vfxElement ?? 'Fuego'}
                          onChange={(e) =>
                            onUpdateActor?.(selectedActor.id, {
                              vfxElement: e.target.value as ElementType,
                            })
                          }
                          className="w-full rounded bg-stone-900 border border-stone-800 px-2 py-1 text-xs text-stone-100"
                        >
                          {VFX_ELEMENTS.map((el) => (
                            <option key={el} value={el}>
                              {el}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {selectedActor.action === 'set_atmosphere' && (
                      <div className="space-y-1">
                        <span className="text-[10px] text-stone-400">Clima Objetivo</span>
                        <select
                          value={selectedActor.atmospherePreset ?? 'storm'}
                          onChange={(e) =>
                            onUpdateActor?.(selectedActor.id, {
                              atmospherePreset: e.target.value as Exclude<
                                AtmospherePresetId,
                                'custom'
                              >,
                            })
                          }
                          className="w-full rounded bg-stone-900 border border-stone-800 px-2 py-1 text-xs text-stone-100"
                        >
                          {PRESET_CARDS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {selectedActor.action === 'show_dialogue' && (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={selectedActor.dialogueSpeaker ?? ''}
                          placeholder="Nombre del hablante..."
                          onChange={(e) =>
                            onUpdateActor?.(selectedActor.id, { dialogueSpeaker: e.target.value })
                          }
                          className="w-full rounded bg-stone-900 border border-stone-800 px-2 py-1 text-xs text-stone-100"
                        />
                        <textarea
                          rows={2}
                          value={selectedActor.dialogueText ?? ''}
                          placeholder="Texto del diálogo..."
                          onChange={(e) =>
                            onUpdateActor?.(selectedActor.id, { dialogueText: e.target.value })
                          }
                          className="w-full rounded bg-stone-900 border border-stone-800 px-2 py-1 text-xs text-stone-100 resize-none"
                        />
                      </div>
                    )}

                    {selectedActor.action === 'teleport' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded px-1.5 py-1">
                          <span className="font-mono text-[10px] text-rose-400">Dest X</span>
                          <input
                            type="number"
                            step={32}
                            value={selectedActor.targetX ?? 0}
                            onChange={(e) =>
                              onUpdateActor?.(selectedActor.id, { targetX: Number(e.target.value) })
                            }
                            className="w-full bg-transparent font-mono tabular-nums text-[11px] text-stone-100 focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded px-1.5 py-1">
                          <span className="font-mono text-[10px] text-emerald-400">Dest Y</span>
                          <input
                            type="number"
                            step={32}
                            value={selectedActor.targetY ?? 0}
                            onChange={(e) =>
                              onUpdateActor?.(selectedActor.id, { targetY: Number(e.target.value) })
                            }
                            className="w-full bg-transparent font-mono tabular-nums text-[11px] text-stone-100 focus:outline-none"
                          />
                        </label>
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="test-trigger-actor-button"
                      onClick={() => onTestTriggerActor?.(selectedActor.id)}
                      className="w-full py-1.5 px-2.5 rounded bg-cyan-500 hover:bg-cyan-400 text-stone-950 font-bold text-[11px] flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Probar Evento Ahora</span>
                    </button>
                  </div>
                )}

                {/* VFX Emitter Inspector */}
                {selectedActor.kind === 'vfx_emitter' && (
                  <div className="space-y-2.5 pt-2 border-t border-stone-800">
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Elemento de Partículas
                      </span>
                      <select
                        value={selectedActor.element ?? 'Fuego'}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, {
                            element: e.target.value as ElementType,
                          })
                        }
                        className="w-full rounded bg-stone-900 border border-stone-800 px-2 py-1.5 text-xs text-stone-100"
                      >
                        {VFX_ELEMENTS.map((el) => (
                          <option key={el} value={el}>
                            {el}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Tasa de Emisión</span>
                        <span className="font-mono tabular-nums text-rose-300">
                          {selectedActor.ratePerSec ?? 14} /seg
                        </span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={36}
                        step={1}
                        value={selectedActor.ratePerSec ?? 14}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { ratePerSec: Number(e.target.value) })
                        }
                        className="w-full accent-rose-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Radio de Dispersión</span>
                        <span className="font-mono tabular-nums text-stone-200">
                          {Math.round(selectedActor.radius ?? 55)} u
                        </span>
                      </div>
                      <input
                        type="range"
                        min={16}
                        max={240}
                        step={8}
                        value={selectedActor.radius ?? 55}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { radius: Number(e.target.value) })
                        }
                        className="w-full accent-rose-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Escala de Partícula</span>
                        <span className="font-mono tabular-nums text-stone-200">
                          {(selectedActor.scale ?? 1).toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.5}
                        step={0.05}
                        value={selectedActor.scale ?? 1}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { scale: Number(e.target.value) })
                        }
                        className="w-full accent-rose-400"
                      />
                    </div>
                  </div>
                )}

                {/* Player Spawn Inspector */}
                {selectedActor.kind === 'player_spawn' && (
                  <div className="space-y-2 pt-2 border-t border-stone-800">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-400">Orientación Inicial</span>
                        <span className="font-mono tabular-nums text-yellow-300">
                          {Math.round(selectedActor.facingDeg ?? 90)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={5}
                        value={selectedActor.facingDeg ?? 90}
                        onChange={(e) =>
                          onUpdateActor?.(selectedActor.id, { facingDeg: Number(e.target.value) })
                        }
                        className="w-full accent-yellow-400"
                      />
                    </div>
                    <p className="text-[11px] text-stone-400 leading-snug">
                      Al pulsar <strong>Probar Juego</strong>, el héroe aparecerá exactamente en esta coordenada.
                    </p>
                  </div>
                )}
              </div>
            ) : selectedObject ? (
              <div className="space-y-3">
                <div className="pb-2 border-b border-stone-800 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-stone-100 truncate">
                      {selectedObject.label}
                    </div>
                    <div className="text-[11px] font-mono text-stone-400">
                      {selectedObject.categoria} · {selectedObject.source}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={onFocusSelected}
                      title="Enfocar cámara (F)"
                      className="p-1.5 rounded border border-stone-800 bg-stone-900 hover:border-amber-500 text-stone-300 hover:text-amber-300 transition"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      title="Duplicar objeto (Ctrl+D)"
                      className="p-1.5 rounded border border-stone-800 bg-stone-900 hover:border-emerald-500 text-stone-300 hover:text-emerald-300 transition"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteSelected}
                      title="Eliminar objeto (Supr)"
                      className="p-1.5 rounded border border-stone-800 bg-stone-900 hover:border-red-500 text-stone-300 hover:text-red-400 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Gizmo Mode */}
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                    Modo de Gizmo (Atajos 1 / 2 / 3)
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'translate', label: 'Mover', Icon: Move },
                        { id: 'rotate', label: 'Rotar', Icon: RotateCw },
                        { id: 'scale', label: 'Escalar', Icon: Scaling },
                      ] as const
                    ).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeGizmoMode(id)}
                        className={`py-1.5 rounded border text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                          gizmoMode === id
                            ? 'bg-amber-500 border-amber-400 text-stone-950'
                            : 'bg-stone-900 border-stone-800 text-stone-300 hover:bg-stone-800'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Position X Y Z */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                    Posición Mundial (u)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { axis: 'X', key: 'worldX', color: 'text-rose-400', val: selectedObject.worldX },
                        { axis: 'Y', key: 'worldY', color: 'text-emerald-400', val: selectedObject.worldY },
                        { axis: 'Z', key: 'worldZ', color: 'text-sky-400', val: selectedObject.worldZ },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.axis}
                        className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded px-1.5 py-1"
                      >
                        <span className={`font-mono font-bold text-[10px] ${item.color}`}>
                          {item.axis}
                        </span>
                        <input
                          type="number"
                          value={Math.round(item.val)}
                          step={16}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (!Number.isFinite(num)) return;
                            onUpdatePosition({
                              worldX: item.key === 'worldX' ? num : selectedObject.worldX,
                              worldY: item.key === 'worldY' ? num : selectedObject.worldY,
                              worldZ: item.key === 'worldZ' ? num : selectedObject.worldZ,
                            });
                          }}
                          className="w-full bg-transparent font-mono tabular-nums text-[11px] text-stone-100 focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Rotation Z */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Rotación Z
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-amber-300">
                      {selectedObject.rotationDeg}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={selectedObject.rotationDeg}
                    onChange={(e) => onUpdateRotationDeg(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>

                {/* Scale */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Escala 3D
                    </span>
                    <button
                      type="button"
                      onClick={() => setUniformScale((prev) => !prev)}
                      className="text-[10px] font-mono text-sky-400 hover:text-sky-300"
                    >
                      {uniformScale ? 'Uniforme' : 'Por Ejes'}
                    </button>
                  </div>

                  {uniformScale ? (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-stone-300">
                        <span>XYZ</span>
                        <span>
                          {(
                            (selectedObject.scale[0] +
                              selectedObject.scale[1] +
                              selectedObject.scale[2]) /
                            3
                          ).toFixed(2)}
                          ×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={4.0}
                        step={0.05}
                        value={
                          (selectedObject.scale[0] +
                            selectedObject.scale[1] +
                            selectedObject.scale[2]) /
                          3
                        }
                        onChange={(e) => onUpdateScale(Number(e.target.value))}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <div key={axis} className="flex items-center gap-2">
                          <span className="w-4 font-mono text-[11px] text-stone-400">{axis}</span>
                          <input
                            type="range"
                            min={0.2}
                            max={4.0}
                            step={0.05}
                            value={selectedObject.scale[idx]}
                            onChange={(e) => {
                              const next: [number, number, number] = [...selectedObject.scale];
                              next[idx] = Number(e.target.value);
                              onUpdateScale(next);
                            }}
                            className="flex-1 accent-amber-500"
                          />
                          <span className="w-10 text-right font-mono tabular-nums text-[11px] text-stone-200">
                            {selectedObject.scale[idx].toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded border border-stone-800 bg-stone-900/60 p-3 space-y-2">
                  <div className="font-semibold text-stone-200">Resumen de Escena</div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
                    <span className="text-stone-400">Terreno activo</span>
                    <span className="text-right font-mono tabular-nums text-stone-100">
                      {stats.tileCount} casillas
                    </span>
                    <span className="text-stone-400">Acantilados / Rampas</span>
                    <span className="text-right font-mono tabular-nums text-stone-100">
                      {stats.cliffCount} / {stats.rampCount}
                    </span>
                    <span className="text-stone-400">Agua dinámica</span>
                    <span className="text-right font-mono tabular-nums text-sky-300">
                      {stats.waterTileCount} casillas
                    </span>
                    <span className="text-stone-400">Actores de lógica</span>
                    <span className="text-right font-mono tabular-nums text-cyan-300">
                      {actorCount}
                    </span>
                    <span className="text-stone-400">Objetos colocados</span>
                    <span className="text-right font-mono tabular-nums text-amber-300">
                      {placedCount}
                    </span>
                  </div>
                </div>

                {onQuickAddActor && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Crear Actor Rápido en Centro
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'torch_light', label: '+ Antorcha' },
                          { id: 'arcane_light', label: '+ Luz Arcana' },
                          { id: 'vfx_fire_emitter', label: '+ Emisor VFX' },
                          { id: 'trigger_vfx_trap', label: '+ Trigger' },
                        ] as const
                      ).map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => onQuickAddActor(q.id)}
                          className="px-2 py-1.5 rounded border border-stone-800 bg-stone-900 hover:border-amber-500/70 text-[11px] font-semibold text-stone-200 flex items-center justify-center gap-1 transition whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3 text-amber-400" />
                          <span>{q.label.replace('+ ', '')}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-stone-400 leading-relaxed">
                  Selecciona cualquier objeto o actor en la vista 3D o en <strong>Jerarquía</strong> para editar sus propiedades, enfocar cámara (<strong>F</strong>) o duplicar (<strong>Ctrl+D</strong>).
                </p>
              </div>
            )}
          </>
        )}

        {activeTab === 'atmosphere' && (
          <div className="space-y-3">
            {onChangeShadingMode && (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                  Modo de Sombreado Viewport
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'lit', label: 'Lit PBR' },
                      { id: 'unlit', label: 'Unlit' },
                      { id: 'normals', label: 'Normales' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`shading-mode-${m.id}`}
                      onClick={() => onChangeShadingMode(m.id)}
                      className={`py-1.5 rounded border text-[11px] font-semibold transition whitespace-nowrap ${
                        shadingMode === m.id
                          ? 'bg-amber-500 border-amber-400 text-stone-950'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:bg-stone-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                Iluminación Preestablecida
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PRESET_CARDS.map((p) => {
                  const active = environment.preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`preset-atm-${p.id}`}
                      onClick={() => onChangeEnvironment({ ...ENGINE_ENVIRONMENT_PRESETS[p.id] })}
                      className={`px-2.5 py-1.5 rounded border text-xs font-semibold transition ${
                        active
                          ? 'bg-amber-500 border-amber-400 text-stone-950'
                          : 'bg-stone-900 border-stone-800 text-stone-200 hover:bg-stone-800'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-stone-800">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-stone-400">Azimut Solar</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {Math.round(environment.sunAzimuthDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={2}
                  value={environment.sunAzimuthDeg}
                  onChange={(e) => updateEnvField('sunAzimuthDeg', Number(e.target.value), true)}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-stone-400">Elevación Solar</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {Math.round(environment.sunElevationDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={85}
                  step={1}
                  value={environment.sunElevationDeg}
                  onChange={(e) => updateEnvField('sunElevationDeg', Number(e.target.value), true)}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-stone-400">Intensidad Solar</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {environment.sunIntensity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.6}
                  step={0.05}
                  value={environment.sunIntensity}
                  onChange={(e) => updateEnvField('sunIntensity', Number(e.target.value), true)}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-stone-400">Exposición ACES</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {environment.exposure.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.02}
                  value={environment.exposure}
                  onChange={(e) => updateEnvField('exposure', Number(e.target.value), true)}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-stone-400">Niebla Atmosférica</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {Math.round(environment.fogDensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={environment.fogDensity}
                  onChange={(e) => updateEnvField('fogDensity', Number(e.target.value), true)}
                  className="w-full accent-amber-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-stone-400">Oleaje del Agua</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {environment.waterWaveScale.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={environment.waterWaveScale}
                  onChange={(e) => updateEnvField('waterWaveScale', Number(e.target.value), true)}
                  className="w-full accent-sky-400"
                />
              </div>
            </div>

            {/* Post-Processing & Shadows */}
            <div className="space-y-2 pt-2 border-t border-stone-800">
              <div className="flex items-center justify-between">
                <span className="text-stone-200 font-medium">Sombras PCFSoft</span>
                <button
                  type="button"
                  onClick={() => updateEnvField('shadowsEnabled', !environment.shadowsEnabled, true)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-semibold transition ${
                    environment.shadowsEnabled
                      ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                      : 'bg-stone-900 border-stone-700 text-stone-400'
                  }`}
                >
                  {environment.shadowsEnabled ? 'Activadas' : 'Apagadas'}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-stone-200 font-medium flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Unreal Bloom HDR</span>
                </span>
                <button
                  type="button"
                  onClick={() => updateEnvField('bloomEnabled', !environment.bloomEnabled, true)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-semibold transition ${
                    environment.bloomEnabled
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                      : 'bg-stone-900 border-stone-700 text-stone-400'
                  }`}
                >
                  {environment.bloomEnabled ? 'Activado' : 'Apagado'}
                </button>
              </div>

              {environment.bloomEnabled && (
                <div className="space-y-2 pl-2 border-l border-stone-800">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-stone-400">Fuerza Bloom</span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {environment.bloomStrength.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1.2}
                      step={0.02}
                      value={environment.bloomStrength}
                      onChange={(e) => updateEnvField('bloomStrength', Number(e.target.value), true)}
                      className="w-full accent-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-stone-400">Umbral Luminancia</span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {environment.bloomThreshold.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={1.0}
                      step={0.02}
                      value={environment.bloomThreshold}
                      onChange={(e) => updateEnvField('bloomThreshold', Number(e.target.value), true)}
                      className="w-full accent-amber-500"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'profiler' && (
          <div data-testid="engine-profiler-panel" className="space-y-3">
            {/* Productivity Snap & Camera Presets */}
            {(onChangeGridSnap || onSelectCameraPreset || onToggleEditorSim) && (
              <div className="rounded border border-stone-800 bg-stone-900/60 p-2.5 space-y-2.5">
                {onToggleEditorSim && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-stone-200">
                      Simular VFX y Luces
                    </span>
                    <button
                      type="button"
                      onClick={onToggleEditorSim}
                      className={`px-2.5 py-1 rounded border text-[10px] font-semibold transition ${
                        editorSimEnabled
                          ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                          : 'bg-stone-900 border-stone-700 text-stone-400'
                      }`}
                    >
                      {editorSimEnabled ? 'En Vivo' : 'Pausada'}
                    </button>
                  </div>
                )}

                {onChangeGridSnap && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      <Magnet className="w-3 h-3 text-amber-400" />
                      <span>Ajuste a Rejilla (Snap)</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { val: 0, label: 'Libre' },
                        { val: 64, label: '64 u' },
                        { val: 128, label: '128 u' },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => onChangeGridSnap(opt.val)}
                          className={`py-1 rounded border text-[10px] font-mono font-semibold transition ${
                            gridSnap === opt.val
                              ? 'bg-amber-500 border-amber-400 text-stone-950'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:bg-stone-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onChangeRotSnapDeg && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Snap de Rotación
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {[
                        { val: 0, label: 'Libre' },
                        { val: 15, label: '15°' },
                        { val: 45, label: '45°' },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => onChangeRotSnapDeg(opt.val)}
                          className={`py-1 rounded border text-[10px] font-mono font-semibold transition ${
                            rotSnapDeg === opt.val
                              ? 'bg-amber-500 border-amber-400 text-stone-950'
                              : 'bg-stone-950 border-stone-800 text-stone-300 hover:bg-stone-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onSelectCameraPreset && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      <Camera className="w-3 h-3 text-sky-400" />
                      <span>Vistas de Cámara</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'perspective', label: 'Perspectiva' },
                          { id: 'top', label: 'Cenital' },
                          { id: 'cinematic', label: 'Cinemática' },
                        ] as const
                      ).map((cam) => (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => onSelectCameraPreset(cam.id)}
                          className="py-1 rounded border border-stone-800 bg-stone-950 hover:border-sky-400 text-[10px] font-semibold text-stone-200 transition whitespace-nowrap"
                        >
                          {cam.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
              <div className="rounded border border-stone-800 bg-stone-900/70 px-2.5 py-2">
                <div className="text-[10px] font-sans uppercase text-stone-400">Velocidad</div>
                <div className="text-base font-bold text-emerald-400">{stats.fps} FPS</div>
                <div className="text-[10px] text-stone-400">{stats.frameMs.toFixed(1)} ms/cuadro</div>
              </div>
              <div className="rounded border border-stone-800 bg-stone-900/70 px-2.5 py-2">
                <div className="text-[10px] font-sans uppercase text-stone-400">Draw Calls</div>
                <div className="text-base font-bold text-amber-300">{stats.drawCalls}</div>
                <div className="text-[10px] text-stone-400">
                  {stats.triangles.toLocaleString()} tris
                </div>
              </div>
              <div className="rounded border border-stone-800 bg-stone-900/70 px-2.5 py-2">
                <div className="text-[10px] font-sans uppercase text-stone-400">Geometrías VRAM</div>
                <div className="text-sm font-bold text-stone-100">{stats.geometries}</div>
              </div>
              <div className="rounded border border-stone-800 bg-stone-900/70 px-2.5 py-2">
                <div className="text-[10px] font-sans uppercase text-stone-400">Texturas GPU</div>
                <div className="text-sm font-bold text-stone-100">{stats.textures}</div>
              </div>
            </div>

            <div className="rounded border border-stone-800 bg-stone-900/60 p-2.5 space-y-1.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-stone-400">Backend WebGL2</span>
                <span className="font-mono text-stone-100">
                  {stats.isSoftwareGl ? 'Software GL (Optimizado)' : 'GPU Hardware'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Sombras PCFSoft</span>
                <span className={stats.shadowsActive ? 'text-emerald-400 font-semibold' : 'text-stone-500'}>
                  {stats.shadowsActive ? 'Activas (2048px)' : 'Desactivadas'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400">Post-Procesado Bloom</span>
                <span className={stats.bloomActive ? 'text-amber-300 font-semibold' : 'text-stone-500'}>
                  {stats.bloomActive ? 'EffectComposer HDR' : 'Render Directo'}
                </span>
              </div>
              {vfxMetrics && (
                <div className="flex justify-between">
                  <span className="text-stone-400">Partículas VFX</span>
                  <span className="font-mono tabular-nums text-stone-200">
                    {vfxMetrics.activeParticles} · {vfxMetrics.activeRibbons} estelas ({vfxMetrics.quality})
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-stone-400">Perfil de Rendimiento VFX</span>
              <button
                type="button"
                onClick={onCycleVfxQuality}
                className="px-2.5 py-1 rounded border border-stone-700 bg-stone-900 hover:bg-stone-800 text-[11px] font-semibold text-amber-300 uppercase"
              >
                {vfxQualityPreset}
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
