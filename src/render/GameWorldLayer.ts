/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { WORLD_MAPS, sampleTerrainWorldZ } from '../game/maps';
import { getEffectiveNpcPosition } from '../game/engine';
import { createProceduralPropMesh } from '../editor/modelLoader';
import { GameState, MapId, TallGrassPatch } from '../game/types';
import { disposeObject3DResources } from '../models/modelNormalizer';
import { ModelSlotRegistry } from '../models/modelRegistry';
import { applyShadowFlags } from './engineEnvironment';

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(8, 12, 18, 0.55)');
  grad.addColorStop(0.6, 'rgba(8, 12, 18, 0.25)');
  grad.addColorStop(1, 'rgba(8, 12, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  marker?: THREE.Group;
}

function buildCompositeCharacterZUp(options: {
  bodyColor: string;
  accentColor: string;
  hatColor: string;
  skinColor?: string;
  isPlayer?: boolean;
  shadowTex: THREE.Texture;
}): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({
    color: options.skinColor ?? '#f6cfb0',
    roughness: 0.72,
    metalness: 0.02,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: options.bodyColor,
    roughness: 0.62,
    metalness: 0.06,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: options.accentColor,
    roughness: 0.45,
    metalness: 0.14,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.85,
    metalness: 0.05,
  });
  const hatMat = new THREE.MeshStandardMaterial({
    color: options.hatColor,
    roughness: 0.55,
    metalness: 0.08,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#451a03',
    roughness: 0.88,
    metalness: 0.05,
  });

  // Contact shadow disc on ground (Z = +2)
  const shadowGeo = new THREE.CircleGeometry(40, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: options.shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, 0, 2.5);
  root.add(shadowMesh);

  // Legs (Z-up: height along Z, front facing +X or +Y? Let's face +X at rotZ=0 so cos/sin matches!)
  const legGeo = new THREE.BoxGeometry(14, 14, 24);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(0, 10, 14);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0, -10, 14);
  bodyPivot.add(leftLeg, rightLeg);

  // Boots
  const bootGeo = new THREE.BoxGeometry(18, 15, 8);
  const lBoot = new THREE.Mesh(bootGeo, bootMat);
  lBoot.position.set(2, 0, -10);
  leftLeg.add(lBoot);
  const rBoot = new THREE.Mesh(bootGeo, bootMat);
  rBoot.position.set(2, 0, -10);
  rightLeg.add(rBoot);

  // Torso jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(24, 34, 34), bodyMat);
  torso.position.set(0, 0, 42);
  bodyPivot.add(torso);

  // Chest stripe / collar accent
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(26, 14, 24), accentMat);
  stripe.position.set(1, 0, 44);
  bodyPivot.add(stripe);

  // Backpack for player
  if (options.isPlayer) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(14, 26, 28), accentMat);
    pack.position.set(-16, 0, 43);
    bodyPivot.add(pack);
  }

  // Arms
  const armGeo = new THREE.BoxGeometry(12, 10, 26);
  const leftArm = new THREE.Mesh(armGeo, bodyMat);
  leftArm.position.set(0, 22, 42);
  const rightArm = new THREE.Mesh(armGeo, bodyMat);
  rightArm.position.set(0, -22, 42);
  bodyPivot.add(leftArm, rightArm);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(16, 14, 12), skinMat);
  head.position.set(0, 0, 74);
  bodyPivot.add(head);

  // Eyes (facing +X)
  const eyeGeo = new THREE.BoxGeometry(3, 4, 4);
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.3 });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(14, 6, 75);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(14, -6, 75);
  bodyPivot.add(eyeL, eyeR);

  // Cap / Hat
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(17.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hatMat
  );
  cap.rotation.x = Math.PI / 2;
  cap.position.set(0, 0, 76);
  bodyPivot.add(cap);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(16, 24, 4), accentMat);
  visor.position.set(12, 0, 81);
  bodyPivot.add(visor);

  // Quest indicator beacon above NPCs
  let marker: THREE.Group | undefined;
  if (!options.isPlayer) {
    marker = new THREE.Group();
    marker.position.set(0, 0, 118);
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(11, 0),
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 0.55,
        roughness: 0.25,
      })
    );
    marker.add(diamond);
    marker.visible = false;
    root.add(marker);
  }

  return { root, bodyPivot, leftLeg, rightLeg, leftArm, rightArm, marker };
}

