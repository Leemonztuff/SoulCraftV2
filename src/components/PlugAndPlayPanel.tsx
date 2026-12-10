/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Visual Plug-and-Play Logic Rules Builder & 1-Click Prefab Kits Panel.
 */

import React, { useState } from 'react';
import { Plus, Trash2, Zap } from 'lucide-react';
import {
  PREFAB_LOGIC_KITS,
  PlugAndPlayLogicRule,
  nextLogicRuleId,
} from '../engine/logicPlugAndPlay';

interface PlugAndPlayPanelProps {
  rules: PlugAndPlayLogicRule[];
  onChangeRules: (nextRules: PlugAndPlayLogicRule[]) => void;
}

export const PlugAndPlayPanel: React.FC<PlugAndPlayPanelProps> = ({
  rules,
  onChangeRules,
}) => {
  const [activeTab, setActiveTab] = useState<'rules' | 'kits'>('kits');

  const handleToggleRule = (id: string) => {
    onChangeRules(
      rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleDeleteRule = (id: string) => {
    onChangeRules(rules.filter((r) => r.id !== id));
  };

  const handleAddCustomRule = () => {
    const newRule: PlugAndPlayLogicRule = {
      id: nextLogicRuleId('custom'),
      name: 'Nueva Regla Modular',
      enabled: true,
      trigger: 'on_enter_zone',
      once: false,
      cooldownSec: 3,
      zoneX: 0,
      zoneY: 0,
      zoneRadius: 180,
      action: 'spawn_vfx',
      vfxElement: 'Fuego',
      message: '¡Evento activado por lógica modular!',
    };
    onChangeRules([...rules, newRule]);
  };

  const handleInstallKit = (kitId: string) => {
    const kit = PREFAB_LOGIC_KITS.find((k) => k.id === kitId);
    if (!kit) return;
    const rule = kit.buildRule();
    onChangeRules([...rules, rule]);
  };

  return (
    <div
      data-testid="plug-and-play-panel"
      className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl bg-stone-950/95 border border-stone-800 shadow-2xl text-xs text-stone-200 p-3 space-y-3 pointer-events-auto select-none"
    >
      <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-2">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-400" />
          <h2 className="font-bold text-stone-50">Lógica Plug &amp; Play</h2>
        </div>
        <div className="inline-flex rounded bg-stone-900 border border-stone-800 p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('kits')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
              activeTab === 'kits'
                ? 'bg-amber-500 text-stone-950'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            Kits Prefab ({PREFAB_LOGIC_KITS.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
              activeTab === 'rules'
                ? 'bg-amber-500 text-stone-950'
                : 'text-stone-300 hover:bg-stone-800'
            }`}
          >
            Activas ({rules.length})
          </button>
        </div>
      </div>

      {activeTab === 'kits' ? (
        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          <div className="text-[11px] text-stone-400 leading-snug">
            Instala kits de comportamiento avanzado en 1 clic para dotar a tu escena de portales, santuarios, clima y eventos.
          </div>
          {PREFAB_LOGIC_KITS.map((kit) => (
            <div
              key={kit.id}
              className="rounded-lg bg-stone-900/90 border border-stone-800 p-2.5 space-y-2 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    style={{ backgroundColor: kit.accentHex }}
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow"
                  />
                  <div className="font-semibold text-stone-100">{kit.name}</div>
                </div>
              </div>
              <p className="text-[11px] text-stone-400 leading-relaxed">{kit.description}</p>
              <button
                type="button"
                onClick={() => handleInstallKit(kit.id)}
                className="w-full py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Instalar en Escena</span>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-stone-400">Reglas configuradas</span>
            <button
              type="button"
              onClick={handleAddCustomRule}
              className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-[10px] flex items-center gap-1 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nueva Regla</span>
            </button>
          </div>

          {rules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-lg bg-stone-900/90 border border-stone-800 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => handleToggleRule(rule.id)}
                    className="accent-amber-500 cursor-pointer"
                    aria-label={`Habilitar regla ${rule.name}`}
                  />
                  <span className="font-semibold text-stone-100 truncate">{rule.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteRule(rule.id)}
                  aria-label={`Eliminar regla ${rule.name}`}
                  className="p-1 rounded hover:bg-red-950/80 text-stone-400 hover:text-red-300 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-stone-400">
                <span className="px-1.5 py-0.5 rounded bg-stone-950 text-amber-300 border border-stone-800">
                  {rule.trigger}
                </span>
                <span>→</span>
                <span className="px-1.5 py-0.5 rounded bg-stone-950 text-emerald-300 border border-stone-800">
                  {rule.action}
                </span>
              </div>

              {rule.message && (
                <div className="text-[10px] text-stone-400 truncate italic">
                  &ldquo;{rule.message}&rdquo;
                </div>
              )}
            </div>
          ))}

          {rules.length === 0 && (
            <div className="py-8 text-center text-stone-400 text-xs">
              No hay reglas lógicas activas. Instala un Kit Prefab o añade una regla nueva.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
