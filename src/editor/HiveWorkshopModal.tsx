/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CustomHiveVfxOverride } from '../vfx/types';
import {
  HIVE_DIRECTORY_LINKS,
  HiveExtractedModel,
  HiveExtractedTexture,
  buildCustomProjectileFromModel,
  importHiveResourceFiles,
} from './hiveWorkshop';

export interface HiveWorkshopModalProps {
  open: boolean;
  onClose: () => void;
  activeOverrides: {
    projectile: CustomHiveVfxOverride | null;
    impact: CustomHiveVfxOverride | null;
    aura: CustomHiveVfxOverride | null;
  };
  onAssignVfxOverride: (
    override: CustomHiveVfxOverride | null,
    role: 'projectile' | 'impact' | 'aura'
  ) => void;
  onImportModelToEditor?: (name: string, obj: any) => void;
}

export const HiveWorkshopModal: React.FC<HiveWorkshopModalProps> = ({
  open,
  onClose,
  activeOverrides,
  onAssignVfxOverride,
  onImportModelToEditor,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [models, setModels] = useState<HiveExtractedModel[]>([]);
  const [textures, setTextures] = useState<HiveExtractedTexture[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!open) return null;

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLoading(true);
    setStatusMessage(null);
    try {
      const res = await importHiveResourceFiles(Array.from(fileList));
      setModels((prev) => [...res.models, ...prev]);
      setTextures((prev) => [...res.textures, ...prev]);
      setWarnings(res.warnings);
      setStatusMessage(
        `Extraídos ${res.models.length} modelo(s) 3D y ${res.textures.length} textura(s) de ${res.packName}.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recursos Hive Workshop y Motor VFX"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-4 pointer-events-auto"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-slate-950 border border-amber-500/50 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-slate-50 truncate">
                Hive Workshop · Importador MDX / BLP / Sprites VFX
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Descarga packs de Hive Workshop en tu navegador y suelta el .zip/.mdx/.blp aquí para usarlos en combates o mapas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar Hive Workshop"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Active VFX Overrides Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                { role: 'projectile' as const, label: 'Proyectil 3D VFX', item: activeOverrides.projectile },
                { role: 'impact' as const, label: 'Impacto / Explosión 3D', item: activeOverrides.impact },
                { role: 'aura' as const, label: 'Textura de Aura / Sello', item: activeOverrides.aura },
              ]
            ).map((slot) => (
              <div
                key={slot.role}
                className="rounded-xl bg-slate-900 border border-slate-800 p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    {slot.label}
                  </div>
                  <div className="font-semibold text-amber-300 truncate">
                    {slot.item ? slot.item.name : 'Motor Genshin×WC3 por defecto'}
                  </div>
                </div>
                {slot.item && (
                  <button
                    type="button"
                    onClick={() => onAssignVfxOverride(null, slot.role)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-600/80 text-slate-200 text-[10px] shrink-0 transition"
                  >
                    Restablecer
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
              dragOver
                ? 'border-amber-400 bg-amber-500/10'
                : 'border-slate-700 bg-slate-900/60 hover:border-slate-500'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".zip,.mdx,.blp,.tga,.png,.jpg,.jpeg,.glb,.gltf,.obj"
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            <Upload className="w-7 h-7 text-amber-400 mx-auto mb-2" />
            <div className="font-display font-bold text-sm text-slate-100">
              {loading
                ? 'Decodificando modelos MDX y texturas BLP...'
                : 'Suelta aquí un pack .zip de Hive Workshop (o .mdx / .blp / .tga / .png / .glb)'}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Decodificador BLP1/BLP2 nativo incluido: las texturas .blp del .zip se enlazan automáticamente a los .mdx y sprites.
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs transition disabled:opacity-50"
            >
              Seleccionar archivos o .zip
            </button>
          </div>

          {statusMessage && (
            <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 text-emerald-200 font-medium">
              {statusMessage}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-xl bg-amber-950/60 border border-amber-500/40 p-3 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Avisos ({warnings.length})</span>
              </div>
              {warnings.map((w, idx) => (
                <div key={idx} className="text-[11px] text-amber-100/90">
                  • {w}
                </div>
              ))}
            </div>
          )}

          {/* Direct Hive Workshop Community Links */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Repositorios Oficiales de Hive Workshop (descarga directa de comunidad)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {HIVE_DIRECTORY_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-slate-900 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/40 p-3 flex items-start justify-between gap-2 transition group"
                >
                  <div>
                    <div className="font-bold text-slate-100 group-hover:text-amber-300 flex items-center gap-1.5">
                      <span>{link.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{link.description}</div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-amber-400 shrink-0 mt-0.5" />
                </a>
              ))}
            </div>
          </div>

          {/* Extracted 3D Models */}
          {models.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-sky-300">
                <Box className="w-4 h-4" />
                <span>Modelos 3D Extraídos ({models.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {models.map((mdl) => (
                  <div
                    key={mdl.id}
                    className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-100 truncate">{mdl.name}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {mdl.filename} · {mdl.format.toUpperCase()} · {mdl.triangleCount} tris
                          {mdl.emitters.length > 0 ? ` · ${mdl.emitters.length} emisores WC3` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onAssignVfxOverride(
                            buildCustomProjectileFromModel(mdl, 'projectile'),
                            'projectile'
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-sky-600/85 hover:bg-sky-500 text-white font-semibold text-[11px] transition"
                      >
                        Usar como Proyectil
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAssignVfxOverride(
                            buildCustomProjectileFromModel(mdl, 'impact'),
                            'impact'
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-rose-600/85 hover:bg-rose-500 text-white font-semibold text-[11px] transition"
                      >
                        Usar como Impacto
                      </button>
                      {onImportModelToEditor && (
                        <button
                          type="button"
                          onClick={() => onImportModelToEditor(mdl.name, mdl.object.clone())}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600/85 hover:bg-emerald-500 text-white font-semibold text-[11px] transition"
                        >
                          Enviar al Editor
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extracted BLP / TGA / PNG Textures */}
          {textures.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <ImageIcon className="w-4 h-4" />
                <span>Texturas / Sprites Decodificados ({textures.length})</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {textures.map((tex) => (
                  <div
                    key={tex.id}
                    className="rounded-xl bg-slate-900 border border-slate-800 p-2 flex flex-col gap-1.5"
                  >
                    {tex.dataUrl ? (
                      <img
                        src={tex.dataUrl}
                        alt={tex.name}
                        className="w-full h-20 object-contain rounded-lg bg-slate-950 border border-slate-800"
                      />
                    ) : (
                      <div className="w-full h-20 rounded-lg bg-slate-950 flex items-center justify-center text-slate-500">
                        <Sparkles className="w-5 h-5" />
                      </div>
                    )}
                    <div className="text-[11px] font-semibold text-slate-100 truncate">
                      {tex.name}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {tex.width}×{tex.height}
                    </div>
                    {tex.dataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onAssignVfxOverride(
                            {
                              id: tex.id,
                              name: tex.name,
                              sourceFile: tex.filename,
                              textureDataUrl: tex.dataUrl,
                              role: 'aura',
                            },
                            'aura'
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] transition"
                      >
                        Usar en Sello/Aura
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
