/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Full-Stack Server for Soulcraft Engine 3D:
 * - Serves Express API routes (/api/health, /api/ai/scene-command, /api/ai/harness-step)
 * - Uses @google/genai server-side SDK with GEMINI_API_KEY (never exposed to browser)
 * - Mounts Vite middlewares in dev, or serves built dist/ in production on port 3000.
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_ID = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const OPERATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    kind: {
      type: Type.STRING,
      enum: [
        'terrain_paint',
        'spawn_prop',
        'spawn_prop_ring',
        'edit_prop',
        'delete_prop',
        'spawn_actor',
        'edit_actor',
        'delete_actor',
        'set_atmosphere',
        'add_logic_rule',
        'remove_logic_rule',
        'set_objective',
        'switch_template',
      ],
    },
    description: { type: Type.STRING },
    terrainCategory: { type: Type.STRING, enum: ['texture', 'cliff', 'height', 'flags'] },
    worldX: { type: Type.NUMBER },
    worldY: { type: Type.NUMBER },
    endWorldX: { type: Type.NUMBER },
    endWorldY: { type: Type.NUMBER },
    brushSize: { type: Type.NUMBER },
    brushShape: { type: Type.STRING, enum: ['circle', 'square'] },
    strength: { type: Type.NUMBER },
    textureIndex: { type: Type.NUMBER },
    cliffMode: {
      type: Type.STRING,
      enum: [
        'same',
        'increase_1',
        'increase_2',
        'decrease_1',
        'decrease_2',
        'shallow_water',
        'deep_water',
        'water_pond',
        'ramp_add',
        'ramp_remove',
      ],
    },
    heightMode: { type: Type.STRING, enum: ['raise', 'lower', 'plateau', 'smooth', 'noise'] },
    flagMode: { type: Type.STRING, enum: ['blight_add', 'blight_remove', 'boundary_add', 'boundary_remove'] },
    assetId: { type: Type.STRING },
    scale: { type: Type.NUMBER },
    rotationDeg: { type: Type.NUMBER },
    player: { type: Type.NUMBER },
    count: { type: Type.NUMBER },
    radius: { type: Type.NUMBER },
    matchLabel: { type: Type.STRING },
    actorPreset: {
      type: Type.STRING,
      enum: [
        'torch_light',
        'arcane_light',
        'vfx_fire_emitter',
        'vfx_electric_emitter',
        'vfx_nature_emitter',
        'trigger_vfx_trap',
        'trigger_atmosphere',
        'trigger_dialogue',
        'trigger_heal',
        'trigger_teleport',
        'player_spawn',
      ],
    },
    actorName: { type: Type.STRING },
    colorHex: { type: Type.STRING },
    intensity: { type: Type.NUMBER },
    range: { type: Type.NUMBER },
    vfxElement: { type: Type.STRING, enum: ['Fuego', 'Agua', 'Planta', 'Eléctrico', 'Volador'] },
    ratePerSec: { type: Type.NUMBER },
    dialogueSpeaker: { type: Type.STRING },
    dialogueText: { type: Type.STRING },
    targetX: { type: Type.NUMBER },
    targetY: { type: Type.NUMBER },
    atmospherePreset: { type: Type.STRING, enum: ['daylight', 'sunset', 'night', 'storm'] },
    fogDensity: { type: Type.NUMBER },
    bloomEnabled: { type: Type.BOOLEAN },
    bloomStrength: { type: Type.NUMBER },
    shadowsEnabled: { type: Type.BOOLEAN },
    sunElevationDeg: { type: Type.NUMBER },
    sunAzimuthDeg: { type: Type.NUMBER },
    waterWaveScale: { type: Type.NUMBER },
    ruleId: { type: Type.STRING },
    ruleName: { type: Type.STRING },
    trigger: {
      type: Type.STRING,
      enum: ['on_start', 'on_enter_zone', 'on_interval', 'on_kills_reached', 'on_low_hp', 'on_score_reached'],
    },
    logicAction: {
      type: Type.STRING,
      enum: ['spawn_vfx', 'set_atmosphere', 'show_banner', 'heal_player', 'grant_score', 'teleport_player', 'complete_objective'],
    },
    once: { type: Type.BOOLEAN },
    cooldownSec: { type: Type.NUMBER },
    intervalSec: { type: Type.NUMBER },
    threshold: { type: Type.NUMBER },
    message: { type: Type.STRING },
    amount: { type: Type.NUMBER },
    objectiveId: { type: Type.STRING },
    objectiveTitle: { type: Type.STRING },
    objectiveDescription: { type: Type.STRING },
    targetKills: { type: Type.NUMBER },
    targetScore: { type: Type.NUMBER },
    templateId: { type: Type.STRING, enum: ['pokemon_rpg', 'zelda_arpg', 'fps_arena'] },
  },
  required: ['kind', 'description'],
};

