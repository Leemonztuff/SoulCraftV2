/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pre-cooked ("sprites cocinados") procedural VFX sprite sheets & Warcraft III aura seals.
 * Renders all flipbooks once into a single GPU texture atlas so runtime particles need
 * zero procedural shader noise and minimal draw calls on low-end mobile GPUs.
 */

import * as THREE from 'three';
import { BakedAtlasRow } from './types';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;

export function getBakedAtlasUvRect(
  row: number,
  col: number,
  out: [number, number, number, number] = [0, 0, 0, 0]
): [number, number, number, number] {
  const safeRow = Math.max(0, Math.min(ATLAS_ROWS - 1, Math.floor(row)));
  const safeCol = Math.max(0, Math.min(ATLAS_COLS - 1, Math.floor(col)));
  const cellW = 1 / ATLAS_COLS;
  const cellH = 1 / ATLAS_ROWS;
  out[0] = safeCol * cellW;
  // CanvasTexture has flipY = true: canvas top (row 0) corresponds to v = 1 - cellH
  out[1] = 1 - (safeRow + 1) * cellH;
  out[2] = cellW;
  out[3] = cellH;
  return out;
}

function drawFireFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  const t = frame / 7;
  const coreRadius = r * (0.28 + t * 0.58);
  const grad = ctx.createRadialGradient(cx, cy, coreRadius * 0.08, cx, cy, coreRadius);
  if (t < 0.55) {
    grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
    grad.addColorStop(0.28, 'rgba(255, 215, 90, 0.95)');
    grad.addColorStop(0.65, 'rgba(249, 115, 22, 0.72)');
    grad.addColorStop(1, 'rgba(185, 28, 28, 0)');
  } else {
    const fade = 1 - (t - 0.55) / 0.45;
    grad.addColorStop(0, `rgba(254, 215, 170, ${0.75 * fade})`);
    grad.addColorStop(0.45, `rgba(234, 88, 12, ${0.6 * fade})`);
    grad.addColorStop(0.8, `rgba(120, 53, 15, ${0.3 * fade})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
  ctx.fill();

  // Tongue lobes for organic WC3 fireball silhouette
  const tongues = 6;
  for (let i = 0; i < tongues; i++) {
    const ang = (i / tongues) * Math.PI * 2 + frame * 0.45;
    const dist = coreRadius * (0.42 + 0.14 * Math.sin(i * 2.1 + frame));
    const tx = cx + Math.cos(ang) * dist;
    const ty = cy + Math.sin(ang) * dist;
    const lobeR = coreRadius * (0.34 - t * 0.1);
    const lGrad = ctx.createRadialGradient(tx, ty, 0, tx, ty, lobeR);
    lGrad.addColorStop(0, `rgba(255, 244, 180, ${0.75 * (1 - t * 0.65)})`);
    lGrad.addColorStop(0.6, `rgba(239, 68, 68, ${0.42 * (1 - t * 0.65)})`);
    lGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = lGrad;
    ctx.beginPath();
    ctx.arc(tx, ty, lobeR, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSlashArcFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  const t = frame / 7;
  const startAng = -Math.PI * 0.78 + t * 0.35;
  const endAng = Math.PI * 0.65 + t * 0.28;
  const alpha = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.95 + 0.12;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.3 + t * 0.5);

  // Outer glowing crescent
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, startAng, endAng, false);
  ctx.arc(-r * 0.14, 0, r * 0.62, endAng, startAng, true);
  ctx.closePath();

  const grad = ctx.createRadialGradient(r * 0.1, 0, r * 0.35, 0, 0, r * 0.9);
  grad.addColorStop(0, `rgba(255, 255, 255, ${0.15 * alpha})`);
  grad.addColorStop(0.65, `rgba(255, 255, 255, ${0.95 * alpha})`);
  grad.addColorStop(1, `rgba(226, 232, 240, ${0.2 * alpha})`);
  ctx.fillStyle = grad;
  ctx.fill();

  // Sharp inner blade core
  ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.lineWidth = Math.max(1.5, r * 0.08 * (1 - t * 0.5));
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, startAng + 0.15, endAng - 0.1, false);
  ctx.stroke();

  ctx.restore();
}

function drawLightningFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  const alpha = 1 - (frame / 7) * 0.55;
  ctx.save();
  ctx.translate(cx, cy);

  // Electric halo
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.82);
  halo.addColorStop(0, `rgba(255, 255, 255, ${0.85 * alpha})`);
  halo.addColorStop(0.4, `rgba(125, 211, 252, ${0.45 * alpha})`);
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
  ctx.fill();

  // Jagged branching bolts
  const branches = 3;
  for (let b = 0; b < branches; b++) {
    ctx.beginPath();
    let px = (b - 1) * r * 0.22;
    let py = -r * 0.82;
    ctx.moveTo(px, py);
    for (let s = 1; s <= 5; s++) {
      const jitter = Math.sin(frame * 3.7 + s * 2.9 + b * 1.7) * r * 0.24;
      px = (b - 1) * r * 0.14 + jitter;
      py = -r * 0.82 + (s / 5) * r * 1.64;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.65 * alpha})`;
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWaterFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  const t = frame / 7;
  const alpha = 1 - t * 0.72;
  const ringR = r * (0.3 + t * 0.56);

  // Splash ring
  const grad = ctx.createRadialGradient(cx, cy, ringR * 0.45, cx, cy, ringR);
  grad.addColorStop(0, 'rgba(224, 242, 254, 0)');
  grad.addColorStop(0.55, `rgba(56, 189, 248, ${0.65 * alpha})`);
  grad.addColorStop(0.82, `rgba(224, 242, 254, ${0.95 * alpha})`);
  grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.fill();

  // Droplets radiating outward
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + frame * 0.25;
    const dist = r * (0.28 + t * 0.55);
    const dx = cx + Math.cos(ang) * dist;
    const dy = cy + Math.sin(ang) * dist;
    ctx.fillStyle = `rgba(240, 249, 255, ${0.9 * alpha})`;
    ctx.beginPath();
    ctx.ellipse(dx, dy, r * 0.11, r * 0.06, ang, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawNaturePetalFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  const angle = (frame / 8) * Math.PI * 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Soft pollen glow
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.65);
  glow.addColorStop(0, 'rgba(236, 253, 245, 0.85)');
  glow.addColorStop(0.45, 'rgba(74, 222, 128, 0.4)');
  glow.addColorStop(1, 'rgba(22, 163, 74, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
  ctx.fill();

  // Stylized leaf / petal silhouette
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.72);
  ctx.quadraticCurveTo(r * 0.45, -r * 0.15, 0, r * 0.72);
  ctx.quadraticCurveTo(-r * 0.45, -r * 0.15, 0, -r * 0.72);
  ctx.closePath();

  const leafGrad = ctx.createLinearGradient(0, -r * 0.72, 0, r * 0.72);
  leafGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  leafGrad.addColorStop(0.5, 'rgba(134, 239, 172, 0.92)');
  leafGrad.addColorStop(1, 'rgba(22, 163, 74, 0.75)');
  ctx.fillStyle = leafGrad;
  ctx.fill();

  // Midrib vein
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55);
  ctx.lineTo(0, r * 0.55);
  ctx.stroke();

  ctx.restore();
}

function drawWindVortexFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  const t = frame / 7;
  const alpha = 1 - t * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(frame * 0.78);

  for (let arm = 0; arm < 3; arm++) {
    ctx.save();
    ctx.rotate((arm * Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.4 + t * 0.35), 0, Math.PI * 0.95);
    ctx.strokeStyle = `rgba(224, 242, 254, ${0.88 * alpha})`;
    ctx.lineWidth = Math.max(1.5, r * 0.11 * (1 - t * 0.45));
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawMagicSigilFrame(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, frame: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(frame * 0.35);

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.88);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 255, 255, 0.45)');
  glow.addColorStop(0.7, 'rgba(255, 255, 255, 0.12)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  ctx.fill();

  if (frame % 2 === 0) {
    // 4-point Genshin star crystal
    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.beginPath();
    const outer = r * 0.84;
    const inner = r * 0.16;
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? outer : inner;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    // Ornate rune ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = Math.max(1, r * 0.035);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * r * 0.72;
      const py = Math.sin(a) * r * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function drawImpactFlareSmokeFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  frame: number
): void {
  if (frame < 4) {
    // Frames 0..3: sharp impact flash / shockwave rings / cross burst
    const t = frame / 3;
    const ringR = r * (0.35 + t * 0.55);
    const alpha = 1 - t * 0.45;
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = Math.max(2, r * (0.16 - t * 0.09));
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.55);
    core.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    core.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Frames 4..7: soft billowing dust / smoke puff for alpha blend
    const t = (frame - 4) / 3;
    const puffR = r * (0.58 + t * 0.25);
    const alpha = 0.75 * (1 - t * 0.55);
    const grad = ctx.createRadialGradient(cx, cy, puffR * 0.1, cx, cy, puffR);
    grad.addColorStop(0, `rgba(241, 245, 249, ${alpha})`);
    grad.addColorStop(0.55, `rgba(148, 163, 184, ${alpha * 0.65})`);
    grad.addColorStop(1, 'rgba(51, 65, 85, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, puffR, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function buildBakedVfxSpriteAtlas(atlasSize: 512 | 1024 = 512): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = atlasSize;
  canvas.height = atlasSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, atlasSize, atlasSize);
  const cellSize = atlasSize / ATLAS_COLS;
  const radius = cellSize * 0.46;

  for (let row = 0; row < ATLAS_ROWS; row++) {
    for (let col = 0; col < ATLAS_COLS; col++) {
      const cx = col * cellSize + cellSize * 0.5;
      const cy = row * cellSize + cellSize * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.rect(col * cellSize + 1, row * cellSize + 1, cellSize - 2, cellSize - 2);
      ctx.clip();

      switch (row) {
        case BakedAtlasRow.FireExplosion:
          drawFireFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.SlashArc:
          drawSlashArcFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.LightningStrike:
          drawLightningFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.WaterBurst:
          drawWaterFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.NaturePetals:
          drawNaturePetalFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.WindVortex:
          drawWindVortexFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.MagicSigil:
          drawMagicSigilFrame(ctx, cx, cy, radius, col);
          break;
        case BakedAtlasRow.ImpactFlareSmoke:
        default:
          drawImpactFlareSmokeFrame(ctx, cx, cy, radius, col);
          break;
      }
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a dedicated 2x2 Warcraft III / Genshin Magic Aura Seal sheet:
 * - [0,0] Solar / Sovereign Command Ring (Gold/White)
 * - [1,0] Elemental Mandala (6-point Star + Arcane Runes)
 * - [0,1] Tempest / Vortex Ring (Sweeping Wind Blades)
 * - [1,1] Blossom / Vitality Seal (Lotus Petals + Leaves)
 */
export function buildBakedAuraSealAtlas(size = 512): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cell = size / 2;
  const r = cell * 0.44;

  const drawSealBase = (cx: number, cy: number, variant: number) => {
    ctx.save();
    ctx.translate(cx, cy);

    // Outer aura ring glow
    const grad = ctx.createRadialGradient(0, 0, r * 0.45, 0, 0, r);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.68, 'rgba(255,255,255,0.22)');
    grad.addColorStop(0.86, 'rgba(255,255,255,0.82)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(2, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = Math.max(1.5, r * 0.025);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
    ctx.stroke();

    if (variant === 0) {
      // Sovereign 8-point crown seal
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64);
        ctx.lineTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94);
        ctx.stroke();
      }
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const x = Math.cos(a) * r * 0.64;
        const y = Math.sin(a) * r * 0.64;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (variant === 1) {
      // Elemental 6-point hexagram + inner sigil
      for (let tri = 0; tri < 2; tri++) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + tri * (Math.PI / 3);
          const x = Math.cos(a) * r * 0.82;
          const y = Math.sin(a) * r * 0.82;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
    } else if (variant === 2) {
      // Tempest arcs
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.74, a, a + 0.85);
        ctx.lineWidth = Math.max(2, r * 0.06);
        ctx.stroke();
      }
    } else {
      // Lotus / Nature petal ring
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(r * 0.48, 0);
        ctx.quadraticCurveTo(r * 0.7, r * 0.18, r * 0.88, 0);
        ctx.quadraticCurveTo(r * 0.7, -r * 0.18, r * 0.48, 0);
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.fill();
        ctx.restore();
      }
    }

    // Rune tick marks around outer band
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.fillRect(
        Math.cos(a) * r * 0.74 - r * 0.02,
        Math.sin(a) * r * 0.74 - r * 0.02,
        r * 0.04,
        r * 0.04
      );
    }

    ctx.restore();
  };

  drawSealBase(cell * 0.5, cell * 0.5, 0);
  drawSealBase(cell * 1.5, cell * 0.5, 1);
  drawSealBase(cell * 0.5, cell * 1.5, 2);
  drawSealBase(cell * 1.5, cell * 1.5, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
