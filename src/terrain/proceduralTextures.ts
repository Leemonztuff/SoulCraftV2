/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { generateAtlasFromTile, RgbaImage } from '../../tools/atlasGenerator';
import {
  DEFAULT_TEXTURE_MAPPING_TABLE,
  TextureMappingTable,
  TexturePaletteSpec,
  TextureStyle,
  resolveTextureEntry,
} from './textureRegistry';
import {
  generateCacheKey,
  getCachedAtlases,
  setCachedAtlases,
} from './textureCache';

function hashTile(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  const v = Math.sin(px * 127.1 + py * 311.7 + seed * 53.3) * 43758.5453;
  return v - Math.floor(v);
}

function tileableNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hashTile(ix, iy, freq, seed);
  const b = hashTile(ix + 1, iy, freq, seed);
  const c = hashTile(ix, iy + 1, freq, seed);
  const d = hashTile(ix + 1, iy + 1, freq, seed);

  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}

function mixRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    c1[0] + (c2[0] - c1[0]) * clamped,
    c1[1] + (c2[1] - c1[1]) * clamped,
    c1[2] + (c2[2] - c1[2]) * clamped,
  ];
}

function generateUnknownWarningTile(textureId: string, size: number, seed: number): RgbaImage {
  const data = new Uint8Array(size * size * 4);
  const hueShift =
    (seed + textureId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)) % 36;
  const magenta: [number, number, number] = [255, 20 + hueShift, 210];
  const yellow: [number, number, number] = [255, 224, 24];
  const darkTrim: [number, number, number] = [110, 14, 88];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stripe = ((u * 4 + v * 4) % 1 + 1) % 1;
      let rgb: [number, number, number] = stripe < 0.5 ? magenta : yellow;
      const edge = Math.min(u, 1 - u, v, 1 - v);
      if (edge < 0.04) {
        rgb = darkTrim;
      }
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(rgb[0]);
      data[idx + 1] = Math.round(rgb[1]);
      data[idx + 2] = Math.round(rgb[2]);
      data[idx + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

function renderStyledTile(
  textureId: string,
  size: number,
  seed: number,
  style: TextureStyle,
  palette: TexturePaletteSpec
): RgbaImage {
  const data = new Uint8Array(size * size * 4);
  const idSeed =
    seed +
    textureId.split('').reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 1) * 13, 0);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      const low = tileableNoise(u, v, 4, idSeed);
      const mid = tileableNoise(u, v, 8, idSeed + 7);
      const fine = tileableNoise(u, v, 16, idSeed + 23);

      let rgb = mixRgb(palette.dark, palette.base, low * 0.65 + mid * 0.35);

      if (style === 'grass') {
        const blade = tileableNoise((u * 2 + v * 0.4) % 1, v, 16, idSeed + 41);
        rgb = mixRgb(rgb, palette.light, Math.max(0, blade - 0.45) * 1.4);
        rgb = mixRgb(rgb, palette.accent, Math.max(0, fine - 0.55) * 0.8);
      } else if (style === 'rock') {
        const warp = (low - 0.5) * 0.42 + (mid - 0.5) * 0.18;
        const strataWave = Math.sin((v * 5.0 + warp) * Math.PI * 2.0);
        const strataBand = Math.pow(Math.max(0, strataWave), 1.6);
        const seam = Math.max(0, 1.0 - Math.abs(strataWave + 0.35) / 0.28);
        const facet = Math.max(0, mid - 0.45) * 1.15;
        const grain = (fine - 0.5) * 0.35;

        rgb = mixRgb(rgb, palette.light, strataBand * 0.42 + facet * 0.45 + Math.max(0, grain));
        rgb = mixRgb(rgb, palette.dark, seam * 0.52 + Math.max(0, -grain) * 0.65);
        rgb = mixRgb(rgb, palette.accent, Math.max(0, low - 0.55) * 0.45);
      } else if (style === 'blight') {
        const vein = Math.abs(tileableNoise(u, v, 6, idSeed + 59) - 0.5) * 2.0;
        const glow = vein < 0.12 ? 1.0 - vein / 0.12 : 0.0;
        rgb = mixRgb(rgb, palette.light, glow * 0.8);
        rgb = mixRgb(rgb, palette.accent, Math.max(0, fine - 0.6) * 0.9);
      } else if (style === 'sand') {
        const diagU = (u + v) % 1;
        const diagV = (u - v + 2) % 1;
        const drift = tileableNoise(diagU, diagV, 5, idSeed + 31);
        const silt = tileableNoise(u, v, 10, idSeed + 47);
        const grain = tileableNoise(diagU, diagV, 20, idSeed + 67);
        rgb = mixRgb(palette.dark, palette.base, 0.3 + low * 0.4 + drift * 0.3);
        rgb = mixRgb(
          rgb,
          palette.light,
          Math.max(0, silt - 0.46) * 0.65 + Math.max(0, grain - 0.58) * 0.45
        );
        rgb = mixRgb(rgb, palette.accent, Math.max(0, 0.44 - drift) * 0.45);
      } else if (style === 'snow') {
        const drift = tileableNoise((u * 1.5 + v * 0.5) % 1, v, 4, idSeed + 37);
        const sparkle = fine > 0.76 ? (fine - 0.76) * 2.8 : 0;
        rgb = mixRgb(palette.dark, palette.base, 0.45 + drift * 0.55);
        rgb = mixRgb(rgb, palette.light, Math.max(0, mid - 0.42) * 0.75 + sparkle * 0.6);
        rgb = mixRgb(rgb, palette.accent, Math.max(0, 0.38 - low) * 0.35);
      } else if (style === 'ice') {
        const crystalA = Math.abs(tileableNoise(u, v, 5, idSeed + 43) - 0.5) * 2.0;
        const crystalB = Math.abs(tileableNoise((u + v) % 1, v, 7, idSeed + 71) - 0.5) * 2.0;
        const crack = Math.min(crystalA, crystalB) < 0.09 ? 1.0 - Math.min(crystalA, crystalB) / 0.09 : 0;
        rgb = mixRgb(palette.dark, palette.base, 0.35 + low * 0.45 + mid * 0.2);
        rgb = mixRgb(rgb, palette.light, crack * 0.85 + Math.max(0, fine - 0.65) * 0.5);
        rgb = mixRgb(rgb, palette.accent, Math.max(0, mid - 0.5) * 0.4);
      } else if (style === 'tiles') {
        const gx = (u * 4) % 1;
        const gy = (v * 4) % 1;
        const edgeDist = Math.min(gx, 1 - gx, gy, 1 - gy);
        const mortar = edgeDist < 0.06 ? 1.0 - edgeDist / 0.06 : 0.0;
        const stoneIdx = hashTile(Math.floor(u * 4), Math.floor(v * 4), 4, idSeed + 19);
        rgb = mixRgb(palette.base, palette.accent, stoneIdx * 0.45);
        rgb = mixRgb(rgb, palette.light, Math.max(0, mid - 0.5) * 0.45);
        rgb = mixRgb(rgb, palette.dark, mortar * 0.78 + Math.max(0, 0.38 - fine) * 0.35);
      } else if (style === 'lava') {
        const crack = Math.abs(tileableNoise(u, v, 5, idSeed + 61) - 0.5) * 2.0;
        const magma = crack < 0.24 ? 1.0 - crack / 0.24 : 0.0;
        rgb = mixRgb(palette.dark, palette.base, low * 0.55 + mid * 0.45);
        rgb = mixRgb(rgb, palette.accent, Math.pow(magma, 1.3) * 0.85);
        rgb = mixRgb(rgb, palette.light, Math.pow(magma, 2.2));
      } else {
        // dirt
        const diagU = (u + v) % 1;
        const diagV = (u - v + 2) % 1;
        const diagMid = tileableNoise(diagU, diagV, 8, idSeed + 17);
        const organic = mid * 0.5 + diagMid * 0.5;
        const pebble = fine > 0.78 ? (fine - 0.78) * 3.2 : 0;
        rgb = mixRgb(rgb, palette.light, Math.max(0, organic - 0.48) * 0.85);
        rgb = mixRgb(rgb, palette.dark, pebble * 0.55);
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(rgb[0])));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(rgb[1])));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(rgb[2])));
      data[idx + 3] = 255;
    }
  }

  return { width: size, height: size, data };
}

