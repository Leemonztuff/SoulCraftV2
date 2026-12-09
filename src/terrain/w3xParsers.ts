/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export class W3XParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'W3XParseError';
  }
}

export interface W3ICameraBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface W3IMapInfo {
  formatVersion: number;
  saves: number;
  editorVersion: number;
  buildVersion: number;
  name: string;
  author: string;
  description: string;
  recommendedPlayers: string;
  cameraBounds: W3ICameraBounds;
  cameraBoundsRaw: number[];
  cameraBoundsComplements: [number, number, number, number];
  playableSize: [number, number];
  flags: number;
  tileset: string;
}

export interface W3PMPatternData {
  version: number;
  width: number;
  height: number;
  /** Pathing flags per 32-unit sub-tile (4x4 per 128-unit terrain tile). Bit 0x02 = noWalk. */
  cells: Uint8Array;
}

export interface DoodadPlacement {
  id: string;
  variation: number;
  location: [number, number, number];
  angle: number;
  scale: [number, number, number];
  skin: string;
  flags: number;
  life: number;
  editorId: number;
  isTree: boolean;
}

export interface TerrainDoodadPlacement {
  id: string;
  u1: number;
  x: number;
  y: number;
}

export interface DooData {
  version: number;
  subversion: number;
  doodads: DoodadPlacement[];
  terrainDoodads: TerrainDoodadPlacement[];
}

export interface UnitPlacement {
  id: string;
  variation: number;
  location: [number, number, number];
  angle: number;
  scale: [number, number, number];
  skin: string;
  flags: number;
  player: number;
  hp: number;
  mana: number;
  gold: number;
  heroLevel: number;
  creationNumber: number;
}

export interface UnitsDooData {
  version: number;
  subversion: number;
  units: UnitPlacement[];
}

class BinaryReader {
  private readonly view: DataView;
  private readonly bytes: Uint8Array;
  private readonly decoder = new TextDecoder('utf-8');
  offset = 0;

  constructor(input: Uint8Array) {
    this.bytes = input;
    this.view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  }

  get remaining(): number {
    return this.bytes.byteLength - this.offset;
  }

  ensure(count: number, context: string): void {
    if (count < 0 || this.offset + count > this.bytes.byteLength) {
      throw new W3XParseError(
        `Lectura fuera de rango en ${context} (posición ${this.offset}, requeridos ${count} bytes, disponibles ${this.remaining}).`
      );
    }
  }

