/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ElementType } from '../game/types';

export const TYPE_BADGE_STYLES: Record<ElementType, string> = {
  Fuego: 'text-orange-300 border-orange-500/40 bg-orange-950/70',
  Agua: 'text-sky-300 border-sky-500/40 bg-sky-950/70',
  Planta: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/70',
  Volador: 'text-indigo-300 border-indigo-500/40 bg-indigo-950/70',
  Eléctrico: 'text-amber-300 border-amber-500/40 bg-amber-950/70',
  Normal: 'text-slate-300 border-slate-500/40 bg-slate-900/70',
};

export const PokeballIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <circle cx="16" cy="16" r="14" fill="#f8fafc" stroke="#0f172a" strokeWidth="2.5" />
    <path d="M 2 16 A 14 14 0 0 1 30 16 Z" fill="#ef4444" stroke="#0f172a" strokeWidth="2.5" />
    <line x1="2" y1="16" x2="30" y2="16" stroke="#0f172a" strokeWidth="3" />
    <circle cx="16" cy="16" r="4.8" fill="#f8fafc" stroke="#0f172a" strokeWidth="2.5" />
    <circle cx="16" cy="16" r="2" fill="#cbd5e1" />
  </svg>
);

export const PotionIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect x="12" y="3" width="8" height="4" rx="1" fill="#94a3b8" stroke="#0f172a" strokeWidth="1.8" />
    <path
      d="M11 8 H21 L25 14 V25 C25 27.2 23.2 29 21 29 H11 C8.8 29 7 27.2 7 25 V14 Z"
      fill="#38bdf8"
      stroke="#0f172a"
      strokeWidth="2"
    />
    <path d="M8.5 18 H23.5 V25 C23.5 26.5 22.3 27.5 21 27.5 H11 C9.7 27.5 8.5 26.5 8.5 25 Z" fill="#0284c7" />
    <path d="M16 14 V22 M12 18 H20" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export const TitleEmblem: React.FC<{ className?: string }> = ({ className = 'w-16 h-16' }) => (
  <svg viewBox="0 0 80 80" className={className} aria-hidden="true">
    <polygon
      points="40,4 72,22 72,58 40,76 8,58 8,22"
      fill="#1e293b"
      stroke="#f59e0b"
      strokeWidth="3"
    />
    <circle cx="40" cy="40" r="20" fill="#f8fafc" stroke="#0f172a" strokeWidth="3" />
    <path d="M 20 40 A 20 20 0 0 1 60 40 Z" fill="#dc2626" stroke="#0f172a" strokeWidth="3" />
    <line x1="20" y1="40" x2="60" y2="40" stroke="#0f172a" strokeWidth="4" />
    <circle cx="40" cy="40" r="6.5" fill="#fef08a" stroke="#0f172a" strokeWidth="3" />
  </svg>
);

export const SeedIcon: React.FC<{ color?: string; className?: string }> = ({
  color = '#f59e0b',
  className = 'w-6 h-6',
}) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <path
      d="M16 3 C22 8 26 15 24 22 C22.5 27 19 29 16 29 C13 29 9.5 27 8 22 C6 15 10 8 16 3 Z"
      fill={color}
      stroke="#0f172a"
      strokeWidth="2.2"
    />
    <path d="M16 8 C13 13 13 21 16 25" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" strokeLinecap="round" />
    <circle cx="16" cy="18" r="2.5" fill="#fef9c3" />
  </svg>
);

export const SolutionIcon: React.FC<{ color?: string; className?: string }> = ({
  color = '#10b981',
  className = 'w-6 h-6',
}) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect x="12" y="3" width="8" height="4" rx="1" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.8" />
    <path
      d="M13 7 H19 L25 23 C26 26 24 29 20.5 29 H11.5 C8 29 6 26 7 23 Z"
      fill="#1e293b"
      stroke="#0f172a"
      strokeWidth="2"
    />
    <path d="M9 19 H23 L24 23 C24.5 25.5 23 27 20.5 27 H11.5 C9 27 7.5 25.5 8 23 Z" fill={color} />
    <circle cx="14" cy="23" r="1.5" fill="#ffffff" opacity="0.7" />
    <circle cx="19" cy="21" r="1.2" fill="#ffffff" opacity="0.7" />
  </svg>
);

export const OrbIcon: React.FC<{ team?: 'player' | 'enemy'; className?: string }> = ({
  team = 'player',
  className = 'w-7 h-7',
}) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <circle
      cx="16"
      cy="16"
      r="12"
      fill={team === 'player' ? '#0ea5e9' : '#e11d48'}
      stroke="#f8fafc"
      strokeWidth="2"
    />
    <circle cx="16" cy="16" r="7" fill={team === 'player' ? '#bae6fd' : '#fecdd3'} opacity="0.75" />
    <path d="M16 6 L19 16 L16 26 L13 16 Z" fill="#ffffff" opacity="0.85" />
  </svg>
);

