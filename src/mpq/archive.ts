/**
 * @license
 * MIT License — Copyright (c) 2013-2021 Chananya Freiman (mdx-m3-viewer)
 */

import MpqBlockTable from './blocktable';
import { HASH_ENTRY_DELETED, MAGIC } from './constants';
import MpqCrypto from './crypto';
import MpqFile, { MpqError } from './file';
import MpqHashTable from './hashtable';
import { isHm3wHeader, searchHeader } from './isarchive';
import { bytesOf, decodeUtf8, powerOfTwo, toUint32 } from './utils';

export default class MpqArchive {
  headerOffset = 0;
  sectorSize = 4096;
  hm3wMapName: string | null = null;
  readonly c = new MpqCrypto();
  readonly hashTable: MpqHashTable;
  readonly blockTable: MpqBlockTable;
  readonly files: Array<MpqFile | undefined> = [];
  readonly = false;

  constructor() {
    this.hashTable = new MpqHashTable(this.c);
    this.blockTable = new MpqBlockTable(this.c);
  }

  load(buffer: ArrayBuffer | Uint8Array, readonly = false): void {
    const bytes = bytesOf(buffer);
    this.readonly = readonly;
    this.hm3wMapName = null;

    if (isHm3wHeader(bytes)) {
      // HM3W header stores null-terminated map name starting at byte 8
      let end = 8;
      while (end < Math.min(bytes.byteLength, 512) && bytes[end] !== 0) {
        end++;
      }
      const rawName = decodeUtf8(bytes.subarray(8, end)).trim();
      if (rawName.length > 0) {
        this.hm3wMapName = rawName;
      }
    }

    const headerOffset = searchHeader(bytes);
    if (headerOffset === -1) {
      throw new MpqError(
        'NOT_MPQ',
        'No se encontró la cabecera MPQ (MPQ\\x1A). El archivo no es un mapa .w3x/.w3m válido o está truncado.'
      );
    }

    if (headerOffset + 32 > bytes.byteLength) {
      throw new MpqError(
        'TRUNCATED_OR_DAMAGED',
        'La cabecera MPQ de 32 bytes está truncada.'
      );
    }

    const headerView = new DataView(bytes.buffer, bytes.byteOffset + headerOffset, 32);
    const magic = headerView.getUint32(0, true);
    if (magic !== MAGIC) {
      throw new MpqError('NOT_MPQ', 'Cabecera MPQ inválida.');
    }

    const formatVersionSectorSize = headerView.getUint32(12, true);
    const formatVersion = formatVersionSectorSize & 0x0000ffff;
    if (formatVersion > 1) {
      throw new MpqError(
        'UNSUPPORTED_COMPRESSION',
        `Versión de formato MPQ no soportada (${formatVersion}).`
      );
    }

    const hashOffsetRel = headerView.getUint32(16, true);
    const blockOffsetRel = headerView.getUint32(20, true);
    const hashPos = toUint32(hashOffsetRel + headerOffset);
    const blockPos = toUint32(blockOffsetRel + headerOffset);
    const hashSize = headerView.getUint32(24, true);
    let blockSize = headerView.getUint32(28, true);

    if (hashSize === 0 || (hashSize & (hashSize - 1)) !== 0) {
      throw new MpqError(
        'PROTECTED_OR_CORRUPT',
        `Tabla hash MPQ inválida (${hashSize} entradas). El mapa parece estar protegido o dañado.`
      );
    }

    if (blockSize > hashSize) {
      blockSize = hashSize;
    }

    const hashEnd = hashPos + hashSize * 16;
    const blockEnd = blockPos + blockSize * 16;
    if (hashEnd > bytes.byteLength || blockEnd > bytes.byteLength) {
      throw new MpqError(
        'PROTECTED_OR_CORRUPT',
        'Las tablas de hash/bloques apuntan fuera del archivo MPQ (posible mapa protegido contra lectura o archivo truncado).'
      );
    }

    this.headerOffset = headerOffset;
    this.sectorSize = 512 * (1 << (formatVersionSectorSize >>> 16));

    this.hashTable.load(bytes.slice(hashPos, hashEnd));
    this.blockTable.load(bytes.slice(blockPos, blockEnd));

    this.files.length = 0;

    for (const hash of this.hashTable.entries) {
      const blockIndex = hash.blockIndex;
      if (blockIndex < this.blockTable.entries.length) {
        this.files[blockIndex] = new MpqFile(
          this,
          hash,
          this.blockTable.entries[blockIndex],
          bytes,
          null
        );
      }
    }

    try {
      const listfile = this.get('(listfile)');
      if (listfile) {
        const list = listfile.text();
        if (list) {
          for (const line of list.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (trimmed) {
              this.get(trimmed);
            }
          }
        }
      }
    } catch {
      // Some valid or stripped maps omit or compress (listfile) abnormally; direct name lookup still works
    }
  }

