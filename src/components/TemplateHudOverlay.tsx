/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  Brush,
  Crosshair,
  Heart,
  Home,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import { FpsState, GameTemplateId, ZeldaState } from '../templates/types';

export type TemplateHudAction =
  | 'zelda_attack'
  | 'zelda_dash'
  | 'zelda_arcane'
  | 'zelda_shield_down'
  | 'zelda_shield_up'
  | 'fps_fire_down'
  | 'fps_fire_up'
  | 'fps_jump'
  | 'fps_reload'
  | 'fps_weapon_pulse'
  | 'fps_weapon_plasma';

interface TemplateHudOverlayProps {
  templateId: Exclude<GameTemplateId, 'pokemon_rpg'>;
  zeldaState: ZeldaState | null;
  fpsState: FpsState | null;
  fpsPointerLocked: boolean;
  sfxMuted: boolean;
  onToggleMute: () => void;
  onAction: (action: TemplateHudAction) => void;
  onJoystickMove: (vx: number, vy: number) => void;
  onRetry: () => void;
  onOpenEditor: () => void;
  onBackToTitle: () => void;
  onRequestPointerLock: () => void;
}

function VirtualPad({
  onMove,
  accentClass,
}: {
  onMove: (vx: number, vy: number) => void;
  accentClass: string;
}) {
  const padRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const maxRadius = 36;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / maxRadius, -dy / maxRadius);
  };

  return (
    <div
      ref={padRef}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        pointerIdRef.current = e.pointerId;
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        setKnob({ x: 0, y: 0 });
        onMove(0, 0);
      }}
      aria-label="Joystick táctil"
      className="relative w-24 h-24 rounded-full bg-slate-950/80 border border-slate-700/90 touch-none select-none flex items-center justify-center shadow-xl"
    >
      <div className="w-16 h-16 rounded-full border border-slate-800/90 pointer-events-none" />
      <div
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        className={`absolute w-9 h-9 rounded-full shadow-lg pointer-events-none ${accentClass}`}
      />
    </div>
  );
}