function buildStarterTableMesh(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#78472a', roughness: 0.86 });
  const clothMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.6 });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.35 });

  // Table legs + top
  const legGeo = new THREE.BoxGeometry(14, 14, 46);
  for (const [lx, ly] of [[-46, -24], [46, -24], [-46, 24], [46, 24]]) {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, ly, 23);
    g.add(leg);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(124, 72, 12), woodMat);
  top.position.set(0, 0, 50);
  const runner = new THREE.Mesh(new THREE.BoxGeometry(114, 58, 4), clothMat);
  runner.position.set(0, 0, 57);
  g.add(top, runner);

  // 3 Starter Capsules (Fire, Water, Grass)
  const caps: Array<{ x: number; color: string }> = [
    { x: -34, color: '#ef4444' },
    { x: 0, color: '#0ea5e9' },
    { x: 34, color: '#22c55e' },
  ];
  for (const c of caps) {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(12, 14, 6, 12), baseMat);
    ped.rotation.x = Math.PI / 2;
    ped.position.set(c.x, 0, 62);
    const orbTop = new THREE.Mesh(
      new THREE.SphereGeometry(12, 12, 10),
      new THREE.MeshStandardMaterial({ color: c.color, roughness: 0.28, metalness: 0.2 })
    );
    orbTop.position.set(c.x, 0, 74);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(12.4, 12.4, 3, 12),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.3 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.set(c.x, 0, 74);
    g.add(ped, orbTop, band);
  }
  return g;
}

function buildSupplyChestMesh(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    emissive: '#d97706',
    emissiveIntensity: 0.25,
    roughness: 0.3,
    metalness: 0.65,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(68, 48, 34), woodMat);
  base.position.set(0, 0, 17);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(72, 52, 18), woodMat);
  lid.position.set(0, 0, 42);
  const bandL = new THREE.Mesh(new THREE.BoxGeometry(10, 54, 52), goldMat);
  bandL.position.set(-20, 0, 26);
  const bandR = new THREE.Mesh(new THREE.BoxGeometry(10, 54, 52), goldMat);
  bandR.position.set(20, 0, 26);
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 14), goldMat);
  clasp.position.set(0, -27, 34);
  g.add(base, lid, bandL, bandR, clasp);
  return g;
}

function buildIncubatorMesh(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#d97706',
    roughness: 0.35,
    metalness: 0.7,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#34d399',
    emissive: '#10b981',
    emissiveIntensity: 0.5,
    roughness: 0.2,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
  });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(36, 44, 24, 12), stoneMat);
  plinth.rotation.x = Math.PI / 2;
  plinth.position.set(0, 0, 12);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(28, 4.5, 10, 20), brassMat);
  ring.position.set(0, 0, 42);
  const capsule = new THREE.Mesh(new THREE.OctahedronGeometry(20, 1), crystalMat);
  capsule.position.set(0, 0, 56);
  g.add(plinth, ring, capsule);
  return g;
}

function buildPortalRingMesh(colorHex: string): THREE.Group {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    transparent: true,
    opacity: 0.85,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(48, 68, 28), ringMat);
  ring.position.set(0, 0, 5);
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(46, 24),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  inner.position.set(0, 0, 4);
  g.add(ring, inner);
  return g;
}

export class GameWorldLayer {
  public readonly group = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly actorsGroup = new THREE.Group();
  private readonly interactablesGroup = new THREE.Group();
  private readonly grassGroup = new THREE.Group();

  private readonly shadowTex: THREE.CanvasTexture;
  private readonly playerRig: CharacterRig;
  private readonly npcRigs = new Map<string, CharacterRig>();
  private readonly interactableMeshes = new Map<string, THREE.Group>();
  private readonly interactableBeacons = new Map<string, THREE.Mesh>();
  private grassMesh: THREE.InstancedMesh | null = null;
  private grassBaseTransforms: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
  private propDisposables: Array<{ dispose: () => void }> = [];
  private currentMapId: MapId | null = null;
  private shadowsEnabled = false;

