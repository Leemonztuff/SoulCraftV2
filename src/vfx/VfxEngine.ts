/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dedicated Genshin Impact x Warcraft III Combat VFX Engine.
 * Orchestrates multi-stage attack choreography, baked sprite flipbooks,
 * ribbon trails, 3D elemental meshes/bolts/slashes, hit-stop, screen flash,
 * elemental reactions, and adaptive low-end mobile scaling.
 */

import * as THREE from 'three';
import { MOVES_DB } from '../game/pokedexData';
import { ElementType } from '../game/types';
import { buildBakedAuraSealAtlas, buildBakedVfxSpriteAtlas } from './bakedAtlas';
import {
  loadSavedVfxQualityPreset,
  resolveVfxPerformanceProfile,
  saveVfxQualityPreset,
} from './performance';
import {
  BakedAtlasRow,
  CombatVfxCueInput,
  CustomHiveVfxOverride,
  ElementalReactionResult,
  ReactionBannerState,
  ScreenFlashState,
  VfxEngineMetrics,
  VfxPerformanceProfile,
  VfxQualityPreset,
} from './types';
import {
  RibbonHandle,
  Wc3AuraSystem,
  Wc3ParticlePool,
  Wc3RibbonPool,
  getElementVisualTheme,
} from './wc3Emitters';

// Zero-GC math scratch
const _dir = new THREE.Vector3();

function computeElementalReaction(
  existing: ElementType | undefined,
  incoming: ElementType
): ElementalReactionResult | null {
  if (!existing || existing === incoming || existing === 'Normal' || incoming === 'Normal') {
    return null;
  }
  const pair = new Set<ElementType>([existing, incoming]);

  if (pair.has('Fuego') && pair.has('Agua')) {
    return {
      id: 'vaporizacion',
      label: '¡VAPORIZACIÓN!',
      colorHex: '#fb923c',
      secondaryColorHex: '#bae6fd',
    };
  }
  if (pair.has('Fuego') && pair.has('Eléctrico')) {
    return {
      id: 'sobrecarga',
      label: '¡SOBRECARGA!',
      colorHex: '#f43f5e',
      secondaryColorHex: '#fde047',
    };
  }
  if (pair.has('Agua') && pair.has('Eléctrico')) {
    return {
      id: 'electrocargado',
      label: '¡ELECTROCARGADO!',
      colorHex: '#a855f7',
      secondaryColorHex: '#38bdf8',
    };
  }
  if (pair.has('Fuego') && pair.has('Planta')) {
    return {
      id: 'quemadura',
      label: '¡QUEMADURA!',
      colorHex: '#ea580c',
      secondaryColorHex: '#84cc16',
    };
  }
  if (pair.has('Agua') && pair.has('Planta')) {
    return {
      id: 'florecimiento',
      label: '¡FLORECIMIENTO!',
      colorHex: '#10b981',
      secondaryColorHex: '#bef264',
    };
  }
  if (pair.has('Volador')) {
    return {
      id: 'torbellino',
      label: '¡TORBELLINO!',
      colorHex: '#38bdf8',
      secondaryColorHex: '#e0f2fe',
    };
  }
  return null;
}

interface TransientMeshFx {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  kind: 'ring' | 'slash' | 'bolt' | 'seal' | 'pillar' | 'dome' | 'star';
  startScale: number;
  endScale: number;
  spinSpeed: number;
  materials: THREE.Material[];
  disposeGeometry: boolean;
}

interface ActiveProjectile {
  mesh: THREE.Object3D;
  ribbon: RibbonHandle | null;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  arcHeight: number;
  age: number;
  duration: number;
  element: ElementType;
  trailTimer: number;
  onArrive: () => void;
  disposeMaterials: THREE.Material[];
  disposeGeo: boolean;
}

interface ScheduledBeat {
  delay: number;
  elapsed: number;
  fn: () => void;
}

export interface WorldPointResolver {
  (gx: number, gy: number): { x: number; y: number; z: number };
}

export class VfxEngine {
  public readonly group = new THREE.Group();
  private readonly transientGroup = new THREE.Group();
  private readonly projectileGroup = new THREE.Group();

  private profile: VfxPerformanceProfile;
  private atlasTex: THREE.CanvasTexture | null;
  private auraAtlasTex: THREE.CanvasTexture | null;
  private particlePool: Wc3ParticlePool;
  private ribbonPool: Wc3RibbonPool;
  public readonly auraSystem: Wc3AuraSystem;

  private transientFx: TransientMeshFx[] = [];
  private projectiles: ActiveProjectile[] = [];
  private scheduledBeats: ScheduledBeat[] = [];
  private unitElementMarks = new Map<string, ElementType>();

  // Shared geometries for zero-allocation transient FX
  private readonly sharedRingGeo = new THREE.RingGeometry(24, 34, 28);
  private readonly sharedSealPlaneGeo = new THREE.PlaneGeometry(165, 165);
  private readonly sharedSlashGeo = new THREE.RingGeometry(34, 62, 20, 1, -Math.PI * 0.45, Math.PI * 0.9);
  private readonly sharedSphereGeo = new THREE.IcosahedronGeometry(14, 1);
  private readonly sharedPillarGeo = new THREE.CylinderGeometry(18, 32, 240, 12, 1, true);
  private readonly sharedStarGeo = new THREE.OctahedronGeometry(26, 0);

  // Camera / screen-level dramatic feedback consumed by BattleArenaLayer & TerrainScene
  private pendingCameraShake = 0;
  private pendingHitStop = 0;
  private pendingCameraPunch = 0;
  private screenFlash: ScreenFlashState = { color: '#ffffff', opacity: 0 };
  private domeEclipseAlpha = 0;
  private reactionBanner: ReactionBannerState | null = null;
  private reactionBannerTimer = 0;
  private reactionSeq = 1;
  private flashLight: THREE.PointLight | null = null;
  private flashLightTimer = 0;

