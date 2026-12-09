/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getCliffSignature,
  getMapDimensionsInTiles,
  getTileCorners,
  isCliffTile,
} from './grid';
import {
  BASE_LAYER_HEIGHT,
  CLIFF_TEXTURE_NONE,
  LAYER_HEIGHT_STEP,
  TerrainMapData,
  ZERO_HEIGHT,
} from './types';

export const MAX_CLIFF_VARIATIONS = 4;

/**
 * Generates all 64 valid non-flat cliff signatures (max 2 level difference: A=0, B=1, C=2).
 * Total combinations = 3^4 = 81; minus 2^4 = 16 without 'A'; minus 1 ('AAAA') = 64.
 */
export const ALL_CLIFF_SIGNATURES: readonly string[] = (() => {
  const sigs: string[] = [];
  const chars = ['A', 'B', 'C'];
  for (const tl of chars) {
    for (const tr of chars) {
      for (const br of chars) {
        for (const bl of chars) {
          const sig = tl + tr + br + bl;
          if (sig !== 'AAAA' && sig.includes('A')) {
            sigs.push(sig);
          }
        }
      }
    }
  }
  return sigs;
})();

export function isValidCliffSignature(sig: string): boolean {
  return ALL_CLIFF_SIGNATURES.includes(sig);
}

export function parseCliffSignature(sig: string): [number, number, number, number] {
  if (sig.length !== 4) {
    throw new Error(`Invalid cliff signature "${sig}": expected 4 characters.`);
  }
  const codeA = 65;
  return [
    sig.charCodeAt(0) - codeA,
    sig.charCodeAt(1) - codeA,
    sig.charCodeAt(2) - codeA,
    sig.charCodeAt(3) - codeA,
  ];
}

/**
 * Resolves cliffVariation, clamping to the highest available variation if requested
 * variation does not exist for the signature.
 */
export function resolveCliffVariation(
  requestedVariation: number,
  availableCount = MAX_CLIFF_VARIATIONS
): number {
  const maxIndex = Math.max(0, availableCount - 1);
  return Math.max(0, Math.min(maxIndex, requestedVariation));
}

/**
 * Computes raw groundHeight deviation in world Z units: (groundHeight - 8192) / 4.
 */
export function getGroundHeightDeviation(groundHeight: number): number {
  return (groundHeight - ZERO_HEIGHT) / 4;
}

/**
 * Bilinearly interpolates corner groundHeight deviations at local tile coordinates (u, v) in [0, 1].
 */
export function interpolateCornerDeviation(
  devTL: number,
  devTR: number,
  devBR: number,
  devBL: number,
  u: number,
  v: number
): number {
  const bottom = devBL + (devBR - devBL) * u;
  const top = devTL + (devTR - devTL) * u;
  return bottom + (top - bottom) * v;
}

export interface CliffPlacement {
  tx: number;
  ty: number;
  signature: string;
  baseLayer: number;
  cliffTexture: number;
  cliffVariation: number;
  topGroundTexture: number;
  texTL: number;
  texTR: number;
  texBR: number;
  texBL: number;
  /** (groundHeight - 8192) / 4 for TL, TR, BR, BL */
  devTL: number;
  devTR: number;
  devBR: number;
  devBL: number;
}

export type RampOrientation = 'vertical' | 'horizontal';