  constructor(
    private readonly modelRegistry: ModelSlotRegistry,
    private readonly resolveCustomModelTemplate?: (name: string) => THREE.Object3D | undefined
  ) {
    this.shadowTex = createContactShadowTexture();
    this.playerRig = buildCompositeCharacterZUp({
      bodyColor: '#dc2626',
      accentColor: '#facc15',
      hatColor: '#b91c1c',
      isPlayer: true,
      shadowTex: this.shadowTex,
    });
    this.actorsGroup.add(this.playerRig.root);
    this.group.add(this.propsGroup, this.grassGroup, this.interactablesGroup, this.actorsGroup);
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    applyShadowFlags(this.actorsGroup, enabled, enabled);
    applyShadowFlags(this.propsGroup, enabled, enabled);
    applyShadowFlags(this.interactablesGroup, enabled, enabled);
    if (this.grassMesh) {
      this.grassMesh.castShadow = false;
      this.grassMesh.receiveShadow = enabled;
    }
  }

  public setEditorPreview(
    isEditor: boolean,
    previewMapId: MapId | null,
    playerMapId: MapId | null
  ): void {
    if (isEditor) {
      if (!previewMapId) {
        this.group.visible = false;
        return;
      }
      this.group.visible = true;
      this.propsGroup.visible = false;
      if (this.currentMapId !== previewMapId) {
        this.rebuildMapEntities(previewMapId);
      }
      this.playerRig.root.visible = previewMapId === playerMapId;
      return;
    }

    this.group.visible = true;
    this.propsGroup.visible = true;
    this.playerRig.root.visible = true;
    if (playerMapId) {
      this.rebuildMapEntities(playerMapId);
    }
  }

  public rebuildMapEntities(mapId: MapId): void {
    this.currentMapId = mapId;
    const def = WORLD_MAPS[mapId];

    // 1. Rebuild map props
    this.rebuildMapProps(mapId);

    // 2. Rebuild NPCs
    for (const rig of this.npcRigs.values()) {
      this.actorsGroup.remove(rig.root);
      disposeObject3DResources(rig.root);
    }
    this.npcRigs.clear();

    for (const npc of def.npcs) {
      const rig = buildCompositeCharacterZUp({
        bodyColor: npc.bodyColor,
        accentColor: npc.accentColor,
        hatColor: npc.hatColor,
        shadowTex: this.shadowTex,
      });
      const z = sampleTerrainWorldZ(def.terrain, npc.worldX, npc.worldY);
      rig.root.position.set(npc.worldX, npc.worldY, z);
      rig.bodyPivot.rotation.z = npc.facingRad;
      rig.root.userData.gameInteractId = npc.id;
      this.actorsGroup.add(rig.root);
      this.npcRigs.set(npc.id, rig);
    }

    // 3. Rebuild Interactables
    for (const mesh of this.interactableMeshes.values()) {
      this.interactablesGroup.remove(mesh);
      disposeObject3DResources(mesh);
    }
    this.interactableMeshes.clear();
    this.interactableBeacons.clear();

    for (const item of def.interactables) {
      let meshGroup: THREE.Group | null = null;
      if (item.kind === 'starter_table') {
        meshGroup = buildStarterTableMesh();
      } else if (item.kind === 'supply_chest') {
        meshGroup = buildSupplyChestMesh();
      } else if (item.kind === 'incubator') {
        meshGroup = buildIncubatorMesh();
      } else if (item.kind === 'portal_north') {
        meshGroup = buildPortalRingMesh('#10b981');
      } else if (item.kind === 'portal_south') {
        meshGroup = buildPortalRingMesh('#38bdf8');
      }

      if (meshGroup) {
        const z = sampleTerrainWorldZ(def.terrain, item.worldX, item.worldY);
        meshGroup.position.set(item.worldX, item.worldY, z);
        meshGroup.userData.gameInteractId = item.id;

        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(11, 0),
          new THREE.MeshStandardMaterial({
            color: '#facc15',
            emissive: '#f59e0b',
            emissiveIntensity: 0.6,
            roughness: 0.25,
          })
        );
        beacon.position.set(0, 0, item.kind.startsWith('portal') ? 75 : 112);
        beacon.visible = false;
        meshGroup.add(beacon);

        this.interactablesGroup.add(meshGroup);
        this.interactableMeshes.set(item.id, meshGroup);
        this.interactableBeacons.set(item.id, beacon);
      }
    }

