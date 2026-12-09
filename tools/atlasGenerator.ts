/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface AtlasGeneratorOptions {
  /** Pixel size of each sub-tile in the atlas (default: 128). */
  tileSize?: number;
  /** When true, generates an 8x4 extended atlas with 16 additional full-tile variations. */
  extended8x4?: boolean;
  /** Deterministic seed for organic border noise. */
  seed?: number;
  /** Edge transition softness (0.1 to 0.45, default 0.22). */
  softness?: number;
}

function hash1D(n: number, seed: number): number {
  const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function hash2D(ix: number, iy: number, seed: number): number {
  const x = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return x - Math.floor(x);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function valueNoise1D(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1D(i, seed), hash1D(i + 1, seed), u);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

/**
 * 1D organic edge displacement that vanishes smoothly at t = 0 and t = 1.
 * Because both neighboring tiles evaluate this same function along their
 * shared edge coordinate (u for horizontal edges, v for vertical edges),
 * their boundary alpha profile matches identically with zero seams.
 */
function edgeWarp1D(t: number, seed: number): number {
  const envelope = Math.sin(Math.PI * t);
  const f1 = valueNoise1D(t * 6.0, seed) - 0.5;
  const f2 = (valueNoise1D(t * 14.0, seed + 17) - 0.5) * 0.5;
  return envelope * (f1 + f2) * 0.18;
}

/**
 * Computes the organic blend mask [0..1] for a sub-tile variant (0..15).
 * Coordinates u (left->right) and v (bottom->top) are in [0, 1].
 * Note: Variant 0 represents a full opaque base tile (1.0 everywhere).
 * Variants 1..15 use bitmask: BR*1 + BL*2 + TR*4 + TL*8.
 */
export function evaluateBlendMaskAt(
  variant: number,
  u: number,
  v: number,
  seed = 42,
  softness = 0.22
): number {
  if (variant <= 0 || variant === 15) {
    return 1.0;
  }

  const br = (variant & 1) !== 0 ? 1 : 0;
  const bl = (variant & 2) !== 0 ? 1 : 0;
  const tr = (variant & 4) !== 0 ? 1 : 0;
  const tl = (variant & 8) !== 0 ? 1 : 0;

  // Warped coordinates vanish at boundaries 0 and 1 so edge transitions depend
  // strictly on the two shared edge vertices and the shared edge coordinate.
  const uWarped = Math.max(0, Math.min(1, u + edgeWarp1D(u, seed)));
  const vWarped = Math.max(0, Math.min(1, v + edgeWarp1D(v, seed + 101)));

  // Bilinear corner interpolation
  const bottom = lerp(bl, br, uWarped);
  const top = lerp(tl, tr, uWarped);
  const bilinear = lerp(bottom, top, vWarped);

  // Interior organic perturbation fades to 0 on all 4 tile edges
  const interiorEnvelope = 16.0 * u * (1.0 - u) * v * (1.0 - v);
  const n2d =
    (valueNoise2D(u * 8.0, v * 8.0, seed + 211) - 0.5) * 0.7 +
    (valueNoise2D(u * 16.0, v * 16.0, seed + 307) - 0.5) * 0.3;

  // Also add edge-symmetric contrast modulation when adjacent vertices differ
  const field = bilinear + interiorEnvelope * n2d * 0.32;

  return smoothstep(0.5 - softness, 0.5 + softness, field);
}

/**
 * Generates an alpha mask grid (row 0 = top of image, row tileSize-1 = bottom of image)
 * where v = 1 at top (row 0) and v = 0 at bottom (row tileSize-1).
 */
export function generateBlendMask(
  variant: number,
  tileSize: number,
  seed = 42,
  softness = 0.22
): Float32Array {
  const mask = new Float32Array(tileSize * tileSize);
  const denom = Math.max(1, tileSize - 1);

  for (let py = 0; py < tileSize; py++) {
    // Top pixel row corresponds to v = 1 (TL/TR), bottom pixel row to v = 0 (BL/BR)
    const v = 1.0 - py / denom;
    for (let px = 0; px < tileSize; px++) {
      const u = px / denom;
      mask[py * tileSize + px] = evaluateBlendMaskAt(variant, u, v, seed, softness);
    }
  }
  return mask;
}

function sampleTileableBilinear(
  source: RgbaImage,
  u: number,
  v: number,
  variationIndex = 0
): [number, number, number, number] {
  // Apply discrete 90-degree rotation / offset per variationIndex for extended 8x4 tiles
  let su = u;
  let sv = v;
  const rot = variationIndex % 4;
  if (rot === 1) {
    su = 1.0 - v;
    sv = u;
  } else if (rot === 2) {
    su = 1.0 - u;
    sv = 1.0 - v;
  } else if (rot === 3) {
    su = v;
    sv = 1.0 - u;
  }

  // Deterministic quarter-tile shift for higher variations
  const shift = Math.floor(variationIndex / 4) * 0.25;
  su = (su + shift) % 1.0;
  sv = (sv + shift * 0.5) % 1.0;
  if (su < 0) su += 1.0;
  if (sv < 0) sv += 1.0;

  const fx = su * source.width;
  const fy = sv * source.height;
  const x0 = Math.floor(fx) % source.width;
  const y0 = Math.floor(fy) % source.height;
  const x1 = (x0 + 1) % source.width;
  const y1 = (y0 + 1) % source.height;
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);

  const i00 = (y0 * source.width + x0) * 4;
  const i10 = (y0 * source.width + x1) * 4;
  const i01 = (y1 * source.width + x0) * 4;
  const i11 = (y1 * source.width + x1) * 4;

  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const top = lerp(source.data[i00 + c], source.data[i10 + c], tx);
    const bot = lerp(source.data[i01 + c], source.data[i11 + c], tx);
    out[c] = Math.round(lerp(top, bot, ty));
  }
  return out;
}

