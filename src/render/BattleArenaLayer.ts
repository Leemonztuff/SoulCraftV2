/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  BATTLE_CELL_SIZE,
  BattleArenaSceneData,
  tacticalCellToWorld,
} from '../game/battleArenaMap';
import { sampleTerrainWorldZ } from '../game/maps';
import { MOVES_DB, SPECIES_BY_ID } from '../game/pokedexData';
import {
  canUnitAttackOrb,
  canUnitAttackUnit,
  getAttackAngleInfo,
  getReachableTiles,
  getValidAttackTargets,
  getValidSummonTiles,
  manhattan,
} from '../game/tacticalBattle';
import { BattleState, FacingDir, TacticalUnit } from '../game/types';
import { createProceduralPropMesh } from '../editor/modelLoader';
import { disposeObject3DResources } from '../models/modelNormalizer';
import { ModelSlotRegistry } from '../models/modelRegistry';
import { TerrainMapData } from '../terrain/types';
import { applyShadowFlags } from './engineEnvironment';
import { VfxEngine } from '../vfx/VfxEngine';
import {
  CustomHiveVfxOverride,
  ReactionBannerState,
  ScreenFlashState,
  VfxEngineMetrics,
  VfxPerformanceProfile,
  VfxQualityPreset,
} from '../vfx/types';

export interface ProjectedBattleUnit {
  id: string;
  kind: 'unit' | 'orb';
  xPx: number;
  yPx: number;
  visible: boolean;
  flankZone: 'front' | 'flank' | 'back' | null;
  isAttackTarget: boolean;
  isPotionTarget: boolean;
  hpDelta: { amount: number; seq: number } | null;
}

const _projVec = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _grassColor = new THREE.Color();

function createContactShadowTex(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(6, 10, 16, 0.62)');
  grad.addColorStop(0.65, 'rgba(6, 10, 16, 0.25)');
  grad.addColorStop(1, 'rgba(6, 10, 16, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralArenaTexture(kind: 'turf' | 'stone' | 'high'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'turf') {
    ctx.fillStyle = '#2d5a34';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const x = (i * 73) % size;
      const y = (i * 139) % size;
      ctx.fillStyle = i % 3 === 0 ? '#3a7042' : i % 2 === 0 ? '#234a2a' : '#4a8552';
      ctx.fillRect(x, y, 3, 7);
    }
  } else if (kind === 'stone') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 64) {
        const shift = (y / 64) % 2 === 0 ? 0 : 32;
        ctx.fillStyle = ((x + y) / 64) % 2 === 0 ? '#526277' : '#435166';
        ctx.fillRect((x + shift) % size, y, 62, 62);
        ctx.strokeRect((x + shift) % size, y, 62, 62);
      }
    }
  } else {
    ctx.fillStyle = '#8b6e45';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#d4a359';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, size - 48, size - 48);
    for (let i = 0; i < 420; i++) {
      const x = (i * 97) % size;
      const y = (i * 53) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(x, y, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildRockClusterObstacle(): THREE.Group {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.88,
    metalness: 0.08,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.25,
  });

  const mainRock = new THREE.Mesh(new THREE.DodecahedronGeometry(34, 0), rockMat);
  mainRock.scale.set(1.1, 0.95, 1.2);
  mainRock.position.set(0, 0, 24);

  const sideRockA = new THREE.Mesh(new THREE.DodecahedronGeometry(20, 0), rockMat);
  sideRockA.position.set(-22, 16, 14);
  sideRockA.rotation.set(0.4, 0.2, 0.6);

  const sideRockB = new THREE.Mesh(new THREE.DodecahedronGeometry(18, 0), rockMat);
  sideRockB.position.set(22, -14, 12);
  sideRockB.rotation.set(-0.3, 0.5, 0.2);

  const shard = new THREE.Mesh(new THREE.ConeGeometry(10, 44, 5), crystalMat);
  shard.rotation.x = Math.PI / 2;
  shard.rotation.z = 0.25;
  shard.position.set(6, 10, 44);

  g.add(mainRock, sideRockA, sideRockB, shard);
  return g;
}

function facingToYaw(facing: FacingDir): number {
  switch (facing) {
    case 'N':
      return Math.PI / 2; // +Y
    case 'S':
      return -Math.PI / 2; // -Y
    case 'E':
      return 0; // +X
    case 'W':
      return Math.PI; // -X
  }
}

function buildFacingChevronMesh(team: 'player' | 'enemy'): THREE.Group {
  const g = new THREE.Group();
  const color = team === 'player' ? '#38bdf8' : '#fb7185';
  const ringMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(36, 43, 28), ringMat);
  ring.position.z = 3.5;

  // Triangle chevron pointing along +X (front of the unit)
  const shape = new THREE.Shape();
  shape.moveTo(56, 0);
  shape.lineTo(41, 13);
  shape.lineTo(44, 0);
  shape.lineTo(41, -13);
  shape.closePath();
  const arrow = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({
      color: team === 'player' ? '#bae6fd' : '#fecdd3',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  arrow.position.z = 4.2;

  g.add(ring, arrow);
  return g;
}

function buildBattleRulerMesh(team: 'player' | 'enemy', shadowTex: THREE.Texture): {
  root: THREE.Group;
  bodyPivot: THREE.Group;
} {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(42, 20),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 })
  );
  shadow.position.z = 2.5;
  root.add(shadow);

  const isPlayer = team === 'player';
  const cloakMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? '#0369a1' : '#7e22ce',
    roughness: 0.65,
    metalness: 0.08,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? '#e2e8f0' : '#312e81',
    roughness: 0.35,
    metalness: 0.55,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    roughness: 0.25,
    metalness: 0.8,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f5cfa8', roughness: 0.72 });
  const orbMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? '#38bdf8' : '#f43f5e',
    emissive: isPlayer ? '#0ea5e9' : '#e11d48',
    emissiveIntensity: 0.85,
    roughness: 0.18,
  });

  // Boots & legs
  const bootGeo = new THREE.BoxGeometry(16, 13, 22);
  const legL = new THREE.Mesh(bootGeo, armorMat);
  legL.position.set(0, 10, 11);
  const legR = new THREE.Mesh(bootGeo, armorMat);
  legR.position.set(0, -10, 11);

  // Robe/torso + cape
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(14, 21, 38, 10), cloakMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0, 38);

  const cape = new THREE.Mesh(new THREE.BoxGeometry(8, 34, 42), cloakMat);
  cape.position.set(-14, 0, 34);
  cape.rotation.y = 0.2;

  const shoulderL = new THREE.Mesh(new THREE.SphereGeometry(9, 10, 8), goldMat);
  shoulderL.position.set(0, 20, 52);
  const shoulderR = new THREE.Mesh(new THREE.SphereGeometry(9, 10, 8), goldMat);
  shoulderR.position.set(0, -20, 52);

  // Head + crown circlet
  const head = new THREE.Mesh(new THREE.SphereGeometry(14.5, 14, 12), skinMat);
  head.position.set(2, 0, 70);

  const crown = new THREE.Mesh(new THREE.TorusGeometry(14, 2.8, 8, 16), goldMat);
  crown.position.set(2, 0, 77);

  // Eyes facing +X
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 4), eyeMat);
  eyeL.position.set(15, 5.5, 71);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 4), eyeMat);
  eyeR.position.set(15, -5.5, 71);

  // Summoning Staff in right hand
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 74, 8), goldMat);
  staff.rotation.x = Math.PI / 2;
  staff.position.set(12, -22, 42);

  const staffOrb = new THREE.Mesh(new THREE.OctahedronGeometry(8.5, 0), orbMat);
  staffOrb.position.set(12, -22, 82);

  bodyPivot.add(
    legL,
    legR,
    torso,
    cape,
    shoulderL,
    shoulderR,
    head,
    crown,
    eyeL,
    eyeR,
    staff,
    staffOrb
  );

  return { root, bodyPivot };
}

