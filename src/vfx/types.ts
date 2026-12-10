/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { ElementType } from '../game/types';

export type VfxQualityPreset = 'auto' | 'low' | 'medium' | 'high';
export type ResolvedVfxQuality = 'low' | 'medium' | 'high';

export interface VfxPerformanceProfile {
  preset: VfxQualityPreset;
  resolved: ResolvedVfxQuality;
  isLowEndHardware: boolean;
  atlasSize: 512 | 1024;
  maxAdditiveParticles: number;
  maxAlphaParticles: number;
  maxRibbons: number;
  ribbonSegments: number;
  particleCountMultiplier: number;
  pixelRatioCap: number;
  enableHitStop: boolean;
  enableDynamicLights: boolean;
  enableScreenFlash: boolean;
  auraWispRateScale: number;
}

/**
 * Row indices inside the 8x8 Baked VFX Sprite Atlas.
 * Each row has 8 animation frames (col 0..7) or 8 distinct variants.
 */
export enum BakedAtlasRow {
  FireExplosion = 0,
  SlashArc = 1,
  LightningStrike = 2,
  WaterBurst = 3,
  NaturePetals = 4,
  WindVortex = 5,
  MagicSigil = 6,
  ImpactFlareSmoke = 7,
}

export type Wc3BlendMode = 'additive' | 'alpha';

export interface Wc3EmitterConfig {
  /** World origin */
  x: number;
  y: number;
  z: number;
  /** Emission count (for burst) or rate per second */
  count: number;
  blend: Wc3BlendMode;
  row: BakedAtlasRow;
  /** If true, animates columns 0..7 over lifetime; otherwise picks random column or fixedFrame */
  flipbook: boolean;
  fixedFrame?: number;
  /** Life span in seconds [min, max] */
  lifeMin: number;
  lifeMax: number;
  /** Initial speed [min, max] in world units/sec */
  speedMin: number;
  speedMax: number;
  /** Cone spread in radians from direction vector */
  spreadRad: number;
  /** Primary emission direction (normalized inside emitter) */
  dirX?: number;
  dirY?: number;
  dirZ?: number;
  /** Gravity along Z (negative pulls down, positive rises) */
  gravityZ: number;
  /** Velocity damping per second */
  drag: number;
  /** WC3 3-segment size ramp (start, mid, end) */
  sizeStart: number;
  sizeMid: number;
  sizeEnd: number;
  /** WC3 3-segment color ramp */
  colorStart: THREE.ColorRepresentation;
  colorMid: THREE.ColorRepresentation;
  colorEnd: THREE.ColorRepresentation;
  /** WC3 3-segment alpha ramp */
  alphaStart: number;
  alphaMid: number;
  alphaEnd: number;
  /** Initial spawn radius */
  spawnRadius?: number;
  /** Spin velocity range (rad/s) */
  spinMin?: number;
  spinMax?: number;
  /** Stretch billboard along velocity vector (WC3 Tail mode) */
  tailStretch?: number;
}

export interface ElementalReactionResult {
  id:
    | 'vaporizacion'
    | 'sobrecarga'
    | 'electrocargado'
    | 'quemadura'
    | 'florecimiento'
    | 'torbellino';
  label: string;
  colorHex: string;
  secondaryColorHex: string;
}

export interface CombatVfxCueInput {
  seq: number;
  kind: 'attack' | 'ultimate' | 'summon' | 'heal' | 'hatch';
  moveId: string;
  moveName: string;
  moveType: ElementType;
  attackerUnitId: string;
  attackerX: number;
  attackerY: number;
  isRuler: boolean;
  targets: Array<{
    unitId?: string;
    x: number;
    y: number;
    damage: number;
    effectiveness: number;
    angleZone: 'front' | 'flank' | 'back';
  }>;
}

export interface ScreenFlashState {
  color: string;
  opacity: number;
}

export interface ReactionBannerState {
  id: number;
  label: string;
  subtitle: string;
  colorHex: string;
}

export interface CustomHiveVfxOverride {
  id: string;
  name: string;
  sourceFile: string;
  /** Optional custom texture data URL (.blp / .tga / .png converted) for ground aura or sprite overlay */
  textureDataUrl?: string;
  /** Optional custom 3D model template (.mdx / .glb) */
  modelObject?: THREE.Object3D;
  /** Assigned slot: projectile, impact, or aura */
  role: 'projectile' | 'impact' | 'aura';
}

export interface VfxEngineMetrics {
  activeParticles: number;
  activeRibbons: number;
  activeSequences: number;
  quality: ResolvedVfxQuality;
  preset: VfxQualityPreset;
}
