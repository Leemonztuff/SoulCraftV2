/**
 * @license
 * MIT License — Copyright (c) 2013-2021 Chananya Freiman (mdx-m3-viewer)
 */

import { deflate, inflate } from 'pako';
import type MpqArchive from './archive';
import MpqBlock from './block';
import {
  COMPRESSION_ADPCM_MONO,
  COMPRESSION_ADPCM_STEREO,
  COMPRESSION_BZIP2,
  COMPRESSION_DEFLATE,
  COMPRESSION_HUFFMAN,
  COMPRESSION_IMPLODE,
  FILE_COMPRESSED,
  FILE_ENCRYPTED,
  FILE_EXISTS,
  FILE_IMPLODE,
  FILE_OFFSET_ADJUSTED_KEY,
  FILE_SINGLE_UNIT,
  HASH_ENTRY_DELETED,
} from './constants';
import MpqCrypto from './crypto';
import explode from './explode';
import MpqHash from './hash';
import { isArchive } from './isarchive';
import { decodeUtf8 } from './utils';

export type MpqErrorCode =
  | 'NOT_MPQ'
  | 'PROTECTED_OR_CORRUPT'
  | 'TRUNCATED_OR_DAMAGED'
  | 'UNSUPPORTED_COMPRESSION'
  | 'DECOMPRESSION_FAILED';

export class MpqError extends Error {
  readonly code: MpqErrorCode;

  constructor(code: MpqErrorCode, message: string) {
    super(message);
    this.name = 'MpqError';
    this.code = code;
  }
}

export default class MpqFile {
  readonly archive: MpqArchive;
  readonly c: MpqCrypto;
  name: string;
  nameResolved: boolean;
  hash: MpqHash;
  block: MpqBlock;
  rawBuffer: Uint8Array | null = null;
  buffer: Uint8Array | null = null;

  constructor(
    archive: MpqArchive,
    hash: MpqHash,
    block: MpqBlock,
    rawBuffer: Uint8Array | null,
    buffer: Uint8Array | null
  ) {
    const headerOffset = archive.headerOffset;
    this.archive = archive;
    this.c = archive.c;
    this.name = `File${`${hash.blockIndex}`.padStart(8, '0')}`;
    this.nameResolved = false;
    this.hash = hash;
    this.block = block;

    if (rawBuffer) {
      const start = headerOffset + block.offset;
      const end = start + block.compressedSize;
      if (start < 0 || block.compressedSize < 0 || end > rawBuffer.byteLength) {
        throw new MpqError(
          'PROTECTED_OR_CORRUPT',
          `El bloque del archivo "${this.name}" apunta fuera del contenedor MPQ (posible mapa protegido o dañado).`
        );
      }
      this.rawBuffer = rawBuffer.slice(start, end);
    }

    if (buffer) {
      this.buffer = buffer;
    }
  }

  bytes(): Uint8Array {
    if (this.buffer === null) {
      this.decode();
    }
    return this.buffer as Uint8Array;
  }

  arrayBuffer(): ArrayBuffer {
    const view = this.bytes();
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy.buffer;
  }

  text(): string {
    return decodeUtf8(this.bytes());
  }

  set(buffer: Uint8Array): boolean {
    if (this.archive.readonly) {
      return false;
    }
    this.hash.locale = 0;
    this.hash.platform = 0;
    this.block.compressedSize = 0;
    this.block.normalSize = buffer.byteLength;
    this.block.flags = 0;
    this.buffer = buffer;
    this.rawBuffer = null;
    return true;
  }

  delete(): boolean {
    if (this.archive.readonly) {
      return false;
    }
    const archive = this.archive;
    const blockIndex = this.hash.blockIndex;
    this.hash.delete();
    for (const hash of archive.hashTable.entries) {
      if (hash.blockIndex < HASH_ENTRY_DELETED && hash.blockIndex > blockIndex) {
        hash.blockIndex -= 1;
      }
    }
    archive.blockTable.entries.splice(blockIndex, 1);
    archive.files.splice(blockIndex, 1);
    return true;
  }

  rename(newName: string): boolean {
    if (this.archive.readonly) {
      return false;
    }
    const hash = this.hash;
    const locale = hash.locale;
    const platform = hash.platform;
    const blockIndex = hash.blockIndex;
    hash.delete();
    const newHash = this.archive.hashTable.add(newName, blockIndex);
    if (!newHash) {
      return false;
    }
    newHash.locale = locale;
    newHash.platform = platform;
    this.name = newName;
    this.nameResolved = true;
    this.hash = newHash;
    return true;
  }