export const RulerIcon: React.FC<{ team?: 'player' | 'enemy'; className?: string }> = ({
  team = 'player',
  className = 'w-7 h-7',
}) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <circle
      cx="16"
      cy="16"
      r="13"
      fill={team === 'player' ? '#b45309' : '#6d28d9'}
      stroke="#fef3c7"
      strokeWidth="2"
    />
    <polygon
      points="9,20 11,11 16,15 21,11 23,20"
      fill={team === 'player' ? '#facc15' : '#f43f5e'}
      stroke="#0f172a"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <rect x="9" y="20" width="14" height="3.5" rx="1" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.2" />
  </svg>
);

export const CreatureArt: React.FC<{
  speciesId: string;
  className?: string;
  muted?: boolean;
}> = ({ speciesId, className = 'w-20 h-20', muted = false }) => {
  const filterClass = muted ? 'grayscale opacity-40' : '';

  if (speciesId === 'pyrokit') {
    return (
      <svg viewBox="0 0 96 96" className={`${className} ${filterClass}`} aria-hidden="true">
        <ellipse cx="48" cy="82" rx="24" ry="6" fill="rgba(0,0,0,0.28)" />
        {/* Flame tail */}
        <path d="M62 66 Q84 54 78 32 Q68 42 64 26 Q56 44 56 62 Z" fill="#f97316" stroke="#7c2d12" strokeWidth="2.5" />
        <path d="M64 60 Q74 52 72 39 Q65 45 61 56 Z" fill="#fde047" />
        {/* Body */}
        <ellipse cx="46" cy="64" rx="18" ry="16" fill="#ea580c" stroke="#7c2d12" strokeWidth="2.5" />
        <ellipse cx="46" cy="67" rx="10" ry="10" fill="#fed7aa" />
        {/* Head + fox ears */}
        <polygon points="24,42 18,16 38,30" fill="#ea580c" stroke="#7c2d12" strokeWidth="2.5" />
        <polygon points="25,36 22,22 33,30" fill="#fde047" />
        <polygon points="68,42 74,16 54,30" fill="#ea580c" stroke="#7c2d12" strokeWidth="2.5" />
        <polygon points="67,36 70,22 59,30" fill="#fde047" />
        <circle cx="46" cy="42" r="18" fill="#ea580c" stroke="#7c2d12" strokeWidth="2.5" />
        <circle cx="39" cy="40" r="3.2" fill="#0f172a" />
        <circle cx="53" cy="40" r="3.2" fill="#0f172a" />
        <circle cx="40" cy="39" r="1" fill="#ffffff" />
        <circle cx="54" cy="39" r="1" fill="#ffffff" />
        <polygon points="44,46 48,46 46,49" fill="#0f172a" />
      </svg>
    );
  }

  if (speciesId === 'aquafin') {
    return (
      <svg viewBox="0 0 96 96" className={`${className} ${filterClass}`} aria-hidden="true">
        <ellipse cx="48" cy="82" rx="24" ry="6" fill="rgba(0,0,0,0.28)" />
        {/* Tail fin */}
        <path d="M62 64 Q86 58 84 38 Q72 44 62 54 Z" fill="#38bdf8" stroke="#0c4a6e" strokeWidth="2.5" />
        {/* Body */}
        <ellipse cx="46" cy="62" rx="19" ry="17" fill="#0284c7" stroke="#0c4a6e" strokeWidth="2.5" />
        <ellipse cx="46" cy="64" rx="12" ry="12" fill="#bae6fd" />
        {/* Head crest */}
        <polygon points="46,12 39,28 53,28" fill="#7dd3fc" stroke="#0c4a6e" strokeWidth="2.5" />
        <circle cx="46" cy="42" r="18" fill="#0284c7" stroke="#0c4a6e" strokeWidth="2.5" />
        <ellipse cx="46" cy="46" rx="13" ry="10" fill="#e0f2fe" />
        <circle cx="39" cy="40" r="3.2" fill="#0f172a" />
        <circle cx="53" cy="40" r="3.2" fill="#0f172a" />
        <circle cx="40" cy="39" r="1" fill="#ffffff" />
        <circle cx="54" cy="39" r="1" fill="#ffffff" />
        <path d="M42 49 Q46 52 50 49" fill="none" stroke="#0c4a6e" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (speciesId === 'verdillo') {
    return (
      <svg viewBox="0 0 96 96" className={`${className} ${filterClass}`} aria-hidden="true">
        <ellipse cx="48" cy="82" rx="24" ry="6" fill="rgba(0,0,0,0.28)" />
        {/* Leaf sprout on head */}
        <path d="M48 26 Q32 10 22 18 Q30 30 48 26 Z" fill="#84cc16" stroke="#14532d" strokeWidth="2.5" />
        <path d="M48 26 Q66 8 76 18 Q66 30 48 26 Z" fill="#22c55e" stroke="#14532d" strokeWidth="2.5" />
        {/* Body */}
        <ellipse cx="48" cy="62" rx="20" ry="16" fill="#16a34a" stroke="#14532d" strokeWidth="2.5" />
        <ellipse cx="48" cy="65" rx="12" ry="10" fill="#bbf7d0" />
        {/* Head */}
        <circle cx="48" cy="43" r="18" fill="#22c55e" stroke="#14532d" strokeWidth="2.5" />
        <circle cx="41" cy="41" r="3.2" fill="#0f172a" />
        <circle cx="55" cy="41" r="3.2" fill="#0f172a" />
        <circle cx="42" cy="40" r="1" fill="#ffffff" />
        <circle cx="56" cy="40" r="1" fill="#ffffff" />
        <path d="M43 49 Q48 53 53 49" fill="none" stroke="#14532d" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (speciesId === 'brizave') {
    return (
      <svg viewBox="0 0 96 96" className={`${className} ${filterClass}`} aria-hidden="true">
        <ellipse cx="48" cy="82" rx="20" ry="5" fill="rgba(0,0,0,0.25)" />
        {/* Wings */}
        <path d="M30 48 Q10 30 16 56 Q22 62 34 58 Z" fill="#818cf8" stroke="#312e81" strokeWidth="2.5" />
        <path d="M66 48 Q86 30 80 56 Q74 62 62 58 Z" fill="#818cf8" stroke="#312e81" strokeWidth="2.5" />
        {/* Body */}
        <ellipse cx="48" cy="58" rx="16" ry="18" fill="#6366f1" stroke="#312e81" strokeWidth="2.5" />
        <ellipse cx="48" cy="62" rx="10" ry="12" fill="#f1f5f9" />
        {/* Head & crest */}
        <polygon points="48,14 40,28 56,28" fill="#f59e0b" stroke="#312e81" strokeWidth="2" />
        <circle cx="48" cy="39" r="15" fill="#6366f1" stroke="#312e81" strokeWidth="2.5" />
        <circle cx="42" cy="37" r="2.8" fill="#0f172a" />
        <circle cx="54" cy="37" r="2.8" fill="#0f172a" />
        <polygon points="45,42 51,42 48,48" fill="#fbbf24" stroke="#78350f" strokeWidth="1.5" />
      </svg>
    );
  }

  if (speciesId === 'musgon') {
    return (
      <svg viewBox="0 0 96 96" className={`${className} ${filterClass}`} aria-hidden="true">
        <ellipse cx="48" cy="82" rx="25" ry="6" fill="rgba(0,0,0,0.28)" />
        {/* Spiky moss shell */}
        <path
          d="M20 64 Q18 32 48 26 Q78 32 76 64 Z"
          fill="#15803d"
          stroke="#052e16"
          strokeWidth="2.5"
        />
        <circle cx="34" cy="36" r="5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.5" />
        <circle cx="60" cy="38" r="4.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.5" />
        {/* Face */}
        <ellipse cx="48" cy="60" rx="18" ry="14" fill="#d97706" stroke="#451a03" strokeWidth="2.5" />
        <circle cx="41" cy="58" r="2.8" fill="#0f172a" />
        <circle cx="55" cy="58" r="2.8" fill="#0f172a" />
        <ellipse cx="48" cy="64" rx="3.5" ry="2.2" fill="#451a03" />
      </svg>
    );
  }

  // chispiri
  return (
    <svg viewBox="0 0 96 96" className={`${className} ${filterClass}`} aria-hidden="true">
      <ellipse cx="48" cy="82" rx="22" ry="6" fill="rgba(0,0,0,0.28)" />
      {/* Lightning ears */}
      <polygon points="34,34 24,10 38,24" fill="#eab308" stroke="#713f12" strokeWidth="2.5" />
      <polygon points="62,34 72,10 58,24" fill="#eab308" stroke="#713f12" strokeWidth="2.5" />
      <ellipse cx="48" cy="62" rx="17" ry="16" fill="#facc15" stroke="#713f12" strokeWidth="2.5" />
      <circle cx="48" cy="43" r="16" fill="#facc15" stroke="#713f12" strokeWidth="2.5" />
      <circle cx="37" cy="47" r="4" fill="#ef4444" />
      <circle cx="59" cy="47" r="4" fill="#ef4444" />
      <circle cx="42" cy="40" r="2.8" fill="#0f172a" />
      <circle cx="54" cy="40" r="2.8" fill="#0f172a" />
      <path d="M44 47 Q48 50 52 47" fill="none" stroke="#713f12" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};
