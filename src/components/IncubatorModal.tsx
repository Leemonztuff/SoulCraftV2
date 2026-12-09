/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Flame, RefreshCw, Sparkles, Thermometer, X } from 'lucide-react';
import { previewIncubation } from '../game/alchemy';
import { SEEDS_DB, SEED_IDS, SOLUTIONS_DB, SOLUTION_IDS, SPECIES_BY_ID } from '../game/pokedexData';
import { GameState, SeedItemId, SolutionItemId } from '../game/types';
import { CreatureArt, SeedIcon, SolutionIcon, TYPE_BADGE_STYLES } from './CreatureArt';

interface IncubatorModalProps {
  open: boolean;
  gameState: GameState;
  onClose: () => void;
  onIncubate: (params: {
    seedId?: SeedItemId | null;
    inheritedSeedId?: string | null;
    solutionId: SolutionItemId | null;
    temperature: number;
  }) => void;
  onRebirthCreature: (partyIndex: number) => void;
}

export const IncubatorModal: React.FC<IncubatorModalProps> = ({
  open,
  gameState,
  onClose,
  onIncubate,
  onRebirthCreature,
}) => {
  const [mode, setMode] = useState<'incubate' | 'rebirth'>('incubate');
  const [selectedSeedId, setSelectedSeedId] = useState<SeedItemId | null>(() => {
    return SEED_IDS.find((id) => (gameState.inventory.seeds[id] ?? 0) > 0) ?? 'semilla_brote';
  });
  const [selectedInheritedId, setSelectedInheritedId] = useState<string | null>(null);
  const [selectedSolutionId, setSelectedSolutionId] = useState<SolutionItemId | null>(null);
  const [temperature, setTemperature] = useState<number>(5);

  const availableStandardSeeds = SEED_IDS.filter((id) => (gameState.inventory.seeds[id] ?? 0) > 0);
  const inheritedSeeds = gameState.inventory.inheritedSeeds;

  const activeStandardSeed =
    !selectedInheritedId && selectedSeedId && (gameState.inventory.seeds[selectedSeedId] ?? 0) > 0
      ? selectedSeedId
      : !selectedInheritedId
        ? availableStandardSeeds[0] ?? null
        : null;

  const activeInheritedId =
    selectedInheritedId && inheritedSeeds.some((s) => s.id === selectedInheritedId)
      ? selectedInheritedId
      : !activeStandardSeed
        ? inheritedSeeds[0]?.id ?? null
        : null;

  const activeSolution =
    selectedSolutionId && (gameState.inventory.solutions[selectedSolutionId] ?? 0) > 0
      ? selectedSolutionId
      : null;

  const preview = useMemo(
    () =>
      previewIncubation(gameState, {
        seedId: activeInheritedId ? null : activeStandardSeed,
        inheritedSeedId: activeInheritedId,
        solutionId: activeSolution,
        temperature,
      }),
    [gameState, activeStandardSeed, activeInheritedId, activeSolution, temperature]
  );

  if (!open) return null;

  const canHatch =
    gameState.party.length < 6 && Boolean(activeStandardSeed || activeInheritedId);
  const previewSpecies = preview ? SPECIES_BY_ID[preview.speciesId] : null;

  const tempZoneLabel =
    temperature <= 3 ? 'Fría (1–3)' : temperature <= 6 ? 'Templada (4–6)' : 'Ardiente (7–9)';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Incubadora Alquímica"
      data-testid="incubator-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 p-3 sm:p-6 pointer-events-auto"
    >
      <div className="animate-pop-in w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-950/75">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-50">
              Incubadora Alquímica · Tienda Soulin
            </h2>
            <p className="text-xs text-slate-400">
              Combina Semillas, Soluciones y Temperatura (1–9) o transforma veteranos en Semillas Renacidas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar incubadora"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-950/70 border-b border-slate-800">
          <button
            type="button"
            onClick={() => setMode('incubate')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap ${
              mode === 'incubate'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Flame className="w-4 h-4 shrink-0" />
            <span>Incubar Semilla</span>
          </button>
          <button
            type="button"
            data-testid="tab-rebirth-seed"
            onClick={() => setMode('rebirth')}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition whitespace-nowrap ${
              mode === 'rebirth'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>Renacer en Semilla ({gameState.party.length}/6)</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {mode === 'incubate' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Recipe Controls */}
              <div className="lg:col-span-7 space-y-5">
                {/* 1. Seed Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span className="font-semibold">1. Elige una Semilla</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      Equipo: {gameState.party.length}/6
                    </span>
                  </div>

                  {availableStandardSeeds.length === 0 && inheritedSeeds.length === 0 ? (
                    <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 text-xs text-slate-400">
                      No tienes semillas en la Mochila. Explora y pelea en la hierba alta de Ruta 1 Norte para conseguir Semillas y Soluciones.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {inheritedSeeds.map((inh) => {
                        const selected = activeInheritedId === inh.id;
                        return (
                          <button
                            key={inh.id}
                            type="button"
                            onClick={() => {
                              setSelectedInheritedId(inh.id);
                              setSelectedSeedId(null);
                            }}
                            className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition ${
                              selected
                                ? 'bg-emerald-950/70 border-emerald-400'
                                : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                            }`}
                          >
                            <SeedIcon color="#10b981" className="w-7 h-7 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="font-display font-bold text-xs text-emerald-300 truncate">
                                {inh.name}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                                +{inh.bonusHp} PS · +{inh.bonusAttack} ATQ · Gen {inh.generation + 1}
                              </div>
                            </div>
                          </button>
                        );
                      })}

                      {availableStandardSeeds.map((seedId) => {
                        const def = SEEDS_DB[seedId];
                        const count = gameState.inventory.seeds[seedId] ?? 0;
                        const selected = !activeInheritedId && activeStandardSeed === seedId;
                        return (
                          <button
                            key={seedId}
                            type="button"
                            onClick={() => {
                              setSelectedInheritedId(null);
                              setSelectedSeedId(seedId);
                            }}
                            className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition ${
                              selected
                                ? 'bg-slate-800 border-amber-400'
                                : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                            }`}
                          >
                            <SeedIcon color={def.color} className="w-7 h-7 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-display font-bold text-xs text-slate-100 truncate">
                                  {def.name}
                                </span>
                                <span className="font-mono text-xs text-amber-400 tabular-nums shrink-0">
                                  ×{count}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                Afinidad {def.affinity}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. Solution Additive */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    2. Solución Alquímica (Opcional)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSolutionId(null)}
                      className={`p-2.5 rounded-xl border text-left text-xs transition ${
                        activeSolution === null
                          ? 'bg-slate-800 border-amber-400 text-slate-100'
                          : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-semibold">Sin Solución</div>
                      <div className="text-[11px] text-slate-400">Eclosión pura sin aditivo</div>
                    </button>

                    {SOLUTION_IDS.map((solId) => {
                      const sol = SOLUTIONS_DB[solId];
                      const count = gameState.inventory.solutions[solId] ?? 0;
                      const selected = activeSolution === solId;
                      return (
                        <button
                          key={solId}
                          type="button"
                          disabled={count <= 0}
                          onClick={() => setSelectedSolutionId(solId)}
                          className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                            selected
                              ? 'bg-slate-800 border-amber-400'
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <SolutionIcon color={sol.color} className="w-6 h-6 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-xs text-slate-100 truncate">
                                {sol.name}
                              </span>
                              <span className="font-mono text-xs text-emerald-400 tabular-nums">
                                ×{count}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {sol.effectLabel}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Temperature Control (1..9) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300 inline-flex items-center gap-1.5">
                      <Thermometer className="w-4 h-4 text-amber-400" />
                      <span>3. Temperatura de Incubación</span>
                    </span>
                    <span className="font-mono text-amber-300 tabular-nums">
                      Nivel {temperature} · {tempZoneLabel}
                    </span>
                  </div>
                  <div className="grid grid-cols-9 gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((t) => {
                      const active = temperature === t;
                      const zoneColor =
                        t <= 3
                          ? active
                            ? 'bg-sky-500 text-slate-950 border-sky-300'
                            : 'bg-slate-950 border-slate-800 text-sky-300 hover:border-sky-600'
                          : t <= 6
                            ? active
                              ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                              : 'bg-slate-950 border-slate-800 text-emerald-300 hover:border-emerald-600'
                            : active
                              ? 'bg-orange-500 text-slate-950 border-orange-300'
                              : 'bg-slate-950 border-slate-800 text-orange-300 hover:border-orange-600';

                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTemperature(t)}
                          aria-label={`Temperatura ${t}`}
                          className={`min-h-[44px] rounded-lg border font-mono font-bold text-sm tabular-nums transition ${zoneColor}`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Incubation Preview & Hatch CTA */}
              <div className="lg:col-span-5 rounded-xl bg-slate-950/80 border border-slate-800 p-4 flex flex-col justify-between gap-4">
                {preview && previewSpecies ? (
                  <>
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Resultado Estimado</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          Gen {preview.generation}
                        </span>
                      </div>

                      <div className="flex items-center gap-3.5">
                        <div className="w-20 h-20 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                          <CreatureArt speciesId={preview.speciesId} className="w-16 h-16" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-bold text-slate-50 truncate">
                            {preview.speciesName}
                          </h3>
                          <div className="flex items-center gap-2 mt-0.5 text-xs">
                            <span
                              className={`px-2 py-0.5 rounded border font-semibold ${TYPE_BADGE_STYLES[previewSpecies.type]}`}
                            >
                              {previewSpecies.type}
                            </span>
                            <span className="text-slate-300">Rasgo {preview.temperament}</span>
                          </div>
                        </div>
                      </div>

                      <div
                        className={`text-xs px-3 py-2 rounded-lg border ${
                          preview.resonant
                            ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                            : 'bg-slate-900 border-slate-800 text-slate-300'
                        }`}
                      >
                        {preview.resonanceLabel}
                      </div>

                      <div className="grid grid-cols-5 gap-2 pt-2 border-t border-slate-800 font-mono text-xs tabular-nums text-center">
                        <div>
                          <div className="text-slate-500">PS</div>
                          <div className="text-slate-100 font-bold">{preview.projectedHp}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">ATQ</div>
                          <div className="text-slate-100 font-bold">{preview.projectedAttack}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">DEF</div>
                          <div className="text-slate-100 font-bold">{preview.projectedDefense}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">VEL</div>
                          <div className="text-slate-100 font-bold">{preview.projectedSpeed}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">VIDA</div>
                          <div className="text-amber-300 font-bold">{preview.projectedLifespan}</div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {gameState.party.length >= 6 && (
                        <p className="text-xs text-rose-300">
                          Equipo lleno (6/6). Haz renacer un souldoll en la pestaña "Renacer en Semilla".
                        </p>
                      )}
                      <button
                        type="button"
                        data-testid="confirm-incubate-btn"
                        disabled={!canHatch}
                        onClick={() =>
                          onIncubate({
                            seedId: activeInheritedId ? null : activeStandardSeed,
                            inheritedSeedId: activeInheritedId,
                            solutionId: activeSolution,
                            temperature,
                          })
                        }
                        className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Incubar Semilla</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-400 text-center py-8">
                    Selecciona una semilla disponible para calcular su eclosión alquímica.
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Rebirth Mode */
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-slate-300">
                Al hacer renacer a un souldoll, su esencia se cristaliza en una{' '}
                <strong className="text-emerald-300">Semilla Renacida</strong> con bonificadores heredados de su nivel y generación.
              </p>

              {gameState.party.length === 0 ? (
                <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-6 text-center text-xs text-slate-400">
                  No tienes souldolls activos en el equipo. Incuba una semilla primero.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {gameState.party.map((c, idx) => {
                    const sp = SPECIES_BY_ID[c.speciesId];
                    const totalReserveSeeds =
                      availableStandardSeeds.length + inheritedSeeds.length;
                    const blockedSingle = gameState.party.length <= 1 && totalReserveSeeds === 0;
                    return (
                      <div
                        key={c.uid}
                        className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 flex flex-col gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <CreatureArt speciesId={c.speciesId} className="w-14 h-14 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display font-bold text-sm text-slate-50 truncate">
                                {c.nickname}
                              </span>
                              <span className="font-mono text-xs text-amber-400 tabular-nums">
                                Nv.{c.level} · Gen {c.generation}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {sp?.type} · {c.temperament} · Ciclo {c.lifespan}/{c.maxLifespan}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={blockedSingle}
                          onClick={() => onRebirthCreature(idx)}
                          className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <RefreshCw className="w-4 h-4" />
                          <span>
                            {blockedSingle
                              ? 'Requiere otra semilla o aliado'
                              : `Renacer en Semilla (Gen ${c.generation + 1})`}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