function buildCreature3DModel(
  speciesId: string,
  shadowTex: THREE.Texture
): {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  animatedParts: THREE.Object3D[];
} {
  const sp = SPECIES_BY_ID[speciesId];
  const primary = sp?.colorPrimary ?? '#ea580c';
  const secondary = sp?.colorSecondary ?? '#fde047';

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const animatedParts: THREE.Object3D[] = [];

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(38, 20),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 })
  );
  shadow.position.z = 2.5;
  root.add(shadow);

  const matPrimary = new THREE.MeshStandardMaterial({
    color: primary,
    roughness: 0.52,
    metalness: 0.08,
  });
  const matSecondary = new THREE.MeshStandardMaterial({
    color: secondary,
    roughness: 0.35,
    metalness: 0.14,
  });
  const matDark = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.28,
    metalness: 0.1,
  });
  const matGlow = new THREE.MeshStandardMaterial({
    color: secondary,
    emissive: primary,
    emissiveIntensity: 0.55,
    roughness: 0.22,
  });

  if (speciesId === 'pyrokit') {
    // Ember Fox: 10 distinct parts
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(14, 24, 6, 12), matPrimary);
    body.rotation.z = Math.PI / 2;
    body.position.set(-2, 0, 22);

    const chestRuff = new THREE.Mesh(new THREE.DodecahedronGeometry(13, 0), matSecondary);
    chestRuff.position.set(13, 0, 26);

    const head = new THREE.Mesh(new THREE.SphereGeometry(14, 14, 12), matPrimary);
    head.position.set(16, 0, 42);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(7, 13, 8), matSecondary);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(29, 0, 39);

    const earGeo = new THREE.ConeGeometry(5.5, 16, 6);
    const earL = new THREE.Mesh(earGeo, matPrimary);
    earL.rotation.x = Math.PI / 2 - 0.35;
    earL.position.set(14, 10, 56);
    const earR = new THREE.Mesh(earGeo, matPrimary);
    earR.rotation.x = Math.PI / 2 + 0.35;
    earR.position.set(14, -10, 56);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), matDark);
    eyeL.position.set(27, 6, 44);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), matDark);
    eyeR.position.set(27, -6, 44);

    const pawGeo = new THREE.CylinderGeometry(4, 5, 14, 8);
    pawGeo.rotateX(Math.PI / 2);
    for (const [px, py] of [[10, 11], [10, -11], [-14, 11], [-14, -11]]) {
      const paw = new THREE.Mesh(pawGeo, matDark);
      paw.position.set(px, py, 7);
      bodyPivot.add(paw);
    }

    const tail = new THREE.Group();
    tail.position.set(-20, 0, 24);
    const tailBase = new THREE.Mesh(new THREE.ConeGeometry(9, 26, 8), matPrimary);
    tailBase.rotation.z = Math.PI / 2 + 0.6;
    tailBase.position.set(-10, 0, 10);
    const flameTip = new THREE.Mesh(new THREE.OctahedronGeometry(9, 0), matGlow);
    flameTip.position.set(-20, 0, 20);
    tail.add(tailBase, flameTip);
    animatedParts.push(tail);

    bodyPivot.add(body, chestRuff, head, snout, earL, earR, eyeL, eyeR, tail);
  } else if (speciesId === 'aquafin') {
    // Coral Otter: 9 parts
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(15, 24, 6, 12), matPrimary);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0, 26);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(13, 12, 10), matSecondary);
    belly.scale.set(0.85, 0.95, 1.25);
    belly.position.set(6, 0, 25);

    const head = new THREE.Mesh(new THREE.SphereGeometry(14.5, 14, 12), matPrimary);
    head.position.set(6, 0, 48);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(16, 4, 16), matSecondary);
    crest.position.set(1, 0, 62);
    crest.rotation.y = -0.3;

    const tail = new THREE.Mesh(new THREE.BoxGeometry(24, 16, 5), matSecondary);
    tail.position.set(-18, 0, 14);
    tail.rotation.y = -0.35;
    animatedParts.push(tail);

    const finL = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 5), matPrimary);
    finL.position.set(4, 18, 28);
    const finR = new THREE.Mesh(new THREE.BoxGeometry(10, 14, 5), matPrimary);
    finR.position.set(4, -18, 28);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), matDark);
    eyeL.position.set(18, 6, 50);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), matDark);
    eyeR.position.set(18, -6, 50);

    bodyPivot.add(body, belly, head, crest, tail, finL, finR, eyeL, eyeR);
  } else if (speciesId === 'verdillo') {
    // Leaf Guardian: sprout torso + twin solar leaf crown
    const body = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 28, 10), matPrimary);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0, 20);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(14.5, 4, 8, 14), matSecondary);
    collar.position.set(0, 0, 34);

    const head = new THREE.Mesh(new THREE.SphereGeometry(15, 14, 12), matPrimary);
    head.position.set(3, 0, 46);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3, 14, 8), matDark);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(2, 0, 63);

    const leafGroup = new THREE.Group();
    leafGroup.position.set(2, 0, 70);
    const leafGeo = new THREE.BoxGeometry(22, 11, 3);
    const leafL = new THREE.Mesh(leafGeo, matSecondary);
    leafL.position.set(-9, 8, 2);
    leafL.rotation.set(0.2, 0.3, 0.4);
    const leafR = new THREE.Mesh(leafGeo, matSecondary);
    leafR.position.set(-9, -8, 2);
    leafR.rotation.set(-0.2, 0.3, -0.4);
    leafGroup.add(leafL, leafR);
    animatedParts.push(leafGroup);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.8, 8, 8), matDark);
    eyeL.position.set(16, 6, 48);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(2.8, 8, 8), matDark);
    eyeR.position.set(16, -6, 48);

    const footGeo = new THREE.SphereGeometry(7, 8, 8);
    const footL = new THREE.Mesh(footGeo, matDark);
    footL.position.set(4, 11, 6);
    const footR = new THREE.Mesh(footGeo, matDark);
    footR.position.set(4, -11, 6);

    bodyPivot.add(body, collar, head, stem, leafGroup, eyeL, eyeR, footL, footR);
  } else if (speciesId === 'brizave') {
    // Gale Hawk: soaring wings + crest + beak
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(12, 22, 6, 10), matPrimary);
    body.rotation.z = Math.PI / 2;
    body.position.set(0, 0, 38);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(12.5, 10, 10), matSecondary);
    chest.position.set(10, 0, 38);

    const head = new THREE.Mesh(new THREE.SphereGeometry(11, 12, 10), matPrimary);
    head.position.set(18, 0, 49);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(4.5, 13, 6), matGlow);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(31, 0, 48);

    const wingGeo = new THREE.BoxGeometry(16, 32, 3.5);
    const wingL = new THREE.Mesh(wingGeo, matSecondary);
    wingL.position.set(2, 22, 42);
    const wingR = new THREE.Mesh(wingGeo, matSecondary);
    wingR.position.set(2, -22, 42);
    animatedParts.push(wingL, wingR);

    const tailFan = new THREE.Mesh(new THREE.BoxGeometry(18, 18, 3), matPrimary);
    tailFan.position.set(-20, 0, 36);
    tailFan.rotation.y = 0.25;

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 8), matDark);
    eyeL.position.set(25, 5.5, 51);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 8), matDark);
    eyeR.position.set(25, -5.5, 51);

    bodyPivot.add(body, chest, head, beak, wingL, wingR, tailFan, eyeL, eyeR);
  } else if (speciesId === 'musgon') {
    // Moss Armadillo: boulder shell + glowing spores + stout legs
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(22, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      matPrimary
    );
    shell.rotation.x = Math.PI / 2;
    shell.position.set(-2, 0, 14);

    const ridgeMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
    for (const [rx, ry, rz] of [[0, 0, 36], [-10, 8, 30], [-10, -8, 30], [8, 9, 28], [8, -9, 28]]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(5, 13, 6), ridgeMat);
      spike.rotation.x = Math.PI / 2;
      spike.position.set(rx, ry, rz);
      bodyPivot.add(spike);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(11.5, 10, 10), matSecondary);
    head.position.set(20, 0, 20);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 8), matDark);
    eyeL.position.set(29, 5, 22);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 8), matDark);
    eyeR.position.set(29, -5, 22);

    const legGeo = new THREE.CylinderGeometry(5, 6, 12, 8);
    legGeo.rotateX(Math.PI / 2);
    for (const [lx, ly] of [[10, 15], [10, -15], [-14, 15], [-14, -15]]) {
      const leg = new THREE.Mesh(legGeo, ridgeMat);
      leg.position.set(lx, ly, 6);
      bodyPivot.add(leg);
    }

    bodyPivot.add(shell, head, eyeL, eyeR);
  } else {
    // Chispiri (Volt Hare): tall lightning ears + bolt tail
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(13, 20, 6, 10), matPrimary);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0, 22);

    const head = new THREE.Mesh(new THREE.SphereGeometry(13.5, 12, 10), matPrimary);
    head.position.set(4, 0, 42);

    const earGeo = new THREE.BoxGeometry(5, 7, 26);
    const earL = new THREE.Mesh(earGeo, matSecondary);
    earL.position.set(2, 8, 62);
    earL.rotation.x = -0.22;
    const earR = new THREE.Mesh(earGeo, matSecondary);
    earR.position.set(2, -8, 62);
    earR.rotation.x = 0.22;
    animatedParts.push(earL, earR);

    const cheekL = new THREE.Mesh(new THREE.SphereGeometry(3.8, 8, 8), matGlow);
    cheekL.position.set(14, 9, 39);
    const cheekR = new THREE.Mesh(new THREE.SphereGeometry(3.8, 8, 8), matGlow);
    cheekR.position.set(14, -9, 39);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), matDark);
    eyeL.position.set(16, 5.5, 44);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), matDark);
    eyeR.position.set(16, -5.5, 44);

    const boltTail = new THREE.Mesh(new THREE.BoxGeometry(18, 4, 18), matGlow);
    boltTail.position.set(-18, 0, 26);
    boltTail.rotation.y = 0.55;
    animatedParts.push(boltTail);

    const footGeo = new THREE.BoxGeometry(14, 8, 8);
    const footL = new THREE.Mesh(footGeo, matDark);
    footL.position.set(4, 10, 5);
    const footR = new THREE.Mesh(footGeo, matDark);
    footR.position.set(4, -10, 5);

    bodyPivot.add(body, head, earL, earR, cheekL, cheekR, eyeL, eyeR, boltTail, footL, footR);
  }

  return { root, bodyPivot, animatedParts };
}

