/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pool de buffers Float32 reusables para reducir la presión del GC y las
 * asignaciones repetidas al reconstruir geometría de terreno (suelo, agua,
 * acantilados).
 *
 * Uso típico:
 *   const buf = borrowFloat32(count * 4);
 *   // llenar buf...
 *   returnBuffer(buf);
 */

const POOL: Map<number, Float32Array[]> = new Map();

/**
 * Presta un Float32Array del pool del tamaño indicado (en elementos).
 * Si no hay uno disponible en el pool, se crea uno nuevo.
 */
export function borrowFloat32(length: number): Float32Array {
  const bucket = POOL.get(length);
  if (bucket && bucket.length > 0) {
    return bucket.pop()!;
  }
  return new Float32Array(length);
}

/**
 * Devuelve un Float32Array al pool para reutilización futura. El buffer debe
 * haber sido prestado con `borrowFloat32` del mismo tamaño.
 */
export function returnBuffer(buf: Float32Array): void {
  const length = buf.length;
  let bucket = POOL.get(length);
  if (!bucket) {
    bucket = [];
    POOL.set(length, bucket);
  }
  if (bucket.length < 64) {
    // Limitar el tamaño del pool para no retener memoria indefinidamente
    bucket.push(buf);
  }
}

/**
 * Limpia todo el pool (útil al cambiar de mapa o al.dispose del controlador).
 */
export function clearFloat32Pool(): void {
  POOL.clear();
}
