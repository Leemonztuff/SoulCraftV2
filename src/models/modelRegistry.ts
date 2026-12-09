/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  applyTeamColorToModel,
  disposeObject3DResources,
  getPlayerColorHex,
  normalizeModelToSlot,
} from './modelNormalizer';
import { createGeneratedCategoryModelYUp } from './proceduralModels';
import {
  DEFAULT_OBJECTS_TABLE,
  DEFAULT_SLOTS_TABLE,
  buildCodesBySlot,
  normalizeTileSize,
  parseObjectsJson,
  parseSlotsJson,
  resolvePropioUrl,
  resolveProvisionalUrl,
} from './slotConfig';
import {
  ModelCategory,
  ModelLoadSource,
  ModelRegistrySnapshot,
  ObjectsMappingTable,
  SlotDefinition,
  SlotLoadStatus,
  SlotsTable,
} from './types';

export type GlbFetchResult =
  | { status: 'ok'; buffer: ArrayBuffer }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

export interface ModelLoaderAdapter {
  fetchBinary: (url: string) => Promise<GlbFetchResult>;
  parseGlb: (buffer: ArrayBuffer, url: string) => Promise<THREE.Object3D>;
  fetchJson?: (url: string) => Promise<unknown | null>;
}

function looksLikeHtml(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 32));
  let i = 0;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) {
    i++;
  }
  // Starts with '<' (e.g. <!doctype html> SPA fallback from Vite)
  return i < bytes.length && bytes[i] === 0x3c;
}

export function createBrowserModelLoaderAdapter(): ModelLoaderAdapter {
  const gltfLoader = new GLTFLoader();

  return {
    async fetchJson(url: string): Promise<unknown | null> {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') ?? '';
        if (ct.includes('text/html')) return null;
        return await res.json();
      } catch {
        return null;
      }
    },

    async fetchBinary(url: string): Promise<GlbFetchResult> {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res.status === 404) {
          return { status: 'not_found' };
        }
        if (!res.ok) {
          return { status: 'error', message: `HTTP ${res.status} ${res.statusText}` };
        }
        const ct = (res.headers.get('content-type') ?? '').toLowerCase();
        if (ct.includes('text/html')) {
          return { status: 'not_found' };
        }
        const buffer = await res.arrayBuffer();
        if (buffer.byteLength === 0) {
          return { status: 'error', message: 'Archivo vacío (0 bytes)' };
        }
        if (looksLikeHtml(buffer)) {
          return { status: 'not_found' };
        }
        return { status: 'ok', buffer };
      } catch (err) {
        return {
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        };
      }
    },

    async parseGlb(buffer: ArrayBuffer): Promise<THREE.Object3D> {
      return await new Promise<THREE.Object3D>((resolve, reject) => {
        gltfLoader.parse(
          buffer,
          '',
          (gltf) => {
            const root = gltf.scene || gltf.scenes?.[0];
            if (!root) {
              reject(new Error('El archivo GLB/GLTF no contiene ninguna escena 3D.'));
              return;
            }
            resolve(root);
          },
          (err) => {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        );
      });
    },
  };
}

export interface LoadedSlotEntry {
  slotName: string;
  definition: SlotDefinition;
  template: THREE.Group;
  status: SlotLoadStatus;
}

export class ModelSlotRegistry {
  private adapter: ModelLoaderAdapter;
  private objects: ObjectsMappingTable = { ...DEFAULT_OBJECTS_TABLE };
  private slots: SlotsTable = { ...DEFAULT_SLOTS_TABLE };
  private cache = new Map<string, LoadedSlotEntry>();
  private inFlight = new Map<string, Promise<LoadedSlotEntry>>();
  private listeners = new Set<(snapshot: ModelRegistrySnapshot) => void>();
  private globalWarnings: string[] = [];
  private initialized = false;

  constructor(options?: {
    adapter?: ModelLoaderAdapter;
    objects?: ObjectsMappingTable;
    slots?: SlotsTable;
  }) {
    this.adapter = options?.adapter ?? createBrowserModelLoaderAdapter();
    if (options?.objects) this.objects = { ...options.objects };
    if (options?.slots) this.slots = { ...options.slots };
  }

