/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Box,
  CloudSun,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Lightbulb,
  MapPin,
  Mountain,
  Search,
  Sun,
  User,
  Waves,
  Zap,
} from 'lucide-react';
import { SceneOutlinerNode } from '../render/engineEnvironment';

interface EngineOutlinerPanelProps {
  nodes: SceneOutlinerNode[];
  selectedPlacedId: string | null;
  selectedActorId?: string | null;
  onSelectPlacedObject: (id: string | null) => void;
  onSelectActor?: (id: string | null) => void;
  onFocusNode: (node: SceneOutlinerNode) => void;
  onToggleVisibility: (nodeId: string, visible: boolean) => void;
}

function getNodeIcon(node: SceneOutlinerNode) {
  if (node.kind === 'light' && node.actorId) return Lightbulb;
  switch (node.kind) {
    case 'atmosphere':
      return CloudSun;
    case 'light':
      return Sun;
    case 'terrain':
      return Mountain;
    case 'water':
      return Waves;
    case 'trigger':
      return Zap;
    case 'vfx_emitter':
      return Flame;
    case 'spawn':
      return MapPin;
    case 'entity':
      return User;
    default:
      return Box;
  }
}

export const EngineOutlinerPanel: React.FC<EngineOutlinerPanelProps> = ({
  nodes,
  selectedPlacedId,
  selectedActorId = null,
  onSelectPlacedObject,
  onSelectActor,
  onFocusNode,
  onToggleVisibility,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        (n.subtitle && n.subtitle.toLowerCase().includes(q))
    );
  }, [nodes, query]);

  const systemNodes = filtered.filter(
    (n) =>
      !n.actorId &&
      (n.kind === 'atmosphere' || n.kind === 'light' || n.kind === 'terrain' || n.kind === 'water')
  );
  const actorNodes = filtered.filter((n) => Boolean(n.actorId));
  const propNodes = filtered.filter((n) => n.kind === 'prop');
  const entityNodes = filtered.filter((n) => n.kind === 'entity');

  const renderRow = (node: SceneOutlinerNode) => {
    const Icon = getNodeIcon(node);
    const isSelected = Boolean(
      (node.placedId && node.placedId === selectedPlacedId) ||
        (node.actorId && node.actorId === selectedActorId)
    );
    const canToggleVis = node.kind !== 'entity';
    const canFocus = node.worldX !== undefined && node.worldY !== undefined;

    return (
      <div
        key={node.id}
        className={`group flex items-center gap-2 px-2.5 py-1.5 border-b border-stone-900/80 text-xs transition ${
          isSelected
            ? 'bg-amber-500/15 text-amber-200 ring-1 ring-inset ring-amber-400/50'
            : 'text-stone-200 hover:bg-stone-900/90'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (node.actorId && onSelectActor) {
              onSelectActor(node.actorId);
            } else if (node.selectable && node.placedId) {
              onSelectPlacedObject(node.placedId);
            } else if (canFocus) {
              onFocusNode(node);
            }
          }}
          className="flex-1 min-w-0 flex items-center gap-2 text-left"
        >
          <Icon
            className={`w-3.5 h-3.5 shrink-0 ${
              isSelected
                ? 'text-amber-400'
                : node.kind === 'light'
                  ? 'text-amber-300'
                  : node.kind === 'trigger'
                    ? 'text-cyan-400'
                    : node.kind === 'vfx_emitter'
                      ? 'text-rose-400'
                      : node.kind === 'spawn'
                        ? 'text-yellow-300'
                        : node.kind === 'water'
                          ? 'text-sky-400'
                          : node.kind === 'terrain'
                            ? 'text-emerald-400'
                            : node.kind === 'entity'
                              ? 'text-violet-300'
                              : 'text-stone-400'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium leading-tight">{node.label}</div>
            {node.subtitle && (
              <div className="truncate text-[10px] font-mono tabular-nums text-stone-400">
                {node.subtitle}
              </div>
            )}
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {canFocus && (
            <button
              type="button"
              onClick={() => onFocusNode(node)}
              title="Enfocar cámara (F)"
              aria-label={`Enfocar cámara en ${node.label}`}
              className="p-1 text-stone-400 hover:text-amber-300 transition"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
          )}
          {canToggleVis && (
            <button
              type="button"
              onClick={() => onToggleVisibility(node.id, !node.visible)}
              title={node.visible ? 'Ocultar en escena' : 'Mostrar en escena'}
              aria-label={`${node.visible ? 'Ocultar' : 'Mostrar'} ${node.label}`}
              className={`p-1 transition ${
                node.visible ? 'text-stone-300 hover:text-white' : 'text-stone-600 hover:text-stone-300'
              }`}
            >
              {node.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="engine-outliner-panel"
      className="w-72 max-w-[calc(100vw-1.5rem)] rounded-lg bg-stone-950/95 border border-stone-800 shadow-2xl flex flex-col max-h-[calc(100vh-12.5rem)] pointer-events-auto select-none overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-stone-800 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-300">
          Jerarquía de Escena
        </span>
        <span className="text-[11px] font-mono tabular-nums text-stone-400">
          {nodes.length} nodos
        </span>
      </div>

      <div className="px-2.5 py-2 border-b border-stone-800 bg-stone-900/50">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-stone-500 absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar nodos..."
            aria-label="Filtrar nodos de la escena"
            className="w-full pl-7 pr-2 py-1 rounded bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {systemNodes.length > 0 && (
          <div>
            <div className="px-2.5 py-1 bg-stone-900/70 border-b border-stone-800 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              Entorno y Render
            </div>
            {systemNodes.map(renderRow)}
          </div>
        )}

        <div>
          <div className="px-2.5 py-1 bg-stone-900/70 border-b border-stone-800 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            <span>Actores, Luces y Triggers</span>
            <span className="font-mono tabular-nums">{actorNodes.length}</span>
          </div>
          {actorNodes.length > 0 ? (
            actorNodes.map(renderRow)
          ) : (
            <div className="px-3 py-2 text-[11px] text-stone-500">
              Sin actores dinámicos. Usa Actores/VFX para añadir luces, triggers o emisores.
            </div>
          )}
        </div>

        <div>
          <div className="px-2.5 py-1 bg-stone-900/70 border-b border-stone-800 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            <span>Objetos 3D</span>
            <span className="font-mono tabular-nums">{propNodes.length}</span>
          </div>
          {propNodes.length > 0 ? (
            propNodes.map(renderRow)
          ) : (
            <div className="px-3 py-2.5 text-[11px] text-stone-500">
              Sin objetos colocados todavía. Usa Casas y Props para agregar prefabs.
            </div>
          )}
        </div>

        {entityNodes.length > 0 && (
          <div>
            <div className="px-2.5 py-1 bg-stone-900/70 border-b border-stone-800 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-stone-400">
              <span>Entidades RPG</span>
              <span className="font-mono tabular-nums">{entityNodes.length}</span>
            </div>
            {entityNodes.map(renderRow)}
          </div>
        )}
      </div>
    </div>
  );
};
