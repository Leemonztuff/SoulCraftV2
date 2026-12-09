/**
 * @license
 * MIT License — Copyright (c) 2013-2021 Chananya Freiman (mdx-m3-viewer)
 */

import { HASH_ENTRY_DELETED, HASH_ENTRY_EMPTY } from './constants';

export default class MpqHash {
  nameA = 0xffffffff;
  nameB = 0xffffffff;
  locale = 0xffff;
  platform = 0xffff;
  blockIndex = HASH_ENTRY_EMPTY;

  load(bytes: Uint32Array): void {
    const localePlatform = bytes[2];
    this.nameA = bytes[0];
    this.nameB = bytes[1];
    this.locale = localePlatform & 0x0000ffff;
    this.platform = localePlatform >>> 16;
    this.blockIndex = bytes[3];
  }

  copy(hash: MpqHash): void {
    this.nameA = hash.nameA;
    this.nameB = hash.nameB;
    this.locale = hash.locale;
    this.platform = hash.platform;
    this.blockIndex = hash.blockIndex;
  }

  save(bytes: Uint32Array): void {
    bytes[0] = this.nameA;
    bytes[1] = this.nameB;
    bytes[2] = (this.locale << 16) | this.platform;
    bytes[3] = this.blockIndex;
  }

  delete(): void {
    this.nameA = 0xffffffff;
    this.nameB = 0xffffffff;
    this.locale = 0xffff;
    this.platform = 0xffff;
    this.blockIndex = HASH_ENTRY_DELETED;
  }
}