  public subscribe(listener: (snapshot: ModelRegistrySnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private pushWarning(msg: string): void {
    if (!this.globalWarnings.includes(msg)) {
      this.globalWarnings.push(msg);
      console.warn(`[Modelos] ${msg}`);
    }
  }

  public async initialize(options?: { preload?: boolean }): Promise<ModelRegistrySnapshot> {
    this.globalWarnings = [];
    if (this.adapter.fetchJson) {
      try {
        const rawObjects = await this.adapter.fetchJson('/models/objects.json');
        if (rawObjects !== null) {
          this.objects = parseObjectsJson(rawObjects);
        }
      } catch (err) {
        this.pushWarning(
          `No se pudo leer /models/objects.json (${err instanceof Error ? err.message : String(err)}). Se usa la tabla por defecto.`
        );
      }

      try {
        const rawSlots = await this.adapter.fetchJson('/models/slots.json');
        if (rawSlots !== null) {
          this.slots = parseSlotsJson(rawSlots);
        }
      } catch (err) {
        this.pushWarning(
          `No se pudo leer /models/slots.json (${err instanceof Error ? err.message : String(err)}). Se usa la tabla por defecto.`
        );
      }
    }

    // Validate references in objects.json
    for (const [code, slotName] of Object.entries(this.objects)) {
      if (!this.slots[slotName]) {
        this.pushWarning(
          `La ranura "${slotName}" asignada al código "${code}" en objects.json no está definida en slots.json.`
        );
      }
    }

    this.initialized = true;
    this.emitChange();

    if (options?.preload !== false) {
      await this.preloadAllSlots();
    }

    return this.getSnapshot();
  }

  public async reload(): Promise<ModelRegistrySnapshot> {
    for (const entry of this.cache.values()) {
      disposeObject3DResources(entry.template);
    }
    this.cache.clear();
    this.inFlight.clear();
    this.globalWarnings = [];
    return await this.initialize({ preload: true });
  }

  public async preloadAllSlots(): Promise<void> {
    const slotNames = Object.keys(this.slots);
    await Promise.all(slotNames.map((name) => this.loadSlot(name)));
  }

  public getObjectsTable(): ObjectsMappingTable {
    return this.objects;
  }

  public getSlotsTable(): SlotsTable {
    return this.slots;
  }

  public getSlotDefinition(slotName: string, fallbackCategory: ModelCategory = 'prop'): SlotDefinition {
    const def = this.slots[slotName];
    if (def) return def;
    return {
      etiqueta: slotName,
      categoria: fallbackCategory,
      tamanoCasillas: 1,
      rotacion: 0,
      provisional: '',
    };
  }

  public resolveSlotNameForDoodad(code: string, isTree: boolean): string {
    const mapped = this.objects[code];
    if (mapped) return mapped;
    return isTree ? 'arbol_01' : '__prop_generico__';
  }

  public resolveSlotNameForUnitEntry(code: string): string | null {
    const mapped = this.objects[code];
    if (!mapped) return null;
    const def = this.slots[mapped];
    if (def && (def.categoria === 'edificio' || def.categoria === 'prop' || def.categoria === 'vegetacion')) {
      return mapped;
    }
    return null;
  }

  /**
   * Resolves a slot asynchronously following the strict 3-tier order:
   * 1. public/models/propios/<slot>.glb
   * 2. slot.provisional (CC0)
   * 3. low-poly procedural shape by category
   */
  public async loadSlot(
    slotName: string,
    fallbackCategory: ModelCategory = 'prop'
  ): Promise<LoadedSlotEntry> {
    const cached = this.cache.get(slotName);
    if (cached) return cached;

    const existingPromise = this.inFlight.get(slotName);
    if (existingPromise) return existingPromise;

    const promise = this.loadSlotUncached(slotName, fallbackCategory).finally(() => {
      this.inFlight.delete(slotName);
    });
    this.inFlight.set(slotName, promise);
    return promise;
  }

  private async loadSlotUncached(
    slotName: string,
    fallbackCategory: ModelCategory
  ): Promise<LoadedSlotEntry> {
    const definition = this.getSlotDefinition(slotName, fallbackCategory);
    const codesBySlot = buildCodesBySlot(this.objects);
    const slotWarnings: string[] = [];

    let rawObject: THREE.Object3D | null = null;
    let source: ModelLoadSource = 'generado';
    let resolvedPath: string | null = null;

    // 1. Try public/models/propios/<ranura>.glb
    if (!slotName.startsWith('__')) {
      const propioUrl = resolvePropioUrl(slotName);
      const propioRes = await this.adapter.fetchBinary(propioUrl);
      if (propioRes.status === 'ok') {
        try {
          rawObject = await this.adapter.parseGlb(propioRes.buffer, propioUrl);
          source = 'propio';
          resolvedPath = propioUrl;
        } catch (err) {
          const msg = `Modelo propio "${propioUrl}" falló al cargar (${err instanceof Error ? err.message : String(err)}). Pasando al modelo provisional.`;
          slotWarnings.push(msg);
          this.pushWarning(msg);
          rawObject = null;
        }
      } else if (propioRes.status === 'error') {
        const msg = `Modelo propio "${propioUrl}" falló al cargar (${propioRes.message}). Pasando al modelo provisional.`;
        slotWarnings.push(msg);
        this.pushWarning(msg);
      }
    }

    // 2. Try provisional CC0 file defined in slots.json
    if (!rawObject && definition.provisional) {
      const provUrl = resolveProvisionalUrl(definition.provisional);
      if (provUrl) {
        const provRes = await this.adapter.fetchBinary(provUrl);
        if (provRes.status === 'ok') {
          try {
            rawObject = await this.adapter.parseGlb(provRes.buffer, provUrl);
            source = 'provisional';
            resolvedPath = provUrl;
          } catch (err) {
            const msg = `Modelo provisional "${provUrl}" de la ranura "${slotName}" falló al cargar (${err instanceof Error ? err.message : String(err)}). Pasando a forma generada.`;
            slotWarnings.push(msg);
            this.pushWarning(msg);
            rawObject = null;
          }
        } else {
          const reason =
            provRes.status === 'not_found' ? 'archivo no encontrado' : provRes.message;
          const msg = `Modelo provisional "${provUrl}" de la ranura "${slotName}" falló al cargar (${reason}). Pasando a forma generada.`;
          slotWarnings.push(msg);
          this.pushWarning(msg);
        }
      }
    }

    // 3. Fallback to low-poly procedural shape by category
    if (!rawObject) {
      rawObject = createGeneratedCategoryModelYUp(definition.categoria, slotName);
      source = 'generado';
      resolvedPath = null;
    }

    const template = normalizeModelToSlot(rawObject, {
      tamanoCasillas: definition.tamanoCasillas,
      rotacionDeg: definition.rotacion,
      yUpToZUp: true,
    });

    const status: SlotLoadStatus = {
      slotName,
      categoria: definition.categoria,
      etiqueta: definition.etiqueta ?? slotName,
      tamanoCasillas: normalizeTileSize(definition.tamanoCasillas),
      rotacion: definition.rotacion,
      provisionalPath: definition.provisional,
      source,
      resolvedPath,
      warnings: slotWarnings,
      codes: codesBySlot[slotName] ?? [],
    };

    const entry: LoadedSlotEntry = {
      slotName,
      definition,
      template,
      status,
    };

    this.cache.set(slotName, entry);
    this.emitChange();
    return entry;
  }

  /**
   * Synchronous template getter for immediate rendering.
   * If not yet cached, triggers async load and returns a temporary normalized generated shape.
   */
  public getOrRequestTemplate(
    slotName: string,
    fallbackCategory: ModelCategory = 'prop'
  ): { template: THREE.Group; source: ModelLoadSource; definition: SlotDefinition; isTemporary: boolean } {
    const cached = this.cache.get(slotName);
    if (cached) {
      return {
        template: cached.template,
        source: cached.status.source,
        definition: cached.definition,
        isTemporary: false,
      };
    }

    if (this.initialized || !this.inFlight.has(slotName)) {
      void this.loadSlot(slotName, fallbackCategory);
    }

    const definition = this.getSlotDefinition(slotName, fallbackCategory);
    const temp = normalizeModelToSlot(
      createGeneratedCategoryModelYUp(definition.categoria, slotName),
      {
        tamanoCasillas: definition.tamanoCasillas,
        rotacionDeg: definition.rotacion,
        yUpToZUp: true,
      }
    );
    return {
      template: temp,
      source: 'generado',
      definition,
      isTemporary: true,
    };
  }

  public instantiateSlotObject(
    slotName: string,
    options?: {
      fallbackCategory?: ModelCategory;
      player?: number;
    }
  ): {
    object: THREE.Group;
    disposables: Array<{ dispose: () => void }>;
    source: ModelLoadSource;
    categoria: ModelCategory;
  } {
    const { template, source, definition, isTemporary } = this.getOrRequestTemplate(
      slotName,
      options?.fallbackCategory ?? 'prop'
    );

    const instance = template.clone();
    const disposables: Array<{ dispose: () => void }> = [];

    if (isTemporary) {
      disposables.push({
        dispose: () => disposeObject3DResources(template),
      });
    }

    if (definition.categoria === 'edificio') {
      const playerColor = getPlayerColorHex(options?.player ?? 0);
      const teamMats = applyTeamColorToModel(instance, playerColor);
      disposables.push(...teamMats);
    }

    return {
      object: instance,
      disposables,
      source,
      categoria: definition.categoria,
    };
  }

  public getSnapshot(): ModelRegistrySnapshot {
    const codesBySlot = buildCodesBySlot(this.objects);
    const statuses: Record<string, SlotLoadStatus> = {};

    for (const [slotName, def] of Object.entries(this.slots)) {
      const cached = this.cache.get(slotName);
      if (cached) {
        statuses[slotName] = { ...cached.status };
      } else {
        statuses[slotName] = {
          slotName,
          categoria: def.categoria,
          etiqueta: def.etiqueta ?? slotName,
          tamanoCasillas: normalizeTileSize(def.tamanoCasillas),
          rotacion: def.rotacion,
          provisionalPath: def.provisional,
          source: 'generado',
          resolvedPath: null,
          warnings: [],
          codes: codesBySlot[slotName] ?? [],
        };
      }
    }

    return {
      slots: { ...this.slots },
      objects: { ...this.objects },
      statuses,
      warnings: [...this.globalWarnings],
    };
  }

  public dispose(): void {
    for (const entry of this.cache.values()) {
      disposeObject3DResources(entry.template);
    }
    this.cache.clear();
    this.inFlight.clear();
    this.listeners.clear();
  }
}