function buildSummoningOrbMesh(team: 'player' | 'enemy', shadowTex: THREE.Texture): {
  root: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  core: THREE.Mesh;
} {
  const root = new THREE.Group();
  const color = team === 'player' ? '#10b981' : '#f43f5e';
  const accent = team === 'player' ? '#fde047' : '#fb923c';

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(34, 18),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 })
  );
  shadow.position.z = 2.5;

  const plinth = new THREE.Mesh(
    new THREE.RingGeometry(24, 34, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false })
  );
  plinth.position.z = 4;

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(18, 0),
    new THREE.MeshPhysicalMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.65,
      roughness: 0.15,
      metalness: 0.25,
      clearcoat: 1.0,
    })
  );
  core.position.z = 36;

  const ringMat = new THREE.MeshStandardMaterial({
    color: accent,
    roughness: 0.28,
    metalness: 0.78,
  });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(27, 2.5, 8, 24), ringMat);
  ringA.position.z = 36;

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(23, 2.0, 8, 24), ringMat);
  ringB.position.z = 36;
  ringB.rotation.x = Math.PI / 2;

  root.add(shadow, plinth, core, ringA, ringB);
  return { root, ringA, ringB, core };
}

interface UnitActorRecord {
  unitId: string;
  speciesKey: string;
  team: 'player' | 'enemy';
  isRuler: boolean;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  facingChevron: THREE.Group;
  animatedParts: THREE.Object3D[];
  visualX: number;
  visualY: number;
  visualZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  visualYaw: number;
  targetYaw: number;
  lastHp: number;
  lastAp: number;
  lastGridX: number;
  lastGridY: number;
  hitFlashTimer: number;
  lungeTimer: number;
  lastHpDelta: number;
  hpDeltaSeq: number;
  hpDeltaTimer: number;
}

interface ImpactRingFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

interface OrbActorRecord {
  orbId: string;
  team: 'player' | 'enemy';
  root: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  core: THREE.Mesh;
  worldX: number;
  worldY: number;
  worldZ: number;
}

interface TileVisualRecord {
  gx: number;
  gy: number;
  hitMesh: THREE.Mesh;
  highlightMesh: THREE.Mesh;
  highlightMat: THREE.MeshBasicMaterial;
  borderLine: THREE.LineLoop;
  borderMat: THREE.LineBasicMaterial;
}

export class BattleArenaLayer {
  public readonly group = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly grassGroup = new THREE.Group();
  private readonly tilesGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private readonly actorsGroup = new THREE.Group();
  private readonly selectionRing: THREE.Mesh;
  private readonly hoverRing: THREE.Mesh;
  private readonly impactRingGeo: THREE.RingGeometry;

  private readonly shadowTex: THREE.CanvasTexture;
  private readonly arenaTurfTex: THREE.CanvasTexture;
  private readonly arenaStoneTex: THREE.CanvasTexture;
  private readonly arenaHighGroundTex: THREE.CanvasTexture;
  private tileVisuals: TileVisualRecord[] = [];
  private grassMesh: THREE.InstancedMesh | null = null;
  private propDisposables: Array<{ dispose: () => void }> = [];
  private arenaDisposables: Array<{ dispose: () => void }> = [];
  private impactRings: ImpactRingFx[] = [];
  private pendingCameraShake = 0;

  private unitActors = new Map<string, UnitActorRecord>();
  private orbActors = new Map<string, OrbActorRecord>();

  private activeTerrain: TerrainMapData | null = null;
  private lastBattleRef: BattleState | null = null;
  public readonly vfxEngine: VfxEngine;
  private lastProcessedVfxSeq = 0;
  private hasInitialSync = false;
  private shadowsEnabled = false;

  /** Center of the tactical grid in world coordinates (player position at battle start). */
  private battleCenterX = 0;
  private battleCenterY = 0;

  private readonly resolveCellWorld = (
    gx: number,
    gy: number
  ): { x: number; y: number; z: number } => {
    const { worldX, worldY } = tacticalCellToWorld(gx, gy);
    const x = this.battleCenterX + worldX;
    const y = this.battleCenterY + worldY;
    const z = this.getTileSurfaceZ(gx, gy, x, y);
    return { x, y, z };
  };

  constructor(private readonly modelRegistry: ModelSlotRegistry, isSoftwareGl = false) {
    this.vfxEngine = new VfxEngine(isSoftwareGl);
    this.shadowTex = createContactShadowTex();
    this.arenaTurfTex = createProceduralArenaTexture('turf');
    this.arenaStoneTex = createProceduralArenaTexture('stone');
    this.arenaHighGroundTex = createProceduralArenaTexture('high');
    this.impactRingGeo = new THREE.RingGeometry(18, 28, 28);

    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(46, 55, 32),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    this.selectionRing.visible = false;

    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(50, 56, 4),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    this.hoverRing.rotation.z = Math.PI / 4;
    this.hoverRing.visible = false;

    this.group.add(
      this.propsGroup,
      this.grassGroup,
      this.tilesGroup,
      this.selectionRing,
      this.hoverRing,
      this.fxGroup,
      this.vfxEngine.group,
      this.actorsGroup
    );
    this.group.visible = false;
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    applyShadowFlags(this.tilesGroup, false, enabled);
    applyShadowFlags(this.propsGroup, enabled, enabled);
    applyShadowFlags(this.actorsGroup, enabled, enabled);
    if (this.grassMesh) {
      this.grassMesh.castShadow = false;
      this.grassMesh.receiveShadow = enabled;
    }
  }