const SCENE_COMMAND_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    reasoning: { type: Type.STRING },
    operations: {
      type: Type.ARRAY,
      items: OPERATION_SCHEMA,
    },
  },
  required: ['summary', 'reasoning', 'operations'],
};

const HARNESS_PHASE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    phase: { type: Type.STRING },
    title: { type: Type.STRING },
    designDocMarkdown: { type: Type.STRING },
    recommendedTemplate: { type: Type.STRING, enum: ['pokemon_rpg', 'zelda_arpg', 'fps_arena'] },
    qaHighlights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    operations: {
      type: Type.ARRAY,
      items: OPERATION_SCHEMA,
    },
  },
  required: ['phase', 'title', 'designDocMarkdown', 'recommendedTemplate', 'qaHighlights', 'operations'],
};

const ENGINE_SYSTEM_PROMPT = `Eres el Director Técnico e Ingeniero de Escenas 3D del motor Soulcraft Engine (WebGL2 + Three.js, sistema de coordenadas Z-up, 1 casilla = 128 unidades de mundo).
Tu trabajo es traducir peticiones en lenguaje natural (español o inglés) en operaciones exactas y ejecutables sobre el motor:
- Terreno W3E: texturas 0..5 (0:Tierra, 1:Barro, 2:Empedrado, 3:Roca, 4:Pasto, 5:Césped oscuro), acantilados (increase_1, increase_2, decrease_1, decrease_2, shallow_water, deep_water, water_pond, ramp_add), altura (raise, lower, plateau, smooth, noise), plaga/borde (blight_add, blight_remove). Puedes trazar caminos o ríos usando worldX/worldY hasta endWorldX/endWorldY.
- Props 3D: usa SOLO los IDs reales del catálogo proporcionado (ej. 'slot:ayuntamiento', 'slot:casa_01', 'slot:altar_01', 'slot:arbol_01', 'slot:pino_nevado', 'slot:antorcha_01', 'slot:roca_01', 'slot:ruina_01', 'proc:hero_altar', etc.). Para rodear una plaza o aldea usa 'spawn_prop_ring' con count 4..12 y radius 260..900.
- Actores Dinámicos: 'torch_light', 'arcane_light', 'vfx_fire_emitter', 'vfx_electric_emitter', 'vfx_nature_emitter', 'trigger_vfx_trap', 'trigger_atmosphere', 'trigger_dialogue', 'trigger_heal', 'trigger_teleport', 'player_spawn'.
- Atmósfera: presets daylight, sunset, night, storm, y parámetros fogDensity (0..1), bloomEnabled, bloomStrength (0..1.2), shadowsEnabled, sunElevationDeg, waterWaveScale.
- Lógica Plug & Play: crea reglas reactivas (on_start, on_enter_zone, on_interval, on_kills_reached, on_low_hp, on_score_reached -> spawn_vfx, set_atmosphere, show_banner, heal_player, grant_score, teleport_player, complete_objective).
- Objetivos jugables: set_objective con objectiveTitle, objectiveDescription, targetKills o targetScore.
Responde siempre en español claro y conciso. Mantén las coordenadas dentro de los límites [worldMinX..worldMaxX, worldMinY..worldMaxY] recibidos en sceneContext. Genera entre 1 y 14 operaciones precisas y bien distribuidas espacialmente (sin encimar props en las mismas coordenadas).`;

