/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import {
  ModelCategory,
  ModelLoadSource,
  ModelRegistrySnapshot,
  SlotLoadStatus,
} from '../models/types';

export interface ModelSlotsModalProps {
  open: boolean;
  snapshot: ModelRegistrySnapshot | null;
  onClose: () => void;
  onReload: () => Promise<void>;
}

const SOURCE_BADGE: Record<
  ModelLoadSource,
  { label: string; className: string }
> = {
  propio: {
    label: 'Propio',
    className: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300',
  },
  provisional: {
    label: 'Provisional (CC0)',
    className: 'bg-sky-500/20 border-sky-500/60 text-sky-300',
  },
  generado: {
    label: 'Generado',
    className: 'bg-purple-500/20 border-purple-500/60 text-purple-300',
  },
};

const CATEGORY_LABELS: Record<ModelCategory, string> = {
  vegetacion: 'Vegetación',
  prop: 'Prop',
  edificio: 'Edificio',
};

export const ModelSlotsModal: React.FC<ModelSlotsModalProps> = ({
  open,
  snapshot,
  onClose,
  onReload,
}) => {
  const [filterCat, setFilterCat] = useState<'all' | ModelCategory>('all');
  const [reloading, setReloading] = useState(false);

  const slotList = useMemo<SlotLoadStatus[]>(() => {
    if (!snapshot) return [];
    return Object.values(snapshot.statuses).sort((a, b) => {
      if (a.categoria !== b.categoria) return a.categoria.localeCompare(b.categoria);
      return a.slotName.localeCompare(b.slotName);
    });
  }, [snapshot]);

  const counts = useMemo(() => {
    let propio = 0;
    let provisional = 0;
    let generado = 0;
    for (const s of slotList) {
      if (s.source === 'propio') propio++;
      else if (s.source === 'provisional') provisional++;
      else generado++;
    }
    return { propio, provisional, generado, total: slotList.length };
  }, [slotList]);

  const filtered = useMemo(
    () =>
      filterCat === 'all'
        ? slotList
        : slotList.filter((s) => s.categoria === filterCat),
    [slotList, filterCat]
  );

  if (!open || !snapshot) return null;

  const handleReload = async () => {
    setReloading(true);
    try {
      await onReload();
    } finally {
      setReloading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ranuras de modelos 3D"
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4 pointer-events-auto"
    >
      <div className="w-full max-w-4xl rounded-xl bg-stone-950 border border-stone-700 shadow-2xl flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-stone-800">
          <div>
            <h2 className="text-sm font-bold text-stone-50">
              Ranuras de Modelos 3D (objects.json + slots.json)
            </h2>
            <p className="text-xs text-stone-400">
              Orden: 1) <code className="text-stone-300">public/models/propios/&lt;ranura&gt;.glb</code> • 2) Provisional CC0 • 3) Low-poly generado
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReload}
              disabled={reloading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 border border-stone-700 text-stone-200 hover:bg-stone-800 disabled:opacity-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
              <span>Recargar modelos</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de modelos"
              className="p-1.5 rounded-lg hover:bg-stone-800 text-stone-400 hover:text-stone-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 flex-1 flex flex-col gap-3 overflow-hidden text-xs">
          {/* Summary Badges + Category Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-medium">
                Propios: <strong>{counts.propio}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-300 font-medium">
                Provisionales: <strong>{counts.provisional}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-purple-500/15 border border-purple-500/40 text-purple-300 font-medium">
                Generados: <strong>{counts.generado}</strong>
              </span>
            </div>

            <div className="inline-flex rounded-lg bg-stone-900 border border-stone-700 p-0.5">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'vegetacion', label: 'Vegetación' },
                  { id: 'prop', label: 'Props' },
                  { id: 'edificio', label: 'Edificios' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterCat(tab.id)}
                  className={`px-2.5 py-1 rounded-md font-medium transition ${
                    filterCat === tab.id
                      ? 'bg-amber-500 text-stone-950 font-semibold'
                      : 'text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {snapshot.warnings.length > 0 && (
            <div className="rounded-lg bg-amber-950/70 border border-amber-700/70 px-3 py-2 space-y-1 max-h-28 overflow-y-auto">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Avisos de carga ({snapshot.warnings.length})</span>
              </div>
              {snapshot.warnings.map((w, idx) => (
                <div key={idx} className="text-[11px] text-amber-100 leading-snug">
                  • {w}
                </div>
              ))}
            </div>
          )}

          {/* Slots Table */}
          <div className="flex-1 overflow-y-auto rounded-lg border border-stone-800 bg-stone-900/50">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-stone-900 border-b border-stone-800 text-[11px] text-stone-400">
                <tr>
                  <th className="py-2 px-3">Ranura</th>
                  <th className="py-2 px-3">Categoría</th>
                  <th className="py-2 px-3">Casillas / Rot.</th>
                  <th className="py-2 px-3">Códigos (objects.json)</th>
                  <th className="py-2 px-3">Origen activo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-[11px]">
                {filtered.map((slot) => {
                  const badge = SOURCE_BADGE[slot.source];
                  const sizeLabel =
                    slot.tamanoCasillas[0] === slot.tamanoCasillas[1]
                      ? `${slot.tamanoCasillas[0]}×${slot.tamanoCasillas[0]}`
                      : `${slot.tamanoCasillas[0]}×${slot.tamanoCasillas[1]}`;
                  return (
                    <tr key={slot.slotName} className="hover:bg-stone-900/80">
                      <td className="py-2 px-3 align-top">
                        <div className="font-mono font-semibold text-stone-100">
                          {slot.slotName}
                        </div>
                        <div className="text-stone-400">{slot.etiqueta}</div>
                        <div className="text-[10px] text-stone-500 font-mono">
                          propios/{slot.slotName}.glb
                        </div>
                      </td>
                      <td className="py-2 px-3 align-top text-stone-200">
                        <div>{CATEGORY_LABELS[slot.categoria]}</div>
                        {slot.categoria === 'edificio' && (
                          <div className="text-[10px] text-amber-400/90">TeamColor</div>
                        )}
                      </td>
                      <td className="py-2 px-3 align-top font-mono text-stone-300">
                        <div>{sizeLabel} cas.</div>
                        <div className="text-stone-500">{slot.rotacion}°</div>
                      </td>
                      <td className="py-2 px-3 align-top">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {slot.codes.length === 0 ? (
                            <span className="text-stone-500">—</span>
                          ) : (
                            slot.codes.slice(0, 6).map((c) => (
                              <span
                                key={c}
                                className="px-1.5 py-0.5 rounded bg-stone-950 border border-stone-700 font-mono text-[10px] text-stone-300"
                              >
                                {c}
                              </span>
                            ))
                          )}
                          {slot.codes.length > 6 && (
                            <span className="text-[10px] text-stone-400">
                              +{slot.codes.length - 6}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 align-top">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border font-semibold text-[10px] ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        {slot.resolvedPath && (
                          <div className="text-[10px] text-stone-400 font-mono mt-0.5 truncate max-w-[210px]">
                            {slot.resolvedPath}
                          </div>
                        )}
                        {slot.warnings.length > 0 && (
                          <div className="text-[10px] text-amber-300 mt-0.5">
                            {slot.warnings[0]}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-stone-800 text-[11px] text-stone-400">
          <span>
            Las unidades del mapa permanecen como marcadores. Consulta <code className="text-stone-200">MODELOS.md</code> para exportar tus .glb.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 transition"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