  public consumeCameraShake(): number {
    const val = this.pendingCameraShake + this.vfxEngine.consumeCameraShake();
    this.pendingCameraShake = 0;
    return Math.min(1.25, val);
  }

  public consumeHitStop(): number {
    return this.vfxEngine.consumeHitStop();
  }

  public consumeCameraPunch(): number {
    return this.vfxEngine.consumeCameraPunch();
  }

  public getVfxScreenFlash(): ScreenFlashState {
    return this.vfxEngine.getScreenFlash();
  }

  public getDomeEclipseAlpha(): number {
    return this.vfxEngine.getDomeEclipseAlpha();
  }

  public getReactionBanner(): ReactionBannerState | null {
    return this.vfxEngine.getReactionBanner();
  }

  public setVfxQualityPreset(
    preset: VfxQualityPreset,
    isSoftwareGl = false
  ): VfxPerformanceProfile {
    return this.vfxEngine.setQualityPreset(preset, isSoftwareGl);
  }

  public applyCustomHiveOverride(
    override: CustomHiveVfxOverride | null,
    role: 'projectile' | 'impact' | 'aura'
  ): void {
    this.vfxEngine.applyCustomHiveOverride(override, role);
  }

  public getVfxMetrics(): VfxEngineMetrics {
    return this.vfxEngine.getMetrics();
  }

  private getTileSurfaceZ(gx: number, gy: number, wx: number, wy: number): number {
    if (!this.activeTerrain) return 0;
    const baseZ = sampleTerrainWorldZ(this.activeTerrain, wx, wy);
    const battle = this.lastBattleRef;
    if (!battle) return baseZ;
    const tile = battle.tiles[gy * battle.gridWidth + gx];
    return baseZ + (tile?.kind === 'high_ground' ? 22 : 0);
  }