/**
 * Generates a 4x4 (or 8x4 extended) transition atlas from a seamless tileable RGBA texture.
 * Layout:
 * - Slot i (0..15) is placed at column (i % 4), row floor(i / 4) from top-left.
 * - Slot 0 is full opaque base tile; slots 1..15 are transition masks BR*1 + BL*2 + TR*4 + TL*8.
 * - If extended8x4 is true, columns 4..7 hold 16 full-tile variations (indices 16..31).
 */
export function generateAtlasFromTile(
  source: RgbaImage,
  options: AtlasGeneratorOptions = {}
): RgbaImage {
  const tileSize = options.tileSize ?? 128;
  const extended8x4 = options.extended8x4 ?? false;
  const seed = options.seed ?? 42;
  const softness = options.softness ?? 0.22;

  const cols = extended8x4 ? 8 : 4;
  const rows = 4;
  const atlasWidth = cols * tileSize;
  const atlasHeight = rows * tileSize;
  const data = new Uint8Array(atlasWidth * atlasHeight * 4);

  const denom = Math.max(1, tileSize - 1);

  // Precompute transition masks 0..15
  const masks: Float32Array[] = new Array(16);
  for (let v = 0; v < 16; v++) {
    masks[v] = generateBlendMask(v, tileSize, seed, softness);
  }

  // Fill left 4x4 block (base + 15 transition masks)
  for (let variant = 0; variant < 16; variant++) {
    const col = variant % 4;
    const row = Math.floor(variant / 4);
    const originX = col * tileSize;
    const originY = row * tileSize;
    const mask = masks[variant];

    for (let py = 0; py < tileSize; py++) {
      const vCoord = py / denom;
      for (let px = 0; px < tileSize; px++) {
        const uCoord = px / denom;
        const [r, g, b] = sampleTileableBilinear(source, uCoord, vCoord, 0);
        const alpha = Math.round(mask[py * tileSize + px] * 255);
        const dstIdx = ((originY + py) * atlasWidth + (originX + px)) * 4;
        data[dstIdx] = r;
        data[dstIdx + 1] = g;
        data[dstIdx + 2] = b;
        data[dstIdx + 3] = alpha;
      }
    }
  }

  // Fill right 4x4 block if extended8x4 is enabled (full-tile variations 16..31)
  if (extended8x4) {
    for (let ext = 0; ext < 16; ext++) {
      const col = 4 + (ext % 4);
      const row = Math.floor(ext / 4);
      const originX = col * tileSize;
      const originY = row * tileSize;

      for (let py = 0; py < tileSize; py++) {
        const vCoord = py / denom;
        for (let px = 0; px < tileSize; px++) {
          const uCoord = px / denom;
          const [r, g, b] = sampleTileableBilinear(source, uCoord, vCoord, ext);
          const dstIdx = ((originY + py) * atlasWidth + (originX + px)) * 4;
          data[dstIdx] = r;
          data[dstIdx + 1] = g;
          data[dstIdx + 2] = b;
          data[dstIdx + 3] = 255;
        }
      }
    }
  }

  return {
    width: atlasWidth,
    height: atlasHeight,
    data,
  };
}
