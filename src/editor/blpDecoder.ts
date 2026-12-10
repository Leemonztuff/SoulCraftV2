/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure TypeScript decoder for Warcraft III .blp (BLP1 JPEG / Paletted, BLP2 BGRA / DXT1/3/5)
 * and .tga textures for Hive Workshop resource packs.
 */

import * as THREE from 'three';

export interface DecodedTextureResult {
  width: number;
  height: number;
  rgba: Uint8Array;
  dataUrl?: string;
}

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && offset + i < bytes.byteLength; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function rgb565ToRgb(c: number): [number, number, number] {
  const r = ((c >> 11) & 0x1f) * 255 / 31;
  const g = ((c >> 5) & 0x3f) * 255 / 63;
  const b = (c & 0x1f) * 255 / 31;
  return [Math.round(r), Math.round(g), Math.round(b)];
}

function decodeDxtBlockColor(
  src: Uint8Array,
  srcOffset: number,
  outRgba: Uint8Array,
  bx: number,
  by: number,
  width: number,
  height: number,
  isDxt1: boolean
): void {
  const c0 = src[srcOffset] | (src[srcOffset + 1] << 8);
  const c1 = src[srcOffset + 2] | (src[srcOffset + 3] << 8);
  const [r0, g0, b0] = rgb565ToRgb(c0);
  const [r1, g1, b1] = rgb565ToRgb(c1);

  const colors: Array<[number, number, number, number]> = [
    [r0, g0, b0, 255],
    [r1, g1, b1, 255],
    [0, 0, 0, 255],
    [0, 0, 0, 255],
  ];

  if (c0 > c1 || !isDxt1) {
    colors[2] = [Math.round((2 * r0 + r1) / 3), Math.round((2 * g0 + g1) / 3), Math.round((2 * b0 + b1) / 3), 255];
    colors[3] = [Math.round((r0 + 2 * r1) / 3), Math.round((g0 + 2 * g1) / 3), Math.round((b0 + 2 * b1) / 3), 255];
  } else {
    colors[2] = [Math.round((r0 + r1) / 2), Math.round((g0 + g1) / 2), Math.round((b0 + b1) / 2), 255];
    colors[3] = [0, 0, 0, 0];
  }

  const bits =
    src[srcOffset + 4] |
    (src[srcOffset + 5] << 8) |
    (src[srcOffset + 6] << 16) |
    (src[srcOffset + 7] << 24);

  for (let py = 0; py < 4; py++) {
    const y = by * 4 + py;
    if (y >= height) continue;
    for (let px = 0; px < 4; px++) {
      const x = bx * 4 + px;
      if (x >= width) continue;
      const code = (bits >>> ((py * 4 + px) * 2)) & 0x3;
      const dst = (y * width + x) * 4;
      outRgba[dst] = colors[code][0];
      outRgba[dst + 1] = colors[code][1];
      outRgba[dst + 2] = colors[code][2];
      if (isDxt1) {
        outRgba[dst + 3] = colors[code][3];
      }
    }
  }
}

function decodeDxt5Alpha(
  src: Uint8Array,
  srcOffset: number,
  outRgba: Uint8Array,
  bx: number,
  by: number,
  width: number,
  height: number
): void {
  const a0 = src[srcOffset];
  const a1 = src[srcOffset + 1];
  const alphas = [a0, a1, 0, 0, 0, 0, 0, 0];
  if (a0 > a1) {
    for (let i = 1; i <= 6; i++) {
      alphas[i + 1] = Math.round(((7 - i) * a0 + i * a1) / 7);
    }
  } else {
    for (let i = 1; i <= 4; i++) {
      alphas[i + 1] = Math.round(((5 - i) * a0 + i * a1) / 5);
    }
    alphas[6] = 0;
    alphas[7] = 255;
  }

  let lo = src[srcOffset + 2] | (src[srcOffset + 3] << 8) | (src[srcOffset + 4] << 16);
  let hi = src[srcOffset + 5] | (src[srcOffset + 6] << 8) | (src[srcOffset + 7] << 16);

  for (let py = 0; py < 4; py++) {
    const y = by * 4 + py;
    for (let px = 0; px < 4; px++) {
      const idx = py * 4 + px;
      const bitPos = idx * 3;
      let code: number;
      if (bitPos < 24) {
        code = (lo >>> bitPos) & 0x7;
        if (bitPos > 21) {
          code |= (hi << (24 - bitPos)) & 0x7;
        }
      } else {
        code = (hi >>> (bitPos - 24)) & 0x7;
      }
      const x = bx * 4 + px;
      if (x < width && y < height) {
        outRgba[(y * width + x) * 4 + 3] = alphas[code];
      }
    }
  }
}

