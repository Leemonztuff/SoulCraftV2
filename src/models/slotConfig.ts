/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ModelCategory,
  ObjectsMappingTable,
  SlotsTable,
} from './types';

export const DEFAULT_OBJECTS_TABLE: ObjectsMappingTable = {
  LTlt: 'arbol_01',
  LTbe: 'arbol_01',
  VTlt: 'arbol_01',
  XTlt: 'arbol_01',
  XTbd: 'arbol_01',
  YTft: 'arbol_01',
  YTct: 'arbol_01',
  YTst: 'arbol_01',
  YTwt: 'arbol_01',
  RuLt: 'arbol_01',

  ATtr: 'arbol_02',
  ATtc: 'arbol_02',
  JTtw: 'arbol_02',
  JTct: 'arbol_02',

  CTtr: 'arbol_03',
  CTtc: 'arbol_03',
  CTht: 'arbol_03',
  DTsh: 'arbol_03',
  GTsh: 'arbol_03',
  KTtw: 'arbol_03',

  BTtw: 'arbol_04',
  BTtc: 'arbol_04',
  OTtw: 'arbol_04',

  FTtw: 'arbol_otono',
  FTtr: 'arbol_otono',

  ITtw: 'pino_nevado',
  ITtc: 'pino_nevado',
  NTtw: 'pino_nevado',
  NTtc: 'pino_nevado',
  WTst: 'pino_nevado',
  WTtw: 'pino_nevado',

  ZTtw: 'palmera_01',
  ZTtc: 'palmera_01',

  LOsh: 'arbusto_01',
  AOsh: 'arbusto_01',
  BOsh: 'arbusto_01',
  COsh: 'arbusto_01',
  FOsh: 'arbusto_01',
  VOsh: 'arbusto_01',
  WOsh: 'arbusto_01',
  YOsh: 'arbusto_01',
  ZOsh: 'arbusto_01',
  LOct: 'arbusto_01',
  AOre: 'arbusto_01',
  ZOre: 'arbusto_01',
  LOfe: 'arbusto_01',

  LOrk: 'roca_01',
  AOrk: 'roca_01',
  BOrk: 'roca_01',
  COrk: 'roca_01',
  FOrk: 'roca_01',
  IOrk: 'roca_01',
  NOrk: 'roca_01',
  OOrk: 'roca_01',
  VOrk: 'roca_01',
  WOrk: 'roca_01',
  YOrk: 'roca_01',
  ZOrk: 'roca_01',
  LOrs: 'roca_01',
  LOrb: 'roca_01',

  LTcr: 'caja_01',
  LOcr: 'caja_01',
  LTbx: 'caja_01',

  LTbr: 'barril_01',
  LObr: 'barril_01',

  LOrp: 'ruina_01',
  AOru: 'ruina_01',
  ZOru: 'ruina_01',
  JOrp: 'ruina_01',
  YOrp: 'ruina_01',
  LOsp: 'ruina_01',
  LOst: 'ruina_01',

  LObz: 'antorcha_01',
  LOtz: 'antorcha_01',
  YOlc: 'antorcha_01',
  YOlp: 'antorcha_01',
  IObz: 'antorcha_01',

  htow: 'ayuntamiento',
  hkee: 'ayuntamiento',
  hcas: 'ayuntamiento',
  ogre: 'ayuntamiento',
  ostr: 'ayuntamiento',
  ofrt: 'ayuntamiento',
  etol: 'ayuntamiento',
  etoa: 'ayuntamiento',
  etoe: 'ayuntamiento',
  unpl: 'ayuntamiento',
  unp1: 'ayuntamiento',
  unp2: 'ayuntamiento',

  hbar: 'cuartel',
  obar: 'cuartel',
  obea: 'cuartel',
  osld: 'cuartel',
  eaom: 'cuartel',
  eaoe: 'cuartel',
  eaow: 'cuartel',
  usep: 'cuartel',
  uslh: 'cuartel',
  utod: 'cuartel',

  hhou: 'casa_01',
  otrb: 'casa_01',
  emow: 'casa_01',

  hwtw: 'torre_01',
  hgtw: 'torre_01',
  hctw: 'torre_01',
  hatw: 'torre_01',
  owtw: 'torre_01',
  etrp: 'torre_01',
  uzig: 'torre_01',
  uzg1: 'torre_01',
  uzg2: 'torre_01',

  halt: 'altar_01',
  oalt: 'altar_01',
  eate: 'altar_01',
  uaod: 'altar_01',

  hbla: 'herreria_01',
  ofor: 'herreria_01',
  edob: 'herreria_01',
  ugrv: 'herreria_01',

  hlum: 'aserradero_01',
  harm: 'aserradero_01',
  hars: 'aserradero_01',
  hgra: 'aserradero_01',

  hvlt: 'tienda_01',
  ovln: 'tienda_01',
  eden: 'tienda_01',
  utom: 'tienda_01',
  ntav: 'tienda_01',
  ngme: 'tienda_01',
  nmrk: 'tienda_01',
  ngad: 'tienda_01',
  ndrk: 'tienda_01',
  nmer: 'tienda_01',

  ngol: 'mina_oro',
  egol: 'mina_oro',
  ugol: 'mina_oro',

  nfoh: 'fuente_01',
  nfom: 'fuente_01',
  nmoo: 'fuente_01',
};

