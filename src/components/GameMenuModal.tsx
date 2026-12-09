/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Backpack, BookOpen, Brush, Flame, RefreshCw, RotateCcw, Save, Users, X } from 'lucide-react';
import {
  CREATURE_SPECIES,
  MOVES_DB,
  SEEDS_DB,
  SEED_IDS,
  SOLUTIONS_DB,
  SOLUTION_IDS,
  SPECIES_BY_ID,
} from '../game/pokedexData';
import { GameState } from '../game/types';
import {
  CreatureArt,
  PokeballIcon,
  PotionIcon,
  SeedIcon,
  SolutionIcon,
  TYPE_BADGE_STYLES,
} from './CreatureArt';

export type MenuTab = 'party' | 'pokedex' | 'bag' | 'system';

interface GameMenuModalProps {
  open: boolean;
  initialTab?: MenuTab;
  gameState: GameState;
  cameraMode: 'third_person' | 'isometric_25d';
  onSetCameraMode: (mode: 'third_person' | 'isometric_25d') => void;
  onClose: () => void;
  onUsePotionOnParty: (partyIndex: number) => void;
  onRebirthCreature: (partyIndex: number) => void;
  onOpenIncubator: () => void;
  onOpenEditor: () => void;
  onSaveGame: () => void;
  onResetAdventure: () => void;
}

