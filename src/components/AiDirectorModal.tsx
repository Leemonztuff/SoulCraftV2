/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * AI Director Modal & Game Development Orchestration Harness Modal.
 * Dual-tab interface for natural language scene editing and 5-phase harness creation.
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronRight,
  Play,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { EngineOperation, HarnessPhaseId } from '../engine/sceneOperations';
import { getCatalogSummaryForAi } from '../engine/assetLibrary';
import { GameTemplateId } from '../templates/types';

interface AiDirectorModalProps {
  open: boolean;
  onClose: () => void;
  onApplyOperations: (ops: EngineOperation[]) => void;
  onSwitchTemplate: (templateId: GameTemplateId) => void;
  sceneContextSummary: unknown;
  customModelNames: string[];
}

const EXAMPLE_PROMPTS = [
  'Construye una fortaleza rodeada por un anillo de pinos nevados y luces de antorcha',
  'Crea un santuario arcano protegido por torres con cristales y un portal mágico',
  'Disena un campamento en el bosque con forja, aserradero y murallas de piedra',
  'Agrega una zona de tormenta eléctrica cerca del norte con luces parpadeantes',
];

const HARNESS_PHASES: Array<{ id: HarnessPhaseId; title: string; subtitle: string }> = [
  { id: 'architecture', title: '1. Arquitectura & GDD', subtitle: 'Selección de plantilla y diseño base' },
  { id: 'terrain', title: '2. Terreno & Atmósfera', subtitle: 'Esculpido, caminos y clima' },
  { id: 'assets_lighting', title: '3. Assets & Iluminación', subtitle: 'Colocación de props y luces PBR' },
  { id: 'logic_objectives', title: '4. Lógica & Objetivos', subtitle: 'Portales, altares y metas' },
  { id: 'qa_polish', title: '5. Auditoría QA & Despliegue', subtitle: 'Verificación de escena lista para jugar' },
];

