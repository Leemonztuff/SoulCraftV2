/**
 * @license
 * MIT License — Copyright (c) 2013-2021 Chananya Freiman (mdx-m3-viewer)
 */

import MpqBlock from './block';
import { BLOCK_TABLE_KEY } from './constants';
import MpqCrypto from './crypto';

export default class MpqBlockTable {
  readonly c: MpqCrypto;
  readonly entries: MpqBlock[] = [];

  constructor(c: MpqCrypto) {
    this.c = c;
  }

  add(buffer: Uint8Array | ArrayBuffer): MpqBlock {
    const block = new MpqBlock();
    block.normalSize = buffer.byteLength;
    this.entries.push(block);
    return block;
  }

  clear(): void {
    this.entries.length = 0;
  }

  addEmpties(howMany: number): void {
    for (let i = 0; i < howMany; i++) {
      this.entries.push(new MpqBlock());
    }
  }

  load(bytes: Uint8Array): void {
    const entriesCount = Math.floor(bytes.byteLength / 16);
    const decrypted = this.c.decryptBlock(bytes, BLOCK_TABLE_KEY);
    const uint32array = new Uint32Array(
      decrypted.buffer,
      decrypted.byteOffset,
      entriesCount * 4
    );
    let offset = 0;

    this.clear();
    this.addEmpties(entriesCount);

    for (const block of this.entries) {
      block.load(uint32array.subarray(offset, offset + 4));
      offset += 4;
    }
  }

  save(bytes: Uint8Array): void {
    const uint32array = new Uint32Array(this.entries.length * 4);
    let offset = 0;
    for (const block of this.entries) {
      block.save(uint32array.subarray(offset, offset + 4));
      offset += 4;
    }
    const uint8array = new Uint8Array(uint32array.buffer);
    this.c.encryptBlock(uint8array, BLOCK_TABLE_KEY);
    bytes.set(uint8array);
  }
}