export const TemplateHudOverlay: React.FC<TemplateHudOverlayProps> = ({
  templateId,
  zeldaState,
  fpsState,
  fpsPointerLocked,
  sfxMuted,
  onToggleMute,
  onAction,
  onJoystickMove,
  onRetry,
  onOpenEditor,
  onBackToTitle,
  onRequestPointerLock,
}) => {
  if (templateId === 'zelda_arpg' && zeldaState) {
    const bossAlive = zeldaState.enemies.some((e) => e.kind === 'mage' && e.hp > 0);
    const aliveEnemies = zeldaState.enemies.filter((e) => e.hp > 0).length;
    const heartSlots = Math.ceil(zeldaState.maxHp / 2);

    return (
      <div
        data-testid="zelda-hud"
        className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4"
      >
        {/* Top Row */}
        <div className="flex items-start justify-between gap-3">
          {/* Status Card */}
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2.5 shadow-xl pointer-events-auto min-w-[210px] sm:min-w-[260px]">
            <div className="flex items-center justify-between gap-3">
              <span className="font-display font-bold text-sm text-emerald-300">
                Bastión de Brasa
              </span>
              <span className="text-[11px] font-mono tabular-nums text-amber-300">
                {zeldaState.rupees} Gemas · {zeldaState.kills} Bajas
              </span>
            </div>

            {/* Hearts */}
            <div className="flex items-center gap-1 mt-1.5" aria-label={`Salud ${zeldaState.hp} de ${zeldaState.maxHp}`}>
              {Array.from({ length: heartSlots }, (_, idx) => {
                const heartHp = Math.max(0, Math.min(2, zeldaState.hp - idx * 2));
                return (
                  <Heart
                    key={idx}
                    className={`w-4 h-4 ${
                      heartHp === 2
                        ? 'text-rose-500 fill-rose-500'
                        : heartHp === 1
                          ? 'text-rose-400 fill-rose-400/50'
                          : 'text-slate-700'
                    }`}
                  />
                );
              })}
            </div>

            {/* Mana & Stamina */}
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div>
                <div className="flex justify-between text-[10px] font-mono text-sky-300 mb-0.5">
                  <span>MANÁ</span>
                  <span>{Math.round(zeldaState.mana)}</span>
                </div>
                <div className="h-1.5 rounded-sm bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${(zeldaState.mana / zeldaState.maxMana) * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[10px] font-mono text-emerald-300 mb-0.5">
                  <span>AGUANTE</span>
                  <span>{Math.round(zeldaState.stamina)}</span>
                </div>
                <div className="h-1.5 rounded-sm bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${(zeldaState.stamina / zeldaState.maxStamina) * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Mission checklist */}
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
              <span className={zeldaState.switchActivated ? 'text-emerald-400' : 'text-amber-300'}>
                {zeldaState.switchActivated ? '✓ Cristal activo' : '○ Cristal oeste'}
              </span>
              <span className={!bossAlive ? 'text-emerald-400' : 'text-slate-300'}>
                {!bossAlive ? '✓ Hechicero vencido' : `○ Enemigos: ${aliveEnemies}`}
              </span>
            </div>
          </div>

          {/* Objective Banner */}
          {zeldaState.bannerText && (
            <div className="hidden md:block max-w-md rounded-xl bg-slate-950/90 border border-emerald-500/40 px-4 py-2 text-xs text-slate-200 text-center shadow-lg">
              {zeldaState.bannerText}
            </div>
          )}

          {/* Utility Buttons */}
          <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={sfxMuted ? 'Activar sonido' : 'Silenciar sonido'}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition"
            >
              {sfxMuted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenEditor}
              className="min-h-[42px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Brush className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Editor 3D</span>
            </button>
            <button
              type="button"
              data-testid="template-back-title"
              onClick={onBackToTitle}
              className="min-h-[42px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Home className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">Plantillas</span>
            </button>
          </div>
        </div>

        {/* Bottom Controls Row */}
        <div className="flex items-end justify-between gap-3">
          <div className="pointer-events-auto flex items-end gap-3">
            <div className="sm:hidden">
              <VirtualPad onMove={onJoystickMove} accentClass="bg-emerald-400" />
            </div>
            <div className="hidden sm:block rounded-lg bg-slate-950/85 border border-slate-800 px-3 py-1.5 text-[11px] text-slate-300 font-mono">
              WASD Mover · Espacio/Clic Espada · E/Clic Der. Escudo · Q Arco · Shift Rodar
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onAction('zelda_shield_down');
              }}
              onPointerUp={() => onAction('zelda_shield_up')}
              onPointerLeave={() => onAction('zelda_shield_up')}
              onPointerCancel={() => onAction('zelda_shield_up')}
              className={`min-h-[48px] px-3 rounded-xl border font-semibold text-xs flex items-center gap-1.5 transition whitespace-nowrap ${
                zeldaState.shieldActive
                  ? 'bg-sky-500 text-slate-950 border-sky-300'
                  : 'bg-slate-950/90 border-slate-700 text-slate-100 hover:bg-slate-800'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>Escudo</span>
            </button>

            <button
              type="button"
              onClick={() => onAction('zelda_dash')}
              className="min-h-[48px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 font-semibold text-xs flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Wind className="w-4 h-4 text-emerald-400" />
              <span>Rodar</span>
            </button>

            <button
              type="button"
              onClick={() => onAction('zelda_arcane')}
              disabled={zeldaState.mana < 25}
              className="min-h-[48px] px-3 rounded-xl bg-sky-950/90 border border-sky-700/80 text-sky-100 hover:bg-sky-900 disabled:opacity-45 font-semibold text-xs flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-sky-400" />
              <span>Arco</span>
            </button>

            <button
              type="button"
              data-testid="zelda-attack-btn"
              onClick={() => onAction('zelda_attack')}
              className="min-h-[54px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm flex items-center gap-1.5 shadow-lg transition active:scale-95 whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              <span>Espada</span>
            </button>
          </div>
        </div>

        {/* Victory / Defeat Modal */}
        {zeldaState.status !== 'playing' && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={zeldaState.status === 'victory' ? 'Victoria en Bastión de Brasa' : 'Derrota en Bastión de Brasa'}
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-4 pointer-events-auto"
          >
            <div className="animate-pop-in w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-6 text-center space-y-4">
              <h2 className="font-display text-2xl font-extrabold text-slate-50">
                {zeldaState.status === 'victory' ? '¡Reliquia Recuperada!' : 'Has Caído'}
              </h2>
              <p className="text-xs text-slate-300">{zeldaState.bannerText}</p>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div>
                  <div className="text-slate-400">Gemas</div>
                  <div className="text-emerald-400 font-bold">{zeldaState.rupees}</div>
                </div>
                <div>
                  <div className="text-slate-400">Enemigos</div>
                  <div className="text-amber-400 font-bold">{zeldaState.kills}</div>
                </div>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reintentar Demo</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs transition"
                >
                  Editar Escenario en Estudio 3D
                </button>
                <button
                  type="button"
                  onClick={onBackToTitle}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold text-xs transition"
                >
                  Elegir Otra Plantilla
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (templateId === 'fps_arena' && fpsState) {
    const aliveEnemies = fpsState.enemies.filter((e) => e.hp > 0).length;
    const spreadPx = 6 + fpsState.recoilAmount * 14;
    const hitActive = fpsState.hitmarkerTimer > 0;
    const damageAlpha = Math.min(0.42, fpsState.damageFlashTimer * 1.4);

    return (
      <div
        data-testid="fps-hud"
        className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4"
      >
        {/* Damage Edge Flash */}
        {damageAlpha > 0.01 && (
          <div
            aria-hidden="true"
            style={{
              opacity: damageAlpha,
              boxShadow: 'inset 0 0 110px 36px rgba(239, 68, 68, 0.9)',
            }}
            className="fixed inset-0 pointer-events-none"
          />
        )}

        {/* Dynamic Center Crosshair & Hitmarker */}
        {fpsState.status === 'playing' && (
          <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative w-12 h-12 flex items-center justify-center">
              <div className="w-1 h-1 rounded-full bg-sky-300" />
              <div
                style={{ transform: `translateY(${-spreadPx - 4}px)` }}
                className="absolute w-0.5 h-2.5 bg-sky-300"
              />
              <div
                style={{ transform: `translateY(${spreadPx + 4}px)` }}
                className="absolute w-0.5 h-2.5 bg-sky-300"
              />
              <div
                style={{ transform: `translateX(${-spreadPx - 4}px)` }}
                className="absolute h-0.5 w-2.5 bg-sky-300"
              />
              <div
                style={{ transform: `translateX(${spreadPx + 4}px)` }}
                className="absolute h-0.5 w-2.5 bg-sky-300"
              />

              {hitActive && (
                <>
                  <div className="absolute w-3 h-0.5 bg-rose-500 rotate-45 -translate-x-2 -translate-y-2" />
                  <div className="absolute w-3 h-0.5 bg-rose-500 -rotate-45 translate-x-2 -translate-y-2" />
                  <div className="absolute w-3 h-0.5 bg-rose-500 -rotate-45 -translate-x-2 translate-y-2" />
                  <div className="absolute w-3 h-0.5 bg-rose-500 rotate-45 translate-x-2 translate-y-2" />
                </>
              )}
            </div>
          </div>
        )}

        {/* Top Bar */}
        <div className="flex items-start justify-between gap-3">
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2.5 shadow-xl pointer-events-auto min-w-[200px]">
            <div className="flex items-center justify-between gap-3">
              <span className="font-display font-bold text-sm text-sky-300">
                Asalto Arcano
              </span>
              <span className="text-xs font-mono tabular-nums text-amber-300">
                Oleada {fpsState.wave}/{fpsState.maxWaves}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
              <span>Hostiles: {aliveEnemies}</span>
              <span className="text-slate-600">·</span>
              <span>Puntos: {fpsState.score}</span>
            </div>
          </div>

          <div className="hidden md:flex flex-col items-center gap-1.5 max-w-md pointer-events-auto">
            {fpsState.bannerText && (
              <div className="rounded-xl bg-slate-950/90 border border-sky-500/40 px-4 py-2 text-xs text-slate-200 text-center shadow-lg">
                {fpsState.bannerText}
              </div>
            )}
            {!fpsPointerLocked && fpsState.status === 'playing' && (
              <button
                type="button"
                onClick={onRequestPointerLock}
                className="px-3 py-1 rounded-lg bg-sky-500/90 hover:bg-sky-400 text-slate-950 font-semibold text-[11px] flex items-center gap-1.5 shadow transition whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Clic en arena o aquí para bloquear ratón (Q/E o arrastrar también gira)</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={sfxMuted ? 'Activar sonido' : 'Silenciar sonido'}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-950/90 border border-slate-700 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition"
            >
              {sfxMuted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-sky-400" />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenEditor}
              className="min-h-[42px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Brush className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Editor 3D</span>
            </button>
            <button
              type="button"
              data-testid="template-back-title"
              onClick={onBackToTitle}
              className="min-h-[42px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Home className="w-4 h-4 text-sky-400" />
              <span className="hidden sm:inline">Plantillas</span>
            </button>
          </div>
        </div>

        {/* Bottom HUD */}
        <div className="flex items-end justify-between gap-3">
          {/* Health & Shield + Mobile Pad */}
          <div className="flex items-end gap-3 pointer-events-auto">
            <div className="sm:hidden">
              <VirtualPad onMove={onJoystickMove} accentClass="bg-sky-400" />
            </div>
            <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2.5 min-w-[190px] sm:min-w-[230px] shadow-xl space-y-2">
              <div>
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-emerald-300 mb-0.5">
                  <span>SALUD</span>
                  <span>{Math.ceil(fpsState.hp)} / {fpsState.maxHp}</span>
                </div>
                <div className="h-2 rounded-sm bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${(fpsState.hp / fpsState.maxHp) * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-sky-300 mb-0.5">
                  <span>ESCUDO</span>
                  <span>{Math.ceil(fpsState.shield)} / {fpsState.maxShield}</span>
                </div>
                <div className="h-2 rounded-sm bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${(fpsState.shield / fpsState.maxShield) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Weapons & Ammo + Touch Controls */}
          <div className="flex flex-col items-end gap-2 pointer-events-auto">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onAction('fps_weapon_pulse')}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold transition whitespace-nowrap ${
                  fpsState.weapon === 'pulse_rifle'
                    ? 'bg-sky-500 text-slate-950 border-sky-300'
                    : 'bg-slate-950/90 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                [1] Pulso
              </button>
              <button
                type="button"
                onClick={() => onAction('fps_weapon_plasma')}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold transition whitespace-nowrap ${
                  fpsState.weapon === 'plasma_cannon'
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-950/90 text-slate-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                [2] Plasma
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-3.5 py-2 text-right font-mono tabular-nums shadow-xl">
                <div className="text-[10px] text-slate-400 uppercase">
                  {fpsState.reloadTimer > 0 ? 'Recargando' : fpsState.weapon === 'plasma_cannon' ? 'Cañón Plasma' : 'Rifle Pulso'}
                </div>
                <div className="text-lg font-bold text-slate-50 leading-tight">
                  {fpsState.reloadTimer > 0 ? '...' : `${fpsState.ammo} / ${fpsState.maxAmmo}`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onAction('fps_reload')}
                className="min-h-[48px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                Recargar [R]
              </button>

              <button
                type="button"
                onClick={() => onAction('fps_jump')}
                className="min-h-[48px] px-3 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                Saltar
              </button>

              <button
                type="button"
                data-testid="fps-fire-btn"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onAction('fps_fire_down');
                }}
                onPointerUp={() => onAction('fps_fire_up')}
                onPointerLeave={() => onAction('fps_fire_up')}
                onPointerCancel={() => onAction('fps_fire_up')}
                className="min-h-[54px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm flex items-center gap-1.5 shadow-lg transition active:scale-95 whitespace-nowrap"
              >
                <Zap className="w-4 h-4" />
                <span>Disparar</span>
              </button>
            </div>
          </div>
        </div>

        {/* Victory / Defeat Modal */}
        {fpsState.status !== 'playing' && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={fpsState.status === 'victory' ? 'Victoria en Asalto Arcano' : 'Derrota en Asalto Arcano'}
            className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/85 p-4 pointer-events-auto"
          >
            <div className="animate-pop-in w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-6 text-center space-y-4">
              <h2 className="font-display text-2xl font-extrabold text-slate-50">
                {fpsState.status === 'victory' ? '¡Arena Despejada!' : 'Escudo Caído'}
              </h2>
              <p className="text-xs text-slate-300">{fpsState.bannerText}</p>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                <div>
                  <div className="text-slate-400">Puntuación</div>
                  <div className="text-sky-400 font-bold">{fpsState.score}</div>
                </div>
                <div>
                  <div className="text-slate-400">Eliminaciones</div>
                  <div className="text-amber-400 font-bold">{fpsState.kills}</div>
                </div>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="w-full min-h-[46px] rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reintentar Oleadas</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs transition"
                >
                  Editar Arena en Estudio 3D
                </button>
                <button
                  type="button"
                  onClick={onBackToTitle}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold text-xs transition"
                >
                  Elegir Otra Plantilla
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
};