  // Custom Hive Workshop overrides
  private customProjectileOverride: CustomHiveVfxOverride | null = null;
  private customImpactOverride: CustomHiveVfxOverride | null = null;
  private customAuraOverride: CustomHiveVfxOverride | null = null;
  private customAuraTex: THREE.Texture | null = null;

  constructor(isSoftwareGl = false) {
    this.profile = resolveVfxPerformanceProfile(loadSavedVfxQualityPreset(), isSoftwareGl);
    this.atlasTex = buildBakedVfxSpriteAtlas(this.profile.atlasSize);
    this.auraAtlasTex = buildBakedAuraSealAtlas(this.profile.atlasSize === 1024 ? 512 : 256);

    this.particlePool = new Wc3ParticlePool(this.atlasTex, this.profile);
    this.ribbonPool = new Wc3RibbonPool(this.profile);
    this.auraSystem = new Wc3AuraSystem(this.auraAtlasTex);

    this.sharedPillarGeo.rotateX(Math.PI / 2);
    this.sharedPillarGeo.translate(0, 0, 120);

    if (this.profile.enableDynamicLights) {
      this.flashLight = new THREE.PointLight('#fbbf24', 0, 950, 1.5);
      this.group.add(this.flashLight);
    }

    this.group.add(
      this.auraSystem.group,
      this.transientGroup,
      this.ribbonPool.group,
      this.projectileGroup,
      this.particlePool.group
    );
  }

  public getProfile(): VfxPerformanceProfile {
    return this.profile;
  }

  public getMetrics(): VfxEngineMetrics {
    return {
      activeParticles: this.particlePool.activeParticleCount,
      activeRibbons: this.ribbonPool.activeRibbonCount,
      activeSequences: this.projectiles.length + this.scheduledBeats.length + this.transientFx.length,
      quality: this.profile.resolved,
      preset: this.profile.preset,
    };
  }

  public setQualityPreset(preset: VfxQualityPreset, isSoftwareGl = false): VfxPerformanceProfile {
    saveVfxQualityPreset(preset);
    const nextProfile = resolveVfxPerformanceProfile(preset, isSoftwareGl);
    const atlasChanged = nextProfile.atlasSize !== this.profile.atlasSize;
    this.profile = nextProfile;

    if (atlasChanged) {
      this.atlasTex?.dispose();
      this.atlasTex = buildBakedVfxSpriteAtlas(nextProfile.atlasSize);
    }
    this.particlePool.rebuildForProfile(this.atlasTex, nextProfile);
    this.ribbonPool.rebuildForProfile(nextProfile);

    if (nextProfile.enableDynamicLights && !this.flashLight) {
      this.flashLight = new THREE.PointLight('#fbbf24', 0, 950, 1.5);
      this.group.add(this.flashLight);
    } else if (!nextProfile.enableDynamicLights && this.flashLight) {
      this.group.remove(this.flashLight);
      this.flashLight.dispose();
      this.flashLight = null;
    }

    return nextProfile;
  }

  public applyCustomHiveOverride(override: CustomHiveVfxOverride | null, role: 'projectile' | 'impact' | 'aura'): void {
    if (role === 'projectile') {
      this.customProjectileOverride = override;
    } else if (role === 'impact') {
      this.customImpactOverride = override;
    } else {
      this.customAuraOverride = override;
      if (this.customAuraTex) {
        this.customAuraTex.dispose();
        this.customAuraTex = null;
      }
      if (override?.textureDataUrl && typeof document !== 'undefined') {
        const tex = new THREE.TextureLoader().load(override.textureDataUrl);
        tex.colorSpace = THREE.SRGBColorSpace;
        this.customAuraTex = tex;
        this.auraSystem.setCustomAuraTexture(tex);
      } else {
        this.auraSystem.setCustomAuraTexture(null);
      }
    }
  }

  public getCustomOverrides(): {
    projectile: CustomHiveVfxOverride | null;
    impact: CustomHiveVfxOverride | null;
    aura: CustomHiveVfxOverride | null;
  } {
    return {
      projectile: this.customProjectileOverride,
      impact: this.customImpactOverride,
      aura: this.customAuraOverride,
    };
  }

  public consumeCameraShake(): number {
    const v = this.pendingCameraShake;
    this.pendingCameraShake = 0;
    return v;
  }

  public consumeHitStop(): number {
    const v = this.pendingHitStop;
    this.pendingHitStop = 0;
    return v;
  }

  public consumeCameraPunch(): number {
    const v = this.pendingCameraPunch;
    this.pendingCameraPunch = 0;
    return v;
  }

  public getScreenFlash(): ScreenFlashState {
    return this.screenFlash;
  }

  public getDomeEclipseAlpha(): number {
    return this.domeEclipseAlpha;
  }

  public getReactionBanner(): ReactionBannerState | null {
    return this.reactionBanner;
  }

  public clearMarks(): void {
    this.unitElementMarks.clear();
  }

  public clearAllActiveVfx(): void {
    this.particlePool.clear();
    this.ribbonPool.clear();
    this.scheduledBeats = [];
    for (const p of this.projectiles) {
      this.projectileGroup.remove(p.mesh);
      for (const m of p.disposeMaterials) m.dispose();
    }
    this.projectiles = [];
    for (const fx of this.transientFx) {
      this.transientGroup.remove(fx.mesh);
      for (const m of fx.materials) m.dispose();
    }
    this.transientFx = [];
    this.screenFlash.opacity = 0;
    this.domeEclipseAlpha = 0;
    this.reactionBanner = null;
  }

  // --------------------------------------------------------------------------
  // Choreography Entry Point
  // --------------------------------------------------------------------------

