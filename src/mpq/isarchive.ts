/**
 * @license
 * MIT License — Copyright (c) 2013-2021 Chananya Freiman (mdx-m3-viewer)
 */

export function searchHeader(bytes: Uint8Array): number {
  for (let i = 0, l = Math.ceil(bytes.byteLength / 512); i < l; i++) {
    const base = i * 512;
    if (base + 4 > bytes.byteLength) break;
    // Test 'MPQ\x1A'
    if (
      bytes[base] === 77 &&
      bytes[base + 1] === 80 &&
      bytes[base + 2] === 81 &&
      bytes[base + 3] === 26
    ) {
      return base;
    }
  }
  return -1;
}

export function isHm3wHeader(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 512 &&
    bytes[0] === 72 &&
    bytes[1] === 77 &&
    bytes[2] === 51 &&
    bytes[3] === 87
  );
}

export function isArchive(bytes: Uint8Array): boolean {
  if (isHm3wHeader(bytes)) {
    return true;
  }
  return searchHeader(bytes) !== -1;
}
