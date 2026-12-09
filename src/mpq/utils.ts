/**
 * @license
 * MIT License — Copyright (c) 2013-2021 Chananya Freiman (mdx-m3-viewer)
 * Adapted to strict TypeScript for browser-side MPQ reading.
 */

const decoder = new TextDecoder();
const encoder = new TextEncoder();

export function decodeUtf8(buffer: ArrayBuffer | Uint8Array): string {
  return decoder.decode(buffer);
}

export function encodeUtf8(utf8: string): Uint8Array {
  return encoder.encode(utf8);
}

export function bytesOf(buffer: ArrayBuffer | Uint8Array | string): Uint8Array {
  if (buffer instanceof Uint8Array) {
    return buffer;
  }
  if (typeof buffer === 'string') {
    return encodeUtf8(buffer);
  }
  return new Uint8Array(buffer);
}

export function powerOfTwo(x: number): number {
  let v = x - 1;
  v |= v >> 1;
  v |= v >> 2;
  v |= v >> 4;
  v |= v >> 8;
  v |= v >> 16;
  return v + 1;
}

export function toUint32(n: number): number {
  return n >>> 0;
}