export interface RampPlacement {
  /** Bottom-left tile coordinates of the 2-tile ramp piece */
  tx: number;
  ty: number;
  orientation: RampOrientation;
  /** 'slope' = walkable 2-tile inclined center, 'flank' = cliff-to-ramp transition edge */
  kind: 'slope' | 'flank';
  /** Base layer height (lower of the two connected tiers) */
  baseLayer: number;
  /** Which side is higher: for vertical ('north' | 'south'), for horizontal ('east' | 'west') */
  highSide: 'north' | 'south' | 'east' | 'west';
  /** For 'flank': whether the ramp side is on the positive (+x/+y) side */
  rampOnPositiveSide: boolean;
  /** HiveWE-compatible transition signature (e.g. 'LAAL', 'ALAA') */
  signature: string;
  cliffTexture: number;
  groundTexture: number;
  /** Corner ground texture indices (TL, TR, BR, BL of the 2-tile bounding box) */
  texTL: number;
  texTR: number;
  texBR: number;
  texBL: number;
  /** Mid-edge ground texture indices ([tl, tr] for vertical 1x2, [br, tr] for horizontal 2x1) */
  midTexA: number;
  midTexB: number;
  /** Integer layer offsets [start, mid, end] along the non-ramp cliff edge of a flank */
  cliffWallOffsets: readonly [number, number, number];
  /** Outer corner groundHeight deviations (TL, TR, BR, BL of the 2-tile bounding box) */
  cornerDevTL: number;
  cornerDevTR: number;
  cornerDevBR: number;
  cornerDevBL: number;
  /** Mid-edge groundHeight deviations: [tl, tr] for vertical 1x2, [br, tr] for horizontal 2x1 */
  midDevA: number;
  midDevB: number;
}

export interface CliffAndRampLayout {
  cliffs: CliffPlacement[];
  ramps: RampPlacement[];
  /** Set of tile keys ("tx,ty") occupied by cliffs or ramps (excluded from flat ground mesh) */
  excludedGroundTiles: Set<string>;
}

export function tileKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

/**
 * Scans the terrain grid and classifies all 2-tile ramps (following HiveWE's 1x2 vertical
 * and 2x1 horizontal ramp/clifftrans rules) and 1x1 cliff tiles.
 */