  save(): Uint8Array | null {
    if (this.readonly) {
      return null;
    }

    const headerSize = 32;
    this.delete('(attributes)');
    this.saveMemory();
    this.set('(listfile)', this.getFileNames().join('\r\n'));

    let offset = headerSize;
    for (const file of this.files) {
      if (file) {
        if (!file.offsetChanged(offset)) {
          return null;
        }
        file.encode();
        offset += file.block.compressedSize;
      }
    }

    const hashTable = this.hashTable;
    const blockTable = this.blockTable;
    const hashes = hashTable.entries.length;
    const blocks = blockTable.entries.length;
    const filesSize = offset - headerSize;
    const archiveSize = headerSize + filesSize + hashes * 16 + blocks * 16;
    const hashPos = headerSize + filesSize;
    const blockPos = hashPos + hashes * 16;
    const bytes = new Uint8Array(archiveSize);
    const uint32array = new Uint32Array(bytes.buffer, 0, 8);

    uint32array[0] = MAGIC;
    uint32array[1] = headerSize;
    uint32array[2] = archiveSize;
    uint32array[3] = Math.log2(this.sectorSize / 512) << 16;
    uint32array[4] = hashPos;
    uint32array[5] = blockPos;
    uint32array[6] = hashes;
    uint32array[7] = blocks;

    offset = headerSize;
    for (const file of this.files) {
      if (file) {
        if (file.rawBuffer) {
          bytes.set(file.rawBuffer, offset);
        }
        offset += file.block.compressedSize;
      }
    }

    hashTable.save(bytes.subarray(offset, offset + hashTable.entries.length * 16));
    offset += hashTable.entries.length * 16;
    blockTable.save(bytes.subarray(offset, offset + blockTable.entries.length * 16));

    return bytes;
  }

  saveMemory(): number {
    if (this.readonly) {
      return 0;
    }
    const blocks = this.blockTable.entries;
    const hashes = this.hashTable.entries;
    let i = blocks.length;
    let saved = 0;

    while (i--) {
      const block = blocks[i];
      if (block.normalSize === 0) {
        this.removeBlock(i);
        saved += block.compressedSize;
      } else {
        let used = false;
        for (const hash of hashes) {
          if (hash.blockIndex === i) {
            used = true;
            break;
          }
        }
        if (!used) {
          this.removeBlock(i);
          saved += block.compressedSize;
        }
      }
    }
    return saved;
  }

  removeBlock(blockIndex: number): void {
    for (const hash of this.hashTable.entries) {
      if (hash.blockIndex < HASH_ENTRY_DELETED && hash.blockIndex > blockIndex) {
        hash.blockIndex -= 1;
      }
    }
    this.blockTable.entries.splice(blockIndex, 1);
  }

  getFileNames(): string[] {
    const names: string[] = [];
    for (const file of this.files) {
      if (file && file.name !== '') {
        names.push(file.name);
      }
    }
    return names;
  }

  applyListfile(listfile: Iterable<string>): void {
    for (const file of listfile) {
      this.get(file);
    }
  }

  set(name: string, buffer: ArrayBuffer | Uint8Array | string): boolean {
    if (this.readonly) {
      return false;
    }
    const bytes = bytesOf(buffer);
    let file = this.get(name);
    if (file) {
      file.set(bytes);
    } else {
      const blockIndex = this.blockTable.entries.length;
      let hash = this.hashTable.add(name, blockIndex);
      if (!hash) {
        if (this.resizeHashtable(Math.max(8, this.hashTable.entries.length * 2))) {
          hash = this.hashTable.add(name, blockIndex);
        }
      }
      if (!hash) {
        return false;
      }
      const block = this.blockTable.add(bytes);
      file = new MpqFile(this, hash, block, null, bytes);
      file.name = name;
      file.nameResolved = true;
      this.files[blockIndex] = file;
    }
    return true;
  }

  get(name: string): MpqFile | null {
    const hash = this.hashTable.get(name);
    if (hash) {
      const blockIndex = hash.blockIndex;
      if (blockIndex < HASH_ENTRY_DELETED) {
        const file = this.files[blockIndex];
        if (file) {
          file.name = name;
          file.nameResolved = true;
          return file;
        }
      }
    }
    return null;
  }

  has(name: string): boolean {
    return !!this.get(name);
  }

  delete(name: string): boolean {
    if (this.readonly) {
      return false;
    }
    const file = this.get(name);
    if (!file) {
      return false;
    }
    file.delete();
    return true;
  }

  rename(name: string, newName: string): boolean {
    if (this.readonly) {
      return false;
    }
    const file = this.get(name);
    if (!file) {
      return false;
    }
    return file.rename(newName);
  }

  resizeHashtable(size: number): boolean {
    if (this.readonly) {
      return false;
    }
    const nextSize = Math.max(4, powerOfTwo(size));
    const files = this.files;
    if (files.length > nextSize) {
      return false;
    }
    for (const file of files) {
      if (file && !file.nameResolved) {
        return false;
      }
    }

    const hashTable = this.hashTable;
    const entries = hashTable.entries;
    const oldEntries = entries.slice();
    hashTable.clear();
    hashTable.addEmpties(nextSize);

    for (const hash of oldEntries) {
      if (hash.blockIndex !== 0xffffffff && hash.blockIndex !== HASH_ENTRY_DELETED) {
        const file = files[hash.blockIndex];
        if (file) {
          const insertionIndex = hashTable.getInsertionIndex(file.name);
          if (insertionIndex !== -1) {
            entries[insertionIndex].copy(hash);
          }
        }
      }
    }
    return true;
  }
}