  public playCue(cue: CombatVfxCueInput, resolvePos: WorldPointResolver): void {
    const origin = resolvePos(cue.attackerX, cue.attackerY);
    const theme = getElementVisualTheme(cue.moveType);

    if (cue.kind === 'heal') {
      const targetPos = cue.targets[0] ? resolvePos(cue.targets[0].x, cue.targets[0].y) : origin;
      this.spawnHealSequence(origin, targetPos);
      return;
    }

    if (cue.kind === 'summon' || cue.kind === 'hatch') {
      const targetPos = cue.targets[0] ? resolvePos(cue.targets[0].x, cue.targets[0].y) : origin;
      this.spawnSummonSequence(origin, targetPos, cue.kind === 'hatch');
      return;
    }

    if (cue.kind === 'ultimate') {
      const targetPos = cue.targets[0] ? resolvePos(cue.targets[0].x, cue.targets[0].y) : origin;
      this.spawnUltimateSequence(origin, targetPos, cue, resolvePos);
      return;
    }

    // Standard Attack Choreography (Windup -> Delivery -> Genshin Impact -> Elemental Reaction)
    const moveDef = MOVES_DB[cue.moveId];
    const isRanged = (moveDef?.range ?? 1) >= 2;
    const isLightning = cue.moveType === 'Eléctrico' || cue.moveId === 'sobrecarga';

    // Stage 1: Caster Magic Seal & Charge Burst
    this.spawnMagicSeal(origin.x, origin.y, origin.z + 4, theme.primary, 0.42, 0.45, 1.12);
    this.particlePool.spawnBurst({
      x: origin.x,
      y: origin.y,
      z: origin.z + 28,
      count: 14,
      blend: 'additive',
      row: theme.row,
      flipbook: true,
      lifeMin: 0.28,
      lifeMax: 0.48,
      speedMin: 55,
      speedMax: 135,
      spreadRad: Math.PI * 0.7,
      dirZ: 0.8,
      gravityZ: 45,
      drag: 1.8,
      sizeStart: 16,
      sizeMid: 26,
      sizeEnd: 6,
      colorStart: '#ffffff',
      colorMid: theme.primary,
      colorEnd: theme.secondary,
      alphaStart: 0.95,
      alphaMid: 0.75,
      alphaEnd: 0,
      spawnRadius: 18,
    });

    for (const target of cue.targets) {
      const tPos = resolvePos(target.x, target.y);
      const isHeavy =
        target.effectiveness > 1 || target.angleZone !== 'front' || target.damage >= 14;

      if (isLightning) {
        // Immediate jagged bolt + delayed secondary thunderclap
        this.spawnLightningBolt(
          origin.x,
          origin.y,
          origin.z + 42,
          tPos.x,
          tPos.y,
          tPos.z + 36,
          theme.secondary,
          0.34
        );
        this.schedule(0.11, () => {
          this.spawnLightningBolt(
            tPos.x + (Math.random() - 0.5) * 40,
            tPos.y + (Math.random() - 0.5) * 40,
            tPos.z + 320,
            tPos.x,
            tPos.y,
            tPos.z + 20,
            theme.primary,
            0.3
          );
          this.triggerImpactMoment(tPos, cue.moveType, target, isHeavy);
        });
      } else if (isRanged) {
        this.launchElementalProjectile(
          origin.x,
          origin.y,
          origin.z + 38,
          tPos.x,
          tPos.y,
          tPos.z + 34,
          cue.moveType,
          () => this.triggerImpactMoment(tPos, cue.moveType, target, isHeavy)
        );
      } else {
        // Melee Genshin Slash Choreography
        this.spawnSlashArc(origin, tPos, theme.primary, 0.34, 0.35);
        this.schedule(0.09, () => {
          this.spawnSlashArc(origin, tPos, theme.secondary, 0.32, -0.55);
          this.triggerImpactMoment(tPos, cue.moveType, target, isHeavy);
        });
      }
    }
  }