  readInt32(context = 'int32'): number {
    this.ensure(4, context);
    const v = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readUint32(context = 'uint32'): number {
    this.ensure(4, context);
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readUint16(context = 'uint16'): number {
    this.ensure(2, context);
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readUint8(context = 'uint8'): number {
    this.ensure(1, context);
    return this.bytes[this.offset++];
  }

  readFloat32(context = 'float32'): number {
    this.ensure(4, context);
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readAscii(length: number, context = 'char[]'): string {
    this.ensure(length, context);
    let out = '';
    for (let i = 0; i < length; i++) {
      out += String.fromCharCode(this.bytes[this.offset + i]);
    }
    this.offset += length;
    return out;
  }

  readCString(context = 'cstring'): string {
    let end = this.offset;
    while (end < this.bytes.byteLength && this.bytes[end] !== 0) {
      end++;
    }
    if (end >= this.bytes.byteLength) {
      throw new W3XParseError(`Cadena sin terminador nulo en ${context}.`);
    }
    const text = this.decoder.decode(this.bytes.subarray(this.offset, end));
    this.offset = end + 1;
    return text;
  }

  readBytes(length: number, context = 'bytes'): Uint8Array {
    this.ensure(length, context);
    const slice = this.bytes.slice(this.offset, this.offset + length);
    this.offset += length;
    return slice;
  }

  skip(length: number, context = 'skip'): void {
    this.ensure(length, context);
    this.offset += length;
  }
}

/**
 * Heuristic check to classify Warcraft III tree destructible 4-char codes vs props.
 */
export function isTreeDoodadId(id: string): boolean {
  const knownPrefixes = [
    'LTlt', 'LTbe',
    'ATtr', 'ATtc',
    'BTtw', 'BTtc',
    'CTtr', 'CTtc', 'CTht',
    'DTsh',
    'FTtw', 'FTtr',
    'GTsh',
    'ITtw', 'ITtc',
    'JTtw', 'JTct',
    'KTtw',
    'NTtw', 'NTtc',
    'OTtw',
    'VTlt',
    'WTst', 'WTtw',
    'XTlt', 'XTbd',
    'YTft', 'YTct', 'YTst', 'YTwt',
    'ZTtw', 'ZTtc',
    'RuLt',
  ];
  if (knownPrefixes.includes(id)) return true;
  if (id.length === 4 && (id.endsWith('Tlt') || id.endsWith('Ttr') || id.endsWith('Ttw'))) {
    return true;
  }
  return false;
}

/**
 * Parses war3map.w3i (map info: name, camera bounds, tileset, build version).
 * Layout verified against mdx-m3-viewer src/parsers/w3x/w3i/file.ts.
 */
export function parseW3I(input: Uint8Array): W3IMapInfo {
  const r = new BinaryReader(input);
  const formatVersion = r.readInt32('w3i.version');
  const saves = r.readInt32('w3i.saves');
  const editorVersion = r.readInt32('w3i.editorVersion');

  let buildVersion = 0;
  if (formatVersion > 27) {
    const major = r.readUint32('w3i.buildMajor');
    const minor = r.readUint32('w3i.buildMinor');
    r.skip(8, 'w3i.buildPatchAndBuild');
    buildVersion = major * 100 + minor;
  }

  const name = r.readCString('w3i.name');
  const author = r.readCString('w3i.author');
  const description = r.readCString('w3i.description');
  const recommendedPlayers = r.readCString('w3i.recommendedPlayers');

  const cameraBoundsRaw: number[] = [];
  for (let i = 0; i < 8; i++) {
    cameraBoundsRaw.push(r.readFloat32(`w3i.cameraBounds[${i}]`));
  }

  // WC3 stores 4 corner XY pairs: [left, bottom, right, top, left, top, right, bottom]
  const xs = [cameraBoundsRaw[0], cameraBoundsRaw[2], cameraBoundsRaw[4], cameraBoundsRaw[6]];
  const ys = [cameraBoundsRaw[1], cameraBoundsRaw[3], cameraBoundsRaw[5], cameraBoundsRaw[7]];
  const cameraBounds: W3ICameraBounds = {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };

  const cameraBoundsComplements: [number, number, number, number] = [
    r.readInt32('w3i.complement0'),
    r.readInt32('w3i.complement1'),
    r.readInt32('w3i.complement2'),
    r.readInt32('w3i.complement3'),
  ];

  const playableSize: [number, number] = [
    r.readInt32('w3i.playableWidth'),
    r.readInt32('w3i.playableHeight'),
  ];

  const flags = r.readUint32('w3i.flags');
  const tileset = r.readAscii(1, 'w3i.tileset');

  return {
    formatVersion,
    saves,
    editorVersion,
    buildVersion,
    name,
    author,
    description,
    recommendedPlayers,
    cameraBounds,
    cameraBoundsRaw,
    cameraBoundsComplements,
    playableSize,
    flags,
    tileset,
  };
}

/**
 * Parses war3map.wpm (pathing map).
 * Layout verified against mdx-m3-viewer src/parsers/w3x/wpm/file.ts.
 */
export function parseWPM(input: Uint8Array): W3PMPatternData {
  const r = new BinaryReader(input);
  const magic = r.readAscii(4, 'wpm.magic');
  if (magic !== 'MP3W') {
    throw new W3XParseError(`war3map.wpm inválido: se esperaba "MP3W", se recibió "${magic}".`);
  }

  const version = r.readInt32('wpm.version');
  const width = r.readInt32('wpm.width');
  const height = r.readInt32('wpm.height');
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) {
    throw new W3XParseError(`war3map.wpm inválido: dimensiones fuera de rango ${width}x${height}.`);
  }

  const cellCount = width * height;
  const cells = r.readBytes(cellCount, 'wpm.cells');

  return { version, width, height, cells };
}

function parseDooInternal(input: Uint8Array, hasSkin: boolean): DooData {
  const r = new BinaryReader(input);
  const magic = r.readAscii(4, 'doo.magic');
  if (magic !== 'W3do') {
    throw new W3XParseError(`war3map.doo inválido: se esperaba "W3do", se recibió "${magic}".`);
  }

  const version = r.readInt32('doo.version');
  const subversion = r.readUint32('doo.subversion');
  const count = r.readInt32('doo.count');
  if (count < 0 || count > 200000) {
    throw new W3XParseError(`war3map.doo inválido: cantidad de doodads (${count}).`);
  }

  const doodads: DoodadPlacement[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const id = r.readAscii(4, `doo[${i}].id`);
    const variation = r.readInt32(`doo[${i}].variation`);
    const location: [number, number, number] = [
      r.readFloat32(`doo[${i}].x`),
      r.readFloat32(`doo[${i}].y`),
      r.readFloat32(`doo[${i}].z`),
    ];
    const angle = r.readFloat32(`doo[${i}].angle`);
    const scale: [number, number, number] = [
      r.readFloat32(`doo[${i}].sx`),
      r.readFloat32(`doo[${i}].sy`),
      r.readFloat32(`doo[${i}].sz`),
    ];
    const skin = hasSkin ? r.readAscii(4, `doo[${i}].skin`) : id;
    const flags = r.readUint8(`doo[${i}].flags`);
    const life = r.readUint8(`doo[${i}].life`);

    if (version > 7) {
      r.skip(4, `doo[${i}].itemTable`);
      const itemSetCount = r.readUint32(`doo[${i}].itemSetCount`);
      if (itemSetCount > 1000) {
        throw new W3XParseError(`war3map.doo desalineado en itemSetCount (${itemSetCount}).`);
      }
      for (let s = 0; s < itemSetCount; s++) {
        const itemCount = r.readUint32(`doo[${i}].itemSet[${s}].count`);
        if (itemCount > 1000) {
          throw new W3XParseError(`war3map.doo desalineado en itemCount (${itemCount}).`);
        }
        r.skip(itemCount * 8, `doo[${i}].itemSet[${s}].items`);
      }
    }

    const editorId = r.readInt32(`doo[${i}].editorId`);
    doodads[i] = {
      id,
      variation,
      location,
      angle,
      scale,
      skin,
      flags,
      life,
      editorId,
      isTree: isTreeDoodadId(id),
    };
  }

  let terrainDoodads: TerrainDoodadPlacement[] = [];
  if (r.remaining >= 8) {
    r.skip(4, 'doo.u2');
    const tdCount = r.readInt32('doo.terrainDoodadCount');
    if (tdCount < 0 || tdCount > 100000) {
      throw new W3XParseError(`war3map.doo desalineado en terrainDoodadCount (${tdCount}).`);
    }
    terrainDoodads = new Array(tdCount);
    for (let i = 0; i < tdCount; i++) {
      terrainDoodads[i] = {
        id: r.readAscii(4, `td[${i}].id`),
        u1: r.readUint32(`td[${i}].u1`),
        x: r.readInt32(`td[${i}].x`),
        y: r.readInt32(`td[${i}].y`),
      };
    }
  }

  return { version, subversion, doodads, terrainDoodads };
}

/**
 * Parses war3map.doo with buildVersion detection and automatic Reforged skin fallback.
 */
export function parseDoo(input: Uint8Array, buildVersion = 0): DooData {
  const preferSkin = buildVersion > 131;
  try {
    return parseDooInternal(input, preferSkin);
  } catch (primaryErr) {
    if (buildVersion === 0) {
      try {
        return parseDooInternal(input, !preferSkin);
      } catch {
        throw primaryErr;
      }
    }
    throw primaryErr;
  }
}

function parseUnitsDooInternal(input: Uint8Array, hasSkin: boolean): UnitsDooData {
  const r = new BinaryReader(input);
  const magic = r.readAscii(4, 'unitsDoo.magic');
  if (magic !== 'W3do') {
    throw new W3XParseError(`war3mapUnits.doo inválido: se esperaba "W3do", se recibió "${magic}".`);
  }

  const version = r.readInt32('unitsDoo.version');
  const subversion = r.readUint32('unitsDoo.subversion');
  const count = r.readInt32('unitsDoo.count');
  if (count < 0 || count > 200000) {
    throw new W3XParseError(`war3mapUnits.doo inválido: cantidad de unidades (${count}).`);
  }

  const units: UnitPlacement[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const id = r.readAscii(4, `unit[${i}].id`);
    const variation = r.readInt32(`unit[${i}].variation`);
    const location: [number, number, number] = [
      r.readFloat32(`unit[${i}].x`),
      r.readFloat32(`unit[${i}].y`),
      r.readFloat32(`unit[${i}].z`),
    ];
    const angle = r.readFloat32(`unit[${i}].angle`);
    const scale: [number, number, number] = [
      r.readFloat32(`unit[${i}].sx`),
      r.readFloat32(`unit[${i}].sy`),
      r.readFloat32(`unit[${i}].sz`),
    ];
    const skin = hasSkin ? r.readAscii(4, `unit[${i}].skin`) : id;
    const flags = r.readUint8(`unit[${i}].flags`);
    const player = r.readInt32(`unit[${i}].player`);
    r.skip(2, `unit[${i}].unknown`);
    const hp = r.readInt32(`unit[${i}].hp`);
    const mana = r.readInt32(`unit[${i}].mana`);

    if (subversion > 10) {
      r.skip(4, `unit[${i}].droppedItemTable`);
    }

    const droppedSetsCount = r.readInt32(`unit[${i}].droppedSetsCount`);
    if (droppedSetsCount < 0 || droppedSetsCount > 1000) {
      throw new W3XParseError(`war3mapUnits.doo desalineado en droppedSetsCount (${droppedSetsCount}).`);
    }
    for (let s = 0; s < droppedSetsCount; s++) {
      const itemCount = r.readInt32(`unit[${i}].droppedSet[${s}].count`);
      if (itemCount < 0 || itemCount > 1000) {
        throw new W3XParseError(`war3mapUnits.doo desalineado en itemCount (${itemCount}).`);
      }
      r.skip(itemCount * 8, `unit[${i}].droppedSet[${s}].items`);
    }

    const gold = r.readInt32(`unit[${i}].gold`);
    r.skip(4, `unit[${i}].targetAcquisition`);
    const heroLevel = r.readInt32(`unit[${i}].heroLevel`);

    if (subversion > 10) {
      r.skip(12, `unit[${i}].heroStats`);
    }

    const invCount = r.readInt32(`unit[${i}].invCount`);
    if (invCount < 0 || invCount > 1000) {
      throw new W3XParseError(`war3mapUnits.doo desalineado en invCount (${invCount}).`);
    }
    r.skip(invCount * 8, `unit[${i}].inventory`);

    const abilCount = r.readInt32(`unit[${i}].abilCount`);
    if (abilCount < 0 || abilCount > 1000) {
      throw new W3XParseError(`war3mapUnits.doo desalineado en abilCount (${abilCount}).`);
    }
    r.skip(abilCount * 12, `unit[${i}].abilities`);

    const randomFlag = r.readInt32(`unit[${i}].randomFlag`);
    if (randomFlag === 0) {
      r.skip(4, `unit[${i}].random0`);
    } else if (randomFlag === 1) {
      r.skip(8, `unit[${i}].random1`);
    } else if (randomFlag === 2) {
      const randomCount = r.readInt32(`unit[${i}].randomCount`);
      if (randomCount < 0 || randomCount > 1000) {
        throw new W3XParseError(`war3mapUnits.doo desalineado en randomCount (${randomCount}).`);
      }
      r.skip(randomCount * 8, `unit[${i}].randomItems`);
    } else {
      throw new W3XParseError(`war3mapUnits.doo desalineado en randomFlag (${randomFlag}).`);
    }

    r.skip(8, `unit[${i}].teamAndWaygate`);
    const creationNumber = r.readInt32(`unit[${i}].creationNumber`);

    units[i] = {
      id,
      variation,
      location,
      angle,
      scale,
      skin,
      flags,
      player,
      hp,
      mana,
      gold,
      heroLevel,
      creationNumber,
    };
  }

  return { version, subversion, units };
}

/**
 * Parses war3mapUnits.doo with buildVersion detection and automatic Reforged skin fallback.
 */
export function parseUnitsDoo(input: Uint8Array, buildVersion = 0): UnitsDooData {
  const preferSkin = buildVersion > 131;
  try {
    return parseUnitsDooInternal(input, preferSkin);
  } catch (primaryErr) {
    if (buildVersion === 0) {
      try {
        return parseUnitsDooInternal(input, !preferSkin);
      } catch {
        throw primaryErr;
      }
    }
    throw primaryErr;
  }
}
