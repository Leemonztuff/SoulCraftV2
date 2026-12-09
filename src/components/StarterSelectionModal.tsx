/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { MOVES_DB, STARTER_SPECIES } from '../game/pokedexData';
import { CreatureArt, TYPE_BADGE_STYLES } from './CreatureArt';

interface StarterSelectionModalProps {
  open: boolean;
  onSelect: (speciesId: string) => void;
  onClose: () => void;
}

export const StarterSelectionModal: React.FC<StarterSelectionModalProps> = ({
  open,
  onSelect,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(STARTER_SPECIES[0].id);

  if (!open) return null;

  const chosen = STARTER_SPECIES.find((s) => s.id === selectedId) ?? STARTER_SPECIES[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Selección de compañero inicial"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-3 sm:p-6 pointer-events-auto"
    >
      <div className="animate-pop-in w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-50">
              Elige tu Primer Compañero
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              Selecciona una de las 3 cápsulas iniciales del Prof. Roble para comenzar tu viaje.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar selección de iniciales"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {STARTER_SPECIES.map((sp) => {
            const isSelected = sp.id === selectedId;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSelectedId(sp.id)}
                aria-pressed={isSelected}
                aria-label={`Seleccionar a ${sp.name}, tipo ${sp.type}`}
                className={`text-left rounded-xl p-3.5 border-2 transition flex sm:flex-col items-center sm:items-stretch gap-3 ${
                  isSelected
                    ? 'bg-slate-800 border-amber-400 shadow-lg'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-center bg-slate-950/80 rounded-xl p-2 shrink-0 sm:py-3">
                  <CreatureArt speciesId={sp.id} className="w-16 h-16 sm:w-20 sm:h-20" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-base text-slate-50 truncate">
                      {sp.name}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${TYPE_BADGE_STYLES[sp.type]}`}
                    >
                      {sp.type}
                    </span>
                  </div>

                  <p className="text-xs text-slate-400 mt-0.5">
                    {sp.category} · Nv. 5
                  </p>

                  <div className="flex items-center gap-3 text-xs font-mono text-slate-300 tabular-nums mt-2">
                    <span>PS {sp.baseHp}</span>
                    <span>ATQ {sp.baseAttack}</span>
                    <span>VEL {sp.baseSpeed}</span>
                  </div>

                  <p className="text-xs text-slate-400 mt-1.5 leading-snug line-clamp-2">
                    {sp.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Starter Detail & Confirm */}
        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-300 space-y-1">
            <div className="font-semibold text-slate-100">
              Movimientos iniciales de {chosen.name}:
            </div>
            <div className="flex flex-wrap items-center gap-2 text-slate-400">
              {chosen.moves.map((mId, idx) => {
                const mv = MOVES_DB[mId];
                return (
                  <React.Fragment key={mId}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>
                      <strong className="text-slate-200">{mv.name}</strong> ({mv.type}, Pot. {mv.power})
                    </span>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            data-testid="confirm-starter-button"
            onClick={() => onSelect(chosen.id)}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition active:scale-95 whitespace-nowrap shrink-0"
          >
            <Check className="w-4 h-4" />
            <span>Elegir a {chosen.name}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