  private triggerImpactMoment(
    pos: { x: number; y: number; z: number },
    element: ElementType,
    target: CombatVfxCueInput['targets'][number],
    isHeavy: boolean
  ): void {
    const theme = getElementVisualTheme(element);

    // 1. Hit-stop & Camera Punch / Shake & Screen Flash
    if (this.profile.enableHitStop) {
      this.pendingHitStop = Math.max(this.pendingHitStop, isHeavy ? 0.068 : 0.036);
    }
    this.pendingCameraShake = Math.min(1.0, this.pendingCameraShake + (isHeavy ? 0.85 : 0.52));
    this.pendingCameraPunch = Math.max(this.pendingCameraPunch, isHeavy ? 1.0 : 0.55);

    if (this.profile.enableScreenFlash) {
      this.screenFlash.color = theme.primary;
      this.screenFlash.opacity = Math.max(this.screenFlash.opacity, isHeavy ? 0.34 : 0.2);
    }

    if (this.flashLight) {
      this.flashLight.position.set(pos.x, pos.y, pos.z + 90);
      this.flashLight.color.set(theme.primary);
      this.flashLight.intensity = isHeavy ? 5.5 : 3.4;
      this.flashLightTimer = 0.26;
    }

    // 2. Genshin 4-point Impact Star + Shockwave Ring + Ground Sigil
    this.spawnImpactStar(pos.x, pos.y, pos.z + 36, theme.secondary, isHeavy ? 1.55 : 1.05);
    this.spawnShockwaveRing(pos.x, pos.y, pos.z + 6, theme.primary, 0.55, 0.65, isHeavy ? 3.2 : 2.35);
    this.spawnShockwaveRing(pos.x, pos.y, pos.z + 9, '#ffffff', 0.35, 0.45, isHeavy ? 2.1 : 1.5);

    // Custom Hive Workshop Impact 3D Model if assigned
    if (this.customImpactOverride?.modelObject) {
      const clone = this.customImpactOverride.modelObject.clone();
      clone.position.set(pos.x, pos.y, pos.z + 10);
      clone.scale.setScalar(2.4);
      this.transientGroup.add(clone);
      this.transientFx.push({
        mesh: clone,
        age: 0,
        duration: 0.65,
        kind: 'dome',
        startScale: 1.2,
        endScale: 3.1,
        spinSpeed: 2.8,
        materials: [],
        disposeGeometry: false,
      });
    }

    // 3. Layered Baked Sprite Explosion (Core + Radial Sparks + Alpha Smoke)
    this.particlePool.spawnBurst({
      x: pos.x,
      y: pos.y,
      z: pos.z + 34,
      count: isHeavy ? 24 : 15,
      blend: 'additive',
      row: theme.row,
      flipbook: true,
      lifeMin: 0.32,
      lifeMax: 0.62,
      speedMin: 80,
      speedMax: isHeavy ? 290 : 210,
      spreadRad: Math.PI * 0.9,
      dirZ: 0.55,
      gravityZ: element === 'Fuego' || element === 'Volador' ? 95 : -210,
      drag: 2.1,
      sizeStart: isHeavy ? 28 : 22,
      sizeMid: isHeavy ? 52 : 38,
      sizeEnd: 8,
      colorStart: '#ffffff',
      colorMid: theme.primary,
      colorEnd: theme.secondary,
      alphaStart: 1.0,
      alphaMid: 0.85,
      alphaEnd: 0,
      spawnRadius: 16,
      tailStretch: element === 'Eléctrico' || element === 'Fuego' ? 1.4 : 0.6,
    });

    // High-speed directional spark needles (WC3 Tail mode)
    this.particlePool.spawnBurst({
      x: pos.x,
      y: pos.y,
      z: pos.z + 32,
      count: isHeavy ? 22 : 12,
      blend: 'additive',
      row: BakedAtlasRow.MagicSigil,
      flipbook: false,
      fixedFrame: 0,
      lifeMin: 0.22,
      lifeMax: 0.44,
      speedMin: 180,
      speedMax: 420,
      spreadRad: Math.PI * 0.85,
      dirZ: 0.45,
      gravityZ: -260,
      drag: 1.4,
      sizeStart: 14,
      sizeMid: 18,
      sizeEnd: 3,
      colorStart: '#ffffff',
      colorMid: theme.secondary,
      colorEnd: theme.primary,
      alphaStart: 1.0,
      alphaMid: 0.9,
      alphaEnd: 0,
      spawnRadius: 8,
      tailStretch: 2.2,
    });

    // Billowing smoke / dust cloud (Alpha blend)
    this.particlePool.spawnBurst({
      x: pos.x,
      y: pos.y,
      z: pos.z + 18,
      count: isHeavy ? 10 : 6,
      blend: 'alpha',
      row: BakedAtlasRow.ImpactFlareSmoke,
      flipbook: false,
      fixedFrame: 5,
      lifeMin: 0.5,
      lifeMax: 0.88,
      speedMin: 35,
      speedMax: 110,
      spreadRad: Math.PI * 0.65,
      dirZ: 0.7,
      gravityZ: 32,
      drag: 2.4,
      sizeStart: 28,
      sizeMid: 58,
      sizeEnd: 72,
      colorStart: '#cbd5e1',
      colorMid: '#64748b',
      colorEnd: '#1e293b',
      alphaStart: 0.45,
      alphaMid: 0.28,
      alphaEnd: 0,
      spawnRadius: 20,
    });

    // 4. Elemental Reaction Check (Genshin-style Resonance!)
    if (target.unitId) {
      const prevEl = this.unitElementMarks.get(target.unitId);
      const reaction = computeElementalReaction(prevEl, element);
      if (reaction) {
        this.unitElementMarks.delete(target.unitId);
        this.spawnReactionBurst(pos, reaction);
      } else if (element !== 'Normal') {
        this.unitElementMarks.set(target.unitId, element);
      }
    }
  }

  private spawnReactionBurst(
    pos: { x: number; y: number; z: number },
    reaction: ElementalReactionResult
  ): void {
    this.reactionBanner = {
      id: this.reactionSeq++,
      label: reaction.label,
      subtitle: 'Reacción Elemental',
      colorHex: reaction.colorHex,
    };
    this.reactionBannerTimer = 1.65;
    this.pendingCameraShake = Math.min(1.0, this.pendingCameraShake + 0.55);

    this.schedule(0.14, () => {
      this.spawnShockwaveRing(pos.x, pos.y, pos.z + 12, reaction.colorHex, 0.7, 0.6, 3.8);
      this.spawnMagicSeal(pos.x, pos.y, pos.z + 8, reaction.secondaryColorHex, 0.65, 0.55, 1.45);
      this.particlePool.spawnBurst({
        x: pos.x,
        y: pos.y,
        z: pos.z + 36,
        count: 28,
        blend: 'additive',
        row: BakedAtlasRow.MagicSigil,
        flipbook: false,
        fixedFrame: 0,
        lifeMin: 0.4,
        lifeMax: 0.78,
        speedMin: 120,
        speedMax: 340,
        spreadRad: Math.PI * 0.9,
        dirZ: 0.6,
        gravityZ: 30,
        drag: 1.5,
        sizeStart: 18,
        sizeMid: 34,
        sizeEnd: 6,
        colorStart: '#ffffff',
        colorMid: reaction.colorHex,
        colorEnd: reaction.secondaryColorHex,
        alphaStart: 1,
        alphaMid: 0.9,
        alphaEnd: 0,
        spawnRadius: 22,
        tailStretch: 1.5,
      });
    });
  }