export const AiDirectorModal: React.FC<AiDirectorModalProps> = ({
  open,
  onClose,
  onApplyOperations,
  onSwitchTemplate,
  sceneContextSummary,
  customModelNames,
}) => {
  const [activeTab, setActiveTab] = useState<'director' | 'harness'>('director');

  // Creador IA state
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiResult, setAiResult] = useState<{
    summary: string;
    reasoning: string;
    operations: EngineOperation[];
  } | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  // Harness state
  const [gameConcept, setGameConcept] = useState('');
  const [harnessPhaseIndex, setHarnessPhaseIndex] = useState(0);
  const [harnessArtifacts, setHarnessArtifacts] = useState<any[]>([]);
  const [isHarnessRunning, setIsHarnessRunning] = useState(false);
  const [harnessActivePhaseResult, setHarnessActivePhaseResult] = useState<any | null>(null);

  if (!open) return null;

  const handleRunDirector = async () => {
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setApiError(null);
    setAiResult(null);

    try {
      const catalogSummary = getCatalogSummaryForAi(customModelNames);
      const res = await fetch('/api/ai/scene-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          sceneContext: sceneContextSummary,
          catalogSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al comunicarse con el servidor de IA.');
      }
      setAiResult(data);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunHarnessStep = async (phaseId: HarnessPhaseId) => {
    if (!gameConcept.trim() || isHarnessRunning) return;
    setIsHarnessRunning(true);
    setApiError(null);

    try {
      const catalogSummary = getCatalogSummaryForAi(customModelNames);
      const res = await fetch('/api/ai/harness-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameConcept: gameConcept.trim(),
          phase: phaseId,
          previousArtifacts: harnessArtifacts,
          sceneContext: sceneContextSummary,
          catalogSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error en la ejecución del Harness.');
      }

      setHarnessActivePhaseResult(data);
      setHarnessArtifacts((prev) => [...prev, data]);

      // Execute operations for this phase automatically
      if (Array.isArray(data.operations) && data.operations.length > 0) {
        onApplyOperations(data.operations);
      }
      if (data.recommendedTemplate) {
        onSwitchTemplate(data.recommendedTemplate);
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsHarnessRunning(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Director IA & Harness de Desarrollo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 pointer-events-auto"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-stone-950 border border-stone-700 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-stone-50">
                Creador de Mapas con IA &amp; Orquestador
              </h2>
              <p className="text-xs text-stone-400">
                Lenguaje natural, lógicas plug &amp; play y harness de juego bajo motor Three.js
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-stone-900 border border-stone-800 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('director')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                  activeTab === 'director'
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-stone-300 hover:bg-stone-800'
                }`}
              >
                Creador IA
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('harness')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                  activeTab === 'harness'
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-stone-300 hover:bg-stone-800'
                }`}
              >
                Harness de Juego
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar modal"
              className="p-1.5 rounded-lg hover:bg-stone-800 text-stone-400 hover:text-stone-100 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4 select-text">
          {apiError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl bg-red-950/90 border border-red-700 p-3.5 text-xs text-red-100 shadow-lg"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{apiError}</div>
              <button
                type="button"
                onClick={() => setApiError(null)}
                className="text-red-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'director' ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="ai-director-prompt" className="block text-xs font-semibold text-stone-300">
                  ¿Qué deseas construir o editar en la escena?
                </label>
                <textarea
                  id="ai-director-prompt"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ej. 'Coloca un ayuntamiento central rodeado de un anillo de abetos, una fuente mágica y luces de antorcha'..."
                  className="w-full rounded-xl bg-stone-900 border border-stone-700 p-3 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Example Chips */}
              <div className="space-y-1.5">
                <div className="text-[11px] text-stone-400">Ejemplos sugeridos:</div>
                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLE_PROMPTS.map((ex, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPrompt(ex)}
                      className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 text-[11px] transition text-left"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isGenerating || !prompt.trim()}
                  onClick={() => void handleRunDirector()}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-display font-bold text-xs flex items-center gap-2 shadow-lg transition"
                >
                  {isGenerating ? (
                    <>
                      <Wand2 className="w-4 h-4 animate-spin" />
                      <span>Generando Operaciones con Gemini...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Ejecutar Creador IA</span>
                    </>
                  )}
                </button>
              </div>

              {aiResult && (
                <div className="rounded-xl bg-stone-900/90 border border-stone-700 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-stone-50 text-sm">
                      {aiResult.summary}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px]">
                      {aiResult.operations.length} operaciones listas
                    </span>
                  </div>
                  <p className="text-xs text-stone-300 italic">{aiResult.reasoning}</p>

                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {aiResult.operations.map((op, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-stone-950 border border-stone-800 text-xs font-mono text-stone-300"
                      >
                        <span className="text-amber-400 font-bold">#{idx + 1}</span>
                        <span className="px-1.5 py-0.5 rounded bg-stone-900 text-sky-300 text-[10px]">
                          {op.kind}
                        </span>
                        <span className="truncate flex-1">{op.description}</span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyOperations(aiResult.operations);
                        onClose();
                      }}
                      className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Aplicar Operaciones a la Escena</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="game-concept-input" className="block text-xs font-semibold text-stone-300">
                  Concepto del Juego o GDD Breve
                </label>
                <textarea
                  id="game-concept-input"
                  rows={2}
                  value={gameConcept}
                  onChange={(e) => setGameConcept(e.target.value)}
                  placeholder="Ej. 'Un RPG de exploración donde el héroe debe cruzar un pantano maldito, activar un altar y derrotar jefes en la arena'..."
                  className="w-full rounded-xl bg-stone-900 border border-stone-700 p-3 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Stepper Header */}
              <div className="grid grid-cols-5 gap-1.5">
                {HARNESS_PHASES.map((phase, idx) => {
                  const active = harnessPhaseIndex === idx;
                  const completed = idx < harnessPhaseIndex;
                  return (
                    <div
                      key={phase.id}
                      onClick={() => setHarnessPhaseIndex(idx)}
                      className={`rounded-lg p-2 border cursor-pointer transition flex flex-col justify-between ${
                        active
                          ? 'bg-amber-500/15 border-amber-500 text-amber-200'
                          : completed
                            ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-300'
                            : 'bg-stone-900/60 border-stone-800 text-stone-400'
                      }`}
                    >
                      <div className="text-[10px] font-mono font-bold">Fase {idx + 1}</div>
                      <div className="font-semibold text-xs truncate mt-1">{phase.title.split('. ')[1]}</div>
                    </div>
                  );
                })}
              </div>

              {/* Active Phase Card */}
              <div className="rounded-xl bg-stone-900/90 border border-stone-700 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-mono text-amber-400 uppercase tracking-wider">
                      {HARNESS_PHASES[harnessPhaseIndex].title}
                    </div>
                    <div className="font-bold text-stone-50 text-sm">
                      {HARNESS_PHASES[harnessPhaseIndex].subtitle}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isHarnessRunning || !gameConcept.trim()}
                    onClick={() => void handleRunHarnessStep(HARNESS_PHASES[harnessPhaseIndex].id)}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 shadow transition"
                  >
                    {isHarnessRunning ? (
                      <>
                        <Wand2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Ejecutando Fase...</span>
                      </>
                    ) : (
                      <>
                        <span>Ejecutar Fase</span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>

                {harnessActivePhaseResult && (
                  <div className="space-y-3 pt-2 border-t border-stone-800">
                    <div className="rounded-lg bg-stone-950 p-3 font-serif text-xs text-stone-200 leading-relaxed border border-stone-800">
                      {harnessActivePhaseResult.designDocMarkdown}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {harnessActivePhaseResult.qaHighlights?.map((hl: string, i: number) => (
                        <span
                          key={i}
                          className="px-2 py-1 rounded bg-stone-950 border border-stone-800 text-[11px] text-emerald-300"
                        >
                          ✓ {hl}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={harnessPhaseIndex === 0 || isHarnessRunning}
                  onClick={() => setHarnessPhaseIndex((prev) => Math.max(0, prev - 1))}
                  className="px-3.5 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-300 hover:bg-stone-800 text-xs font-semibold disabled:opacity-40 transition"
                >
                  ← Anterior
                </button>

                <div className="flex items-center gap-2">
                  {harnessPhaseIndex < HARNESS_PHASES.length - 1 ? (
                    <button
                      type="button"
                      disabled={isHarnessRunning}
                      onClick={() => setHarnessPhaseIndex((prev) => Math.min(HARNESS_PHASES.length - 1, prev + 1))}
                      className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-100 text-xs font-semibold transition"
                    >
                      Siguiente Fase →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 shadow-lg transition"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>¡Jugar Juego Creado!</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
