/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useRef, useState } from 'react';
import { BookOpen, Menu, Sparkles } from 'lucide-react';
import { NearbyInteractionTarget } from '../game/engine';

interface MobileControlsProps {
  nearbyTarget: NearbyInteractionTarget | null;
  onJoystickMove: (vx: number, vy: number) => void;
  onInteract: () => void;
  onOpenMenu: () => void;
  onOpenPokedex: () => void;
  disabled?: boolean;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  nearbyTarget,
  onJoystickMove,
  onInteract,
  onOpenMenu,
  onOpenPokedex,
  disabled = false,
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const maxRadius = 38;
  const deadzone = 0.14;

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const pad = padRef.current;
      if (!pad) return;
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      setKnobOffset({ x: dx, y: dy });

      const rawMag = Math.min(1, dist / maxRadius);
      if (rawMag < deadzone) {
        onJoystickMove(0, 0);
        return;
      }
      const scaledMag = (rawMag - deadzone) / (1 - deadzone);
      const nx = dist > 0 ? dx / dist : 0;
      const ny = dist > 0 ? dy / dist : 0;
      // Screen Y down is negative world Y (South)
      onJoystickMove(nx * scaledMag, -ny * scaledMag);
    },
    [onJoystickMove]
  );

  const resetStick = useCallback(() => {
    activePointerIdRef.current = null;
    setIsDragging(false);
    setKnobOffset({ x: 0, y: 0 });
    onJoystickMove(0, 0);
  }, [onJoystickMove]);

  if (disabled) return null;

  const dirUp = isDragging && knobOffset.y < -10;
  const dirDown = isDragging && knobOffset.y > 10;
  const dirLeft = isDragging && knobOffset.x < -10;
  const dirRight = isDragging && knobOffset.x > 10;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-4 sm:px-6 sm:pb-5 pointer-events-none select-none"
      aria-label="Controles táctiles"
    >
      {/* Left Thumb Zone: Virtual Analog Joystick */}
      <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
        <div
          ref={padRef}
          role="application"
          aria-label="Joystick de movimiento"
          onPointerDown={(e) => {
            e.preventDefault();
            activePointerIdRef.current = e.pointerId;
            setIsDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (activePointerIdRef.current !== e.pointerId) return;
            resetStick();
          }}
          onPointerCancel={resetStick}
          className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-slate-950/80 border-2 shadow-xl touch-none flex items-center justify-center transition-colors ${
            isDragging
              ? 'border-amber-400/90 shadow-[0_0_20px_rgba(245,158,11,0.28)]'
              : 'border-slate-600/70'
          }`}
        >
          {/* Inner threshold ring */}
          <div className="absolute inset-4 rounded-full border border-slate-700/60 pointer-events-none" />

          {/* Directional cardinal ticks */}
          <span
            className={`absolute top-2 text-[10px] font-bold transition-colors ${
              dirUp ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            ▲
          </span>
          <span
            className={`absolute bottom-2 text-[10px] font-bold transition-colors ${
              dirDown ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            ▼
          </span>
          <span
            className={`absolute left-2.5 text-[10px] font-bold transition-colors ${
              dirLeft ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            ◀
          </span>
          <span
            className={`absolute right-2.5 text-[10px] font-bold transition-colors ${
              dirRight ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            ▶
          </span>

          {/* Movable Thumb Knob */}
          <div
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
            className={`w-12 h-12 rounded-full bg-amber-500 border-2 border-amber-200 shadow-md ${
              isDragging
                ? 'transition-none scale-105'
                : 'transition-transform duration-150 ease-out'
            }`}
          />
        </div>
        <span className="hidden sm:inline text-[11px] font-medium text-slate-300 bg-slate-950/75 px-2 py-0.5 rounded">
          WASD / Flechas o Arrastra
        </span>
      </div>

      {/* Right Thumb Zone: Quick Menu + Bestiario + Contextual Interact Button */}
      <div className="flex flex-col items-end gap-2.5 pointer-events-auto">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPokedex}
            aria-label="Abrir Bestiario"
            className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 active:scale-95 transition flex items-center gap-2 text-xs font-semibold shadow-lg whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4 text-rose-400" />
            <span>Bestiario</span>
          </button>

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir Menú"
            className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-700 text-slate-100 hover:bg-slate-800 active:scale-95 transition flex items-center gap-2 text-xs font-semibold shadow-lg whitespace-nowrap shrink-0"
          >
            <Menu className="w-4 h-4 text-amber-400" />
            <span>Menú</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="interact-button"
          onClick={onInteract}
          disabled={!nearbyTarget}
          aria-label={
            nearbyTarget
              ? `${nearbyTarget.actionLabel}: ${nearbyTarget.label}`
              : 'Interactuar (acércate a un personaje u objeto)'
          }
          className={`min-h-[56px] min-w-[140px] px-5 py-3 rounded-2xl border-2 font-display font-bold text-sm shadow-2xl transition active:scale-95 flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
            nearbyTarget
              ? 'bg-amber-500 hover:bg-amber-400 border-amber-200 text-slate-950'
              : 'bg-slate-900/75 border-slate-700/80 text-slate-400 opacity-75 cursor-not-allowed'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{nearbyTarget ? nearbyTarget.actionLabel : 'Interactuar'}</span>
        </button>
      </div>
    </div>
  );
};