/**
 * Generates a tileable CC0-style RGBA square texture for a given 4-letter terrain/cliff ID.
 * Unknown codes produce a vivid magenta/yellow warning texture.
 */
export function generateProceduralTile(
  textureId: string,
  size = 128,
  seed = 101,
  textureTable: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): RgbaImage {
  const { entry, isKnown } = resolveTextureEntry(textureId, textureTable);
  if (!isKnown || !entry) {
    return generateUnknownWarningTile(textureId, size, seed);
  }
  return renderStyledTile(textureId, size, seed, entry.style, entry.palette);
}

/**
 * Generates a full 4x4 (or 8x4 extended) terrain atlas for each tileset ID plus Blight.
 */
export function generateTilesetAtlases(
  groundTextureIds: string[],
  options: {
    tileSize?: number;
    extended8x4?: boolean;
    textureTable?: TextureMappingTable;
  } = {}
): {
  ids: string[];
  atlases: RgbaImage[];
  atlasWidth: number;
  atlasHeight: number;
  unknownCodes: string[];
} {
  const tileSize = options.tileSize ?? 128;
  const extended8x4 = options.extended8x4 ?? false;
  const textureTable = options.textureTable ?? DEFAULT_TEXTURE_MAPPING_TABLE;
  const allIds = [...groundTextureIds, 'Blight'];
  const unknownCodes: string[] = [];

  const atlases = allIds.map((id, idx) => {
    const resolved = resolveTextureEntry(id, textureTable);
    if (!resolved.isKnown && !unknownCodes.includes(id)) {
      unknownCodes.push(id);
    }
    const baseTile = generateProceduralTile(id, tileSize, 100 + idx * 37, textureTable);
    return generateAtlasFromTile(baseTile, {
      tileSize,
      extended8x4,
      seed: 42 + idx * 19,
    });
  });

  const atlasWidth = atlases[0]?.width ?? tileSize * (extended8x4 ? 8 : 4);
  const atlasHeight = atlases[0]?.height ?? tileSize * 4;

  return {
    ids: allIds,
    atlases,
    atlasWidth,
    atlasHeight,
    unknownCodes,
  };
}