function rgbaToDataUrl(rgba: Uint8Array, width: number, height: number): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(rgba);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

async function decodeJpegBytesToRgba(
  jpegBytes: Uint8Array,
  width: number,
  height: number,
  swapRbForWc3 = true
): Promise<Uint8Array> {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('La decodificación JPEG de BLP1 requiere un entorno de navegador.');
  }
  const copy = new Uint8Array(jpegBytes.byteLength);
  copy.set(jpegBytes);
  const blob = new Blob([copy.buffer], { type: 'image/jpeg' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar el stream JPEG interno del .blp'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Sin contexto 2D para BLP.');
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const rgba = new Uint8Array(data.length);
    if (swapRbForWc3) {
      for (let i = 0; i < data.length; i += 4) {
        rgba[i] = data[i + 2];
        rgba[i + 1] = data[i + 1];
        rgba[i + 2] = data[i];
        rgba[i + 3] = data[i + 3];
      }
    } else {
      rgba.set(data);
    }
    return rgba;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function decodeBlpBytes(bytes: Uint8Array): Promise<DecodedTextureResult> {
  if (bytes.byteLength < 156) {
    throw new Error('Archivo .blp demasiado corto o corrupto.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = readAscii(bytes, 0, 4);

  if (magic === 'BLP1') {
    const compression = view.getUint32(4, true); // 0 = JPEG, 1 = Paletted
    const alphaBits = view.getUint32(8, true);
    const width = view.getUint32(12, true);
    const height = view.getUint32(16, true);
    const mip0Offset = view.getUint32(28, true);
    const mip0Size = view.getUint32(92, true);

    if (width === 0 || height === 0 || width > 4096 || height > 4096) {
      throw new Error(`Dimensiones BLP1 inválidas: ${width}x${height}`);
    }

    if (compression === 0) {
      const jpegHeaderSize = view.getUint32(156, true);
      const headerStart = 160;
      const headerSlice = bytes.subarray(headerStart, Math.min(bytes.byteLength, headerStart + jpegHeaderSize));
      const mipSlice = bytes.subarray(mip0Offset, Math.min(bytes.byteLength, mip0Offset + mip0Size));
      const fullJpeg = new Uint8Array(headerSlice.byteLength + mipSlice.byteLength);
      fullJpeg.set(headerSlice, 0);
      fullJpeg.set(mipSlice, headerSlice.byteLength);

      const rgba = await decodeJpegBytesToRgba(fullJpeg, width, height, true);
      return {
        width,
        height,
        rgba,
        dataUrl: rgbaToDataUrl(rgba, width, height),
      };
    }

    // Compression 1: 256-entry BGRA palette at offset 156 (1024 bytes)
    const paletteOffset = 156;
    const pixelCount = width * height;
    const rgba = new Uint8Array(pixelCount * 4);
    const indexBase = mip0Offset;
    const alphaBase = indexBase + pixelCount;

    for (let i = 0; i < pixelCount; i++) {
      const idx = bytes[indexBase + i] ?? 0;
      const pOff = paletteOffset + idx * 4;
      rgba[i * 4] = bytes[pOff + 2] ?? 0;     // R
      rgba[i * 4 + 1] = bytes[pOff + 1] ?? 0; // G
      rgba[i * 4 + 2] = bytes[pOff] ?? 0;     // B

      let alpha = 255;
      if (alphaBits === 8) {
        alpha = bytes[alphaBase + i] ?? 255;
      } else if (alphaBits === 4) {
        const b = bytes[alphaBase + (i >> 1)] ?? 0xff;
        alpha = ((i & 1) === 0 ? b & 0x0f : (b >> 4) & 0x0f) * 17;
      } else if (alphaBits === 1) {
        const b = bytes[alphaBase + (i >> 3)] ?? 0xff;
        alpha = ((b >> (i & 7)) & 1) ? 255 : 0;
      }
      rgba[i * 4 + 3] = alpha;
    }

    return {
      width,
      height,
      rgba,
      dataUrl: rgbaToDataUrl(rgba, width, height),
    };
  }

  if (magic === 'BLP2') {
    const type = bytes[8]; // 1 = JPEG/Raw/Paletted, 2 = DXTC
    const encoding = bytes[9]; // 1 = uncompressed, 2 = DXT, 3 = BGRA
    const alphaDepth = bytes[10];
    const alphaEncoding = bytes[11];
    const width = view.getUint32(12, true);
    const height = view.getUint32(16, true);
    const mip0Offset = view.getUint32(20, true);
    const pixelCount = width * height;
    const rgba = new Uint8Array(pixelCount * 4);

    if (encoding === 3 || (type === 1 && encoding === 1 && alphaDepth === 0)) {
      for (let i = 0; i < pixelCount; i++) {
        const s = mip0Offset + i * 4;
        rgba[i * 4] = bytes[s + 2] ?? 0;
        rgba[i * 4 + 1] = bytes[s + 1] ?? 0;
        rgba[i * 4 + 2] = bytes[s] ?? 0;
        rgba[i * 4 + 3] = bytes[s + 3] ?? 255;
      }
    } else if (encoding === 2) {
      const blocksX = Math.max(1, Math.ceil(width / 4));
      const blocksY = Math.max(1, Math.ceil(height / 4));
      const isDxt1 = alphaEncoding === 0 || alphaDepth <= 1;
      const blockSize = isDxt1 ? 8 : 16;
      let ptr = mip0Offset;
      for (let by = 0; by < blocksY; by++) {
        for (let bx = 0; bx < blocksX; bx++) {
          if (isDxt1) {
            decodeDxtBlockColor(bytes, ptr, rgba, bx, by, width, height, true);
          } else {
            decodeDxt5Alpha(bytes, ptr, rgba, bx, by, width, height);
            decodeDxtBlockColor(bytes, ptr + 8, rgba, bx, by, width, height, false);
          }
          ptr += blockSize;
        }
      }
    }

    return {
      width,
      height,
      rgba,
      dataUrl: rgbaToDataUrl(rgba, width, height),
    };
  }

  throw new Error(`Formato BLP no reconocido ("${magic}").`);
}

export function decodeTgaBytes(bytes: Uint8Array): DecodedTextureResult {
  if (bytes.byteLength < 18) throw new Error('Archivo TGA inválido.');
  const idLen = bytes[0];
  const imageType = bytes[2];
  const width = bytes[12] | (bytes[13] << 8);
  const height = bytes[14] | (bytes[15] << 8);
  const bpp = bytes[16];
  const descriptor = bytes[17];
  const topOrigin = (descriptor & 0x20) !== 0;

  if ((imageType !== 2 && imageType !== 10) || (bpp !== 24 && bpp !== 32)) {
    throw new Error(`TGA tipo ${imageType} (${bpp} bpp) no soportado; usa TGA RGB/RGBA 24/32 bits.`);
  }

  const bytesPerPixel = bpp / 8;
  const pixelCount = width * height;
  const rgba = new Uint8Array(pixelCount * 4);
  let src = 18 + idLen;

  const writePixel = (idx: number, b: number, g: number, r: number, a: number) => {
    const px = idx % width;
    const rawPy = Math.floor(idx / width);
    const py = topOrigin ? rawPy : height - 1 - rawPy;
    const dst = (py * width + px) * 4;
    rgba[dst] = r;
    rgba[dst + 1] = g;
    rgba[dst + 2] = b;
    rgba[dst + 3] = a;
  };

  if (imageType === 2) {
    for (let i = 0; i < pixelCount && src + bytesPerPixel <= bytes.byteLength; i++) {
      writePixel(
        i,
        bytes[src],
        bytes[src + 1],
        bytes[src + 2],
        bytesPerPixel === 4 ? bytes[src + 3] : 255
      );
      src += bytesPerPixel;
    }
  } else {
    let i = 0;
    while (i < pixelCount && src < bytes.byteLength) {
      const header = bytes[src++];
      const count = (header & 0x7f) + 1;
      if (header & 0x80) {
        const b = bytes[src] ?? 0;
        const g = bytes[src + 1] ?? 0;
        const r = bytes[src + 2] ?? 0;
        const a = bytesPerPixel === 4 ? (bytes[src + 3] ?? 255) : 255;
        src += bytesPerPixel;
        for (let k = 0; k < count && i < pixelCount; k++) {
          writePixel(i++, b, g, r, a);
        }
      } else {
        for (let k = 0; k < count && i < pixelCount && src + bytesPerPixel <= bytes.byteLength; k++) {
          writePixel(
            i++,
            bytes[src],
            bytes[src + 1],
            bytes[src + 2],
            bytesPerPixel === 4 ? bytes[src + 3] : 255
          );
          src += bytesPerPixel;
        }
      }
    }
  }

  return {
    width,
    height,
    rgba,
    dataUrl: rgbaToDataUrl(rgba, width, height),
  };
}

export function decodedResultToThreeTexture(res: DecodedTextureResult): THREE.DataTexture {
  const tex = new THREE.DataTexture(res.rgba, res.width, res.height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