  private spawnUltimateSequence(
    origin: { x: number; y: number; z: number },
    primaryTarget: { x: number; y: number; z: number },
    cue: CombatVfxCueInput,
    resolvePos: WorldPointResolver
  ): void {
    const theme = getElementVisualTheme(cue.moveType);
    this.domeEclipseAlpha = 0.92;
    this.pendingHitStop = this.profile.enableHitStop ? 0.11 : 0;
    this.pendingCameraShake = 1.0;
    this.pendingCameraPunch = 1.35;

    if (this.profile.enableScreenFlash) {
      this.screenFlash.color = theme.primary;
      this.screenFlash.opacity = 0.52;
    }

    this.reactionBanner = {
      id: this.reactionSeq++,
      label: cue.moveName.toUpperCase(),
      subtitle: '¡MAGIA DEFINITIVA!',
      colorHex: theme.primary,
    };
    this.reactionBannerTimer = 2.1;

    // Twin giant Magic Seals (caster + target epicenter)
    this.spawnMagicSeal(origin.x, origin.y, origin.z + 5, '#fde047', 1.15, 0.85, 1.45);
    this.spawnMagicSeal(primaryTarget.x, primaryTarget.y, primaryTarget.z + 5, theme.primary, 1.25, 1.15, 2.25);

    const targets = cue.targets.length > 0 ? cue.targets : [{ x: 3, y: 3, damage: 25, effectiveness: 1.5, angleZone: 'front' as const }];

    // Element-specific Genshin Elemental Burst
    if (cue.moveType === 'Fuego') {
      // Supernova Carmesí: 3 Sky Meteors + Magma Pillar
      for (let m = 0; m < 3; m++) {
        this.schedule(m * 0.16, () => {
          const t = targets[m % targets.length];
          const tp = resolvePos(t.x, t.y);
          this.launchElementalProjectile(
            tp.x + (m - 1) * 140,
            tp.y - 120,
            tp.z + 420,
            tp.x,
            tp.y,
            tp.z + 24,
            'Fuego',
            () => {
              this.spawnLightPillar(tp.x, tp.y, tp.z, '#f97316', 0.65, 1.4);
              this.triggerImpactMoment(tp, 'Fuego', t, true);
            },
            0.28
          );
        });
      }
    } else if (cue.moveType === 'Eléctrico') {
      // Juicio Voltáico: 5 Sky-to-Ground Thunderbolts + Lattice Shockwaves
      for (let b = 0; b < 5; b++) {
        this.schedule(b * 0.11, () => {
          const t = targets[b % targets.length];
          const tp = resolvePos(t.x, t.y);
          const ox = (Math.random() - 0.5) * 90;
          const oy = (Math.random() - 0.5) * 90;
          this.spawnLightningBolt(tp.x + ox, tp.y + oy, tp.z + 440, tp.x, tp.y, tp.z + 20, '#fef08a', 0.45);
          this.spawnLightPillar(tp.x, tp.y, tp.z, '#38bdf8', 0.42, 0.95);
          if (b === 2 || b === 4) {
            this.triggerImpactMoment(tp, 'Eléctrico', t, true);
          }
        });
      }
    } else if (cue.moveType === 'Agua') {
      // Maremoto Ancestral: Tidal Pillars + Concentric Hydro Rings
      for (let w = 0; w < 3; w++) {
        this.schedule(w * 0.17, () => {
          const t = targets[w % targets.length];
          const tp = resolvePos(t.x, t.y);
          this.spawnLightPillar(tp.x, tp.y, tp.z, '#0ea5e9', 0.72, 1.5);
          this.triggerImpactMoment(tp, 'Agua', t, true);
        });
      }
    } else if (cue.moveType === 'Planta') {
      // Génesis Esmeralda: Erupting Jade Spires + Petal Tempest
      for (let g = 0; g < 4; g++) {
        this.schedule(g * 0.13, () => {
          const t = targets[g % targets.length];
          const tp = resolvePos(t.x, t.y);
          this.spawnLightPillar(tp.x, tp.y, tp.z, '#22c55e', 0.78, 1.25);
          this.triggerImpactMoment(tp, 'Planta', t, true);
        });
      }
    } else {
      // Tempestad Celeste / Pulso del Alma: Converging Ribbons + Astral Supernova
      for (let k = 0; k < 4; k++) {
        this.schedule(k * 0.12, () => {
          const t = targets[k % targets.length];
          const tp = resolvePos(t.x, t.y);
          const ang = (k / 4) * Math.PI * 2;
          this.launchElementalProjectile(
            tp.x + Math.cos(ang) * 260,
            tp.y + Math.sin(ang) * 260,
            tp.z + 180,
            tp.x,
            tp.y,
            tp.z + 24,
            cue.moveType,
            () => {
              this.spawnLightPillar(tp.x, tp.y, tp.z, theme.primary, 0.6, 1.35);
              this.triggerImpactMoment(tp, cue.moveType, t, true);
            },
            0.26
          );
        });
      }
    }
  }