/**
 * Generates tileable rock RGBA textures for cliff tilesets (used with triplanar projection).
 */
export function generateCliffRockTextures(
  cliffTextureIds: string[],
  size = 128,
  textureTable: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): { ids: string[]; textures: RgbaImage[]; size: number; unknownCodes: string[] } {
  const ids = cliffTextureIds.length > 0 ? cliffTextureIds : ['CLdi', 'CLgr'];
  const unknownCodes: string[] = [];
  const textures = ids.map((id, idx) => {
    const resolved = resolveTextureEntry(id, textureTable);
    if (!resolved.isKnown && !unknownCodes.includes(id)) {
      unknownCodes.push(id);
    }
    return generateProceduralTile(id, size, 300 + idx * 51, textureTable);
  });
  return { ids, textures, size, unknownCodes };
}

/**
 * Versión con caché IndexedDB de {@link generateTilesetAtlases}.
 * Si existe una entrada en caché para los parámetros dados, la reutiliza
 * evitando la costosa regeneración píxel a píxel en CPU.
 * En caso contrario, genera los atlases y los guarda en caché para futuras recargas.
 */
export async function generateTilesetAtlasesCached(
  groundTextureIds: string[],
  options: {
    tileSize?: number;
    extended8x4?: boolean;
    textureTable?: TextureMappingTable;
  } = {}
): Promise<{
  ids: string[];
  atlases: RgbaImage[];
  atlasWidth: number;
  atlasHeight: number;
  unknownCodes: string[];
}> {
  const tileSize = options.tileSize ?? 128;
  const extended8x4 = options.extended8x4 ?? false;
  const textureTable = options.textureTable ?? DEFAULT_TEXTURE_MAPPING_TABLE;
  const allIds = [...groundTextureIds, 'Blight'];
  const key = generateCacheKey(allIds, tileSize, extended8x4);

  const cached = await getCachedAtlases(key);
  if (cached) {
    return {
      ids: cached.ids,
      atlases: cached.atlases.map((data) => ({
        width: cached.atlasWidth,
        height: cached.atlasHeight,
        data,
      })),
      atlasWidth: cached.atlasWidth,
      atlasHeight: cached.atlasHeight,
      unknownCodes: cached.unknownCodes,
    };
  }

  // No hay caché: generar y guardar
  const generated = generateTilesetAtlases(groundTextureIds, {
    tileSize,
    extended8x4,
    textureTable,
  });

  void setCachedAtlases(key, {
    atlases: generated.atlases.map((a) => new Uint8Array(a.data)),
    atlasWidth: generated.atlasWidth,
    atlasHeight: generated.atlasHeight,
    ids: generated.ids,
    unknownCodes: generated.unknownCodes,
  }).catch(() => {
    // Fallo silencioso: el caché es opcional
  });

  return generated;
}

/**
 * Versión con caché IndexedDB de {@link generateCliffRockTextures}.
 */
export async function generateCliffRockTexturesCached(
  cliffTextureIds: string[],
  size = 128,
  textureTable: TextureMappingTable = DEFAULT_TEXTURE_MAPPING_TABLE
): Promise<{ ids: string[]; textures: RgbaImage[]; size: number; unknownCodes: string[] }> {
  const ids = cliffTextureIds.length > 0 ? cliffTextureIds : ['CLdi', 'CLgr'];
  const key = generateCacheKey(ids, size, false);

  const cached = await getCachedAtlases(key);
  if (cached) {
    return {
      ids: cached.ids,
      textures: cached.atlases.map((data) => ({
        width: cached.atlasWidth,
        height: cached.atlasHeight,
        data,
      })),
      size: cached.atlasWidth,
      unknownCodes: cached.unknownCodes,
    };
  }

  const generated = generateCliffRockTextures(ids, size, textureTable);

  void setCachedAtlases(key, {
    atlases: generated.textures.map((t) => new Uint8Array(t.data)),
    atlasWidth: generated.size,
    atlasHeight: generated.size,
    ids: generated.ids,
    unknownCodes: generated.unknownCodes,
  }).catch(() => {
    // Fallo silencioso
  });

  return generated;
}
