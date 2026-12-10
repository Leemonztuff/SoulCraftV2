/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CircleDot,
  Compass,
  Flame,
  Footprints,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { formatLootSummary } from '../game/alchemy';
import { MOVES_DB, SPECIES_BY_ID, getUltimateMoveName } from '../game/pokedexData';
import {
  canUnitAttackUnit,
  getAttackAngleInfo,
  getReachableTiles,
  getTileAt,
  getValidAttackTargets,
  getValidSummonTiles,
  hasRemainingSouldolls,
  manhattan,
} from '../game/tacticalBattle';
import {
  BattleState,
  CreatureInstance,
  FacingDir,
  InventoryState,
  TacticalUnit,
} from '../game/types';
import { ProjectedBattleUnit } from '../render/BattleArenaLayer';
import {
  ReactionBannerState,
  ScreenFlashState,
  VfxEngineMetrics,
  VfxQualityPreset,
} from '../vfx/types';
import { CreatureArt, OrbIcon, PotionIcon, RulerIcon } from './CreatureArt';

interface TacticalBattleOverlayProps {
  battle: BattleState;
  party: CreatureInstance[];
  inventory: InventoryState;
  projectedMarkers: ProjectedBattleUnit[];
  hoveredCell: { gx: number; gy: number } | null;
  vfxHudState: {
    flash: ScreenFlashState;
    reaction: ReactionBannerState | null;
    metrics: VfxEngineMetrics;
  } | null;
  vfxQualityPreset: VfxQualityPreset;
  onCycleVfxQuality: () => void;
  onOpenHiveWorkshop: () => void;
  onOrbitCamera: (deltaYawDeg: number) => void;
  onResetCamera: () => void;
  onSelectUnit: (unitId: string) => void;
  onSetActionMode: (
    mode: BattleState['actionMode'],
    opts?: { moveIndex?: number; reserveUid?: string | null }
  ) => void;
  onTileAction: (x: number, y: number) => void;
  onRotateUnit: (facing: FacingDir) => void;
  onTriggerUltimate: () => void;
  onEndTurn: () => void;
  onFlee: () => void;
  onFinishBattle: () => void;
}

function getHpBarClass(ratio: number): string {
  if (ratio > 0.5) return 'bg-emerald-500';
  if (ratio > 0.25) return 'bg-amber-500';
  return 'bg-rose-500';
}

function getTileDescriptor(battle: BattleState, cell: { gx: number; gy: number } | null): string | null {
  if (!cell) return null;
  const tile = getTileAt(battle, cell.gx, cell.gy);
  if (!tile) return null;
  const coords = `(${cell.gx + 1},${cell.gy + 1})`;
  if (tile.kind === 'obstacle') return `Obstáculo ${coords}`;
  if (tile.kind === 'high_ground') return `Terreno Elevado ${coords} · +15% Daño`;
  if (tile.kind === 'grass') return `Hierba Alta ${coords} · +12% Cobertura`;
  if (tile.kind === 'stone') return `Losa Táctica ${coords}`;
  return `Casilla ${coords}`;
}

function formatVfxPresetLabel(preset: VfxQualityPreset, resolved?: string): string {
  const map: Record<VfxQualityPreset, string> = {
    auto: 'Auto',
    low: 'Baja',
    medium: 'Media',
    high: 'Alta',
  };
  if (preset === 'auto' && resolved) {
    const rMap: Record<string, string> = { low: 'Baja', medium: 'Media', high: 'Alta' };
    return `Auto (${rMap[resolved] ?? resolved})`;
  }
  return map[preset];
}

