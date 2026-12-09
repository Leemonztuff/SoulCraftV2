/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ChevronRight } from 'lucide-react';
import { ActiveDialogue } from '../game/types';

interface DialogueBoxProps {
  dialogue: ActiveDialogue;
  onAdvance: () => void;
}

export const DialogueBox: React.FC<DialogueBoxProps> = ({ dialogue, onAdvance }) => {
  const current = dialogue.lines[dialogue.currentIndex];
  const isLast = dialogue.currentIndex >= dialogue.lines.length - 1;
  if (!current) return null;

  return (
    <div
      role="dialog"
      aria-label={`Diálogo con ${current.speaker}`}
      className="fixed inset-x-3 bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-2xl z-30 pointer-events-auto"
    >
      <div className="animate-fade-in-up rounded-2xl bg-slate-950/95 border-2 border-amber-500/70 shadow-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-display font-bold text-base text-amber-400">
              {current.speaker}
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="text-slate-400 font-medium">{current.role}</span>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {dialogue.currentIndex + 1}/{dialogue.lines.length}
          </span>
        </div>

        <p className="text-sm sm:text-base text-slate-100 leading-relaxed mb-4">
          {current.text}
        </p>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onAdvance}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
          >
            <span>{isLast ? 'Continuar' : 'Siguiente'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