export const DEFAULT_SLOTS_TABLE: SlotsTable = {
  arbol_01: {
    etiqueta: 'Árbol frondoso',
    categoria: 'vegetacion',
    tamanoCasillas: 1.15,
    rotacion: 0,
    provisional: 'models/provisionales/arbol_01.glb',
  },
  arbol_02: {
    etiqueta: 'Árbol de bosque alto',
    categoria: 'vegetacion',
    tamanoCasillas: 1.25,
    rotacion: 0,
    provisional: 'models/provisionales/arbol_02.glb',
  },
  arbol_03: {
    etiqueta: 'Árbol retorcido',
    categoria: 'vegetacion',
    tamanoCasillas: 1.15,
    rotacion: 0,
    provisional: 'models/provisionales/arbol_03.glb',
  },
  arbol_04: {
    etiqueta: 'Árbol de sabana',
    categoria: 'vegetacion',
    tamanoCasillas: 1.2,
    rotacion: 0,
    provisional: 'models/provisionales/arbol_04.glb',
  },
  arbol_otono: {
    etiqueta: 'Árbol otoñal',
    categoria: 'vegetacion',
    tamanoCasillas: 1.15,
    rotacion: 0,
    provisional: 'models/provisionales/arbol_otono.glb',
  },
  pino_nevado: {
    etiqueta: 'Pino nevado',
    categoria: 'vegetacion',
    tamanoCasillas: 1.1,
    rotacion: 0,
    provisional: 'models/provisionales/pino_nevado.glb',
  },
  palmera_01: {
    etiqueta: 'Palmera tropical',
    categoria: 'vegetacion',
    tamanoCasillas: 1.1,
    rotacion: 0,
    provisional: 'models/provisionales/palmera_01.glb',
  },
  arbusto_01: {
    etiqueta: 'Arbusto / Matorral',
    categoria: 'vegetacion',
    tamanoCasillas: 0.75,
    rotacion: 0,
    provisional: 'models/provisionales/arbusto_01.glb',
  },
  roca_01: {
    etiqueta: 'Roca / Peñasco',
    categoria: 'prop',
    tamanoCasillas: 0.95,
    rotacion: 0,
    provisional: 'models/provisionales/roca_01.glb',
  },
  caja_01: {
    etiqueta: 'Caja de suministros',
    categoria: 'prop',
    tamanoCasillas: 0.65,
    rotacion: 0,
    provisional: 'models/provisionales/caja_01.glb',
  },
  barril_01: {
    etiqueta: 'Barril de madera',
    categoria: 'prop',
    tamanoCasillas: 0.55,
    rotacion: 0,
    provisional: 'models/provisionales/barril_01.glb',
  },
  ruina_01: {
    etiqueta: 'Columna / Ruina',
    categoria: 'prop',
    tamanoCasillas: 1.1,
    rotacion: 0,
    provisional: 'models/provisionales/ruina_01.glb',
  },
  antorcha_01: {
    etiqueta: 'Brasero / Antorcha',
    categoria: 'prop',
    tamanoCasillas: 0.6,
    rotacion: 0,
    provisional: 'models/provisionales/antorcha_01.glb',
  },
  ayuntamiento: {
    etiqueta: 'Ayuntamiento',
    categoria: 'edificio',
    tamanoCasillas: 3.5,
    rotacion: 0,
    provisional: 'models/provisionales/ayuntamiento.glb',
  },
  cuartel: {
    etiqueta: 'Cuartel',
    categoria: 'edificio',
    tamanoCasillas: 3.0,
    rotacion: 0,
    provisional: 'models/provisionales/cuartel.glb',
  },
  casa_01: {
    etiqueta: 'Casa / Granja',
    categoria: 'edificio',
    tamanoCasillas: 2.0,
    rotacion: 0,
    provisional: 'models/provisionales/casa_01.glb',
  },
  torre_01: {
    etiqueta: 'Torre de vigilancia',
    categoria: 'edificio',
    tamanoCasillas: 1.5,
    rotacion: 0,
    provisional: 'models/provisionales/torre_01.glb',
  },
  altar_01: {
    etiqueta: 'Altar de héroes',
    categoria: 'edificio',
    tamanoCasillas: 2.5,
    rotacion: 0,
    provisional: 'models/provisionales/altar_01.glb',
  },
  herreria_01: {
    etiqueta: 'Herrería / Forja',
    categoria: 'edificio',
    tamanoCasillas: 2.5,
    rotacion: 0,
    provisional: 'models/provisionales/herreria_01.glb',
  },
  aserradero_01: {
    etiqueta: 'Aserradero / Taller',
    categoria: 'edificio',
    tamanoCasillas: 2.5,
    rotacion: 0,
    provisional: 'models/provisionales/aserradero_01.glb',
  },
  tienda_01: {
    etiqueta: 'Mercado / Tienda',
    categoria: 'edificio',
    tamanoCasillas: 2.5,
    rotacion: 0,
    provisional: 'models/provisionales/tienda_01.glb',
  },
  mina_oro: {
    etiqueta: 'Mina de oro',
    categoria: 'edificio',
    tamanoCasillas: 3.0,
    rotacion: 0,
    provisional: 'models/provisionales/mina_oro.glb',
  },
  fuente_01: {
    etiqueta: 'Fuente mágica',
    categoria: 'edificio',
    tamanoCasillas: 2.2,
    rotacion: 0,
    provisional: 'models/provisionales/fuente_01.glb',
  },
};

