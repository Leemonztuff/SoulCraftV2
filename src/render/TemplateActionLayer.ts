/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { sampleTerrainWorldZ } from '../game/maps';
import { disposeObject3DResources } from '../models/modelNormalizer';
import { TerrainMapData } from '../terrain/types';
import { FpsState, ZeldaState } from '../templates/types';
import { applyShadowFlags } from './engineEnvironment';

function makeStd(color: string, roughness = 0.6, metalness = 0.12, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...(emissive ? { emissive, emissiveIntensity } : {}),
  });
}

export class TemplateActionLayer {
  public readonly worldGroup = new THREE.Group();
  public readonly fpsViewmodelGroup = new THREE.Group();

  // Zelda 3D pools
  private zeldaHeroGroup: THREE.Group | null = null;
  private zeldaSwordPivot: THREE.Group | null = null;
  private zeldaSlashArc: THREE.Mesh | null = null;
  private zeldaShieldMesh: THREE.Mesh | null = null;
  private zeldaSwitchCrystal: THREE.Mesh | null = null;
  private zeldaChestLid: THREE.Mesh | null = null;
  private zeldaChestGlow: THREE.Mesh | null = null;
  private zeldaEnemyMeshes = new Map<string, THREE.Group>();
  private zeldaDestructibleMeshes = new Map<string, THREE.Group>();
  private zeldaPickupMeshes = new Map<string, THREE.Group>();
  private zeldaProjMeshes = new Map<string, THREE.Mesh>();

  // FPS 3D pools
  private fpsEnemyMeshes = new Map<string, THREE.Group>();
  private fpsBarrelMeshes = new Map<string, THREE.Group>();
  private fpsPickupMeshes = new Map<string, THREE.Group>();
  private fpsProjMeshes = new Map<string, THREE.Mesh>();
  private fpsMuzzleMesh: THREE.Mesh | null = null;
  private fpsMuzzleLight: THREE.PointLight | null = null;
  private fpsWeaponCoreMat: THREE.MeshStandardMaterial | null = null;
  private fpsWeaponBody: THREE.Group | null = null;

  private activeMode: 'none' | 'zelda_arpg' | 'fps_arena' = 'none';
  private shadowsEnabled = true;

  constructor() {
    this.worldGroup.name = 'TemplateActionWorldGroup';
    this.fpsViewmodelGroup.name = 'FpsViewmodelGroup';
    this.fpsViewmodelGroup.visible = false;
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    applyShadowFlags(this.worldGroup, enabled, enabled);
  }

  public clearAll(): void {
    this.activeMode = 'none';
    this.fpsViewmodelGroup.visible = false;

    const clearGroup = (grp: THREE.Group) => {
      while (grp.children.length > 0) {
        const child = grp.children[0];
        grp.remove(child);
        disposeObject3DResources(child);
      }
    };

    clearGroup(this.worldGroup);
    clearGroup(this.fpsViewmodelGroup);

    this.zeldaHeroGroup = null;
    this.zeldaSwordPivot = null;
    this.zeldaSlashArc = null;
    this.zeldaShieldMesh = null;
    this.zeldaSwitchCrystal = null;
    this.zeldaChestLid = null;
    this.zeldaChestGlow = null;
    this.zeldaEnemyMeshes.clear();
    this.zeldaDestructibleMeshes.clear();
    this.zeldaPickupMeshes.clear();
    this.zeldaProjMeshes.clear();

    this.fpsEnemyMeshes.clear();
    this.fpsBarrelMeshes.clear();
    this.fpsPickupMeshes.clear();
    this.fpsProjMeshes.clear();
    this.fpsMuzzleMesh = null;
    this.fpsMuzzleLight = null;
    this.fpsWeaponCoreMat = null;
    this.fpsWeaponBody = null;
  }