export function analyzeCliffsAndRamps(map: TerrainMapData): CliffAndRampLayout {
  const { width, height } = getMapDimensionsInTiles(map);
  const wVerts = map.widthInVertices;

  const ramps: RampPlacement[] = [];
  const cliffs: CliffPlacement[] = [];
  const excludedGroundTiles = new Set<string>();
  const rampOccupied = new Uint8Array(width * height);

  const vIdx = (vx: number, vy: number) => vy * wVerts + vx;

  const verticalSlopeAt = new Uint8Array(width * height);

  // 1a. Detect 1x2 Vertical Ramp Slopes (spanning ty and ty+1, vertices at ty, ty+1, ty+2)
  for (let ty = 0; ty < height - 1; ty++) {
    for (let tx = 0; tx < width; tx++) {
      if (rampOccupied[ty * width + tx] || rampOccupied[(ty + 1) * width + tx]) continue;

      const bl = map.vertices[vIdx(tx, ty)];
      const br = map.vertices[vIdx(tx + 1, ty)];
      const tl = map.vertices[vIdx(tx, ty + 1)];
      const tr = map.vertices[vIdx(tx + 1, ty + 1)];
      const ttl = map.vertices[vIdx(tx, ty + 2)];
      const ttr = map.vertices[vIdx(tx + 1, ty + 2)];

      const ae = Math.min(bl.layerHeight, ttl.layerHeight);
      const cf = Math.min(br.layerHeight, ttr.layerHeight);
      const levelDiffLeft = Math.abs(ttl.layerHeight - bl.layerHeight);
      const levelDiffRight = Math.abs(ttr.layerHeight - br.layerHeight);

      if (tl.layerHeight !== ae || tr.layerHeight !== cf) continue;
      if (levelDiffLeft > 1 || levelDiffRight > 1) continue;
      if (levelDiffLeft === 0 && levelDiffRight === 0) continue;

      const leftAllRamp = bl.isRamp && tl.isRamp && ttl.isRamp;
      const rightAllRamp = br.isRamp && tr.isRamp && ttr.isRamp;

      if (leftAllRamp && rightAllRamp) {
        const baseLayer = Math.min(ae, cf);
        const highIsNorth = ttl.layerHeight > bl.layerHeight || ttr.layerHeight > br.layerHeight;
        const sig =
          (ttl.layerHeight > baseLayer ? 'B' : 'A') +
          (ttr.layerHeight > baseLayer ? 'B' : 'A') +
          (br.layerHeight > baseLayer ? 'B' : 'A') +
          (bl.layerHeight > baseLayer ? 'B' : 'A');

        ramps.push({
          tx,
          ty,
          orientation: 'vertical',
          kind: 'slope',
          baseLayer,
          highSide: highIsNorth ? 'north' : 'south',
          rampOnPositiveSide: false,
          signature: sig,
          cliffTexture: bl.cliffTexture < CLIFF_TEXTURE_NONE ? bl.cliffTexture : 0,
          groundTexture: tl.groundTexture,
          texTL: ttl.groundTexture,
          texTR: ttr.groundTexture,
          texBR: br.groundTexture,
          texBL: bl.groundTexture,
          midTexA: tl.groundTexture,
          midTexB: tr.groundTexture,
          cliffWallOffsets: [0, 0, 0],
          cornerDevTL: getGroundHeightDeviation(ttl.groundHeight),
          cornerDevTR: getGroundHeightDeviation(ttr.groundHeight),
          cornerDevBR: getGroundHeightDeviation(br.groundHeight),
          cornerDevBL: getGroundHeightDeviation(bl.groundHeight),
          midDevA: getGroundHeightDeviation(tl.groundHeight),
          midDevB: getGroundHeightDeviation(tr.groundHeight),
        });
        rampOccupied[ty * width + tx] = 1;
        rampOccupied[(ty + 1) * width + tx] = 1;
        verticalSlopeAt[ty * width + tx] = 1;
        excludedGroundTiles.add(tileKey(tx, ty));
        excludedGroundTiles.add(tileKey(tx, ty + 1));
      }
    }
  }

  // 1b. Detect 1x2 Vertical Ramp Flanks strictly adjacent to an active vertical slope
  for (let ty = 0; ty < height - 1; ty++) {
    for (let tx = 0; tx < width; tx++) {
      if (rampOccupied[ty * width + tx] || rampOccupied[(ty + 1) * width + tx]) continue;

      const bl = map.vertices[vIdx(tx, ty)];
      const br = map.vertices[vIdx(tx + 1, ty)];
      const tl = map.vertices[vIdx(tx, ty + 1)];
      const tr = map.vertices[vIdx(tx + 1, ty + 1)];
      const ttl = map.vertices[vIdx(tx, ty + 2)];
      const ttr = map.vertices[vIdx(tx + 1, ty + 2)];

      const ae = Math.min(bl.layerHeight, ttl.layerHeight);
      const cf = Math.min(br.layerHeight, ttr.layerHeight);
      const levelDiffLeft = Math.abs(ttl.layerHeight - bl.layerHeight);
      const levelDiffRight = Math.abs(ttr.layerHeight - br.layerHeight);

      if (tl.layerHeight !== ae || tr.layerHeight !== cf) continue;
      if (levelDiffLeft > 1 || levelDiffRight > 1) continue;
      if (levelDiffLeft === 0 && levelDiffRight === 0) continue;

      const leftAllRamp = bl.isRamp && tl.isRamp && ttl.isRamp;
      const rightAllRamp = br.isRamp && tr.isRamp && ttr.isRamp;
      const leftNoneRamp = !bl.isRamp && !tl.isRamp && !ttl.isRamp;
      const rightNoneRamp = !br.isRamp && !tr.isRamp && !ttr.isRamp;

      const touchesSlope =
        (leftAllRamp && rightNoneRamp && tx > 0 && verticalSlopeAt[ty * width + (tx - 1)] === 1) ||
        (rightAllRamp && leftNoneRamp && tx + 1 < width && verticalSlopeAt[ty * width + (tx + 1)] === 1);

      if (touchesSlope) {
        const baseLayer = Math.min(ae, cf);
        const highIsNorth = ttl.layerHeight > bl.layerHeight || ttr.layerHeight > br.layerHeight;
        const charFor = (v: typeof bl) =>
          String.fromCharCode(
            (v.isRamp ? 76 /* 'L' */ : 65 /* 'A' */) +
              (v.layerHeight - baseLayer) * (v.isRamp ? -4 : 1)
          );
        const sig = charFor(ttl) + charFor(ttr) + charFor(br) + charFor(bl);
        const cliffTex =
          bl.cliffTexture < CLIFF_TEXTURE_NONE
            ? bl.cliffTexture
            : br.cliffTexture < CLIFF_TEXTURE_NONE
              ? br.cliffTexture
              : 0;

        const cliffWallOffsets: [number, number, number] = rightAllRamp
          ? [bl.layerHeight - baseLayer, tl.layerHeight - baseLayer, ttl.layerHeight - baseLayer]
          : [br.layerHeight - baseLayer, tr.layerHeight - baseLayer, ttr.layerHeight - baseLayer];

        ramps.push({
          tx,
          ty,
          orientation: 'vertical',
          kind: 'flank',
          baseLayer,
          highSide: highIsNorth ? 'north' : 'south',
          rampOnPositiveSide: rightAllRamp,
          signature: sig,
          cliffTexture: cliffTex,
          groundTexture: (rightAllRamp ? tl : tr).groundTexture,
          texTL: ttl.groundTexture,
          texTR: ttr.groundTexture,
          texBR: br.groundTexture,
          texBL: bl.groundTexture,
          midTexA: tl.groundTexture,
          midTexB: tr.groundTexture,
          cliffWallOffsets,
          cornerDevTL: getGroundHeightDeviation(ttl.groundHeight),
          cornerDevTR: getGroundHeightDeviation(ttr.groundHeight),
          cornerDevBR: getGroundHeightDeviation(br.groundHeight),
          cornerDevBL: getGroundHeightDeviation(bl.groundHeight),
          midDevA: getGroundHeightDeviation(tl.groundHeight),
          midDevB: getGroundHeightDeviation(tr.groundHeight),
        });
        rampOccupied[ty * width + tx] = 1;
        rampOccupied[(ty + 1) * width + tx] = 1;
        excludedGroundTiles.add(tileKey(tx, ty));
        excludedGroundTiles.add(tileKey(tx, ty + 1));
      }
    }
  }

  const horizontalSlopeAt = new Uint8Array(width * height);

  // 2a. Detect 2x1 Horizontal Ramp Slopes (spanning tx and tx+1, vertices at tx, tx+1, tx+2)
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width - 1; tx++) {
      if (rampOccupied[ty * width + tx] || rampOccupied[ty * width + (tx + 1)]) continue;

      const bl = map.vertices[vIdx(tx, ty)];
      const br = map.vertices[vIdx(tx + 1, ty)];
      const brr = map.vertices[vIdx(tx + 2, ty)];
      const tl = map.vertices[vIdx(tx, ty + 1)];
      const tr = map.vertices[vIdx(tx + 1, ty + 1)];
      const trr = map.vertices[vIdx(tx + 2, ty + 1)];

      const ae = Math.min(bl.layerHeight, brr.layerHeight);
      const bf = Math.min(tl.layerHeight, trr.layerHeight);
      const levelDiffBot = Math.abs(brr.layerHeight - bl.layerHeight);
      const levelDiffTop = Math.abs(trr.layerHeight - tl.layerHeight);

      if (br.layerHeight !== ae || tr.layerHeight !== bf) continue;
      if (levelDiffBot > 1 || levelDiffTop > 1) continue;
      if (levelDiffBot === 0 && levelDiffTop === 0) continue;

      const botAllRamp = bl.isRamp && br.isRamp && brr.isRamp;
      const topAllRamp = tl.isRamp && tr.isRamp && trr.isRamp;

      if (botAllRamp && topAllRamp) {
        const baseLayer = Math.min(ae, bf);
        const highIsEast = brr.layerHeight > bl.layerHeight || trr.layerHeight > tl.layerHeight;
        const sig =
          (tl.layerHeight > baseLayer ? 'B' : 'A') +
          (trr.layerHeight > baseLayer ? 'B' : 'A') +
          (brr.layerHeight > baseLayer ? 'B' : 'A') +
          (bl.layerHeight > baseLayer ? 'B' : 'A');

        ramps.push({
          tx,
          ty,
          orientation: 'horizontal',
          kind: 'slope',
          baseLayer,
          highSide: highIsEast ? 'east' : 'west',
          rampOnPositiveSide: false,
          signature: sig,
          cliffTexture: bl.cliffTexture < CLIFF_TEXTURE_NONE ? bl.cliffTexture : 0,
          groundTexture: br.groundTexture,
          texTL: tl.groundTexture,
          texTR: trr.groundTexture,
          texBR: brr.groundTexture,
          texBL: bl.groundTexture,
          midTexA: br.groundTexture,
          midTexB: tr.groundTexture,
          cliffWallOffsets: [0, 0, 0],
          cornerDevTL: getGroundHeightDeviation(tl.groundHeight),
          cornerDevTR: getGroundHeightDeviation(trr.groundHeight),
          cornerDevBR: getGroundHeightDeviation(brr.groundHeight),
          cornerDevBL: getGroundHeightDeviation(bl.groundHeight),
          midDevA: getGroundHeightDeviation(br.groundHeight),
          midDevB: getGroundHeightDeviation(tr.groundHeight),
        });
        rampOccupied[ty * width + tx] = 1;
        rampOccupied[ty * width + (tx + 1)] = 1;
        horizontalSlopeAt[ty * width + tx] = 1;
        excludedGroundTiles.add(tileKey(tx, ty));
        excludedGroundTiles.add(tileKey(tx + 1, ty));
      }
    }
  }

  // 2b. Detect 2x1 Horizontal Ramp Flanks strictly adjacent to an active horizontal slope
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width - 1; tx++) {
      if (rampOccupied[ty * width + tx] || rampOccupied[ty * width + (tx + 1)]) continue;

      const bl = map.vertices[vIdx(tx, ty)];
      const br = map.vertices[vIdx(tx + 1, ty)];
      const brr = map.vertices[vIdx(tx + 2, ty)];
      const tl = map.vertices[vIdx(tx, ty + 1)];
      const tr = map.vertices[vIdx(tx + 1, ty + 1)];
      const trr = map.vertices[vIdx(tx + 2, ty + 1)];

      const ae = Math.min(bl.layerHeight, brr.layerHeight);
      const bf = Math.min(tl.layerHeight, trr.layerHeight);
      const levelDiffBot = Math.abs(brr.layerHeight - bl.layerHeight);
      const levelDiffTop = Math.abs(trr.layerHeight - tl.layerHeight);

      if (br.layerHeight !== ae || tr.layerHeight !== bf) continue;
      if (levelDiffBot > 1 || levelDiffTop > 1) continue;
      if (levelDiffBot === 0 && levelDiffTop === 0) continue;

      const botAllRamp = bl.isRamp && br.isRamp && brr.isRamp;
      const topAllRamp = tl.isRamp && tr.isRamp && trr.isRamp;
      const botNoneRamp = !bl.isRamp && !br.isRamp && !brr.isRamp;
      const topNoneRamp = !tl.isRamp && !tr.isRamp && !trr.isRamp;

      const touchesSlope =
        (botAllRamp && topNoneRamp && ty > 0 && horizontalSlopeAt[(ty - 1) * width + tx] === 1) ||
        (topAllRamp && botNoneRamp && ty + 1 < height && horizontalSlopeAt[(ty + 1) * width + tx] === 1);

      if (touchesSlope) {
        const baseLayer = Math.min(ae, bf);
        const highIsEast = brr.layerHeight > bl.layerHeight || trr.layerHeight > tl.layerHeight;
        const charFor = (v: typeof bl) =>
          String.fromCharCode(
            (v.isRamp ? 76 : 65) + (v.layerHeight - baseLayer) * (v.isRamp ? -4 : 1)
          );
        const sig = charFor(tl) + charFor(trr) + charFor(brr) + charFor(bl);
        const cliffTex =
          bl.cliffTexture < CLIFF_TEXTURE_NONE
            ? bl.cliffTexture
            : tl.cliffTexture < CLIFF_TEXTURE_NONE
              ? tl.cliffTexture
              : 0;

        const cliffWallOffsets: [number, number, number] = topAllRamp
          ? [bl.layerHeight - baseLayer, br.layerHeight - baseLayer, brr.layerHeight - baseLayer]
          : [tl.layerHeight - baseLayer, tr.layerHeight - baseLayer, trr.layerHeight - baseLayer];

        ramps.push({
          tx,
          ty,
          orientation: 'horizontal',
          kind: 'flank',
          baseLayer,
          highSide: highIsEast ? 'east' : 'west',
          rampOnPositiveSide: topAllRamp,
          signature: sig,
          cliffTexture: cliffTex,
          groundTexture: (topAllRamp ? br : tr).groundTexture,
          texTL: tl.groundTexture,
          texTR: trr.groundTexture,
          texBR: brr.groundTexture,
          texBL: bl.groundTexture,
          midTexA: br.groundTexture,
          midTexB: tr.groundTexture,
          cliffWallOffsets,
          cornerDevTL: getGroundHeightDeviation(tl.groundHeight),
          cornerDevTR: getGroundHeightDeviation(trr.groundHeight),
          cornerDevBR: getGroundHeightDeviation(brr.groundHeight),
          cornerDevBL: getGroundHeightDeviation(bl.groundHeight),
          midDevA: getGroundHeightDeviation(br.groundHeight),
          midDevB: getGroundHeightDeviation(tr.groundHeight),
        });
        rampOccupied[ty * width + tx] = 1;
        rampOccupied[ty * width + (tx + 1)] = 1;
        excludedGroundTiles.add(tileKey(tx, ty));
        excludedGroundTiles.add(tileKey(tx + 1, ty));
      }
    }
  }

  // 3. All remaining non-flat tiles are 1x1 cliff tiles
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      if (rampOccupied[ty * width + tx]) continue;

      const corners = getTileCorners(map, tx, ty);
      if (!isCliffTile(corners)) continue;

      const baseLayer = Math.min(
        corners.tl.layerHeight,
        corners.tr.layerHeight,
        corners.br.layerHeight,
        corners.bl.layerHeight
      );

      const sig = getCliffSignature(
        corners.tl.layerHeight,
        corners.tr.layerHeight,
        corners.br.layerHeight,
        corners.bl.layerHeight
      );

      // Pick active cliffTexture from corners (preferring < 15)
      let cliffTex = corners.bl.cliffTexture;
      if (cliffTex >= CLIFF_TEXTURE_NONE) {
        const candidates = [corners.tl.cliffTexture, corners.tr.cliffTexture, corners.br.cliffTexture];
        cliffTex = candidates.find((c) => c < CLIFF_TEXTURE_NONE) ?? 0;
      }

      // Pick groundTexture from the highest corner so cliff top cap matches plateau
      const cornerList = [corners.tl, corners.tr, corners.br, corners.bl];
      let highestCorner = cornerList[0];
      for (const c of cornerList) {
        if (c.layerHeight > highestCorner.layerHeight) highestCorner = c;
      }

      cliffs.push({
        tx,
        ty,
        signature: sig,
        baseLayer,
        cliffTexture: cliffTex,
        cliffVariation: resolveCliffVariation(corners.bl.cliffVariation),
        topGroundTexture: highestCorner.groundTexture,
        texTL: corners.tl.groundTexture,
        texTR: corners.tr.groundTexture,
        texBR: corners.br.groundTexture,
        texBL: corners.bl.groundTexture,
        devTL: getGroundHeightDeviation(corners.tl.groundHeight),
        devTR: getGroundHeightDeviation(corners.tr.groundHeight),
        devBR: getGroundHeightDeviation(corners.br.groundHeight),
        devBL: getGroundHeightDeviation(corners.bl.groundHeight),
      });
      excludedGroundTiles.add(tileKey(tx, ty));
    }
  }

  return { cliffs, ramps, excludedGroundTiles };
}

/**
 * Computes the base world Z for a given integer layerHeight.
 */
export function layerToWorldZ(layerHeight: number): number {
  return ((layerHeight - BASE_LAYER_HEIGHT) * LAYER_HEIGHT_STEP) / 4;
}
