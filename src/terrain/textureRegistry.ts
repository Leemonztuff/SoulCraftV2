/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import rawDefaultMapping from './textureMapping.json';

export type TextureStyle =
  | 'grass'
  | 'dirt'
  | 'rock'
  | 'blight'
  | 'sand'
  | 'snow'
  | 'ice'
  | 'tiles'
  | 'lava';

export interface TexturePaletteSpec {
  base: [number, number, number];
  dark: [number, number, number];
  light: [number, number, number];
  accent: [number, number, number];
}

export interface TextureMappingEntry {
  label: string;
  license: string;
  source: string;
  style: TextureStyle;
  palette: TexturePaletteSpec;
}

export type TextureMappingTable = Record<string, TextureMappingEntry>;

const VALID_STYLES = new Set<TextureStyle>([
  'grass',
  'dirt',
  'rock',
  'blight',
  'sand',
  'snow',
  'ice',
  'tiles',
  'lava',
]);

export const DEFAULT_TEXTURE_MAPPING_TABLE: TextureMappingTable =
  rawDefaultMapping as unknown as TextureMappingTable;

function validateRgbTuple(val: unknown, fieldPath: string): [number, number, number] {
  if (!Array.isArray(val) || val.length !== 3) {
    throw new Error(`${fieldPath}: debe ser un arreglo RGB de 3 números [r, g, b].`);
  }
  return [
    clampChannel(val[0], `${fieldPath}[0]`),
    clampChannel(val[1], `${fieldPath}[1]`),
    clampChannel(val[2], `${fieldPath}[2]`),
  ];
}

function clampChannel(val: unknown, fieldPath: string): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`${fieldPath}: valor numérico inválido.`);
  }
  return Math.max(0, Math.min(255, Math.round(val)));
}

export function parseTextureMappingJson(jsonText: string): TextureMappingTable {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(
      `JSON inválido en la tabla de texturas: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('La tabla JSON debe ser un objeto con claves de código de 4 letras.');
  }

  const out: TextureMappingTable = {};
  for (const [code, rawEntry] of Object.entries(parsed as Record<string, unknown>)) {
    if (!code.trim()) {
      throw new Error('Hay una clave vacía en la tabla JSON.');
    }
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      throw new Error(`Entrada inválida para el código "${code}".`);
    }
    const obj = rawEntry as Record<string, unknown>;
    const style = obj.style as TextureStyle;
    if (!VALID_STYLES.has(style)) {
      throw new Error(
        `Estilo inválido "${String(obj.style)}" en "${code}". Válidos: ${Array.from(VALID_STYLES).join(', ')}.`
      );
    }
    if (!obj.palette || typeof obj.palette !== 'object' || Array.isArray(obj.palette)) {
      throw new Error(`Falta "palette" en "${code}".`);
    }
    const pal = obj.palette as Record<string, unknown>;
    out[code] = {
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label : code,
      license: typeof obj.license === 'string' && obj.license.trim() ? obj.license : 'CC0-1.0',
      source: typeof obj.source === 'string' && obj.source.trim() ? obj.source : `cc0:${code}`,
      style,
      palette: {
        base: validateRgbTuple(pal.base, `${code}.palette.base`),
        dark: validateRgbTuple(pal.dark, `${code}.palette.dark`),
        light: validateRgbTuple(pal.light, `${code}.palette.light`),
        accent: validateRgbTuple(pal.accent, `${code}.palette.accent`),
      },
    };
  }

  return out;
}

export function stringifyTextureMappingTable(table: TextureMappingTable): string {
  return JSON.stringify(table, null, 2);
}

export function resolveTextureEntry(
  code: string,
  table: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): { entry: TextureMappingEntry | null; isKnown: boolean } {
  const exact = table[code];
  if (exact) {
    return { entry: exact, isKnown: true };
  }
  return { entry: null, isKnown: false };
}

export function findUnknownTextureCodes(
  codes: string[],
  table: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): string[] {
  const unknown: string[] = [];
  const seen = new Set<string>();
  for (const code of codes) {
    if (seen.has(code)) continue;
    seen.add(code);
    if (!table[code]) {
      unknown.push(code);
    }
  }
  return unknown;
}