function extractErrorDetails(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const e = err as { status?: number; message?: string };
    const status = typeof e.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 502;
    const message = typeof e.message === 'string' && e.message.trim() ? e.message : 'Error al consultar Gemini API.';
    return { status, message };
  }
  return { status: 502, message: String(err) };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: MODEL_ID,
    });
  });

  app.post('/api/ai/scene-command', async (req: Request, res: Response) => {
    const client = getGeminiClient();
    if (!client) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'GEMINI_API_KEY no está configurada en el servidor. Añade tu clave en Settings > Secrets para activar el Creador IA.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      prompt?: unknown;
      sceneContext?: unknown;
      catalogSummary?: unknown;
    };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (prompt.length < 2 || prompt.length > 1500) {
      res.status(400).json({
        code: 'INVALID_PROMPT',
        error: 'Escribe una instrucción entre 2 y 1500 caracteres.',
      });
      return;
    }

    try {
      const userPayload = JSON.stringify({
        peticionUsuario: prompt,
        sceneContext: body.sceneContext ?? {},
        catalogSummary: body.catalogSummary ?? {},
      });

      const response = await client.models.generateContent({
        model: MODEL_ID,
        contents: userPayload,
        config: {
          systemInstruction: ENGINE_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: SCENE_COMMAND_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({
          code: 'EMPTY_RESPONSE',
          error: 'El modelo devolvió una respuesta vacía. Intenta reformular la instrucción.',
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      res.status(status).json({
        code: 'GEMINI_UPSTREAM_ERROR',
        error: message,
      });
    }
  });

  app.post('/api/ai/harness-step', async (req: Request, res: Response) => {
    const client = getGeminiClient();
    if (!client) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        error:
          'GEMINI_API_KEY no está configurada en el servidor. Añade tu clave en Settings > Secrets para ejecutar el Harness de Desarrollo.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      gameConcept?: unknown;
      targetTemplate?: unknown;
      phase?: unknown;
      previousArtifacts?: unknown;
      sceneContext?: unknown;
      catalogSummary?: unknown;
    };

    const gameConcept = typeof body.gameConcept === 'string' ? body.gameConcept.trim() : '';
    const phase = typeof body.phase === 'string' ? body.phase.trim() : '';
    const validPhases = ['architecture', 'terrain', 'assets_lighting', 'logic_objectives', 'qa_polish'];

    if (gameConcept.length < 3 || gameConcept.length > 1500) {
      res.status(400).json({
        code: 'INVALID_CONCEPT',
        error: 'Describe la idea del juego (entre 3 y 1500 caracteres).',
      });
      return;
    }
    if (!validPhases.includes(phase)) {
      res.status(400).json({
        code: 'INVALID_PHASE',
        error: `Fase inválida del Harness: ${phase}`,
      });
      return;
    }

    const phaseInstructions: Record<string, string> = {
      architecture:
        'FASE 1 (Arquitectura & GDD): Elige la mejor plantilla (pokemon_rpg, zelda_arpg o fps_arena), define un player_spawn seguro y redacta el concepto jugable en designDocMarkdown (máx 4 frases). Incluye al menos una operación switch_template (si conviene) y spawn_actor player_spawn.',
      terrain:
        'FASE 2 (Esculpido de Terreno & Atmósfera): Esculpe el relieve, caminos empedrados, estanques o elevaciones usando 4-7 operaciones terrain_paint y fija la atmósfera ideal con set_atmosphere.',
      assets_lighting:
        'FASE 3 (Librería de Assets & Iluminación): Pobla el mapa usando modelos reales del catálogo (spawn_prop y spawn_prop_ring) evitando colisiones, más 2-4 luces puntuales y emisores VFX coherentes con la temática.',
      logic_objectives:
        'FASE 4 (Lógica Plug & Play & Objetivos): Añade 2-4 reglas Plug & Play (add_logic_rule: portales, altares curativos, tormentas, rachas de bajas, lluvias de meteoros) y 2-3 objetivos jugables claros (set_objective).',
      qa_polish:
        'FASE 5 (Auditoría QA & Pulido Final): Revisa el contexto actual de la escena, corrige cualquier carencia (luz adicional, trigger narrativo de bienvenida o ajuste de niebla/bloom) y lista 3-4 comprobaciones concretas en qaHighlights.',
    };

    try {
      const userPayload = JSON.stringify({
        conceptoJuego: gameConcept,
        plantillaPreferida: body.targetTemplate ?? 'auto',
        faseActual: phase,
        instruccionesFase: phaseInstructions[phase],
        fasesAnteriores: body.previousArtifacts ?? [],
        sceneContext: body.sceneContext ?? {},
        catalogSummary: body.catalogSummary ?? {},
      });

      const response = await client.models.generateContent({
        model: MODEL_ID,
        contents: userPayload,
        config: {
          systemInstruction: ENGINE_SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: HARNESS_PHASE_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({
          code: 'EMPTY_RESPONSE',
          error: 'El modelo no devolvió resultado para esta fase del Harness.',
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      res.status(status).json({
        code: 'GEMINI_UPSTREAM_ERROR',
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build dist/index.html not found. Run npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Soulcraft Engine server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