    // 4. Rebuild Tall Grass InstancedMesh
    this.rebuildTallGrass(mapId, def.tallGrass);
    this.setShadowsEnabled(this.shadowsEnabled);
  }

  public rebuildMapProps(mapId?: MapId): void {
    const id = mapId ?? this.currentMapId;
    if (!id) return;
    const def = WORLD_MAPS[id];

    while (this.propsGroup.children.length > 0) {
      this.propsGroup.remove(this.propsGroup.children[0]);
    }
    for (const d of this.propDisposables) {
      d.dispose();
    }
    this.propDisposables = [];

    for (const p of def.props) {
      const baseScale = p.scale || 1;
      const [sx, sy, sz] = p.scaleXYZ ?? [baseScale, baseScale, baseScale];
      const z = sampleTerrainWorldZ(def.terrain, p.worldX, p.worldY);
      let propObj: THREE.Object3D;

      if (p.slotName) {
        const inst = this.modelRegistry.instantiateSlotObject(p.slotName, {
          player: p.player ?? 0,
        });
        propObj = inst.object;
        this.propDisposables.push(...inst.disposables);
      } else if (p.customName) {
        const tmpl = this.resolveCustomModelTemplate?.(p.customName);
        if (tmpl) {
          propObj = tmpl.clone();
        } else {
          propObj = createProceduralPropMesh('human_house');
          this.propDisposables.push({
            dispose: () => disposeObject3DResources(propObj),
          });
        }
      } else {
        propObj = createProceduralPropMesh(p.proceduralId ?? 'human_house');
        this.propDisposables.push({
          dispose: () => disposeObject3DResources(propObj),
        });
      }

      propObj.position.set(p.worldX, p.worldY, z);
      propObj.rotation.set(0, 0, THREE.MathUtils.degToRad(p.rotationDeg));
      propObj.scale.set(sx, sy, sz);
      applyShadowFlags(propObj, this.shadowsEnabled, this.shadowsEnabled);
      this.propsGroup.add(propObj);
    }
  }

  private rebuildTallGrass(mapId: MapId, patches: TallGrassPatch[]): void {
    if (this.grassMesh) {
      this.grassGroup.remove(this.grassMesh);
      this.grassMesh.geometry.dispose();
      (this.grassMesh.material as THREE.Material).dispose();
      this.grassMesh = null;
    }
    this.grassBaseTransforms = [];

    if (patches.length === 0) return;

    const def = WORLD_MAPS[mapId];
    const bladeGeo = new THREE.ConeGeometry(16, 46, 4);
    bladeGeo.rotateX(Math.PI / 2);
    bladeGeo.translate(0, 0, 22);

    const bladeMat = new THREE.MeshStandardMaterial({
      color: '#22c55e',
      roughness: 0.65,
      metalness: 0.02,
    });

    const positions: Array<{ x: number; y: number; z: number; scale: number; rot: number; tint: number }> = [];
    for (const patch of patches) {
      const step = 48;
      for (let y = patch.minY + 24; y <= patch.maxY - 24; y += step) {
        for (let x = patch.minX + 24; x <= patch.maxX - 24; x += step) {
          const jitterX = Math.sin(x * 0.17 + y * 0.31) * 14;
          const jitterY = Math.cos(x * 0.29 - y * 0.13) * 14;
          const wx = x + jitterX;
          const wy = y + jitterY;
          const wz = sampleTerrainWorldZ(def.terrain, wx, wy);
          positions.push({
            x: wx,
            y: wy,
            z: wz,
            scale: 0.85 + Math.abs(Math.sin(wx * 0.05)) * 0.45,
            rot: (wx + wy) * 0.02,
            tint: 0.85 + Math.abs(Math.cos(wy * 0.04)) * 0.3,
          });
        }
      }
    }

    const mesh = new THREE.InstancedMesh(bladeGeo, bladeMat, positions.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    positions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, p.rot);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.setRGB(0.16 * p.tint, 0.72 * p.tint, 0.3 * p.tint);
      mesh.setColorAt(idx, color);
      this.grassBaseTransforms.push({ x: p.x, y: p.y, z: p.z, scale: p.scale, rot: p.rot });
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();

    this.grassMesh = mesh;
    this.grassGroup.add(mesh);
  }

  public syncFromGameState(state: GameState, timeSec: number, isMoving: boolean): void {
    if (this.currentMapId !== state.player.mapId) {
      this.rebuildMapEntities(state.player.mapId);
    }
    const def = WORLD_MAPS[state.player.mapId];

    // Update player transform + walk gait
    const pz = sampleTerrainWorldZ(def.terrain, state.player.worldX, state.player.worldY);
    this.playerRig.root.position.set(state.player.worldX, state.player.worldY, pz);
    this.playerRig.bodyPivot.rotation.z = state.player.facingRad;

    if (isMoving) {
      const stride = Math.sin(timeSec * 12) * 0.45;
      const bob = Math.abs(Math.sin(timeSec * 12)) * 4;
      this.playerRig.bodyPivot.position.z = bob;
      this.playerRig.leftLeg.rotation.y = stride;
      this.playerRig.rightLeg.rotation.y = -stride;
      this.playerRig.leftArm.rotation.y = -stride * 0.7;
      this.playerRig.rightArm.rotation.y = stride * 0.7;
    } else {
      this.playerRig.bodyPivot.position.z = Math.sin(timeSec * 2.5) * 1.0;
      this.playerRig.leftLeg.rotation.y = 0;
      this.playerRig.rightLeg.rotation.y = 0;
      this.playerRig.leftArm.rotation.y = 0;
      this.playerRig.rightArm.rotation.y = 0;
    }

    // Update NPCs and active quest beacons
    for (const npc of def.npcs) {
      const rig = this.npcRigs.get(npc.id);
      if (!rig) continue;
      const pos = getEffectiveNpcPosition(npc, state);
      const nz = sampleTerrainWorldZ(def.terrain, pos.worldX, pos.worldY);
      rig.root.position.set(pos.worldX, pos.worldY, nz);

      if (rig.marker) {
        const showNpcMarker =
          (npc.id === 'npc_profesor' && state.questStage === 'talk_guide') ||
          (npc.id === 'npc_rival_espejo' && state.questStage === 'rival_battle') ||
          (npc.id === 'npc_exploradora' && state.questStage === 'wild_encounter');
        rig.marker.visible = showNpcMarker;
        if (showNpcMarker) {
          rig.marker.position.z = 118 + Math.sin(timeSec * 4) * 8;
          rig.marker.rotation.z = timeSec * 2.2;
        }
      }
    }

    // Update interactable beacons
    for (const [id, beacon] of this.interactableBeacons.entries()) {
      const showBeacon =
        (id === 'obj_starter_table' && state.questStage === 'choose_starter') ||
        (id === 'obj_supply_chest' && state.questStage === 'acquire_items') ||
        (id === 'obj_portal_north' && state.questStage === 'discover_route_1');
      beacon.visible = showBeacon;
      if (showBeacon) {
        beacon.position.z = (id.startsWith('obj_portal') ? 75 : 110) + Math.sin(timeSec * 4) * 8;
        beacon.rotation.z = timeSec * 2.4;
      }
    }
  }

  public getInteractableHitObjects(): THREE.Object3D[] {
    const objs: THREE.Object3D[] = [];
    for (const rig of this.npcRigs.values()) objs.push(rig.root);
    for (const m of this.interactableMeshes.values()) objs.push(m);
    return objs;
  }

  public clearWorld(): void {
    for (const rig of this.npcRigs.values()) {
      this.actorsGroup.remove(rig.root);
      disposeObject3DResources(rig.root);
    }
    this.npcRigs.clear();

    for (const m of this.interactableMeshes.values()) {
      this.interactablesGroup.remove(m);
      disposeObject3DResources(m);
    }
    this.interactableMeshes.clear();
    this.interactableBeacons.clear();

    if (this.grassMesh) {
      this.grassGroup.remove(this.grassMesh);
      this.grassMesh.geometry.dispose();
      (this.grassMesh.material as THREE.Material).dispose();
      this.grassMesh = null;
    }
    this.grassBaseTransforms = [];

    while (this.propsGroup.children.length > 0) {
      this.propsGroup.remove(this.propsGroup.children[0]);
    }
    for (const d of this.propDisposables) {
      d.dispose();
    }
    this.propDisposables = [];

    this.currentMapId = null;
    this.group.visible = false;
  }

  public dispose(): void {
    this.clearWorld();
    disposeObject3DResources(this.playerRig.root);
    this.shadowTex.dispose();
  }
}
