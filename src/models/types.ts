/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ModelCategory = 'vegetacion' | 'prop' | 'edificio';

export type ModelLoadSource = 'propio' | 'provisional' | 'generado';

export interface SlotDefinition {
  categoria: ModelCategory;
  /** Tamaño objetivo en casillas del terreno (1 casilla = 128 unidades de mundo). */
  tamanoCasillas: number | [number, number];
  /** Rotación adicional en grados sobre el eje vertical (Z). */
  rotacion: number;
  /** Ruta relativa en public/ al modelo CC0 provisional (.glb/.gltf). */
  provisional: string;
  /** Nombre legible opcional para la interfaz. */
  etiqueta?: string;
}

export type SlotsTable = Record<string, SlotDefinition>;

/** Asocia códigos de 4 letras del mapa (p. ej. "LTlt", "hbar") a una ranura con nombre. */
export type ObjectsMappingTable = Record<string, string>;

export interface SlotLoadStatus {
  slotName: string;
  categoria: ModelCategory;
  etiqueta: string;
  tamanoCasillas: [number, number];
  rotacion: number;
  provisionalPath: string;
  source: ModelLoadSource;
  resolvedPath: string | null;
  warnings: string[];
  codes: string[];
}

export interface ModelRegistrySnapshot {
  slots: SlotsTable;
  objects: ObjectsMappingTable;
  statuses: Record<string, SlotLoadStatus>;
  warnings: string[];
}