  private spawnHealSequence(
    origin: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number }
  ): void {
    this.spawnMagicSeal(target.x, target.y, target.z + 4, '#10b981', 0.85, 0.75, 1.25);
    this.spawnLightPillar(target.x, target.y, target.z, '#34d399', 0.65, 0.85);
    this.spawnShockwaveRing(origin.x, origin.y, origin.z + 6, '#34d399', 0.5, 0.5, 1.6);

    this.particlePool.spawnBurst({
      x: target.x,
      y: target.y,
      z: target.z + 12,
      count: 24,
      blend: 'additive',
      row: BakedAtlasRow.MagicSigil,
      flipbook: false,
      fixedFrame: 0,
      lifeMin: 0.55,
      lifeMax: 0.95,
      speedMin: 45,
      speedMax: 115,
      spreadRad: 0.5,
      dirZ: 1,
      gravityZ: 55,
      drag: 0.8,
      sizeStart: 14,
      sizeMid: 24,
      sizeEnd: 4,
      colorStart: '#ffffff',
      colorMid: '#34d399',
      colorEnd: '#fef08a',
      alphaStart: 0.9,
      alphaMid: 0.85,
      alphaEnd: 0,
      spawnRadius: 34,
    });
  }

  private spawnSummonSequence(
    origin: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number },
    isHatch: boolean
  ): void {
    const color = isHatch ? '#fbbf24' : '#10b981';
    this.spawnMagicSeal(target.x, target.y, target.z + 5, color, 0.9, 0.75, 1.35);
    this.spawnLightPillar(target.x, target.y, target.z, color, 0.65, 1.0);
    this.spawnShockwaveRing(target.x, target.y, target.z + 8, color, 0.6, 0.5, 2.4);

    if (!isHatch) {
      this.launchElementalProjectile(
        origin.x,
        origin.y,
        origin.z + 52,
        target.x,
        target.y,
        target.z + 30,
        'Planta',
        () => {
          this.spawnImpactStar(target.x, target.y, target.z + 34, '#fef08a', 1.2);
        },
        0.24
      );
    }

    this.particlePool.spawnBurst({
      x: target.x,
      y: target.y,
      z: target.z + 24,
      count: 26,
      blend: 'additive',
      row: BakedAtlasRow.MagicSigil,
      flipbook: false,
      fixedFrame: 1,
      lifeMin: 0.45,
      lifeMax: 0.85,
      speedMin: 60,
      speedMax: 160,
      spreadRad: Math.PI * 0.7,
      dirZ: 0.8,
      gravityZ: 40,
      drag: 1.4,
      sizeStart: 16,
      sizeMid: 28,
      sizeEnd: 6,
      colorStart: '#ffffff',
      colorMid: color,
      colorEnd: '#fde047',
      alphaStart: 1,
      alphaMid: 0.8,
      alphaEnd: 0,
      spawnRadius: 24,
    });
  }

  // --------------------------------------------------------------------------
  // 3D VFX Primitives (Slashes, Bolts, Projectiles, Seals, Pillars)
  // --------------------------------------------------------------------------

  private launchElementalProjectile(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    element: ElementType,
    onArrive: () => void,
    duration = 0.27
  ): void {
    const theme = getElementVisualTheme(element);
    const mats: THREE.Material[] = [];
    let mesh: THREE.Object3D;

    if (this.customProjectileOverride?.modelObject) {
      mesh = this.customProjectileOverride.modelObject.clone();
      mesh.scale.setScalar(1.3);
    } else {
      const grp = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const auraMat = new THREE.MeshBasicMaterial({
        color: theme.primary,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mats.push(coreMat, auraMat);
      const core = new THREE.Mesh(this.sharedSphereGeo, coreMat);
      core.scale.setScalar(0.65);
      const aura = new THREE.Mesh(this.sharedSphereGeo, auraMat);
      aura.scale.setScalar(1.28);
      grp.add(core, aura);
      mesh = grp;
    }

    mesh.position.set(sx, sy, sz);
    this.projectileGroup.add(mesh);

    const ribbon = this.ribbonPool.acquire(theme.primary, 24, 0.36);
    this.ribbonPool.pushPoint(ribbon, sx, sy, sz);

    const dist = Math.hypot(ex - sx, ey - sy);
    this.projectiles.push({
      mesh,
      ribbon,
      startX: sx,
      startY: sy,
      startZ: sz,
      endX: ex,
      endY: ey,
      endZ: ez,
      arcHeight: Math.min(110, dist * 0.22),
      age: 0,
      duration,
      element,
      trailTimer: 0,
      onArrive,
      disposeMaterials: mats,
      disposeGeo: false,
    });
  }

  private spawnSlashArc(
    origin: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number },
    colorHex: string,
    duration: number,
    rollRad: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sharedSlashGeo, mat);
    const yaw = Math.atan2(target.y - origin.y, target.x - origin.x);
    mesh.position.set(target.x, target.y, target.z + 36);
    mesh.rotation.set(rollRad, 0.25, yaw);
    mesh.scale.setScalar(0.85);
    this.transientGroup.add(mesh);
    this.transientFx.push({
      mesh,
      age: 0,
      duration,
      kind: 'slash',
      startScale: 0.85,
      endScale: 1.75,
      spinSpeed: rollRad >= 0 ? 5.5 : -5.5,
      materials: [mat],
      disposeGeometry: false,
    });

    // Also emit a flipbook slash arc particle for bright Genshin crescent sheen
    this.particlePool.spawnBurst({
      x: target.x,
      y: target.y,
      z: target.z + 38,
      count: 2,
      blend: 'additive',
      row: BakedAtlasRow.SlashArc,
      flipbook: true,
      lifeMin: 0.22,
      lifeMax: 0.34,
      speedMin: 10,
      speedMax: 30,
      spreadRad: 0.4,
      dirZ: 0.2,
      gravityZ: 0,
      drag: 1,
      sizeStart: 78,
      sizeMid: 112,
      sizeEnd: 96,
      colorStart: '#ffffff',
      colorMid: colorHex,
      colorEnd: colorHex,
      alphaStart: 0.95,
      alphaMid: 0.9,
      alphaEnd: 0,
    }, true);
  }

  private spawnLightningBolt(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    colorHex: string,
    duration: number
  ): void {
    const segments = 9;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const jitterAmp = i === 0 || i === segments ? 0 : 28 * Math.sin(t * Math.PI);
      pts.push(
        new THREE.Vector3(
          x0 + (x1 - x0) * t + (Math.random() - 0.5) * jitterAmp,
          y0 + (y1 - y0) * t + (Math.random() - 0.5) * jitterAmp,
          z0 + (z1 - z0) * t + (Math.random() - 0.5) * jitterAmp * 0.5
        )
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 14, 4.5, 5, false);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    this.transientGroup.add(mesh);
    this.transientFx.push({
      mesh,
      age: 0,
      duration,
      kind: 'bolt',
      startScale: 1,
      endScale: 1,
      spinSpeed: 0,
      materials: [mat],
      disposeGeometry: true,
    });
  }

  private spawnShockwaveRing(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    duration: number,
    startScale: number,
    endScale: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(this.sharedRingGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(startScale, startScale, 1);
    this.transientGroup.add(mesh);
    this.transientFx.push({
      mesh,
      age: 0,
      duration,
      kind: 'ring',
      startScale,
      endScale,
      spinSpeed: 0,
      materials: [mat],
      disposeGeometry: false,
    });
  }

  private spawnMagicSeal(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    duration: number,
    startScale: number,
    endScale: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.customAuraTex ?? this.auraAtlasTex,
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(this.sharedSealPlaneGeo, mat);
    // Use quadrant [1, 0] (hexagram) via UV or center full aura
    mesh.position.set(x, y, z);
    mesh.scale.set(startScale, startScale, 1);
    this.transientGroup.add(mesh);
    this.transientFx.push({
      mesh,
      age: 0,
      duration,
      kind: 'seal',
      startScale,
      endScale,
      spinSpeed: 2.2,
      materials: [mat],
      disposeGeometry: false,
    });
  }

  private spawnLightPillar(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    duration: number,
    scaleXY: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.sharedPillarGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(scaleXY, scaleXY, 1);
    this.transientGroup.add(mesh);
    this.transientFx.push({
      mesh,
      age: 0,
      duration,
      kind: 'pillar',
      startScale: scaleXY,
      endScale: scaleXY * 0.45,
      spinSpeed: 3.4,
      materials: [mat],
      disposeGeometry: false,
    });
  }

  private spawnImpactStar(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    scale = 1.0
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedStarGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(scale * 1.4, scale * 0.4, scale * 1.4);
    this.transientGroup.add(mesh);
    this.transientFx.push({
      mesh,
      age: 0,
      duration: 0.24,
      kind: 'star',
      startScale: scale * 1.4,
      endScale: 0.08,
      spinSpeed: 6.0,
      materials: [mat],
      disposeGeometry: false,
    });
  }

  private schedule(delay: number, fn: () => void): void {
    this.scheduledBeats.push({ delay, elapsed: 0, fn });
  }

  public emitAmbientEmitterParticle(
    x: number,
    y: number,
    z: number,
    element: ElementType,
    radius = 55,
    scale = 1.0
  ): void {
    const theme = getElementVisualTheme(element);
    this.particlePool.spawnBurst(
      {
        x,
        y,
        z,
        count: 1,
        blend: 'additive',
        row: theme.row,
        flipbook: true,
        lifeMin: 0.55,
        lifeMax: 1.05,
        speedMin: 28 * scale,
        speedMax: 78 * scale,
        spreadRad: 0.65,
        dirX: 0,
        dirY: 0,
        dirZ: 1,
        gravityZ: element === 'Fuego' || element === 'Volador' ? 42 : 12,
        drag: 1.1,
        sizeStart: 16 * scale,
        sizeMid: 28 * scale,
        sizeEnd: 6 * scale,
        colorStart: '#ffffff',
        colorMid: theme.primary,
        colorEnd: theme.secondary,
        alphaStart: 0.72,
        alphaMid: 0.85,
        alphaEnd: 0,
        spawnRadius: radius,
      },
      true
    );
  }

  public triggerWorldSpell(x: number, y: number, z: number, element: ElementType): void {
    const theme = getElementVisualTheme(element);
    this.spawnMagicSeal(x, y, z + 5, theme.primary, 0.78, 0.72, 1.45);
    this.spawnShockwaveRing(x, y, z + 10, theme.secondary, 0.55, 0.55, 2.75);
    this.spawnLightPillar(x, y, z, theme.primary, 0.58, 1.1);
    this.spawnImpactStar(x, y, z + 38, theme.secondary, 1.55);
    if (element === 'Eléctrico') {
      this.spawnLightningBolt(x, y, z + 360, x, y, z + 14, theme.secondary, 0.38);
    }
    this.particlePool.spawnBurst({
      x,
      y,
      z: z + 26,
      count: 34,
      blend: 'additive',
      row: theme.row,
      flipbook: true,
      lifeMin: 0.38,
      lifeMax: 0.78,
      speedMin: 80,
      speedMax: 240,
      spreadRad: Math.PI * 0.85,
      dirZ: 0.72,
      gravityZ: -65,
      drag: 1.65,
      sizeStart: 20,
      sizeMid: 38,
      sizeEnd: 8,
      colorStart: '#ffffff',
      colorMid: theme.primary,
      colorEnd: theme.secondary,
      alphaStart: 1.0,
      alphaMid: 0.85,
      alphaEnd: 0,
      spawnRadius: 34,
    });
    if (this.flashLight) {
      this.flashLight.position.set(x, y, z + 90);
      this.flashLight.color.set(theme.primary);
      this.flashLight.intensity = 4.2;
      this.flashLightTimer = 0.35;
    }
  }

  // --------------------------------------------------------------------------
  // Frame Update (Zero-GC Hot Path)
  // --------------------------------------------------------------------------

  public update(dt: number, timeSec: number, camera: THREE.Camera): boolean {
    let active = false;

    // 1. Decay screen flash & dome eclipse
    if (this.screenFlash.opacity > 0.004) {
      this.screenFlash.opacity = Math.max(0, this.screenFlash.opacity - dt * 1.65);
      active = true;
    } else {
      this.screenFlash.opacity = 0;
    }

    if (this.domeEclipseAlpha > 0.005) {
      this.domeEclipseAlpha = Math.max(0, this.domeEclipseAlpha - dt * 0.72);
      active = true;
    } else {
      this.domeEclipseAlpha = 0;
    }

    if (this.reactionBannerTimer > 0) {
      this.reactionBannerTimer = Math.max(0, this.reactionBannerTimer - dt);
      if (this.reactionBannerTimer === 0) {
        this.reactionBanner = null;
      }
      active = true;
    }

    if (this.flashLight && this.flashLightTimer > 0) {
      this.flashLightTimer = Math.max(0, this.flashLightTimer - dt);
      this.flashLight.intensity *= Math.exp(-9 * dt);
      if (this.flashLightTimer === 0) this.flashLight.intensity = 0;
      active = true;
    }

    // 2. Scheduled choreography beats
    for (let i = this.scheduledBeats.length - 1; i >= 0; i--) {
      const b = this.scheduledBeats[i];
      b.elapsed += dt;
      if (b.elapsed >= b.delay) {
        this.scheduledBeats.splice(i, 1);
        b.fn();
      }
      active = true;
    }

    // 3. Projectiles + WC3 Ribbon trails
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      const t = Math.min(1, p.age / p.duration);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const px = p.startX + (p.endX - p.startX) * ease;
      const py = p.startY + (p.endY - p.startY) * ease;
      const pz = p.startZ + (p.endZ - p.startZ) * ease + Math.sin(t * Math.PI) * p.arcHeight;

      p.mesh.position.set(px, py, pz);
      _dir.set(p.endX - px, p.endY - py, p.endZ - pz);
      if (_dir.lengthSq() > 1) {
        p.mesh.rotation.z = Math.atan2(_dir.y, _dir.x);
      }
      p.mesh.rotation.x += dt * 9;

      this.ribbonPool.pushPoint(p.ribbon, px, py, pz);

      p.trailTimer += dt;
      if (p.trailTimer >= 0.025) {
        p.trailTimer = 0;
        const theme = getElementVisualTheme(p.element);
        this.particlePool.spawnBurst({
          x: px,
          y: py,
          z: pz,
          count: 2,
          blend: 'additive',
          row: theme.row,
          flipbook: true,
          lifeMin: 0.2,
          lifeMax: 0.36,
          speedMin: 18,
          speedMax: 65,
          spreadRad: Math.PI * 0.7,
          dirZ: 0.4,
          gravityZ: 20,
          drag: 1.5,
          sizeStart: 18,
          sizeMid: 24,
          sizeEnd: 4,
          colorStart: '#ffffff',
          colorMid: theme.primary,
          colorEnd: theme.secondary,
          alphaStart: 0.9,
          alphaMid: 0.6,
          alphaEnd: 0,
          spawnRadius: 6,
        });
      }

      if (t >= 1) {
        this.ribbonPool.release(p.ribbon);
        this.projectileGroup.remove(p.mesh);
        for (const m of p.disposeMaterials) m.dispose();
        this.projectiles.splice(i, 1);
        p.onArrive();
      }
      active = true;
    }

    // 4. Transient 3D FX (Rings, Slashes, Seals, Pillars, Bolts)
    for (let i = this.transientFx.length - 1; i >= 0; i--) {
      const fx = this.transientFx[i];
      fx.age += dt;
      if (fx.age >= fx.duration) {
        this.transientGroup.remove(fx.mesh);
        for (const m of fx.materials) m.dispose();
        if (fx.disposeGeometry && (fx.mesh as THREE.Mesh).geometry) {
          (fx.mesh as THREE.Mesh).geometry.dispose();
        }
        this.transientFx.splice(i, 1);
        continue;
      }

      const t = fx.age / fx.duration;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const sc = fx.startScale + (fx.endScale - fx.startScale) * easeOut;

      if (fx.kind === 'pillar') {
        fx.mesh.scale.set(sc, sc, 1 + Math.sin(t * Math.PI) * 0.25);
        fx.mesh.rotation.z += fx.spinSpeed * dt;
      } else if (fx.kind === 'star') {
        fx.mesh.scale.set(sc, sc * 0.35, sc);
        fx.mesh.rotation.z += fx.spinSpeed * dt;
      } else if (fx.kind !== 'bolt') {
        fx.mesh.scale.set(sc, sc, fx.kind === 'dome' ? sc : 1);
        fx.mesh.rotation.z += fx.spinSpeed * dt;
      }

      const fadeAlpha = fx.kind === 'bolt' ? 1 - t * t : 1 - t;
      for (const mat of fx.materials) {
        if ('opacity' in mat) {
          (mat as THREE.MeshBasicMaterial).opacity = Math.max(0, fadeAlpha);
        }
      }
      active = true;
    }

    // 5. Unit Auras + Instanced Particles + Ribbons
    this.auraSystem.update(dt, timeSec, this.particlePool, this.profile.auraWispRateScale);
    const pCount = this.particlePool.update(dt, camera);
    const rCount = this.ribbonPool.update(dt, camera);

    if (pCount > 0 || rCount > 0) active = true;
    return active;
  }

  public dispose(): void {
    this.clearAllActiveVfx();
    this.auraSystem.dispose();
    this.particlePool.dispose();
    this.ribbonPool.dispose();
    this.atlasTex?.dispose();
    this.auraAtlasTex?.dispose();
    this.customAuraTex?.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSealPlaneGeo.dispose();
    this.sharedSlashGeo.dispose();
    this.sharedSphereGeo.dispose();
    this.sharedPillarGeo.dispose();
    this.sharedStarGeo.dispose();
    if (this.flashLight) {
      this.flashLight.dispose();
    }
  }
}