export const TacticalBattleOverlay: React.FC<TacticalBattleOverlayProps> = ({
  battle,
  party,
  inventory,
  projectedMarkers,
  hoveredCell,
  vfxHudState,
  vfxQualityPreset,
  onCycleVfxQuality,
  onOpenHiveWorkshop,
  onOrbitCamera,
  onResetCamera,
  onSelectUnit,
  onSetActionMode,
  onTileAction,
  onRotateUnit,
  onTriggerUltimate,
  onEndTurn,
  onFlee,
  onFinishBattle,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const selectedUnit: TacticalUnit | null =
    battle.units.find((u) => u.unitId === battle.selectedUnitId && u.hp > 0) ??
    battle.units.find((u) => u.team === 'player' && u.hp > 0) ??
    null;

  const isPlayerSelected = Boolean(selectedUnit && selectedUnit.team === 'player');
  const isPlayerTurn = battle.phase === 'command';
  const isTerminal = battle.phase === 'victory' || battle.phase === 'defeat';

  const activeMoveSlot = selectedUnit
    ? selectedUnit.moves[battle.selectedMoveIndex] ?? selectedUnit.moves[0]
    : null;
  const activeMoveDef = activeMoveSlot ? MOVES_DB[activeMoveSlot.moveId] : null;

  const reachableCount = useMemo(() => {
    if (!isPlayerTurn || !isPlayerSelected || !selectedUnit || battle.actionMode !== 'move') {
      return 0;
    }
    return getReachableTiles(battle, selectedUnit).size;
  }, [battle, isPlayerTurn, isPlayerSelected, selectedUnit]);

  const attackTargetCount = useMemo(() => {
    if (
      !isPlayerTurn ||
      !isPlayerSelected ||
      !selectedUnit ||
      battle.actionMode !== 'attack' ||
      !activeMoveDef
    ) {
      return 0;
    }
    return getValidAttackTargets(battle, selectedUnit, activeMoveDef.range).length;
  }, [battle, isPlayerTurn, isPlayerSelected, selectedUnit, activeMoveDef]);

  const summonTileCount = useMemo(() => {
    if (!isPlayerTurn || !selectedUnit || !selectedUnit.isRuler || battle.actionMode !== 'summon') {
      return 0;
    }
    return getValidSummonTiles(battle, selectedUnit).length;
  }, [battle, isPlayerTurn, selectedUnit]);

  const playerRuler = battle.units.find((u) => u.team === 'player' && u.isRuler && u.hp > 0);
  const potionTargetCount = useMemo(() => {
    if (!isPlayerTurn || battle.actionMode !== 'potion' || !playerRuler) return 0;
    return battle.units.filter(
      (u) =>
        u.team === 'player' &&
        u.hp > 0 &&
        u.hp < u.maxHp &&
        manhattan(playerRuler.x, playerRuler.y, u.x, u.y) <= 2
    ).length;
  }, [battle.units, battle.actionMode, isPlayerTurn, playerRuler]);

  const reserveCreatures = party.filter((c) => battle.reservePartyUids.includes(c.uid));
  const selectedSpecies = selectedUnit?.speciesId ? SPECIES_BY_ID[selectedUnit.speciesId] : null;
  const hoveredUnit = hoveredCell
    ? battle.units.find((u) => u.hp > 0 && u.x === hoveredCell.gx && u.y === hoveredCell.gy)
    : null;
  const hoveredAngle =
    hoveredUnit &&
    selectedUnit &&
    selectedUnit.team === 'player' &&
    canUnitAttackUnit(selectedUnit, hoveredUnit)
      ? getAttackAngleInfo(
          selectedUnit.x,
          selectedUnit.y,
          hoveredUnit.x,
          hoveredUnit.y,
          hoveredUnit.facing
        )
      : null;
  const hoveredRulerProtected = Boolean(
    hoveredUnit &&
      hoveredUnit.team === 'enemy' &&
      hoveredUnit.isRuler &&
      selectedUnit &&
      selectedUnit.team === 'player' &&
      !selectedUnit.isRuler
  );
  const tileHint = getTileDescriptor(battle, hoveredCell);

  const actionPrompt = useMemo(() => {
    if (!isPlayerTurn) return 'El rival está maniobrando en el escenario 3D...';
    if (battle.actionMode === 'move') {
      return reachableCount > 0
        ? `Haz clic en una casilla azul del terreno 3D para mover (${reachableCount} disponibles)`
        : 'Sin alcance de movimiento restante';
    }
    if (battle.actionMode === 'attack') {
      if (attackTargetCount > 0) {
        return selectedUnit?.isRuler
          ? `Haz clic sobre otro Ruler o souldoll en casilla roja (${attackTargetCount} en alcance)`
          : `Haz clic sobre un souldoll u orbe en casilla roja (${attackTargetCount} en alcance)`;
      }
      return selectedUnit?.isRuler
        ? 'Sin Rulers ni souldolls rivales al alcance (el Ruler no ataca orbes)'
        : 'Sin souldolls ni orbes rivales al alcance (los souldolls no atacan a un Ruler)';
    }
    if (battle.actionMode === 'summon') {
      return summonTileCount > 0
        ? 'Haz clic en una casilla verde junto a tu Ruler para invocar el Orbe'
        : 'No hay casillas libres adyacentes para invocar';
    }
    if (battle.actionMode === 'potion') {
      return potionTargetCount > 0
        ? 'Haz clic en una unidad aliada iluminada en verde agua para curar +18 PS'
        : 'Ningún aliado herido en rango de 2 casillas';
    }
    return 'Toca una unidad o casilla 3D · Arrastra o clic der. para rotar · Pellizca/rueda para zoom';
  }, [
    isPlayerTurn,
    battle.actionMode,
    reachableCount,
    attackTargetCount,
    selectedUnit?.isRuler,
    summonTileCount,
    potionTargetCount,
  ]);

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Combate Táctico 3D"
      data-testid="battle-overlay"
      className="fixed inset-0 z-30 pointer-events-none select-none overflow-hidden"
    >
      {/* Screen Impact Flash */}
      {vfxHudState && vfxHudState.flash.opacity > 0.01 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-10"
          style={{
            backgroundColor: vfxHudState.flash.color,
            opacity: vfxHudState.flash.opacity * 0.45,
          }}
        />
      )}

      {/* Elemental Reaction / Ultimate Callout Banner */}
      {vfxHudState?.reaction && (
        <div
          key={vfxHudState.reaction.id}
          className="animate-pop-in fixed top-16 sm:top-20 inset-x-0 z-20 flex justify-center px-3 pointer-events-none"
        >
          <div
            className="rounded-xl bg-slate-950/92 border-2 px-5 py-2 shadow-2xl text-center"
            style={{ borderColor: vfxHudState.reaction.colorHex }}
          >
            <div
              className="font-display font-extrabold text-base sm:text-lg tracking-wide uppercase"
              style={{ color: vfxHudState.reaction.colorHex }}
            >
              {vfxHudState.reaction.label}
            </div>
            {vfxHudState.reaction.subtitle && (
              <div className="text-[11px] font-semibold text-slate-200">
                {vfxHudState.reaction.subtitle}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Projected World-to-Screen Unit Plates over 3D Models */}
      {projectedMarkers.map((marker) => {
        if (!marker.visible) return null;

        if (marker.kind === 'orb') {
          const orb = battle.orbs.find((o) => o.orbId === marker.id && o.hp > 0);
          if (!orb) return null;
          return (
            <button
              key={orb.orbId}
              type="button"
              onClick={() => onTileAction(orb.x, orb.y)}
              style={{ left: `${marker.xPx}px`, top: `${marker.yPx}px` }}
              className="absolute -translate-x-1/2 -translate-y-full pointer-events-auto px-2 py-0.5 rounded-md bg-slate-950/90 border border-emerald-400/70 text-[10px] font-mono text-emerald-200 shadow-lg flex items-center gap-1 whitespace-nowrap"
            >
              <OrbIcon team={orb.team} className="w-3.5 h-3.5" />
              <span>
                {orb.creature.nickname} · {orb.hatchTurnsLeft}t
              </span>
            </button>
          );
        }

        const unit = battle.units.find((u) => u.unitId === marker.id && u.hp > 0);
        if (!unit) return null;
        const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));
        const isSelected = unit.unitId === selectedUnit?.unitId;

        return (
          <button
            key={unit.unitId}
            type="button"
            onClick={() => onTileAction(unit.x, unit.y)}
            style={{ left: `${marker.xPx}px`, top: `${marker.yPx}px` }}
            className={`absolute -translate-x-1/2 -translate-y-full pointer-events-auto rounded-lg px-2 py-1 shadow-lg transition-transform hover:scale-105 ${
              isSelected
                ? 'bg-slate-950/95 border-2 border-amber-400'
                : unit.team === 'player'
                  ? 'bg-slate-950/88 border border-sky-500/60'
                  : 'bg-slate-950/88 border border-rose-500/60'
            }`}
          >
            {marker.hpDelta && (
              <div
                key={`${unit.unitId}-delta-${marker.hpDelta.seq}`}
                className={`animate-float-delta pointer-events-none absolute -top-7 left-1/2 px-2 py-0.5 rounded font-mono text-xs font-extrabold whitespace-nowrap shadow-lg ${
                  marker.hpDelta.amount > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {marker.hpDelta.amount > 0
                  ? `+${marker.hpDelta.amount} PS`
                  : `${marker.hpDelta.amount} PS`}
              </div>
            )}

            {marker.isAttackTarget && marker.flankZone && marker.flankZone !== 'front' && (
              <div className="absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-rose-600 text-[10px] font-mono font-bold text-white whitespace-nowrap shadow">
                {marker.flankZone === 'back' ? '×1.5 Espalda' : '×1.25 Flanco'}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[10px] leading-tight">
              <span
                className={`font-bold truncate max-w-[84px] ${
                  unit.team === 'player' ? 'text-sky-200' : 'text-rose-200'
                }`}
              >
                {unit.name}
              </span>
              <span className="font-mono text-slate-200 tabular-nums">
                {unit.hp}/{unit.maxHp}
              </span>
            </div>

            <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-200 ${getHpBarClass(hpRatio)}`}
                style={{ width: `${hpRatio * 100}%` }}
              />
            </div>

            {unit.team === 'player' && (
              <div className="mt-0.5 flex items-center justify-between text-[9px] font-mono text-amber-300 tabular-nums">
                <span>AP {unit.ap}/{unit.maxAp}</span>
                {!unit.isRuler && (
                  <span className={unit.lifespan <= 3 ? 'text-amber-300' : 'text-emerald-300'}>
                    Vida {unit.lifespan}
                  </span>
                )}
              </div>
            )}
          </button>
        );
      })}

      {/* Top Slim HUD Bar */}
      <div className="absolute top-0 inset-x-0 flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl bg-slate-950/90 border border-slate-700/80 px-3.5 py-2 shadow-xl">
          <Compass className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <span className="font-display font-bold text-slate-50 whitespace-nowrap">
              {battle.kind === 'rival_mirror'
                ? `Duelo 3D · ${battle.trainerName}`
                : 'Emboscada 3D · Ruta 1 Norte'}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono text-xs text-amber-300 tabular-nums whitespace-nowrap">
              Turno {battle.turnCount}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span
              className={`font-semibold text-xs whitespace-nowrap ${
                battle.phase === 'enemy_turn'
                  ? 'text-rose-300'
                  : battle.phase === 'victory'
                    ? 'text-emerald-300'
                    : battle.phase === 'defeat'
                      ? 'text-rose-400'
                      : 'text-sky-300'
              }`}
            >
              {battle.phase === 'enemy_turn'
                ? 'Turno Enemigo'
                : battle.phase === 'victory'
                  ? 'Victoria Táctica'
                  : battle.phase === 'defeat'
                    ? battle.kind === 'wild' && !hasRemainingSouldolls(battle, 'player')
                      ? 'Sin Souldolls'
                      : 'Ruler Derrotado'
                    : 'Tu Turno'}
            </span>
          </div>
        </div>

        {/* Camera Orbit, VFX Quality, Hive Packs & Retreat Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="vfx-quality-btn"
            onClick={onCycleVfxQuality}
            title={`Calidad VFX (partículas activas: ${vfxHudState?.metrics.activeParticles ?? 0})`}
            className="min-h-[42px] px-2.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-sky-300 flex items-center gap-1.5 shadow-xl whitespace-nowrap transition"
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>VFX: {formatVfxPresetLabel(vfxQualityPreset, vfxHudState?.metrics.quality)}</span>
          </button>

          <button
            type="button"
            data-testid="battle-hive-btn"
            onClick={onOpenHiveWorkshop}
            title="Importar modelos MDX / texturas BLP de Hive Workshop para efectos"
            className="min-h-[42px] px-2.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-amber-300 flex items-center gap-1.5 shadow-xl whitespace-nowrap transition"
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Packs / Hive</span>
          </button>

          <div className="flex items-center rounded-xl bg-slate-950/90 border border-slate-700/80 p-1 shadow-xl">
            <button
              type="button"
              onClick={() => onOrbitCamera(-30)}
              aria-label="Rotar cámara a la izquierda"
              title="Rotar cámara ↶ (Q)"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg hover:bg-slate-800 active:scale-95 text-slate-200 flex items-center justify-center gap-1 text-xs font-semibold transition"
            >
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Rotar</span>
            </button>
            <button
              type="button"
              onClick={onResetCamera}
              aria-label="Centrar cámara táctica"
              title="Centrar vista"
              className="min-h-[40px] px-2.5 rounded-lg hover:bg-slate-800 active:scale-95 text-slate-300 text-xs font-medium transition whitespace-nowrap"
            >
              Centrar
            </button>
            <button
              type="button"
              onClick={() => onOrbitCamera(30)}
              aria-label="Rotar cámara a la derecha"
              title="Rotar cámara ↷ (E)"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg hover:bg-slate-800 active:scale-95 text-slate-200 flex items-center justify-center gap-1 text-xs font-semibold transition"
            >
              <RotateCw className="w-4 h-4 text-amber-400" />
            </button>
          </div>

          {!isTerminal && (
            <button
              type="button"
              onClick={onFlee}
              disabled={battle.kind === 'rival_mirror' || !isPlayerTurn}
              className="min-h-[42px] px-3.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1.5 shadow-xl disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition"
            >
              {battle.kind === 'rival_mirror' ? (
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Footprints className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>Retirarse</span>
            </button>
          )}
        </div>
      </div>

      {/* Terminal Victory / Defeat Card */}
      {isTerminal && (
        <div className="fixed inset-0 flex items-center justify-center p-4 pointer-events-auto bg-slate-950/55">
          <div className="animate-pop-in w-full max-w-md rounded-2xl bg-slate-950/95 border border-slate-700 p-5 shadow-2xl space-y-4">
            <div>
              <div className="font-display font-bold text-xl text-amber-300">
                {battle.phase === 'victory'
                  ? '¡Victoria en el Escenario 3D!'
                  : battle.kind === 'wild' && !hasRemainingSouldolls(battle, 'player')
                    ? 'Sin Souldolls Activos'
                    : 'Ruler Derrotado'}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {battle.phase === 'victory'
                  ? 'El terreno vuelve a la calma tras asegurar el botín táctico.'
                  : battle.kind === 'wild' && !hasRemainingSouldolls(battle, 'player')
                    ? 'Sin souldolls ni reservas para contener la manada, tu Ruler se retira a Pueblo Brisa.'
                    : 'Tus unidades se retiran para recuperarse en Pueblo Brisa.'}
              </p>
            </div>

            {battle.phase === 'victory' && (
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 text-xs space-y-1">
                <div className="text-slate-400">Botín y recompensas obtenidas:</div>
                <div className="font-semibold text-emerald-300">
                  {formatLootSummary(battle.pendingDrops)} · +{battle.pendingDrops.xp} EXP
                </div>
              </div>
            )}

            {battle.rebornDuringBattle.length > 0 && (
              <div className="text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-500/35 rounded-xl p-3">
                {battle.rebornDuringBattle.length} souldoll(s) cristalizaron en Semillas Heredadas para la Incubadora.
              </div>
            )}

            <button
              type="button"
              data-testid="battle-finish-button"
              onClick={onFinishBattle}
              className="w-full min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm transition active:scale-[0.98]"
            >
              {battle.phase === 'victory' ? 'Recoger Botín y Continuar' : 'Volver a Pueblo Brisa'}
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Tactical Command Dock (Zero Viewport Occlusion) */}
      {!isTerminal && (
        <div className="absolute bottom-3 inset-x-0 px-2.5 sm:px-5 flex flex-col items-center gap-1.5 pointer-events-none">
          {/* Action Prompt & Tile/Combat Readout Strip */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <div className="rounded-lg bg-slate-950/90 border border-slate-700/80 px-3 py-1 text-slate-200 shadow-lg text-center">
              {actionPrompt}
            </div>
            {(tileHint || (hoveredAngle && hoveredAngle.zone !== 'front') || hoveredRulerProtected) && (
              <div className="rounded-lg bg-slate-950/90 border border-amber-500/40 px-2.5 py-1 text-amber-300 font-mono shadow-lg">
                {tileHint}
                {hoveredAngle && hoveredAngle.zone !== 'front' ? ` · ${hoveredAngle.label}` : ''}
                {hoveredRulerProtected ? ' · Ruler protegido ante souldolls' : ''}
              </div>
            )}
            {battle.logs.length > 0 && (
              <div className="xl:hidden rounded-lg bg-slate-950/90 border border-slate-700/80 px-2.5 py-1 text-amber-200 max-w-[92vw] truncate shadow-lg">
                {battle.logs[battle.logs.length - 1].text}
              </div>
            )}
          </div>

          {/* Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="pointer-events-auto min-h-[32px] px-3 py-1 rounded-t-lg bg-slate-950/90 border border-b-0 border-slate-700/80 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Mostrar Comandos' : 'Ocultar HUD'}</span>
          </button>

          {!dockCollapsed && (
            <div className="animate-fade-in-up pointer-events-auto w-full max-w-5xl rounded-2xl bg-slate-950/92 border border-slate-700/85 shadow-2xl p-3 sm:p-3.5 space-y-2.5">
              {/* Sub-drawer for Attack Moves or Reserve Orbs */}
              {isPlayerTurn && battle.actionMode === 'attack' && selectedUnit && (
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-800">
                  <span className="text-[11px] text-rose-300 font-semibold">Habilidad:</span>
                  {selectedUnit.moves.map((m, idx) => {
                    const mDef = MOVES_DB[m.moveId];
                    const chosen = battle.selectedMoveIndex === idx;
                    return (
                      <button
                        key={m.moveId}
                        type="button"
                        disabled={m.currentPp <= 0 || selectedUnit.ap < mDef.apCost}
                        onClick={() => onSetActionMode('attack', { moveIndex: idx })}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-2 whitespace-nowrap disabled:opacity-40 ${
                          chosen
                            ? 'bg-rose-600 border-rose-300 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-slate-500'
                        }`}
                      >
                        <span>{mDef.name}</span>
                        <span className="font-mono text-[10px] opacity-85 tabular-nums">
                          Alc.{mDef.range} · Pot.{mDef.power} · PP {m.currentPp}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {isPlayerTurn && battle.actionMode === 'summon' && reserveCreatures.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-800">
                  <span className="text-[11px] text-emerald-300 font-semibold">Orbe a invocar:</span>
                  {reserveCreatures.map((c) => (
                    <button
                      key={c.uid}
                      type="button"
                      onClick={() => onSetActionMode('summon', { reserveUid: c.uid })}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                        battle.selectedReserveUid === c.uid
                          ? 'bg-emerald-600 border-emerald-300 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {c.nickname} · Nv.{c.level}
                    </button>
                  ))}
                </div>
              )}

              {/* Main 3-Zone Horizontal Dock */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Zone 1: Selected Unit & Facing */}
                {selectedUnit && (
                  <div className="flex items-center justify-between gap-3 min-w-0 lg:w-[34%]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                        {selectedUnit.isRuler ? (
                          <RulerIcon team={selectedUnit.team} className="w-8 h-8" />
                        ) : selectedUnit.speciesId ? (
                          <CreatureArt speciesId={selectedUnit.speciesId} className="w-9 h-9" />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-bold text-sm text-slate-50 truncate">
                            {selectedUnit.name}
                          </span>
                          <span className="font-mono text-[11px] text-amber-300 tabular-nums shrink-0">
                            AP {selectedUnit.ap}/{selectedUnit.maxAp}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {selectedUnit.isRuler
                            ? 'Ruler · Invocador'
                            : `Gen ${selectedUnit.generation} · ${selectedUnit.temperament} · Vida ${selectedUnit.lifespan}`}
                        </div>
                      </div>
                    </div>

                    {isPlayerTurn && isPlayerSelected && (
                      <div className="flex items-center gap-1 shrink-0" title="Orientación gratuita (0 AP)">
                        {(['N', 'E', 'S', 'W'] as FacingDir[]).map((dir) => (
                          <button
                            key={dir}
                            type="button"
                            onClick={() => onRotateUnit(dir)}
                            aria-label={`Orientar al ${dir}`}
                            className={`min-h-[38px] min-w-[36px] rounded-md font-mono text-[11px] font-bold border transition active:scale-95 ${
                              selectedUnit.facing === dir
                                ? 'bg-sky-500 text-slate-950 border-sky-300'
                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {dir === 'W' ? 'O' : dir}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Zone 2: Tactical Action Buttons */}
                <div className="flex flex-wrap items-center gap-1.5 lg:justify-center">
                  {/* Quick friendly unit cycler */}
                  <div className="flex items-center gap-1 mr-1">
                    {battle.units
                      .filter((u) => u.team === 'player' && u.hp > 0)
                      .map((u) => (
                        <button
                          key={u.unitId}
                          type="button"
                          onClick={() => onSelectUnit(u.unitId)}
                          title={`${u.name} (${u.ap} AP)`}
                          className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition whitespace-nowrap ${
                            u.unitId === selectedUnit?.unitId
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {u.isRuler ? 'Ruler' : u.name}
                        </button>
                      ))}
                  </div>

                  <button
                    type="button"
                    data-testid="tactical-move-btn"
                    disabled={!isPlayerTurn || !isPlayerSelected || (selectedUnit?.ap ?? 0) < 1}
                    onClick={() =>
                      onSetActionMode(battle.actionMode === 'move' ? 'idle' : 'move')
                    }
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-40 ${
                      battle.actionMode === 'move'
                        ? 'bg-sky-500 text-slate-950 border-sky-300'
                        : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                    }`}
                  >
                    <Footprints className="w-3.5 h-3.5" />
                    <span>Mover</span>
                  </button>

                  <button
                    type="button"
                    data-testid="tactical-attack-btn"
                    disabled={!isPlayerTurn || !isPlayerSelected || (selectedUnit?.ap ?? 0) < 2}
                    onClick={() =>
                      onSetActionMode(battle.actionMode === 'attack' ? 'idle' : 'attack', {
                        moveIndex: 0,
                      })
                    }
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-40 ${
                      battle.actionMode === 'attack'
                        ? 'bg-rose-500 text-white border-rose-300'
                        : 'bg-rose-600/85 hover:bg-rose-500 border-rose-500 text-white'
                    }`}
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>Atacar</span>
                  </button>

                  {selectedUnit?.isRuler && reserveCreatures.length > 0 && (
                    <button
                      type="button"
                      data-testid="tactical-summon-btn"
                      disabled={!isPlayerTurn || selectedUnit.ap < 2}
                      onClick={() =>
                        onSetActionMode(battle.actionMode === 'summon' ? 'idle' : 'summon', {
                          reserveUid: reserveCreatures[0]?.uid ?? null,
                        })
                      }
                      className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-40 ${
                        battle.actionMode === 'summon'
                          ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                          : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-emerald-300'
                      }`}
                    >
                      <CircleDot className="w-3.5 h-3.5" />
                      <span>Orbe</span>
                    </button>
                  )}

                  {playerRuler && inventory.potions > 0 && (
                    <button
                      type="button"
                      data-testid="tactical-potion-btn"
                      disabled={!isPlayerTurn || playerRuler.ap < 1}
                      onClick={() =>
                        onSetActionMode(battle.actionMode === 'potion' ? 'idle' : 'potion')
                      }
                      className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-40 ${
                        battle.actionMode === 'potion'
                          ? 'bg-teal-500 text-slate-950 border-teal-300'
                          : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
                      }`}
                    >
                      <PotionIcon className="w-3.5 h-3.5" />
                      <span>×{inventory.potions}</span>
                    </button>
                  )}

                  {isPlayerSelected &&
                    selectedUnit &&
                    !selectedUnit.isRuler &&
                    selectedUnit.lifespan <= 3 && (
                      <button
                        type="button"
                        data-testid="tactical-ultimate-btn"
                        disabled={!isPlayerTurn}
                        onClick={onTriggerUltimate}
                        title={`Magia Definitiva: ${getUltimateMoveName(selectedSpecies?.type ?? 'Normal')}`}
                        className="min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs flex items-center gap-1.5 transition whitespace-nowrap disabled:opacity-40"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Definitiva</span>
                      </button>
                    )}

                  <button
                    type="button"
                    data-testid="tactical-end-turn-btn"
                    disabled={!isPlayerTurn}
                    onClick={onEndTurn}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs sm:text-sm transition active:scale-[0.98] whitespace-nowrap disabled:opacity-40"
                  >
                    Fin Turno
                  </button>
                </div>

                {/* Zone 3: Slim 2-Line Combat Feed */}
                <div
                  aria-live="polite"
                  className="hidden xl:block lg:w-[24%] text-[11px] leading-snug space-y-0.5 text-right pl-2"
                >
                  {battle.logs.slice(-2).map((entry) => (
                    <div
                      key={entry.id}
                      className={`truncate ${
                        entry.tone === 'capture'
                          ? 'text-emerald-300 font-medium'
                          : entry.tone === 'enemy'
                            ? 'text-rose-300'
                            : entry.tone === 'player'
                              ? 'text-amber-200'
                              : 'text-slate-300'
                      }`}
                      title={entry.text}
                    >
                      {entry.text}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