  private ensureZeldaBaseRig(state: ZeldaState, map: TerrainMapData): void {
    if (this.activeMode === 'zelda_arpg' && this.zeldaHeroGroup) return;
    this.clearAll();
    this.activeMode = 'zelda_arpg';

    // 1. Zelda Hero (Composite Z-up rig facing +X)
    const hero = new THREE.Group();
    const tunicMat = makeStd('#16a34a', 0.62, 0.06);
    const beltMat = makeStd('#78350f', 0.78, 0.15);
    const skinMat = makeStd('#f5cba7', 0.7, 0.02);
    const bladeMat = makeStd('#e0f2fe', 0.18, 0.85, '#38bdf8', 0.7);
    const hiltMat = makeStd('#f59e0b', 0.35, 0.75);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(16, 19, 36, 10), tunicMat);
    torso.rotation.x = Math.PI / 2;
    torso.position.z = 36;
    hero.add(torso);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 7, 10), beltMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.z = 26;
    hero.add(belt);

    const head = new THREE.Mesh(new THREE.SphereGeometry(14, 14, 12), skinMat);
    head.position.z = 64;
    hero.add(head);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(16, 30, 10), tunicMat);
    cap.rotation.x = -Math.PI / 2;
    cap.rotation.z = 0.25;
    cap.position.set(-10, 0, 74);
    hero.add(cap);

    // Shield on left arm (+Y side)
    const shieldBody = new THREE.Mesh(
      new THREE.BoxGeometry(6, 22, 26),
      makeStd('#1d4ed8', 0.38, 0.55)
    );
    shieldBody.position.set(12, 20, 38);
    hero.add(shieldBody);

    // Active energy shield dome
    this.zeldaShieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(46, 18, 14),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.28,
        wireframe: true,
      })
    );
    this.zeldaShieldMesh.position.z = 38;
    this.zeldaShieldMesh.visible = false;
    hero.add(this.zeldaShieldMesh);

    // Sword pivot
    this.zeldaSwordPivot = new THREE.Group();
    this.zeldaSwordPivot.position.set(8, -18, 38);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 6), hiltMat);
    hilt.position.set(14, 0, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(58, 6, 4), bladeMat);
    blade.position.set(46, 0, 0);
    this.zeldaSwordPivot.add(hilt, blade);
    hero.add(this.zeldaSwordPivot);

    // Sword Slash Crescent Mesh
    const slashGeo = new THREE.RingGeometry(48, 148, 22, 1, -1.15, 2.3);
    const slashMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.zeldaSlashArc = new THREE.Mesh(slashGeo, slashMat);
    this.zeldaSlashArc.position.z = 40;
    this.zeldaSlashArc.visible = false;
    hero.add(this.zeldaSlashArc);

    this.zeldaHeroGroup = hero;
    this.worldGroup.add(hero);

    // 2. Crystal Switch
    const switchGrp = new THREE.Group();
    const swZ = sampleTerrainWorldZ(map, state.switchX, state.switchY);
    switchGrp.position.set(state.switchX, state.switchY, swZ);
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 36, 22, 8),
      makeStd('#475569', 0.85, 0.1)
    );
    ped.rotation.x = Math.PI / 2;
    ped.position.z = 11;
    switchGrp.add(ped);

    this.zeldaSwitchCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(22, 0),
      makeStd('#f97316', 0.2, 0.5, '#fb923c', 1.1)
    );
    this.zeldaSwitchCrystal.position.z = 48;
    switchGrp.add(this.zeldaSwitchCrystal);
    this.worldGroup.add(switchGrp);

    // 3. Ancestral Treasure Chest
    const chestGrp = new THREE.Group();
    const chZ = sampleTerrainWorldZ(map, state.chestX, state.chestY);
    chestGrp.position.set(state.chestX, state.chestY, chZ);
    const baseBox = new THREE.Mesh(
      new THREE.BoxGeometry(64, 44, 32),
      makeStd('#78350f', 0.75, 0.2)
    );
    baseBox.position.z = 16;
    chestGrp.add(baseBox);

    this.zeldaChestLid = new THREE.Mesh(
      new THREE.BoxGeometry(66, 46, 16),
      makeStd('#f59e0b', 0.32, 0.82, '#fbbf24', 0.35)
    );
    this.zeldaChestLid.position.z = 38;
    chestGrp.add(this.zeldaChestLid);

    this.zeldaChestGlow = new THREE.Mesh(
      new THREE.RingGeometry(48, 66, 28),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    this.zeldaChestGlow.position.z = 5;
    chestGrp.add(this.zeldaChestGlow);
    this.worldGroup.add(chestGrp);

    applyShadowFlags(this.worldGroup, this.shadowsEnabled, this.shadowsEnabled);
  }

  public syncZelda(state: ZeldaState, map: TerrainMapData, timeSec: number): void {
    this.ensureZeldaBaseRig(state, map);

    if (this.zeldaHeroGroup) {
      const gz = sampleTerrainWorldZ(map, state.playerX, state.playerY);
      this.zeldaHeroGroup.position.set(state.playerX, state.playerY, gz);
      this.zeldaHeroGroup.rotation.set(0, 0, state.facingRad);

      if (this.zeldaShieldMesh) {
        this.zeldaShieldMesh.visible = state.shieldActive;
      }
      if (this.zeldaSwordPivot && this.zeldaSlashArc) {
        if (state.attackTimer > 0) {
          const progress = 1 - state.attackTimer / 0.24;
          this.zeldaSwordPivot.rotation.z = THREE.MathUtils.lerp(1.15, -1.25, progress);
          this.zeldaSlashArc.visible = true;
          this.zeldaSlashArc.rotation.z = THREE.MathUtils.lerp(0.5, -0.5, progress);
        } else {
          this.zeldaSwordPivot.rotation.z = -0.35;
          this.zeldaSlashArc.visible = false;
        }
      }
    }

    if (this.zeldaSwitchCrystal) {
      this.zeldaSwitchCrystal.rotation.z = timeSec * 1.8;
      this.zeldaSwitchCrystal.position.z = 48 + Math.sin(timeSec * 3.2) * 5;
      const mat = this.zeldaSwitchCrystal.material as THREE.MeshStandardMaterial;
      if (state.switchActivated) {
        mat.color.set('#34d399');
        mat.emissive.set('#10b981');
        mat.emissiveIntensity = 1.6;
      } else {
        mat.color.set('#f97316');
        mat.emissive.set('#fb923c');
        mat.emissiveIntensity = 1.1;
      }
    }

    if (this.zeldaChestLid && this.zeldaChestGlow) {
      const bossAlive = state.enemies.some((e) => e.kind === 'mage' && e.hp > 0);
      const unlocked = state.switchActivated && !bossAlive;
      this.zeldaChestGlow.visible = unlocked;
      this.zeldaChestLid.rotation.x = state.chestOpened ? -0.95 : 0;
      this.zeldaChestLid.position.z = state.chestOpened ? 50 : 38;
    }

    // Sync Enemies
    const activeEnemyIds = new Set<string>();
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      activeEnemyIds.add(enemy.id);
      let grp = this.zeldaEnemyMeshes.get(enemy.id);
      if (!grp) {
        grp = new THREE.Group();
        if (enemy.kind === 'slime') {
          const body = new THREE.Mesh(
            new THREE.SphereGeometry(28, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
            makeStd('#f97316', 0.25, 0.1, '#ea580c', 0.5)
          );
          body.rotation.x = Math.PI / 2;
          body.position.z = 6;
          grp.add(body);
        } else if (enemy.kind === 'knight') {
          const torso = new THREE.Mesh(
            new THREE.BoxGeometry(28, 34, 42),
            makeStd('#475569', 0.4, 0.72)
          );
          torso.position.z = 30;
          const helm = new THREE.Mesh(
            new THREE.ConeGeometry(16, 26, 6),
            makeStd('#991b1b', 0.45, 0.5, '#ef4444', 0.4)
          );
          helm.rotation.x = Math.PI / 2;
          helm.position.z = 62;
          const sword = new THREE.Mesh(
            new THREE.BoxGeometry(44, 6, 4),
            makeStd('#cbd5e1', 0.2, 0.85)
          );
          sword.position.set(24, -18, 34);
          grp.add(torso, helm, sword);
        } else {
          const robe = new THREE.Mesh(
            new THREE.ConeGeometry(24, 64, 10),
            makeStd('#581c87', 0.65, 0.15, '#9333ea', 0.45)
          );
          robe.rotation.x = Math.PI / 2;
          robe.position.z = 34;
          const orb = new THREE.Mesh(
            new THREE.OctahedronGeometry(14, 0),
            makeStd('#c084fc', 0.15, 0.4, '#a855f7', 1.4)
          );
          orb.position.z = 78;
          grp.add(robe, orb);
        }
        applyShadowFlags(grp, this.shadowsEnabled, this.shadowsEnabled);
        this.zeldaEnemyMeshes.set(enemy.id, grp);
        this.worldGroup.add(grp);
      }

      const ez = sampleTerrainWorldZ(map, enemy.x, enemy.y);
      const hop = enemy.kind === 'slime' ? Math.abs(Math.sin(timeSec * 5 + enemy.patrolOriginX)) * 14 : 0;
      grp.position.set(enemy.x, enemy.y, ez + hop);
      grp.rotation.set(0, 0, enemy.facingRad);
      const scaleFlash = enemy.hurtFlash > 0 ? 1.18 : 1.0;
      grp.scale.setScalar(scaleFlash);
    }
    for (const [id, grp] of this.zeldaEnemyMeshes) {
      if (!activeEnemyIds.has(id)) {
        this.worldGroup.remove(grp);
        disposeObject3DResources(grp);
        this.zeldaEnemyMeshes.delete(id);
      }
    }

    // Destructibles
    const activeDestIds = new Set<string>();
    for (const d of state.destructibles) {
      if (d.destroyed) continue;
      activeDestIds.add(d.id);
      let grp = this.zeldaDestructibleMeshes.get(d.id);
      if (!grp) {
        grp = new THREE.Group();
        if (d.kind === 'bush') {
          const m = new THREE.Mesh(
            new THREE.DodecahedronGeometry(26, 0),
            makeStd('#15803d', 0.85, 0.04)
          );
          m.position.z = 18;
          grp.add(m);
        } else {
          const m = new THREE.Mesh(
            new THREE.CylinderGeometry(16, 13, 30, 10),
            makeStd('#b45309', 0.72, 0.08)
          );
          m.rotation.x = Math.PI / 2;
          m.position.z = 15;
          grp.add(m);
        }
        const dz = sampleTerrainWorldZ(map, d.x, d.y);
        grp.position.set(d.x, d.y, dz);
        applyShadowFlags(grp, this.shadowsEnabled, this.shadowsEnabled);
        this.zeldaDestructibleMeshes.set(d.id, grp);
        this.worldGroup.add(grp);
      }
    }
    for (const [id, grp] of this.zeldaDestructibleMeshes) {
      if (!activeDestIds.has(id)) {
        this.worldGroup.remove(grp);
        disposeObject3DResources(grp);
        this.zeldaDestructibleMeshes.delete(id);
      }
    }

    // Pickups
    const activePickIds = new Set<string>();
    for (const p of state.pickups) {
      if (p.collected) continue;
      activePickIds.add(p.id);
      let grp = this.zeldaPickupMeshes.get(p.id);
      if (!grp) {
        grp = new THREE.Group();
        const col = p.kind === 'heart' ? '#ef4444' : p.kind === 'mana' ? '#38bdf8' : '#22c55e';
        const mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(14, 0),
          makeStd(col, 0.2, 0.5, col, 1.1)
        );
        mesh.position.z = 22;
        grp.add(mesh);
        this.zeldaPickupMeshes.set(p.id, grp);
        this.worldGroup.add(grp);
      }
      const pz = sampleTerrainWorldZ(map, p.x, p.y);
      grp.position.set(p.x, p.y, pz + Math.sin(timeSec * 4) * 5);
      grp.rotation.z = timeSec * 2.5;
    }
    for (const [id, grp] of this.zeldaPickupMeshes) {
      if (!activePickIds.has(id)) {
        this.worldGroup.remove(grp);
        disposeObject3DResources(grp);
        this.zeldaPickupMeshes.delete(id);
      }
    }

    // Projectiles
    const activeProjIds = new Set<string>();
    for (const proj of state.projectiles) {
      activeProjIds.add(proj.id);
      let mesh = this.zeldaProjMeshes.get(proj.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(14, 10, 8),
          new THREE.MeshBasicMaterial({ color: proj.color })
        );
        this.zeldaProjMeshes.set(proj.id, mesh);
        this.worldGroup.add(mesh);
      }
      const pz = sampleTerrainWorldZ(map, proj.x, proj.y);
      mesh.position.set(proj.x, proj.y, pz + 38);
    }
    for (const [id, mesh] of this.zeldaProjMeshes) {
      if (!activeProjIds.has(id)) {
        this.worldGroup.remove(mesh);
        disposeObject3DResources(mesh);
        this.zeldaProjMeshes.delete(id);
      }
    }
  }

  private ensureFpsViewmodel(): void {
    if (this.activeMode === 'fps_arena' && this.fpsWeaponBody) return;
    this.clearAll();
    this.activeMode = 'fps_arena';

    // Composite 3D Viewmodel Gun attached inside Camera local space (-Z forward, +X right, +Y up)
    const weapon = new THREE.Group();
    const gunMetal = makeStd('#1e293b', 0.32, 0.82);
    const gunTrim = makeStd('#475569', 0.45, 0.65);
    this.fpsWeaponCoreMat = makeStd('#38bdf8', 0.18, 0.4, '#38bdf8', 1.6);

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.46), gunMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.36, 10), gunTrim);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.34);

    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.03, 0.42), this.fpsWeaponCoreMat);
    railLeft.position.set(-0.056, 0.03, -0.15);
    const railRight = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.03, 0.42), this.fpsWeaponCoreMat);
    railRight.position.set(0.056, 0.03, -0.15);

    const sightRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.034, 0.006, 6, 16),
      this.fpsWeaponCoreMat
    );
    sightRing.position.set(0, 0.105, -0.05);

    this.fpsMuzzleMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      new THREE.MeshBasicMaterial({ color: '#7dd3fc' })
    );
    this.fpsMuzzleMesh.position.set(0, 0.025, -0.56);
    this.fpsMuzzleMesh.visible = false;

    this.fpsMuzzleLight = new THREE.PointLight('#38bdf8', 0, 420);
    this.fpsMuzzleLight.position.set(0, 0.04, -0.6);

    weapon.add(
      receiver,
      barrel,
      railLeft,
      railRight,
      sightRing,
      this.fpsMuzzleMesh,
      this.fpsMuzzleLight
    );
    weapon.position.set(0.28, -0.24, -0.52);

    this.fpsWeaponBody = weapon;
    this.fpsViewmodelGroup.add(weapon);
    this.fpsViewmodelGroup.visible = true;
  }

  public syncFps(state: FpsState, map: TerrainMapData, timeSec: number, isMoving: boolean): void {
    this.ensureFpsViewmodel();
    this.fpsViewmodelGroup.visible = state.status === 'playing';

    if (this.fpsWeaponBody && this.fpsWeaponCoreMat && this.fpsMuzzleMesh && this.fpsMuzzleLight) {
      const isPlasma = state.weapon === 'plasma_cannon';
      const coreHex = isPlasma ? '#f97316' : '#38bdf8';
      this.fpsWeaponCoreMat.color.set(coreHex);
      this.fpsWeaponCoreMat.emissive.set(coreHex);

      const walkBobX = isMoving && state.grounded ? Math.sin(timeSec * 10) * 0.012 : 0;
      const walkBobY = isMoving && state.grounded ? Math.abs(Math.cos(timeSec * 10)) * 0.012 : 0;
      const reloadDrop = state.reloadTimer > 0 ? Math.sin((state.reloadTimer / 0.95) * Math.PI) * 0.16 : 0;
      const kickZ = state.recoilAmount * 0.12;
      const kickPitch = state.recoilAmount * 0.18;

      this.fpsWeaponBody.position.set(
        0.28 + walkBobX,
        -0.24 - walkBobY - reloadDrop,
        -0.52 + kickZ
      );
      this.fpsWeaponBody.rotation.set(kickPitch - reloadDrop * 0.8, 0, 0);

      const flashActive = state.muzzleFlashTimer > 0;
      this.fpsMuzzleMesh.visible = flashActive;
      this.fpsMuzzleMesh.rotation.z = timeSec * 18;
      (this.fpsMuzzleMesh.material as THREE.MeshBasicMaterial).color.set(
        isPlasma ? '#fb923c' : '#7dd3fc'
      );
      this.fpsMuzzleLight.color.set(coreHex);
      this.fpsMuzzleLight.intensity = flashActive ? 4.5 : 0;
    }

    // Sync Enemies
    const activeEnemyIds = new Set<string>();
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      activeEnemyIds.add(enemy.id);
      let grp = this.fpsEnemyMeshes.get(enemy.id);
      if (!grp) {
        grp = new THREE.Group();
        if (enemy.kind === 'drone') {
          const core = new THREE.Mesh(
            new THREE.OctahedronGeometry(26, 1),
            makeStd('#334155', 0.35, 0.78)
          );
          const eye = new THREE.Mesh(
            new THREE.SphereGeometry(11, 10, 8),
            makeStd('#ef4444', 0.15, 0.2, '#f87171', 1.8)
          );
          eye.position.set(18, 0, 0);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(36, 4, 8, 20),
            makeStd('#38bdf8', 0.25, 0.5, '#0ea5e9', 1.2)
          );
          grp.add(core, eye, ring);
        } else {
          const torso = new THREE.Mesh(
            new THREE.BoxGeometry(52, 62, 74),
            makeStd('#44403c', 0.82, 0.25)
          );
          const core = new THREE.Mesh(
            new THREE.OctahedronGeometry(18, 0),
            makeStd('#f97316', 0.2, 0.4, '#ea580c', 1.7)
          );
          core.position.set(22, 0, 8);
          grp.add(torso, core);
        }
        applyShadowFlags(grp, this.shadowsEnabled, this.shadowsEnabled);
        this.fpsEnemyMeshes.set(enemy.id, grp);
        this.worldGroup.add(grp);
      }

      const ez = sampleTerrainWorldZ(map, enemy.x, enemy.y);
      const bob = enemy.kind === 'drone' ? Math.sin(timeSec * 3.5 + enemy.phase) * 14 : 0;
      grp.position.set(enemy.x, enemy.y, ez + enemy.zOffset + bob);
      grp.rotation.z = Math.atan2(state.playerY - enemy.y, state.playerX - enemy.x);
      grp.scale.setScalar(enemy.hurtFlash > 0 ? 1.18 : 1.0);
    }
    for (const [id, grp] of this.fpsEnemyMeshes) {
      if (!activeEnemyIds.has(id)) {
        this.worldGroup.remove(grp);
        disposeObject3DResources(grp);
        this.fpsEnemyMeshes.delete(id);
      }
    }

    // Explosive Barrels
    const activeBarrels = new Set<string>();
    for (const bar of state.barrels) {
      if (bar.exploded) continue;
      activeBarrels.add(bar.id);
      let grp = this.fpsBarrelMeshes.get(bar.id);
      if (!grp) {
        grp = new THREE.Group();
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(24, 24, 62, 14),
          makeStd('#dc2626', 0.45, 0.35, '#991b1b', 0.35)
        );
        cyl.rotation.x = Math.PI / 2;
        cyl.position.z = 31;
        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(25, 25, 12, 14),
          makeStd('#facc15', 0.3, 0.4, '#eab308', 0.6)
        );
        stripe.rotation.x = Math.PI / 2;
        stripe.position.z = 36;
        grp.add(cyl, stripe);
        const bz = sampleTerrainWorldZ(map, bar.x, bar.y);
        grp.position.set(bar.x, bar.y, bz);
        applyShadowFlags(grp, this.shadowsEnabled, this.shadowsEnabled);
        this.fpsBarrelMeshes.set(bar.id, grp);
        this.worldGroup.add(grp);
      }
    }
    for (const [id, grp] of this.fpsBarrelMeshes) {
      if (!activeBarrels.has(id)) {
        this.worldGroup.remove(grp);
        disposeObject3DResources(grp);
        this.fpsBarrelMeshes.delete(id);
      }
    }

    // Pickups
    const activePicks = new Set<string>();
    for (const p of state.pickups) {
      if (p.respawnTimer > 0) continue;
      activePicks.add(p.id);
      let grp = this.fpsPickupMeshes.get(p.id);
      if (!grp) {
        grp = new THREE.Group();
        const col = p.kind === 'medkit' ? '#22c55e' : '#38bdf8';
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(26, 26, 26),
          makeStd(col, 0.25, 0.4, col, 1.0)
        );
        box.position.z = 28;
        grp.add(box);
        this.fpsPickupMeshes.set(p.id, grp);
        this.worldGroup.add(grp);
      }
      const pz = sampleTerrainWorldZ(map, p.x, p.y);
      grp.position.set(p.x, p.y, pz + Math.sin(timeSec * 3) * 6);
      grp.rotation.z = timeSec * 1.8;
    }
    for (const [id, grp] of this.fpsPickupMeshes) {
      if (!activePicks.has(id)) {
        this.worldGroup.remove(grp);
        disposeObject3DResources(grp);
        this.fpsPickupMeshes.delete(id);
      }
    }

    // Projectiles
    const activeProjs = new Set<string>();
    for (const proj of state.projectiles) {
      activeProjs.add(proj.id);
      let mesh = this.fpsProjMeshes.get(proj.id);
      if (!mesh) {
        const col =
          proj.weapon === 'plasma_cannon'
            ? '#fb923c'
            : proj.fromPlayer
              ? '#7dd3fc'
              : '#f43f5e';
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(proj.radius * 0.75, 10, 8),
          new THREE.MeshBasicMaterial({ color: col })
        );
        this.fpsProjMeshes.set(proj.id, mesh);
        this.worldGroup.add(mesh);
      }
      mesh.position.set(proj.x, proj.y, proj.z);
    }
    for (const [id, mesh] of this.fpsProjMeshes) {
      if (!activeProjs.has(id)) {
        this.worldGroup.remove(mesh);
        disposeObject3DResources(mesh);
        this.fpsProjMeshes.delete(id);
      }
    }
  }

  public dispose(): void {
    this.clearAll();
  }
}