  decode(): void {
    if (!this.rawBuffer) {
      throw new MpqError('TRUNCATED_OR_DAMAGED', `Archivo ${this.name}: no hay datos para decodificar.`);
    }

    const archive = this.archive;
    const block = this.block;
    const c = archive.c;
    const encryptionKey = c.computeFileKey(this.name, block);
    const data = this.rawBuffer;
    const flags = block.flags;

    if (block.normalSize < 0 || block.normalSize > 256 * 1024 * 1024) {
      throw new MpqError(
        'PROTECTED_OR_CORRUPT',
        `Archivo ${this.name}: tamaño descomprimido inválido (${block.normalSize} bytes), posible protección o corrupción.`
      );
    }

    if (flags === FILE_EXISTS) {
      this.buffer = data.slice(0, block.normalSize);
    } else if (flags & FILE_SINGLE_UNIT) {
      let sector: Uint8Array;
      if (flags & FILE_ENCRYPTED) {
        sector = c.decryptBlock(data.slice(0, block.compressedSize), encryptionKey);
      } else {
        sector = data.subarray(0, block.compressedSize);
      }

      if (flags & FILE_COMPRESSED) {
        sector = this.decompressSector(sector, block.normalSize);
      } else {
        sector = sector.slice();
      }
      this.buffer = sector;
    } else {
      const sectorCount = Math.ceil(block.normalSize / archive.sectorSize);
      if (sectorCount === 0) {
        this.buffer = new Uint8Array(0);
      } else {
        const offsetsByteLen = (sectorCount + 1) * 4;
        if (offsetsByteLen > data.byteLength) {
          throw new MpqError(
            'PROTECTED_OR_CORRUPT',
            `Archivo ${this.name}: tabla de sectores truncada o cifrada con clave desconocida (mapa protegido o dañado).`
          );
        }

        const buffer = new Uint8Array(block.normalSize);
        let sectorOffsets = new Uint32Array(data.buffer, data.byteOffset, sectorCount + 1);
        if (flags & FILE_ENCRYPTED) {
          sectorOffsets = c.decryptBlock(sectorOffsets.slice(), encryptionKey - 1);
        }

        let start = sectorOffsets[0];
        let end = sectorOffsets[1];
        let offset = 0;

        for (let i = 0; i < sectorCount; i++) {
          if (start < offsetsByteLen || end < start || end > data.byteLength) {
            throw new MpqError(
              'PROTECTED_OR_CORRUPT',
              `Archivo ${this.name}: desplazamientos de sector inválidos (posible mapa protegido o dañado).`
            );
          }

          let sector: Uint8Array;
          if (flags & FILE_ENCRYPTED) {
            sector = c.decryptBlock(data.slice(start, end), encryptionKey + i);
          } else {
            sector = data.subarray(start, end);
          }

          if (flags & FILE_COMPRESSED) {
            let uncompressedSize = archive.sectorSize;
            if (block.normalSize - offset < uncompressedSize) {
              uncompressedSize = block.normalSize - offset;
            }
            sector = this.decompressSector(sector, uncompressedSize);
          }

          if (flags & FILE_IMPLODE) {
            try {
              sector = explode(sector);
            } catch (e) {
              throw new MpqError(
                'DECOMPRESSION_FAILED',
                `Archivo ${this.name}: fallo al descomprimir implode (${e instanceof Error ? e.message : String(e)}).`
              );
            }
          }

          if (offset + sector.byteLength > buffer.byteLength) {
            throw new MpqError(
              'TRUNCATED_OR_DAMAGED',
              `Archivo ${this.name}: los sectores descomprimidos exceden el tamaño declarado.`
            );
          }
          buffer.set(sector, offset);
          offset += sector.byteLength;

          if (i + 1 < sectorCount) {
            start = end;
            end = sectorOffsets[i + 2];
          }
        }
        this.buffer = buffer;
      }
    }

    if (archive.readonly) {
      this.rawBuffer = null;
    }
  }

  decompressSector(bytes: Uint8Array, decompressedSize: number): Uint8Array {
    if (bytes.byteLength === decompressedSize) {
      return bytes;
    }
    if (bytes.byteLength === 0) {
      throw new MpqError('TRUNCATED_OR_DAMAGED', `Archivo ${this.name}: sector comprimido vacío.`);
    }

    const compressionMask = bytes[0];
    const supportedBits =
      COMPRESSION_IMPLODE |
      COMPRESSION_DEFLATE |
      COMPRESSION_BZIP2 |
      COMPRESSION_HUFFMAN |
      COMPRESSION_ADPCM_MONO |
      COMPRESSION_ADPCM_STEREO;

    if ((compressionMask & ~supportedBits) !== 0 || compressionMask === 0) {
      throw new MpqError(
        'UNSUPPORTED_COMPRESSION',
        `Archivo ${this.name}: máscara de compresión no soportada (0x${compressionMask.toString(16)}) o sector cifrado.`
      );
    }

    if (compressionMask & COMPRESSION_BZIP2) {
      throw new MpqError(
        'UNSUPPORTED_COMPRESSION',
        `Archivo ${this.name}: compresión 'bzip2' (0x10) no soportada en el navegador.`
      );
    }
    if (compressionMask & COMPRESSION_HUFFMAN) {
      throw new MpqError(
        'UNSUPPORTED_COMPRESSION',
        `Archivo ${this.name}: compresión 'Huffman' (0x01) no soportada.`
      );
    }
    if (compressionMask & COMPRESSION_ADPCM_STEREO) {
      throw new MpqError(
        'UNSUPPORTED_COMPRESSION',
        `Archivo ${this.name}: compresión 'ADPCM Stereo' (0x80) no soportada.`
      );
    }
    if (compressionMask & COMPRESSION_ADPCM_MONO) {
      throw new MpqError(
        'UNSUPPORTED_COMPRESSION',
        `Archivo ${this.name}: compresión 'ADPCM Mono' (0x40) no soportada.`
      );
    }

    let result = bytes;
    if (compressionMask & COMPRESSION_IMPLODE) {
      try {
        result = explode(result.subarray(1));
      } catch (e) {
        throw new MpqError(
          'DECOMPRESSION_FAILED',
          `Archivo ${this.name}: error al descomprimir PKWARE implode (${e instanceof Error ? e.message : String(e)}).`
        );
      }
    }
    if (compressionMask & COMPRESSION_DEFLATE) {
      try {
        result = inflate(result.subarray(1));
      } catch (e) {
        throw new MpqError(
          'DECOMPRESSION_FAILED',
          `Archivo ${this.name}: error al descomprimir zlib/deflate (${e instanceof Error ? e.message : String(e)}).`
        );
      }
    }
    return result;
  }