export function normalizeCategory(raw: unknown): ModelCategory {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'vegetacion' || s === 'vegetación' || s === 'vegetation' || s === 'tree') {
    return 'vegetacion';
  }
  if (s === 'edificio' || s === 'building' || s === 'structure') {
    return 'edificio';
  }
  return 'prop';
}

export function normalizeTileSize(raw: unknown): [number, number] {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return [raw, raw];
  }
  if (Array.isArray(raw) && raw.length >= 2) {
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    if (Number.isFinite(x) && x > 0 && Number.isFinite(y) && y > 0) {
      return [x, y];
    }
  }
  return [1, 1];
}

export function parseObjectsJson(raw: unknown): ObjectsMappingTable {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('objects.json debe ser un objeto JSON { "CODIGO": "ranura" }.');
  }
  const out: ObjectsMappingTable = {};
  for (const [code, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanCode = code.trim();
    if (!cleanCode) continue;
    if (typeof val === 'string' && val.trim()) {
      out[cleanCode] = val.trim();
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      const slot = (val as Record<string, unknown>).ranura ?? (val as Record<string, unknown>).slot;
      if (typeof slot === 'string' && slot.trim()) {
        out[cleanCode] = slot.trim();
      }
    }
  }
  return out;
}

export function parseSlotsJson(raw: unknown): SlotsTable {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('slots.json debe ser un objeto JSON con definiciones de ranuras.');
  }
  const out: SlotsTable = {};
  for (const [slotName, entry] of Object.entries(raw as Record<string, unknown>)) {
    const cleanName = slotName.trim();
    if (!cleanName || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const rawSize = obj.tamanoCasillas ?? obj.tamano ?? obj.sizeInTiles ?? 1;
    const rawRot = Number(obj.rotacion ?? obj.rotation ?? 0);
    const provisionalRaw = obj.provisional ?? obj.archivoProvisional ?? '';
    const etiquetaRaw = obj.etiqueta ?? obj.label;

    const normalizedSize = normalizeTileSize(rawSize);
    out[cleanName] = {
      categoria: normalizeCategory(obj.categoria ?? obj.category),
      tamanoCasillas:
        normalizedSize[0] === normalizedSize[1] ? normalizedSize[0] : normalizedSize,
      rotacion: Number.isFinite(rawRot) ? rawRot : 0,
      provisional: typeof provisionalRaw === 'string' ? provisionalRaw.trim() : '',
      etiqueta:
        typeof etiquetaRaw === 'string' && etiquetaRaw.trim() ? etiquetaRaw.trim() : cleanName,
    };
  }
  return out;
}

export function resolveProvisionalUrl(provisionalPath: string): string | null {
  const trimmed = provisionalPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (trimmed.startsWith('models/')) {
    return `/${trimmed}`;
  }
  return `/models/provisionales/${trimmed.replace(/^\.\//, '')}`;
}

export function resolvePropioUrl(slotName: string): string {
  return `/models/propios/${encodeURIComponent(slotName)}.glb`;
}

export function buildCodesBySlot(objects: ObjectsMappingTable): Record<string, string[]> {
  const grouped: Record<string, string[]> = {};
  for (const [code, slotName] of Object.entries(objects)) {
    if (!grouped[slotName]) grouped[slotName] = [];
    grouped[slotName].push(code);
  }
  return grouped;
}