  /**
   * Setup battle on the existing world terrain heightmap with full 3D tile plinths,
   * natural dais platform, tall grass tufts, obstacle clusters, and perimeter trees.
   */
  public setupBattleOnWorld(
    map: TerrainMapData,
    battle: BattleState,
    playerWorldX: number,
    playerWorldY: number
  ): void {
    this.clearArenaMeshes();
    this.activeTerrain = map;
    this.lastBattleRef = battle;

    this.battleCenterX = playerWorldX;
    this.battleCenterY = playerWorldY;

    const centerX = playerWorldX;
    const centerY = playerWorldY;

    let minGridZ = Infinity;
    for (const tile of battle.tiles) {
      const { worldX, worldY } = tacticalCellToWorld(tile.x, tile.y);
      const tz = sampleTerrainWorldZ(map, centerX + worldX, centerY + worldY);
      if (tz < minGridZ) minGridZ = tz;
    }
    if (!Number.isFinite(minGridZ)) {
      minGridZ = sampleTerrainWorldZ(map, centerX, centerY);
    }

    // 0. Grounded outer arena meadow & stepped stone dais inside the battle dome
    const outerEarthGeo = new THREE.CircleGeometry(2950, 36);
    const outerEarthMat = new THREE.MeshStandardMaterial({
      color: '#1b2620',
      roughness: 0.96,
      metalness: 0.02,
    });
    const outerEarth = new THREE.Mesh(outerEarthGeo, outerEarthMat);
    outerEarth.position.set(centerX, centerY, minGridZ - 28);

    const daisGeo = new THREE.CylinderGeometry(640, 690, 26, 8);
    daisGeo.rotateX(Math.PI / 2);
    const daisMat = new THREE.MeshStandardMaterial({
      map: this.arenaStoneTex,
      color: '#64748b',
      roughness: 0.82,
      metalness: 0.08,
    });
    const daisMesh = new THREE.Mesh(daisGeo, daisMat);
    daisMesh.position.set(centerX, centerY, minGridZ - 16);

    const trimRingGeo = new THREE.RingGeometry(575, 625, 8);
    const trimRingMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      roughness: 0.45,
      metalness: 0.45,
    });
    const trimRing = new THREE.Mesh(trimRingGeo, trimRingMat);
    trimRing.position.set(centerX, centerY, minGridZ - 2);

    this.tilesGroup.add(outerEarth, daisMesh, trimRing);
    this.arenaDisposables.push(
      outerEarthGeo,
      outerEarthMat,
      daisGeo,
      daisMat,
      trimRingGeo,
      trimRingMat
    );

    // 1. Build 7x7 3D ground plinths, interactive hit planes, highlights & borders
    const half = BATTLE_CELL_SIZE * 0.48;
    const hitGeo = new THREE.PlaneGeometry(BATTLE_CELL_SIZE * 0.96, BATTLE_CELL_SIZE * 0.96);
    const hlGeo = new THREE.PlaneGeometry(BATTLE_CELL_SIZE * 0.88, BATTLE_CELL_SIZE * 0.88);
    const stdSlabGeo = new THREE.BoxGeometry(BATTLE_CELL_SIZE * 0.95, BATTLE_CELL_SIZE * 0.95, 18);
    const highSlabGeo = new THREE.BoxGeometry(BATTLE_CELL_SIZE * 0.95, BATTLE_CELL_SIZE * 0.95, 40);
    const borderPoints = [
      new THREE.Vector3(-half, -half, 0),
      new THREE.Vector3(half, -half, 0),
      new THREE.Vector3(half, half, 0),
      new THREE.Vector3(-half, half, 0),
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPoints);

    const plainMat = new THREE.MeshStandardMaterial({
      map: this.arenaTurfTex,
      color: '#86efac',
      roughness: 0.88,
      metalness: 0.02,
    });
    const grassTileMat = new THREE.MeshStandardMaterial({
      map: this.arenaTurfTex,
      color: '#4ade80',
      roughness: 0.9,
      metalness: 0.02,
    });
    const stoneTileMat = new THREE.MeshStandardMaterial({
      map: this.arenaStoneTex,
      color: '#cbd5e1',
      roughness: 0.72,
      metalness: 0.1,
    });
    const highGroundMat = new THREE.MeshStandardMaterial({
      map: this.arenaHighGroundTex,
      color: '#fde68a',
      roughness: 0.56,
      metalness: 0.16,
    });
    const obstacleMat = new THREE.MeshStandardMaterial({
      map: this.arenaStoneTex,
      color: '#334155',
      roughness: 0.85,
      metalness: 0.12,
    });

    this.arenaDisposables.push(
      hitGeo,
      hlGeo,
      stdSlabGeo,
      highSlabGeo,
      borderGeo,
      plainMat,
      grassTileMat,
      stoneTileMat,
      highGroundMat,
      obstacleMat
    );

    const grassTileCenters: Array<{ wx: number; wy: number; wz: number }> = [];

    for (const tile of battle.tiles) {
      const { worldX, worldY } = tacticalCellToWorld(tile.x, tile.y);
      const wx = centerX + worldX;
      const wy = centerY + worldY;
      const baseZ = sampleTerrainWorldZ(map, wx, wy);
      const isHigh = tile.kind === 'high_ground';
      const topZ = baseZ + (isHigh ? 22 : 0);

      const slabMat =
        tile.kind === 'high_ground'
          ? highGroundMat
          : tile.kind === 'stone'
            ? stoneTileMat
            : tile.kind === 'grass'
              ? grassTileMat
              : tile.kind === 'obstacle'
                ? obstacleMat
                : plainMat;
      const slabMesh = new THREE.Mesh(isHigh ? highSlabGeo : stdSlabGeo, slabMat);
      slabMesh.position.set(wx, wy, topZ - (isHigh ? 20 : 9));
      this.tilesGroup.add(slabMesh);

      if (tile.kind === 'grass') {
        grassTileCenters.push({ wx, wy, wz: topZ });
      } else if (tile.kind === 'obstacle') {
        const rockCluster = buildRockClusterObstacle();
        rockCluster.position.set(wx, wy, topZ);
        this.propsGroup.add(rockCluster);
        this.propDisposables.push({ dispose: () => disposeObject3DResources(rockCluster) });
      }

      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(wx, wy, topZ + 5);
      hitMesh.userData.battleTile = { gx: tile.x, gy: tile.y };

      const highlightMat = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const highlightMesh = new THREE.Mesh(hlGeo, highlightMat);
      highlightMesh.position.set(wx, wy, topZ + 2.5);
      highlightMesh.visible = false;

      const borderMat = new THREE.LineBasicMaterial({
        color: isHigh ? '#fbbf24' : '#94a3b8',
        transparent: true,
        opacity: tile.kind === 'obstacle' ? 0.45 : 0.72,
      });
      const borderLine = new THREE.LineLoop(borderGeo, borderMat);
      borderLine.position.set(wx, wy, topZ + 1.8);

      this.arenaDisposables.push(hitMat, highlightMat, borderMat);
      this.tilesGroup.add(hitMesh, highlightMesh, borderLine);
      this.tileVisuals.push({
        gx: tile.x,
        gy: tile.y,
        hitMesh,
        highlightMesh,
        highlightMat,
        borderLine,
        borderMat,
      });
    }

    // 2. Build 3D tall grass tufts around grass tiles
    if (grassTileCenters.length > 0) {
      const bladeGeo = new THREE.ConeGeometry(11, 32, 4);
      bladeGeo.rotateX(Math.PI / 2);
      bladeGeo.translate(0, 0, 15);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: '#22c55e',
        roughness: 0.65,
        metalness: 0.02,
      });
      const offsets = [
        [-42, -42],
        [0, -45],
        [42, -42],
        [-45, 0],
        [45, 0],
        [-42, 42],
        [0, 45],
        [42, 42],
      ];
      const inst = new THREE.InstancedMesh(
        bladeGeo,
        bladeMat,
        grassTileCenters.length * offsets.length
      );
      let idx = 0;
      for (const gt of grassTileCenters) {
        for (const [ox, oy] of offsets) {
          const px = gt.wx + ox;
          const py = gt.wy + oy;
          _dummy.position.set(px, py, gt.wz);
          _dummy.rotation.set(0, 0, (px + py) * 0.04);
          _dummy.scale.setScalar(0.8 + Math.abs(Math.sin(px * 0.09)) * 0.35);
          _dummy.updateMatrix();
          inst.setMatrixAt(idx, _dummy.matrix);
          _grassColor.setRGB(0.16, 0.7 + (idx % 3) * 0.08, 0.28);
          inst.setColorAt(idx, _grassColor);
          idx++;
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      this.grassMesh = inst;
      this.grassGroup.add(inst);
    }

    // 3. Natural perimeter barriers (trees & boulders framing the arena inside the dome)
    const propKinds = ['pine_tree', 'oak_tree', 'rock_cluster'] as const;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + 0.22;
      const radius = 735 + (i % 3) * 65;
      const px = centerX + Math.cos(angle) * radius;
      const py = centerY + Math.sin(angle) * radius;
      const pz = minGridZ - 26;
      const kind = propKinds[i % propKinds.length];
      const propObj = createProceduralPropMesh(kind);
      const scale = kind === 'rock_cluster' ? 1.15 : 1.05 + (i % 3) * 0.15;
      propObj.position.set(px, py, pz);
      propObj.rotation.set(0, 0, angle + i * 0.7);
      propObj.scale.setScalar(scale);
      this.propsGroup.add(propObj);
      this.propDisposables.push({ dispose: () => disposeObject3DResources(propObj) });
    }

    this.syncBattleState(battle);
  }

  public getSelectedUnitWorldPos(): { x: number; y: number } | null {
    const battle = this.lastBattleRef;
    if (!battle) return null;
    const sel =
      battle.units.find((u) => u.unitId === battle.selectedUnitId && u.hp > 0) ??
      battle.units.find((u) => u.team === 'player' && u.hp > 0) ??
      null;
    if (!sel) return null;
    const { worldX, worldY } = tacticalCellToWorld(sel.x, sel.y);
    return { x: this.battleCenterX + worldX, y: this.battleCenterY + worldY };
  }

  private spawnImpactRing(worldX: number, worldY: number, worldZ: number, color: string): void {
    if (this.impactRings.length >= 10) {
      const oldest = this.impactRings.shift();
      if (oldest) {
        this.fxGroup.remove(oldest.mesh);
        oldest.mat.dispose();
      }
    }
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(this.impactRingGeo, mat);
    mesh.position.set(worldX, worldY, worldZ + 7);
    mesh.scale.set(0.65, 0.65, 1);
    this.fxGroup.add(mesh);
    this.impactRings.push({ mesh, mat, age: 0, duration: 0.52 });
  }

  public getRaycastHitMeshes(): THREE.Object3D[] {
    return this.tileVisuals.map((t) => t.hitMesh);
  }

  public setHoveredCell(cell: { gx: number; gy: number } | null): void {
    if (!cell || !this.activeTerrain) {
      this.hoverRing.visible = false;
      return;
    }
    const { worldX, worldY } = tacticalCellToWorld(cell.gx, cell.gy);
    const wx = this.battleCenterX + worldX;
    const wy = this.battleCenterY + worldY;
    const z = this.getTileSurfaceZ(cell.gx, cell.gy, wx, wy);
    this.hoverRing.position.set(wx, wy, z + 6);
    this.hoverRing.visible = true;
  }

  public setupArenaScene(arena: BattleArenaSceneData, battle: BattleState): void {
    this.clearArenaMeshes();
    this.activeTerrain = arena.terrain;
    this.lastBattleRef = battle;

    // 1. Place 3D Warcraft III .glb arena props
    for (const p of arena.props) {
      const z = sampleTerrainWorldZ(arena.terrain, p.worldX, p.worldY);
      const baseScale = p.scale || 1;
      const [sx, sy, sz] = p.scaleXYZ ?? [baseScale, baseScale, baseScale];

      let obj: THREE.Object3D;
      if (p.slotName) {
        const inst = this.modelRegistry.instantiateSlotObject(p.slotName, {
          player: p.player ?? 0,
        });
        obj = inst.object;
        this.propDisposables.push(...inst.disposables);
      } else {
        obj = createProceduralPropMesh(p.proceduralId ?? 'human_house');
        this.propDisposables.push({ dispose: () => disposeObject3DResources(obj) });
      }
      obj.position.set(p.worldX, p.worldY, z);
      obj.rotation.set(0, 0, THREE.MathUtils.degToRad(p.rotationDeg));
      obj.scale.set(sx, sy, sz);
      this.propsGroup.add(obj);
    }

    // 2. Build 3D tall grass tufts on grass tactical tiles
    if (arena.grassPatches.length > 0) {
      const bladeGeo = new THREE.ConeGeometry(12, 34, 4);
      bladeGeo.rotateX(Math.PI / 2);
      bladeGeo.translate(0, 0, 16);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: '#22c55e',
        roughness: 0.65,
        metalness: 0.02,
      });

      const positions: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
      for (const patch of arena.grassPatches) {
        // Place lush edge clusters around perimeter of each grass cell so unit remains clear
        const offsets = [
          [-40, -40],
          [0, -44],
          [40, -40],
          [-44, 0],
          [44, 0],
          [-40, 40],
          [0, 44],
          [40, 40],
        ];
        const cx = (patch.minX + patch.maxX) * 0.5;
        const cy = (patch.minY + patch.maxY) * 0.5;
        for (const [ox, oy] of offsets) {
          const wx = cx + ox;
          const wy = cy + oy;
          const wz = sampleTerrainWorldZ(arena.terrain, wx, wy);
          positions.push({
            x: wx,
            y: wy,
            z: wz,
            scale: 0.8 + Math.abs(Math.sin(wx * 0.09)) * 0.35,
            rot: (wx + wy) * 0.04,
          });
        }
      }

      const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, positions.length);
      positions.forEach((p, idx) => {
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, 0, p.rot);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();
        inst.setMatrixAt(idx, _dummy.matrix);
        _grassColor.setRGB(0.15, 0.68 + (idx % 3) * 0.08, 0.28);
        inst.setColorAt(idx, _grassColor);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      this.grassMesh = inst;
      this.grassGroup.add(inst);
    }

    // 3. Build 7x7 interactive 3D ground tiles & highlight planes
    const half = BATTLE_CELL_SIZE * 0.48;
    const hitGeo = new THREE.PlaneGeometry(BATTLE_CELL_SIZE * 0.96, BATTLE_CELL_SIZE * 0.96);
    const hlGeo = new THREE.PlaneGeometry(BATTLE_CELL_SIZE * 0.88, BATTLE_CELL_SIZE * 0.88);
    const borderPoints = [
      new THREE.Vector3(-half, -half, 0),
      new THREE.Vector3(half, -half, 0),
      new THREE.Vector3(half, half, 0),
      new THREE.Vector3(-half, half, 0),
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPoints);

    for (const tile of battle.tiles) {
      const { worldX, worldY } = tacticalCellToWorld(tile.x, tile.y);
      const z = sampleTerrainWorldZ(arena.terrain, worldX, worldY);

      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.set(worldX, worldY, z + 5);
      hitMesh.userData.battleTile = { gx: tile.x, gy: tile.y };

      const highlightMat = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const highlightMesh = new THREE.Mesh(hlGeo, highlightMat);
      highlightMesh.position.set(worldX, worldY, z + 3.8);
      highlightMesh.visible = false;

      const borderMat = new THREE.LineBasicMaterial({
        color: tile.kind === 'high_ground' ? '#fbbf24' : '#94a3b8',
        transparent: true,
        opacity: tile.kind === 'obstacle' ? 0.6 : 0.9,
      });
      const borderLine = new THREE.LineLoop(borderGeo, borderMat);
      borderLine.position.set(worldX, worldY, z + 3.2);

      this.tilesGroup.add(hitMesh, highlightMesh, borderLine);
      this.tileVisuals.push({
        gx: tile.x,
        gy: tile.y,
        hitMesh,
        highlightMesh,
        highlightMat,
        borderLine,
        borderMat,
      });
    }

    this.syncBattleState(battle);
  }

  public syncBattleState(battle: BattleState): void {
    this.lastBattleRef = battle;
    if (!this.activeTerrain) return;

    const selectedUnit: TacticalUnit | null =
      battle.units.find((u) => u.unitId === battle.selectedUnitId && u.hp > 0) ??
      battle.units.find((u) => u.team === 'player' && u.hp > 0) ??
      null;

    const isPlayerTurn = battle.phase === 'command';
    const isPlayerSelected = Boolean(selectedUnit && selectedUnit.team === 'player');

    const reachable =
      isPlayerTurn && isPlayerSelected && selectedUnit && battle.actionMode === 'move'
        ? getReachableTiles(battle, selectedUnit)
        : new Map<string, number>();

    const activeMove = selectedUnit
      ? selectedUnit.moves[battle.selectedMoveIndex] ?? selectedUnit.moves[0]
      : null;
    const attackRange = activeMove ? MOVES_DB[activeMove.moveId]?.range ?? 1 : 1;

    const attackTargets =
      isPlayerTurn && isPlayerSelected && selectedUnit && battle.actionMode === 'attack'
        ? getValidAttackTargets(battle, selectedUnit, attackRange)
        : [];
    const summonTargets =
      isPlayerTurn && selectedUnit && selectedUnit.isRuler && battle.actionMode === 'summon'
        ? getValidSummonTiles(battle, selectedUnit)
        : [];

    const playerRuler = battle.units.find((u) => u.team === 'player' && u.isRuler && u.hp > 0);
    const potionSet = new Set<string>();
    if (isPlayerTurn && battle.actionMode === 'potion' && playerRuler) {
      for (const u of battle.units) {
        if (
          u.team === 'player' &&
          u.hp > 0 &&
          u.hp < u.maxHp &&
          manhattan(playerRuler.x, playerRuler.y, u.x, u.y) <= 2
        ) {
          potionSet.add(`${u.x},${u.y}`);
        }
      }
    }

    // 1. Update tile highlights
    for (const tv of this.tileVisuals) {
      const key = `${tv.gx},${tv.gy}`;
      const isMove = reachable.has(key);
      const isAtk = attackTargets.some((t) => t.x === tv.gx && t.y === tv.gy);
      const isSum = summonTargets.some((t) => t.x === tv.gx && t.y === tv.gy);
      const isPot = potionSet.has(key);

      if (isAtk) {
        tv.highlightMesh.visible = true;
        tv.highlightMat.color.set('#f43f5e');
        tv.highlightMat.opacity = 0.5;
        tv.borderMat.color.set('#fda4af');
        tv.borderMat.opacity = 0.9;
      } else if (isMove) {
        tv.highlightMesh.visible = true;
        tv.highlightMat.color.set('#0ea5e9');
        tv.highlightMat.opacity = 0.4;
        tv.borderMat.color.set('#7dd3fc');
        tv.borderMat.opacity = 0.85;
      } else if (isSum) {
        tv.highlightMesh.visible = true;
        tv.highlightMat.color.set('#10b981');
        tv.highlightMat.opacity = 0.45;
        tv.borderMat.color.set('#6ee7b7');
        tv.borderMat.opacity = 0.9;
      } else if (isPot) {
        tv.highlightMesh.visible = true;
        tv.highlightMat.color.set('#14b8a6');
        tv.highlightMat.opacity = 0.45;
        tv.borderMat.color.set('#5eead4');
        tv.borderMat.opacity = 0.9;
      } else {
        tv.highlightMesh.visible = false;
        const tile = battle.tiles[tv.gy * battle.gridWidth + tv.gx];
        tv.borderMat.color.set(tile?.kind === 'high_ground' ? '#fbbf24' : '#94a3b8');
        tv.borderMat.opacity = tile?.kind === 'obstacle' ? 0.12 : 0.32;
      }
    }

    // 2. Sync Units
    const aliveIds = new Set<string>();
    for (const u of battle.units) {
      if (u.hp <= 0) continue;
      aliveIds.add(u.unitId);

      const { worldX, worldY } = tacticalCellToWorld(u.x, u.y);
      const wx = this.battleCenterX + worldX;
      const wy = this.battleCenterY + worldY;
      const worldZ = this.getTileSurfaceZ(u.x, u.y, wx, wy);
      const yaw = facingToYaw(u.facing);

      let rec = this.unitActors.get(u.unitId);
      if (!rec) {
        const model = u.isRuler && !u.speciesId
          ? { ...buildBattleRulerMesh(u.team, this.shadowTex), animatedParts: [] }
          : buildCreature3DModel(u.speciesId ?? 'pyrokit', this.shadowTex);
        const chevron = buildFacingChevronMesh(u.team);
        model.root.add(chevron);
        model.root.position.set(wx, wy, worldZ);
        model.bodyPivot.rotation.z = yaw;
        chevron.rotation.z = yaw;

        this.actorsGroup.add(model.root);
        rec = {
          unitId: u.unitId,
          speciesKey: u.speciesId ?? 'ruler',
          team: u.team,
          isRuler: u.isRuler,
          root: model.root,
          bodyPivot: model.bodyPivot,
          facingChevron: chevron,
          animatedParts: model.animatedParts,
          visualX: wx,
          visualY: wy,
          visualZ: worldZ,
          targetX: wx,
          targetY: wy,
          targetZ: worldZ,
          visualYaw: yaw,
          targetYaw: yaw,
          lastHp: u.hp,
          lastAp: u.ap,
          lastGridX: u.x,
          lastGridY: u.y,
          hitFlashTimer: 0,
          lungeTimer: 0,
          lastHpDelta: 0,
          hpDeltaSeq: 0,
          hpDeltaTimer: 0,
        };
        this.unitActors.set(u.unitId, rec);
        if (this.hasInitialSync && !u.isRuler) {
          this.spawnImpactRing(wx, wy, worldZ, '#fbbf24');
          const hatchSpecies = u.speciesId ? SPECIES_BY_ID[u.speciesId] : null;
          this.vfxEngine.playCue(
            {
              seq: -1,
              kind: 'hatch',
              moveId: 'hatch',
              moveName: 'Eclosión',
              moveType: hatchSpecies?.type ?? 'Normal',
              attackerUnitId: u.unitId,
              attackerX: u.x,
              attackerY: u.y,
              isRuler: false,
              targets: [
                {
                  unitId: u.unitId,
                  x: u.x,
                  y: u.y,
                  damage: 0,
                  effectiveness: 1,
                  angleZone: 'front',
                },
              ],
            },
            this.resolveCellWorld
          );
        }
      } else {
        const hpDelta = u.hp - rec.lastHp;
        if (hpDelta < 0) {
          rec.hitFlashTimer = 0.45;
          rec.lastHpDelta = hpDelta;
          rec.hpDeltaSeq += 1;
          rec.hpDeltaTimer = 1.05;
          const hasUnseenCue = Boolean(
            (battle.vfxQueue && battle.vfxQueue.some((c) => c.seq > this.lastProcessedVfxSeq)) ||
              (battle.lastVfxCue && battle.lastVfxCue.seq > this.lastProcessedVfxSeq)
          );
          if (!hasUnseenCue) {
            this.pendingCameraShake = Math.min(1, this.pendingCameraShake + 0.5);
            this.spawnImpactRing(wx, wy, worldZ, '#f43f5e');
          }
        } else if (hpDelta > 0) {
          rec.lastHpDelta = hpDelta;
          rec.hpDeltaSeq += 1;
          rec.hpDeltaTimer = 1.05;
          this.spawnImpactRing(wx, wy, worldZ, '#10b981');
        }

        const movedTile = u.x !== rec.lastGridX || u.y !== rec.lastGridY;
        if (!movedTile && u.ap < rec.lastAp) {
          rec.lungeTimer = 0.32;
        }

        rec.lastHp = u.hp;
        rec.lastAp = u.ap;
        rec.lastGridX = u.x;
        rec.lastGridY = u.y;
        rec.targetX = wx;
        rec.targetY = wy;
        rec.targetZ = worldZ;
        rec.targetYaw = yaw;
      }

      const sp = u.speciesId ? SPECIES_BY_ID[u.speciesId] : null;
      this.vfxEngine.auraSystem.syncUnitAura({
        unitId: u.unitId,
        x: wx,
        y: wy,
        z: worldZ,
        element: sp?.type ?? 'Normal',
        team: u.team,
        isRuler: u.isRuler,
        ultimateReady: !u.isRuler && u.lifespan <= 3,
      });
    }

    this.vfxEngine.auraSystem.retainOnly(aliveIds);

    for (const [id, rec] of this.unitActors.entries()) {
      if (!aliveIds.has(id)) {
        this.spawnImpactRing(rec.visualX, rec.visualY, rec.visualZ, '#f59e0b');
        this.actorsGroup.remove(rec.root);
        disposeObject3DResources(rec.root);
        this.unitActors.delete(id);
      }
    }

    // 3. Sync Orbs
    const aliveOrbIds = new Set<string>();
    for (const orb of battle.orbs) {
      if (orb.hp <= 0) continue;
      aliveOrbIds.add(orb.orbId);
      const { worldX, worldY } = tacticalCellToWorld(orb.x, orb.y);
      const wx = this.battleCenterX + worldX;
      const wy = this.battleCenterY + worldY;
      const worldZ = this.getTileSurfaceZ(orb.x, orb.y, wx, wy);
      if (!this.orbActors.has(orb.orbId)) {
        const built = buildSummoningOrbMesh(orb.team, this.shadowTex);
        built.root.position.set(wx, wy, worldZ);
        this.actorsGroup.add(built.root);
        this.orbActors.set(orb.orbId, {
          orbId: orb.orbId,
          team: orb.team,
          ...built,
          worldX: wx,
          worldY: wy,
          worldZ,
        });
        this.spawnImpactRing(wx, wy, worldZ, orb.team === 'player' ? '#10b981' : '#f43f5e');
      }
    }

    for (const [id, rec] of this.orbActors.entries()) {
      if (!aliveOrbIds.has(id)) {
        this.spawnImpactRing(rec.worldX, rec.worldY, rec.worldZ, '#fbbf24');
        this.actorsGroup.remove(rec.root);
        disposeObject3DResources(rec.root);
        this.orbActors.delete(id);
      }
    }

    // 4. Selection Ring
    if (selectedUnit) {
      const { worldX, worldY } = tacticalCellToWorld(selectedUnit.x, selectedUnit.y);
      const wx = this.battleCenterX + worldX;
      const wy = this.battleCenterY + worldY;
      const z = this.getTileSurfaceZ(selectedUnit.x, selectedUnit.y, wx, wy);
      this.selectionRing.position.set(wx, wy, z + 5.2);
      this.selectionRing.visible = true;
    } else {
      this.selectionRing.visible = false;
    }

    // 5. Play unseen combat VFX cues
    const cues =
      battle.vfxQueue && battle.vfxQueue.length > 0
        ? battle.vfxQueue
        : battle.lastVfxCue
          ? [battle.lastVfxCue]
          : [];
    for (const cue of cues) {
      if (cue.seq > this.lastProcessedVfxSeq) {
        this.lastProcessedVfxSeq = cue.seq;
        this.vfxEngine.playCue(cue, this.resolveCellWorld);
      }
    }
    this.setShadowsEnabled(this.shadowsEnabled);
    this.hasInitialSync = true;
  }

  public stepAnimation(dt: number, timeSec: number, camera?: THREE.Camera): boolean {
    if (!this.group.visible) return false;
    let animating = false;
    const damp = 1 - Math.exp(-11 * dt);

    for (const rec of this.unitActors.values()) {
      const dx = rec.targetX - rec.visualX;
      const dy = rec.targetY - rec.visualY;
      const dz = rec.targetZ - rec.visualZ;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 0.4) {
        rec.visualX += dx * damp;
        rec.visualY += dy * damp;
        rec.visualZ += dz * damp;
        // Little hop arc while sliding between tiles
        const hop = Math.min(24, dist * 0.14);
        rec.root.position.set(rec.visualX, rec.visualY, rec.visualZ + hop);
        animating = true;
      } else {
        rec.visualX = rec.targetX;
        rec.visualY = rec.targetY;
        rec.visualZ = rec.targetZ;
        rec.root.position.set(rec.visualX, rec.visualY, rec.visualZ);
      }

      // Shortest-angle yaw damping
      let yawDiff = rec.targetYaw - rec.visualYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      if (Math.abs(yawDiff) > 0.01) {
        rec.visualYaw += yawDiff * damp;
        animating = true;
      } else {
        rec.visualYaw = rec.targetYaw;
      }
      rec.bodyPivot.rotation.z = rec.visualYaw;
      rec.facingChevron.rotation.z = rec.visualYaw;

      // Subtle idle breathing / flying bob
      rec.bodyPivot.position.z = Math.sin(timeSec * 2.8 + rec.visualX * 0.02) * 2.2;
      for (const part of rec.animatedParts) {
        part.rotation.x = Math.sin(timeSec * 5.2) * 0.14;
      }

      // Attack lunge along facing direction (+X in local bodyPivot space) or hit recoil shake
      let localXOffset = 0;
      if (rec.lungeTimer > 0) {
        rec.lungeTimer = Math.max(0, rec.lungeTimer - dt);
        const phase = 1 - rec.lungeTimer / 0.32;
        localXOffset += Math.sin(phase * Math.PI) * 24;
        animating = true;
      }
      if (rec.hitFlashTimer > 0) {
        rec.hitFlashTimer = Math.max(0, rec.hitFlashTimer - dt);
        localXOffset += Math.sin(rec.hitFlashTimer * 48) * 7;
        animating = true;
      }
      rec.bodyPivot.position.x = localXOffset;

      if (rec.hpDeltaTimer > 0) {
        rec.hpDeltaTimer = Math.max(0, rec.hpDeltaTimer - dt);
        animating = true;
      }
    }

    // Expand & fade 3D shockwave / summon / heal rings
    for (let i = this.impactRings.length - 1; i >= 0; i--) {
      const fx = this.impactRings[i];
      fx.age += dt;
      if (fx.age >= fx.duration) {
        this.fxGroup.remove(fx.mesh);
        fx.mat.dispose();
        this.impactRings.splice(i, 1);
      } else {
        const t = fx.age / fx.duration;
        const easeOut = 1 - Math.pow(1 - t, 3);
        const scale = 0.65 + easeOut * 2.35;
        fx.mesh.scale.set(scale, scale, 1);
        fx.mat.opacity = 0.92 * (1 - t);
        animating = true;
      }
    }

    for (const orb of this.orbActors.values()) {
      orb.ringA.rotation.y = timeSec * 1.9;
      orb.ringB.rotation.z = -timeSec * 2.3;
      orb.core.rotation.z = timeSec * 1.1;
      orb.core.position.z = 36 + Math.sin(timeSec * 3.4) * 4;
      animating = true;
    }

    if (this.selectionRing.visible) {
      const pulse = 1 + Math.sin(timeSec * 4.5) * 0.05;
      this.selectionRing.scale.set(pulse, pulse, 1);
      animating = true;
    }

    const vfxActive = camera ? this.vfxEngine.update(dt, timeSec, camera) : false;
    return animating || vfxActive;
  }

  public getProjectedMarkers(
    camera: THREE.Camera,
    width: number,
    height: number
  ): ProjectedBattleUnit[] {
    if (!this.group.visible || !this.lastBattleRef || width <= 0 || height <= 0) return [];
    const battle = this.lastBattleRef;
    const selectedUnit =
      battle.units.find((u) => u.unitId === battle.selectedUnitId && u.hp > 0) ?? null;

    const activeMove = selectedUnit
      ? selectedUnit.moves[battle.selectedMoveIndex] ?? selectedUnit.moves[0]
      : null;
    const atkRange = activeMove ? MOVES_DB[activeMove.moveId]?.range ?? 1 : 1;

    const out: ProjectedBattleUnit[] = [];
    for (const u of battle.units) {
      if (u.hp <= 0) continue;
      const rec = this.unitActors.get(u.unitId);
      if (!rec) continue;
      _projVec.set(rec.visualX, rec.visualY, rec.visualZ + (u.isRuler ? 98 : 82));
      _projVec.project(camera);
      const visible = _projVec.z >= -1 && _projVec.z <= 1;
      const xPx = ((_projVec.x + 1) * 0.5) * width;
      const yPx = ((1 - _projVec.y) * 0.5) * height;

      let flankZone: 'front' | 'flank' | 'back' | null = null;
      let isAttackTarget = false;
      if (
        battle.phase === 'command' &&
        battle.actionMode === 'attack' &&
        selectedUnit &&
        selectedUnit.team === 'player' &&
        canUnitAttackUnit(selectedUnit, u) &&
        manhattan(selectedUnit.x, selectedUnit.y, u.x, u.y) <= atkRange
      ) {
        isAttackTarget = true;
        flankZone = getAttackAngleInfo(selectedUnit.x, selectedUnit.y, u.x, u.y, u.facing).zone;
      }

      const playerRuler = battle.units.find((r) => r.team === 'player' && r.isRuler && r.hp > 0);
      const isPotionTarget = Boolean(
        battle.phase === 'command' &&
          battle.actionMode === 'potion' &&
          playerRuler &&
          u.team === 'player' &&
          u.hp < u.maxHp &&
          manhattan(playerRuler.x, playerRuler.y, u.x, u.y) <= 2
      );

      out.push({
        id: u.unitId,
        kind: 'unit',
        xPx,
        yPx,
        visible,
        flankZone,
        isAttackTarget,
        isPotionTarget,
        hpDelta:
          rec.hpDeltaTimer > 0 && rec.lastHpDelta !== 0
            ? { amount: rec.lastHpDelta, seq: rec.hpDeltaSeq }
            : null,
      });
    }

    for (const orb of battle.orbs) {
      if (orb.hp <= 0) continue;
      const rec = this.orbActors.get(orb.orbId);
      if (!rec) continue;
      _projVec.set(rec.worldX, rec.worldY, rec.worldZ + 70);
      _projVec.project(camera);
      const visible = _projVec.z >= -1 && _projVec.z <= 1;
      const isOrbTarget = Boolean(
        battle.phase === 'command' &&
          battle.actionMode === 'attack' &&
          selectedUnit &&
          selectedUnit.team === 'player' &&
          canUnitAttackOrb(selectedUnit, orb) &&
          manhattan(selectedUnit.x, selectedUnit.y, orb.x, orb.y) <= atkRange
      );
      out.push({
        id: orb.orbId,
        kind: 'orb',
        xPx: ((_projVec.x + 1) * 0.5) * width,
        yPx: ((1 - _projVec.y) * 0.5) * height,
        visible,
        flankZone: null,
        isAttackTarget: isOrbTarget,
        isPotionTarget: false,
        hpDelta: null,
      });
    }

    return out;
  }

  public clearArenaMeshes(): void {
    for (const fx of this.impactRings) {
      this.fxGroup.remove(fx.mesh);
      fx.mat.dispose();
    }
    this.impactRings = [];
    this.pendingCameraShake = 0;

    for (const rec of this.unitActors.values()) {
      this.actorsGroup.remove(rec.root);
      disposeObject3DResources(rec.root);
    }
    this.unitActors.clear();

    for (const rec of this.orbActors.values()) {
      this.actorsGroup.remove(rec.root);
      disposeObject3DResources(rec.root);
    }
    this.orbActors.clear();

    while (this.tilesGroup.children.length > 0) {
      this.tilesGroup.remove(this.tilesGroup.children[0]);
    }
    for (const d of this.arenaDisposables) {
      d.dispose();
    }
    this.arenaDisposables = [];
    this.tileVisuals = [];

    while (this.propsGroup.children.length > 0) {
      this.propsGroup.remove(this.propsGroup.children[0]);
    }
    for (const d of this.propDisposables) d.dispose();
    this.propDisposables = [];

    if (this.grassMesh) {
      this.grassGroup.remove(this.grassMesh);
      this.grassMesh.geometry.dispose();
      (this.grassMesh.material as THREE.Material).dispose();
      this.grassMesh = null;
    }

    this.selectionRing.visible = false;
    this.hoverRing.visible = false;
    this.activeTerrain = null;
    this.lastBattleRef = null;
    this.lastProcessedVfxSeq = 0;
    this.hasInitialSync = false;
    this.vfxEngine.clearAllActiveVfx();
    this.vfxEngine.clearMarks();
  }

  public dispose(): void {
    this.clearArenaMeshes();
    this.vfxEngine.dispose();
    this.impactRingGeo.dispose();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.hoverRing.geometry.dispose();
    (this.hoverRing.material as THREE.Material).dispose();
    this.shadowTex.dispose();
    this.arenaTurfTex.dispose();
    this.arenaStoneTex.dispose();
    this.arenaHighGroundTex.dispose();
  }
}