export const GameMenuModal: React.FC<GameMenuModalProps> = ({
  open,
  initialTab = 'party',
  gameState,
  cameraMode,
  onSetCameraMode,
  onClose,
  onUsePotionOnParty,
  onRebirthCreature,
  onOpenIncubator,
  onOpenEditor,
  onSaveGame,
  onResetAdventure,
}) => {
  const [tab, setTab] = useState<MenuTab>(initialTab);
  const [selectedDexId, setSelectedDexId] = useState<string>(CREATURE_SPECIES[0].id);

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const caughtCount = Object.values(gameState.pokedex).filter((p) => p.caught).length;
  const seenCount = Object.values(gameState.pokedex).filter((p) => p.seen).length;
  const selectedSpecies = SPECIES_BY_ID[selectedDexId] ?? CREATURE_SPECIES[0];
  const selectedDexStatus = gameState.pokedex[selectedSpecies.id] ?? { seen: false, caught: false };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Menú principal del juego"
      data-testid="game-menu-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-3 sm:p-6 pointer-events-auto"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/60">
          <h2 className="font-display text-lg font-bold text-slate-50">
            Menú de Ruler
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenIncubator();
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 transition"
            >
              <Flame className="w-4 h-4" />
              <span>Incubadora</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar menú"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Secciones del menú"
          className="grid grid-cols-4 gap-1 p-2 bg-slate-950/70 border-b border-slate-800"
        >
          {(
            [
              { id: 'party' as MenuTab, label: 'Escuadrón', icon: Users },
              { id: 'pokedex' as MenuTab, label: 'Bestiario', icon: BookOpen },
              { id: 'bag' as MenuTab, label: 'Mochila', icon: Backpack },
              { id: 'system' as MenuTab, label: 'Opciones', icon: Brush },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 flex-1 overflow-y-auto">
          {tab === 'party' && (
            <div className="space-y-3">
              {gameState.party.length === 0 ? (
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-6 text-center text-sm text-slate-400">
                  Aún no tienes monstruos en tu escuadrón. Habla con el Prof. Roble o incuba una semilla en la Incubadora Alquímica.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {gameState.party.map((c, idx) => {
                    const sp = SPECIES_BY_ID[c.speciesId];
                    const hpPct = Math.round((c.currentHp / Math.max(1, c.maxHp)) * 100);
                    const totalSeeds =
                      Object.values(gameState.inventory.seeds).reduce((a, b) => a + b, 0) +
                      gameState.inventory.inheritedSeeds.length;
                    const canRebirth = !(gameState.party.length <= 1 && totalSeeds === 0);

                    return (
                      <div
                        key={c.uid}
                        className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 flex flex-col gap-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <CreatureArt speciesId={c.speciesId} className="w-16 h-16 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display font-bold text-base text-slate-50 truncate">
                                {c.nickname}
                              </span>
                              <span className="font-mono text-xs text-amber-400 tabular-nums shrink-0">
                                Nv.{c.level} · G{c.generation}
                              </span>
                            </div>
                            <div className="text-xs text-slate-400">
                              {sp?.type} · {c.temperament} · ATQ {c.attack} · DEF {c.defense}
                            </div>
                            <div className="mt-2 h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-emerald-500"
                                style={{ width: `${hpPct}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 mt-1 tabular-nums">
                              <span className={c.lifespan <= 3 ? 'text-amber-300' : 'text-emerald-300'}>
                                Ciclo {c.lifespan}/{c.maxLifespan}
                              </span>
                              <span>
                                PS {c.currentHp}/{c.maxHp}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-[11px] text-slate-400 truncate">
                          {c.moves.map((m) => MOVES_DB[m.moveId]?.name).join(' · ')}
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                          {gameState.inventory.potions > 0 && c.currentHp < c.maxHp && (
                            <button
                              type="button"
                              onClick={() => onUsePotionOnParty(idx)}
                              className="min-h-[36px] px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shrink-0"
                            >
                              Curar
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canRebirth}
                            onClick={() => onRebirthCreature(idx)}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Renacer Semilla</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'pokedex' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 border-b border-slate-800 pb-2.5">
                <span className="font-semibold text-slate-100">
                  Bestiario Regional · Brisa &amp; Ruta 1
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span>Vistos: {seenCount}/{CREATURE_SPECIES.length}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400 font-bold">
                    Registrados: {caughtCount}/{CREATURE_SPECIES.length}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  {CREATURE_SPECIES.map((sp) => {
                    const status = gameState.pokedex[sp.id] ?? { seen: false, caught: false };
                    const active = sp.id === selectedSpecies.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => setSelectedDexId(sp.id)}
                        className={`w-full min-h-[54px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-3 transition ${
                          active
                            ? 'bg-slate-800 border-amber-400'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            #{String(sp.dexNumber).padStart(3, '0')}
                          </span>
                          <span className="font-display font-bold text-sm text-slate-100 truncate">
                            {status.seen || status.caught ? sp.name : '???'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-slate-400">
                            {status.caught ? 'Registrado' : status.seen ? 'Visto' : 'Sin registrar'}
                          </span>
                          {status.caught && <PokeballIcon className="w-4 h-4" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-20 h-20 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                      <CreatureArt
                        speciesId={selectedSpecies.id}
                        className="w-16 h-16"
                        muted={!selectedDexStatus.seen && !selectedDexStatus.caught}
                      />
                    </div>
                    <div>
                      <div className="font-mono text-xs text-slate-400 tabular-nums">
                        N.º {String(selectedSpecies.dexNumber).padStart(3, '0')}
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-50">
                        {selectedDexStatus.seen || selectedDexStatus.caught
                          ? selectedSpecies.name
                          : 'Especie desconocida'}
                      </h3>
                      {(selectedDexStatus.seen || selectedDexStatus.caught) && (
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${TYPE_BADGE_STYLES[selectedSpecies.type]}`}
                          >
                            {selectedSpecies.type}
                          </span>
                          <span className="text-xs text-slate-400">
                            {selectedSpecies.category}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {selectedDexStatus.seen || selectedDexStatus.caught ? (
                    <>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        {selectedSpecies.description}
                      </p>
                      <div className="text-xs text-slate-400">
                        Origen: <strong className="text-slate-200">{selectedSpecies.habitat}</strong>
                      </div>
                      <div className="grid grid-cols-5 gap-2 pt-2 border-t border-slate-800 font-mono text-xs tabular-nums text-center">
                        <div>
                          <div className="text-slate-500">PS</div>
                          <div className="text-slate-100 font-bold">{selectedSpecies.baseHp}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">ATQ</div>
                          <div className="text-slate-100 font-bold">{selectedSpecies.baseAttack}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">DEF</div>
                          <div className="text-slate-100 font-bold">{selectedSpecies.baseDefense}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">VEL</div>
                          <div className="text-slate-100 font-bold">{selectedSpecies.baseSpeed}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">VIDA</div>
                          <div className="text-amber-300 font-bold">{selectedSpecies.baseLifespan}</div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Pelea en Ruta 1 Norte o incuba semillas en la Tienda para desbloquear esta especie.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'bag' && (
            <div className="space-y-4">
              {/* Currency & Potions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PotionIcon className="w-8 h-8 shrink-0" />
                    <div>
                      <div className="font-display font-bold text-sm text-slate-50">Poción</div>
                      <div className="text-xs text-slate-400">Restaura +18 PS en combate o equipo</div>
                    </div>
                  </div>
                  <span className="font-mono text-base font-bold text-sky-400 tabular-nums">
                    ×{gameState.inventory.potions}
                  </span>
                </div>

                <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-display font-bold text-sm text-slate-50">Oro del Gremio</div>
                    <div className="text-xs text-slate-400">Recompensa por duelos y hierba alta</div>
                  </div>
                  <span className="font-mono text-base font-bold text-amber-400 tabular-nums">
                    {gameState.inventory.gold} G
                  </span>
                </div>
              </div>

              {/* Inherited Reborn Seeds */}
              {gameState.inventory.inheritedSeeds.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-emerald-300">
                    Semillas Renacidas ({gameState.inventory.inheritedSeeds.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {gameState.inventory.inheritedSeeds.map((inh) => (
                      <div
                        key={inh.id}
                        className="rounded-xl bg-emerald-950/40 border border-emerald-500/40 p-3 flex items-center gap-2.5"
                      >
                        <SeedIcon color="#10b981" className="w-7 h-7 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-xs text-emerald-200 truncate">
                            {inh.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-300 tabular-nums">
                            +{inh.bonusHp} PS · +{inh.bonusAttack} ATQ · Gen {inh.generation + 1}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Standard Seeds */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">Semillas Alquímicas</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SEED_IDS.map((seedId) => {
                    const def = SEEDS_DB[seedId];
                    const count = gameState.inventory.seeds[seedId] ?? 0;
                    return (
                      <div
                        key={seedId}
                        className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SeedIcon color={def.color} className="w-7 h-7 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-100 truncate">{def.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">Afinidad {def.affinity}</div>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-bold text-amber-400 tabular-nums">
                          ×{count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Solutions */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">Soluciones Alquímicas</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SOLUTION_IDS.map((solId) => {
                    const def = SOLUTIONS_DB[solId];
                    const count = gameState.inventory.solutions[solId] ?? 0;
                    return (
                      <div
                        key={solId}
                        className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SolutionIcon color={def.color} className="w-7 h-7 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-100 truncate">{def.name}</div>
                            <div className="text-[11px] text-slate-400 truncate">{def.effectLabel}</div>
                          </div>
                        </div>
                        <span className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                          ×{count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'system' && (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5 text-xs text-slate-300 space-y-1">
                <div>
                  Mapa actual: <strong className="text-slate-100">{gameState.player.mapId === 'pueblo_brisa' ? 'Pueblo Brisa' : 'Ruta 1 Norte'}</strong>
                </div>
                <div>
                  Zonas descubiertas: <strong className="text-slate-100">{gameState.discoveredMaps.length}/2</strong>
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3.5">
                <div className="text-xs font-semibold text-slate-300 mb-2">Cámara</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSetCameraMode('third_person')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold transition ${
                      cameraMode === 'third_person'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-wider opacity-75">Tercera persona</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetCameraMode('isometric_25d')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold transition ${
                      cameraMode === 'isometric_25d'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-wider opacity-75">Isométrica 2.5D</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEditor();
                  }}
                  className="min-h-[50px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <Brush className="w-4 h-4" />
                  <span>Abrir Editor de Mapas</span>
                </button>

                <button
                  type="button"
                  onClick={onSaveGame}
                  className="min-h-[50px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition"
                >
                  <Save className="w-4 h-4 text-emerald-400" />
                  <span>Guardar Progreso</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onResetAdventure();
                    onClose();
                  }}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-800 text-rose-200 font-semibold text-sm flex items-center justify-center gap-2 transition sm:col-span-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reiniciar Aventura desde el Tutorial</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
