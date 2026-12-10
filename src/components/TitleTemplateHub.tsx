/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Brush, Play, Volume2, VolumeX } from 'lucide-react';
import { TitleEmblem } from './CreatureArt';
import { ENGINE_ENVIRONMENT_PRESETS, EngineEnvironmentSettings } from '../render/engineEnvironment';
import { GAME_TEMPLATES, GameTemplateId } from '../templates/types';

interface TitleTemplateHubProps {
  engineEnv: EngineEnvironmentSettings;
  sfxMuted: boolean;
  onToggleMute: () => void;
  onChangeAtmosphere: (env: EngineEnvironmentSettings) => void;
  onPlayTemplate: (templateId: GameTemplateId) => void;
  onEditTemplate: (templateId: GameTemplateId) => void;
  onOpenStudio: () => void;
}

function TemplateArtwork({ id }: { id: GameTemplateId }) {
  if (id === 'pokemon_rpg') {
    return (
      <svg viewBox="0 0 120 72" className="w-full h-24 rounded-lg bg-slate-900 border border-amber-500/25" aria-hidden="true">
        <defs>
          <radialGradient id="pokeGlow" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="120" height="72" fill="url(#pokeGlow)" />
        <polygon points="60,14 78,36 60,58 42,36" fill="#fbbf24" stroke="#fef3c7" strokeWidth="1.5" />
        <polygon points="60,21 71,36 60,51 49,36" fill="#d97706" />
        <circle cx="28" cy="40" r="8" fill="#ef4444" stroke="#fecaca" strokeWidth="1.2" />
        <circle cx="92" cy="40" r="8" fill="#38bdf8" stroke="#bae6fd" strokeWidth="1.2" />
        <circle cx="60" cy="11" r="4" fill="#34d399" />
      </svg>
    );
  }
  if (id === 'zelda_arpg') {
    return (
      <svg viewBox="0 0 120 72" className="w-full h-24 rounded-lg bg-slate-900 border border-emerald-500/25" aria-hidden="true">
        <defs>
          <radialGradient id="zeldaGlow" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="120" height="72" fill="url(#zeldaGlow)" />
        {/* Triforce-inspired sacred triangles */}
        <polygon points="60,12 72,32 48,32" fill="#34d399" opacity="0.9" />
        <polygon points="48,32 60,52 36,52" fill="#10b981" opacity="0.85" />
        <polygon points="72,32 84,52 60,52" fill="#10b981" opacity="0.85" />
        {/* Master Sword */}
        <rect x="58" y="8" width="4" height="44" rx="1" fill="#e0f2fe" />
        <rect x="48" y="47" width="24" height="4" rx="1.5" fill="#fbbf24" />
        <rect x="58" y="51" width="4" height="11" fill="#f59e0b" />
        {/* Arc slash */}
        <path d="M 26 24 A 38 38 0 0 1 94 24" fill="none" stroke="#7dd3fc" strokeWidth="2" strokeDasharray="5 3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 72" className="w-full h-24 rounded-lg bg-slate-900 border border-sky-500/25" aria-hidden="true">
      <defs>
        <radialGradient id="fpsGlow" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="120" height="72" fill="url(#fpsGlow)" />
      <line x1="12" y1="62" x2="108" y2="62" stroke="#1e293b" strokeWidth="1" />
      <line x1="25" y1="62" x2="54" y2="36" stroke="#1e293b" strokeWidth="1" />
      <line x1="95" y1="62" x2="66" y2="36" stroke="#1e293b" strokeWidth="1" />
      {/* Precision Reticle */}
      <circle cx="60" cy="34" r="17" fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="6 4" />
      <circle cx="60" cy="34" r="3" fill="#f97316" />
      <line x1="35" y1="34" x2="49" y2="34" stroke="#7dd3fc" strokeWidth="1.8" />
      <line x1="71" y1="34" x2="85" y2="34" stroke="#7dd3fc" strokeWidth="1.8" />
      <line x1="60" y1="10" x2="60" y2="23" stroke="#7dd3fc" strokeWidth="1.8" />
      <line x1="60" y1="45" x2="60" y2="58" stroke="#7dd3fc" strokeWidth="1.8" />
    </svg>
  );
}

export const TitleTemplateHub: React.FC<TitleTemplateHubProps> = ({
  engineEnv,
  sfxMuted,
  onToggleMute,
  onChangeAtmosphere,
  onPlayTemplate,
  onEditTemplate,
  onOpenStudio,
}) => {
  return (
    <div
      data-testid="title-screen"
      className="fixed inset-0 z-30 flex flex-col justify-between p-4 sm:p-8 overflow-y-auto pointer-events-none"
    >
      {/* Top Engine Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pointer-events-auto">
        <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-4 py-2.5 shadow-xl flex items-center gap-3.5">
          <TitleEmblem className="w-10 h-10 shrink-0" />
          <div>
            <h1 className="font-display text-lg sm:text-2xl font-extrabold tracking-tight text-slate-50 leading-none">
              Soulcraft Engine 3D
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
              Selector de Plantillas Jugables · Terreno W3E · Luces &amp; VFX PBR en Three.js
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-2.5 py-1.5 flex items-center gap-2 text-[11px] shadow-lg">
            <span className="text-slate-400 font-medium hidden sm:inline">Atmósfera</span>
            <div className="inline-flex border border-slate-700 rounded-md overflow-hidden">
              {(['daylight', 'sunset', 'night'] as const).map((presetId) => {
                const labels = { daylight: 'Día', sunset: 'Atardecer', night: 'Noche' } as const;
                const active = engineEnv.preset === presetId;
                return (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => onChangeAtmosphere({ ...ENGINE_ENVIRONMENT_PRESETS[presetId] })}
                    className={`px-2.5 py-1 font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {labels[presetId]}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={sfxMuted ? 'Activar sonido' : 'Silenciar sonido'}
            className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-950/90 border border-slate-800 text-slate-200 hover:bg-slate-800 flex items-center justify-center shadow-lg transition"
          >
            {sfxMuted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            )}
          </button>

          <button
            type="button"
            data-testid="open-editor-from-title"
            onClick={onOpenStudio}
            className="min-h-[42px] px-4 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-display font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-lg transition whitespace-nowrap"
          >
            <Brush className="w-4 h-4 text-amber-400" />
            <span>Estudio 3D</span>
          </button>
        </div>
      </div>

      {/* Center 3-Template Showcase Grid */}
      <div className="my-auto py-4 max-w-6xl w-full mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pointer-events-auto">
          {GAME_TEMPLATES.map((tpl) => {
            const isRpg = tpl.id === 'pokemon_rpg';
            const isZelda = tpl.id === 'zelda_arpg';
            const btnStyle = isRpg
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              : isZelda
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950';
            const titleColor = isRpg
              ? 'text-amber-300'
              : isZelda
                ? 'text-emerald-300'
                : 'text-sky-300';

            return (
              <article
                key={tpl.id}
                data-testid={`template-card-${tpl.id}`}
                className="animate-pop-in rounded-2xl bg-slate-950/90 border border-slate-800 shadow-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <TemplateArtwork id={tpl.id} />

                  <div>
                    <div className={`text-[11px] font-mono uppercase tracking-wider ${titleColor}`}>
                      {tpl.genreLabel}
                    </div>
                    <h2 className="font-display text-xl font-extrabold text-slate-50 mt-0.5">
                      {tpl.title}
                    </h2>
                    <p className="text-xs text-slate-300 leading-relaxed mt-1.5">
                      {tpl.description}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-800/90">
                  <div className="text-[11px] font-mono text-slate-400 leading-snug">
                    {tpl.controlsSummary}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-start={isRpg ? 'true' : undefined}
                      data-testid={`play-template-${tpl.id}`}
                      onClick={() => onPlayTemplate(tpl.id)}
                      className={`min-h-[44px] flex-1 px-4 py-2 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-1.5 shadow transition active:scale-95 whitespace-nowrap ${btnStyle}`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Jugar Demo</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`edit-template-${tpl.id}`}
                      onClick={() => onEditTemplate(tpl.id)}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                      title={`Abrir ${tpl.title} en Estudio 3D`}
                    >
                      <Brush className="w-3.5 h-3.5 text-amber-400" />
                      <span>Editor</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Bottom Footer Hint */}
      <div className="text-center pointer-events-none">
        <span className="inline-block px-3.5 py-1.5 rounded-lg bg-slate-950/90 border border-slate-800 text-xs text-slate-300">
          Elige una plantilla para jugar al instante o ábrela en el Estudio 3D para editar su terreno, props, luces y triggers
        </span>
      </div>
    </div>
  );
};