  encode(): void {
    if (this.buffer !== null && this.rawBuffer === null) {
      const data = this.buffer;
      if (isArchive(data)) {
        this.rawBuffer = this.buffer;
        this.block.compressedSize = this.buffer.byteLength;
        this.block.flags = FILE_EXISTS;
      } else {
        const sectorSize = this.archive.sectorSize;
        const sectorCount = Math.ceil(data.byteLength / sectorSize);
        const offsets = new Uint32Array(sectorCount + 1);
        let offset = offsets.byteLength;
        const sectors: Uint8Array[] = [];
        const compression: boolean[] = [];

        offsets[0] = offset;

        for (let i = 0; i < sectorCount; i++) {
          const sectorOffset = i * sectorSize;
          let sector = data.subarray(sectorOffset, sectorOffset + sectorSize);
          let size = sector.byteLength;
          const compressed = deflate(sector);
          let isCompressed = false;

          if (compressed.byteLength + 1 < size) {
            sector = compressed;
            size = compressed.byteLength + 1;
            isCompressed = true;
          }

          offset += size;
          offsets[i + 1] = offset;
          sectors[i] = sector;
          compression[i] = isCompressed;
        }

        if (offset < data.byteLength) {
          const rawBuffer = new Uint8Array(offset);
          rawBuffer.set(new Uint8Array(offsets.buffer));
          offset = offsets.byteLength;

          for (let i = 0; i < sectorCount; i++) {
            if (compression[i]) {
              rawBuffer[offset] = 2;
              offset += 1;
            }
            const sector = sectors[i];
            rawBuffer.set(sector, offset);
            offset += sector.byteLength;
          }

          this.rawBuffer = rawBuffer;
          this.block.compressedSize = rawBuffer.byteLength;
          this.block.flags = (FILE_EXISTS | FILE_COMPRESSED) >>> 0;
        } else {
          this.rawBuffer = this.buffer;
          this.block.compressedSize = this.buffer.byteLength;
          this.block.flags = FILE_EXISTS;
        }
      }
    }
  }

  reEncrypt(offset: number): boolean {
    if (!this.rawBuffer) {
      return false;
    }
    const archive = this.archive;
    const block = this.block;
    const c = archive.c;
    const bytes = this.rawBuffer;
    const flags = block.flags;
    const encryptionKey = c.computeFileKey(this.name, block);

    block.offset = offset;
    const newEncryptionKey = c.computeFileKey(this.name, block);

    if (flags & FILE_SINGLE_UNIT) {
      c.decryptBlock(bytes, encryptionKey);
      c.encryptBlock(bytes, newEncryptionKey);
    } else {
      const sectorCount = Math.ceil(block.normalSize / archive.sectorSize);
      const sectorOffsets = new Uint32Array(bytes.buffer, bytes.byteOffset, sectorCount + 1);
      c.decryptBlock(sectorOffsets, encryptionKey - 1);

      let start = sectorOffsets[0];
      let end = sectorOffsets[1];
      for (let i = 0; i < sectorCount; i++) {
        const sector = bytes.subarray(start, end);
        c.decryptBlock(sector, encryptionKey + i);
        c.encryptBlock(sector, newEncryptionKey + i);
        if (i + 1 < sectorCount) {
          start = end;
          end = sectorOffsets[i + 2];
        }
      }
      c.encryptBlock(sectorOffsets, newEncryptionKey - 1);
    }
    return true;
  }

  offsetChanged(offset: number): boolean {
    const block = this.block;
    if (block.offset !== offset && block.flags & FILE_OFFSET_ADJUSTED_KEY) {
      if (this.nameResolved) {
        return this.reEncrypt(offset);
      }
      return false;
    }
    block.offset = offset;
    return true;
  }
}
