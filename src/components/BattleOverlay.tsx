/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ArrowLeft, Backpack, Footprints, ShieldAlert, Swords, Users } from 'lucide-react';
import { MOVES_DB, SPECIES_BY_ID } from '../game/pokedexData';
import { BattleState, CreatureInstance, InventoryState } from '../game/types';
import { CreatureArt, PokeballIcon, PotionIcon, TYPE_BADGE_STYLES } from './CreatureArt';

interface BattleOverlayProps {
  battle: BattleState;
  party: CreatureInstance[];
  inventory: InventoryState;
  onUseMove: (moveIndex: number) => void;
  onUsePotion: () => void;
  onThrowPokeball: () => void;
  onFlee: () => void;
  onFinishBattle: () => void;
}

function getHpColor(ratio: number): string {
  if (ratio > 0.5) return 'bg-emerald-500';
  if (ratio > 0.25) return 'bg-amber-500';
  return 'bg-rose-500';
}

export const BattleOverlay: React.FC<BattleOverlayProps> = ({
  battle,
  party,
  inventory,
  onUseMove,
  onUsePotion,
  onThrowPokeball,
  onFlee,
  onFinishBattle,
}) => {
  const [subMenu, setSubMenu] = useState<'root' | 'moves' | 'bag' | 'party'>('root');
  const activeCreature = party[battle.activePartyIndex] ?? party[0];
  const playerSpecies = SPECIES_BY_ID[activeCreature.speciesId];
  const enemySpecies = SPECIES_BY_ID[battle.enemy.speciesId];

  const enemyHpPct = Math.max(
    0,
    Math.min(100, Math.round((battle.enemy.currentHp / Math.max(1, battle.enemy.maxHp)) * 100))
  );
  const playerHpPct = Math.max(
    0,
    Math.min(100, Math.round((activeCreature.currentHp / Math.max(1, activeCreature.maxHp)) * 100))
  );
  const playerXpPct = Math.max(
    0,
    Math.min(100, Math.round((activeCreature.xp / Math.max(1, activeCreature.nextLevelXp)) * 100))
  );

  const isTerminal =
    battle.phase === 'victory' || battle.phase === 'defeat' || battle.phase === 'caught';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Combate 1 vs 1"
      data-testid="battle-overlay"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/92 p-3 sm:p-6 pointer-events-auto"
    >
      <div className="w-full max-w-2xl max-h-[95vh] overflow-y-auto rounded-2xl bg-slate-900 border-2 border-slate-700 shadow-2xl flex flex-col">
        {/* Battle Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-950/60 rounded-t-2xl">
          <span className="font-display font-bold text-sm text-amber-400">
            {battle.kind === 'rival_mirror'
              ? `Combate 1 vs 1 · ${battle.trainerName}`
              : 'Encuentro Salvaje · Ruta 1 Norte'}
          </span>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            Turno {battle.turnCount}
          </span>
        </div>

        {/* Arena Stage */}
        <div className="p-4 sm:p-5 bg-gradient-to-b from-slate-800/70 to-slate-900 space-y-4">
          {/* Opponent Row */}
          <div className="flex items-center justify-between gap-3 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-base text-slate-50 truncate">
                  {battle.enemy.nickname}
                </span>
                <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                  Nv.{battle.enemy.level}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                <span>{enemySpecies?.type ?? 'Normal'}</span>
                {battle.guaranteedCapture && battle.kind === 'wild' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400 font-semibold">Captura asegurada</span>
                  </>
                )}
              </div>

              <div className="mt-2 h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${getHpColor(enemyHpPct / 100)}`}
                  style={{ width: `${enemyHpPct}%` }}
                />
              </div>
              <div className="flex justify-end mt-1 font-mono text-[11px] text-slate-300 tabular-nums">
                PS {battle.enemy.currentHp}/{battle.enemy.maxHp}
              </div>
            </div>

            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
              {battle.phase === 'animating_capture' ? (
                <div className="animate-pokeball-wobble" aria-label="Pokébola agitándose">
                  <PokeballIcon className="w-12 h-12" />
                </div>
              ) : battle.phase === 'caught' ? (
                <div className="flex flex-col items-center gap-1" aria-label="Capturado">
                  <PokeballIcon className="w-11 h-11" />
                  <span className="text-[10px] font-bold text-emerald-400">¡Capturado!</span>
                </div>
              ) : (
                <CreatureArt speciesId={battle.enemy.speciesId} className="w-18 h-18 sm:w-22 sm:h-22" />
              )}
            </div>
          </div>

          {/* Player Row */}
          <div className="flex items-center justify-between gap-3 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
              <CreatureArt speciesId={activeCreature.speciesId} className="w-18 h-18 sm:w-22 sm:h-22" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-base text-slate-50 truncate">
                  {activeCreature.nickname}
                </span>
                <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                  Nv.{activeCreature.level}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {playerSpecies?.type ?? 'Normal'} · Tu equipo
              </div>

              <div className="mt-2 h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${getHpColor(playerHpPct / 100)}`}
                  style={{ width: `${playerHpPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between mt-1 font-mono text-[11px] text-slate-300 tabular-nums">
                <span>EXP {playerXpPct}%</span>
                <span>
                  PS {activeCreature.currentHp}/{activeCreature.maxHp}
                </span>
              </div>
            </div>
          </div>

          {/* Narration Log */}
          <div
            aria-live="polite"
            className="rounded-xl bg-slate-950 border border-slate-800 p-3 min-h-[76px] max-h-28 overflow-y-auto space-y-1 text-xs sm:text-sm"
          >
            {battle.logs.slice(-3).map((entry) => (
              <p
                key={entry.id}
                className={
                  entry.tone === 'capture'
                    ? 'text-emerald-300 font-medium'
                    : entry.tone === 'enemy'
                      ? 'text-rose-300'
                      : entry.tone === 'player'
                        ? 'text-amber-200'
                        : 'text-slate-200'
                }
              >
                {entry.text}
              </p>
            ))}
          </div>
        </div>

        {/* Action Controls (Thumb-Friendly Grid) */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/90 rounded-b-2xl">
          {battle.phase === 'animating_capture' ? (
            <div className="py-3 text-center text-sm font-medium text-amber-300">
              Lanzando Pokébola... ¡1... 2... 3...!
            </div>
          ) : isTerminal ? (
            <button
              type="button"
              data-testid="battle-finish-button"
              onClick={onFinishBattle}
              className="w-full min-h-[52px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base transition active:scale-[0.98]"
            >
              {battle.phase === 'caught'
                ? 'Continuar Aventura (Añadido a Pokédex)'
                : battle.phase === 'victory'
                  ? '¡Victoria! Continuar'
                  : 'Volver a Pueblo Brisa'}
            </button>
          ) : subMenu === 'root' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="battle-fight-btn"
                onClick={() => setSubMenu('moves')}
                className="min-h-[52px] px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display font-bold text-sm flex items-center justify-center gap-2 transition active:scale-95"
              >
                <Swords className="w-4 h-4" />
                <span>Luchar</span>
              </button>

              <button
                type="button"
                data-testid="battle-bag-btn"
                onClick={() => setSubMenu('bag')}
                className="min-h-[52px] px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition active:scale-95"
              >
                <Backpack className="w-4 h-4" />
                <span>Mochila</span>
              </button>

              <button
                type="button"
                onClick={() => setSubMenu('party')}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition active:scale-95"
              >
                <Users className="w-4 h-4 text-sky-400" />
                <span>Equipo ({party.length})</span>
              </button>

              <button
                type="button"
                onClick={onFlee}
                disabled={battle.kind === 'rival_mirror'}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {battle.kind === 'rival_mirror' ? (
                  <ShieldAlert className="w-4 h-4 text-slate-400" />
                ) : (
                  <Footprints className="w-4 h-4 text-emerald-400" />
                )}
                <span>Huir</span>
              </button>
            </div>
          ) : subMenu === 'moves' ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeCreature.moves.map((mState, idx) => {
                  const def = MOVES_DB[mState.moveId];
                  return (
                    <button
                      key={mState.moveId}
                      type="button"
                      disabled={mState.currentPp <= 0}
                      onClick={() => {
                        onUseMove(idx);
                        setSubMenu('root');
                      }}
                      className="min-h-[54px] px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left flex items-center justify-between gap-2 transition active:scale-[0.98]"
                    >
                      <div>
                        <div className="font-display font-bold text-sm text-slate-50">
                          {def.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {def.type} · Pot. {def.power}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-mono px-2 py-0.5 rounded border tabular-nums ${TYPE_BADGE_STYLES[def.type]}`}
                      >
                        PP {mState.currentPp}/{mState.maxPp}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setSubMenu('root')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver</span>
              </button>
            </div>
          ) : subMenu === 'bag' ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="battle-pokeball-btn"
                  disabled={inventory.pokeballs <= 0 || battle.kind === 'rival_mirror'}
                  onClick={() => {
                    onThrowPokeball();
                    setSubMenu('root');
                  }}
                  className="min-h-[56px] px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left flex items-center gap-3 transition disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <PokeballIcon className="w-8 h-8 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-sm text-slate-50">
                      Pokébola ×{inventory.pokeballs}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {battle.kind === 'rival_mirror'
                        ? 'Solo para encuentros salvajes'
                        : battle.guaranteedCapture
                          ? 'Captura asegurada (1er encuentro)'
                          : 'Captura al Pokémon salvaje'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="battle-potion-btn"
                  disabled={inventory.potions <= 0 || activeCreature.currentHp >= activeCreature.maxHp}
                  onClick={() => {
                    onUsePotion();
                    setSubMenu('root');
                  }}
                  className="min-h-[56px] px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-left flex items-center gap-3 transition disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <PotionIcon className="w-8 h-8 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-display font-bold text-sm text-slate-50">
                      Poción ×{inventory.potions}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Restaura +15 PS al aliado activo
                    </div>
                  </div>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSubMenu('root')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2">
                {party.map((c) => (
                  <div
                    key={c.uid}
                    className="px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <CreatureArt speciesId={c.speciesId} className="w-10 h-10" />
                      <div>
                        <div className="font-bold text-slate-100">
                          {c.nickname} · Nv.{c.level}
                        </div>
                        <div className="text-slate-400 font-mono tabular-nums">
                          PS {c.currentHp}/{c.maxHp}
                        </div>
                      </div>
                    </div>
                    <span className="text-amber-400 font-semibold">Activo</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSubMenu('root')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
