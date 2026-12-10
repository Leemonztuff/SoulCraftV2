/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Warcraft III-inspired VFX subsystems:
 * - PRE2 Particle Emitter 2 Pool (InstancedMesh billboarded flipbooks, 2 draw calls total)
 * - RIBB Ribbon Emitter Pool (pre-allocated triangle strip trails)
 * - Hero / Unit Elemental Ground Auras (baked magic seal quads + rising wisps)
 */

import * as THREE from 'three';
import { ElementType } from '../game/types';
import { getBakedAtlasUvRect } from './bakedAtlas';
import { BakedAtlasRow, VfxPerformanceProfile, Wc3EmitterConfig } from './types';

// Zero-GC scratch helpers at module scope
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _camForward = new THREE.Vector3();
const _velVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _cStart = new THREE.Color();
const _cMid = new THREE.Color();
const _cEnd = new THREE.Color();
const _uvRect: [number, number, number, number] = [0, 0, 0, 0];

interface ParticleSlot {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravityZ: number;
  drag: number;
  row: number;
  flipbook: boolean;
  fixedFrame: number;
  sizeStart: number;
  sizeMid: number;
  sizeEnd: number;
  r0: number;
  g0: number;
  b0: number;
  r1: number;
  g1: number;
  b1: number;
  r2: number;
  g2: number;
  b2: number;
  a0: number;
  a1: number;
  a2: number;
  spin: number;
  spinVel: number;
  tailStretch: number;
}

function createSlot(): ParticleSlot {
  return {
    active: false,
    age: 0,
    life: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    gravityZ: 0,
    drag: 0,
    row: 0,
    flipbook: true,
    fixedFrame: 0,
    sizeStart: 10,
    sizeMid: 20,
    sizeEnd: 5,
    r0: 1,
    g0: 1,
    b0: 1,
    r1: 1,
    g1: 1,
    b1: 1,
    r2: 1,
    g2: 1,
    b2: 1,
    a0: 1,
    a1: 0.8,
    a2: 0,
    spin: 0,
    spinVel: 0,
    tailStretch: 0,
  };
}

function eval3(v0: number, v1: number, v2: number, t: number): number {
  if (t < 0.5) {
    return v0 + (v1 - v0) * (t * 2);
  }
  return v1 + (v2 - v1) * ((t - 0.5) * 2);
}

class InstancedParticleBatch {
  public readonly mesh: THREE.InstancedMesh;
  private readonly slots: ParticleSlot[];
  private readonly uvAttr: THREE.InstancedBufferAttribute;
  private readonly tintAttr: THREE.InstancedBufferAttribute;
  private readonly uvData: Float32Array;
  private readonly tintData: Float32Array;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.PlaneGeometry;
  private cursor = 0;
  public activeCount = 0;

  constructor(
    private readonly capacity: number,
    atlasTex: THREE.Texture | null,
    additive: boolean
  ) {
    this.slots = Array.from({ length: capacity }, createSlot);
    this.uvData = new Float32Array(capacity * 4);
    this.tintData = new Float32Array(capacity * 4);

    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.uvAttr = new THREE.InstancedBufferAttribute(this.uvData, 4);
    this.uvAttr.setUsage(THREE.DynamicDrawUsage);
    this.tintAttr = new THREE.InstancedBufferAttribute(this.tintData, 4);
    this.tintAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aUvRect', this.uvAttr);
    this.geometry.setAttribute('aTint', this.tintAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: atlasTex },
      },
      vertexShader: `
        attribute vec4 aUvRect;
        attribute vec4 aTint;
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          vUv = aUvRect.xy + uv * aUvRect.zw;
          vTint = aTint;
          #ifdef USE_INSTANCING
            vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          #else
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          #endif
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          vec4 texel = texture2D(uAtlas, vUv);
          vec4 col = vec4(texel.rgb * vTint.rgb, texel.a * vTint.a);
          if (col.a < 0.01) discard;
          gl_FragColor = col;
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 12 : 10;
  }

  public setAtlasTexture(tex: THREE.Texture | null): void {
    this.material.uniforms.uAtlas.value = tex;
  }

  public spawn(
    cfg: Wc3EmitterConfig,
    countScale: number,
    overrideCount?: number
  ): void {
    const rawCount = overrideCount ?? cfg.count;
    const finalCount = Math.max(1, Math.round(rawCount * countScale));

    _cStart.set(cfg.colorStart);
    _cMid.set(cfg.colorMid);
    _cEnd.set(cfg.colorEnd);

    const dx = cfg.dirX ?? 0;
    const dy = cfg.dirY ?? 0;
    const dz = cfg.dirZ ?? 1;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    const ndx = dx / dLen;
    const ndy = dy / dLen;
    const ndz = dz / dLen;

    // Build orthonormal basis around primary emission direction
    const refX = Math.abs(ndz) < 0.9 ? 0 : 1;
    const refY = 0;
    const refZ = Math.abs(ndz) < 0.9 ? 1 : 0;
    // t1 = cross(dir, ref)
    let t1x = ndy * refZ - ndz * refY;
    let t1y = ndz * refX - ndx * refZ;
    let t1z = ndx * refY - ndy * refX;
    const t1Len = Math.hypot(t1x, t1y, t1z) || 1;
    t1x /= t1Len;
    t1y /= t1Len;
    t1z /= t1Len;
    // t2 = cross(dir, t1)
    const t2x = ndy * t1z - ndz * t1y;
    const t2y = ndz * t1x - ndx * t1z;
    const t2z = ndx * t1y - ndy * t1x;

    for (let i = 0; i < finalCount; i++) {
      let slot = this.slots[this.cursor];
      if (slot.active) {
        // Find free slot if available before overwriting cursor
        for (let probe = 0; probe < this.capacity; probe++) {
          const idx = (this.cursor + probe) % this.capacity;
          if (!this.slots[idx].active) {
            this.cursor = idx;
            slot = this.slots[idx];
            break;
          }
        }
      }
      this.cursor = (this.cursor + 1) % this.capacity;

      const phi = Math.random() * Math.PI * 2;
      const cosCone = Math.cos(cfg.spreadRad);
      const zCone = cosCone + Math.random() * (1 - cosCone);
      const sinCone = Math.sqrt(Math.max(0, 1 - zCone * zCone));
      const wx = ndx * zCone + (t1x * Math.cos(phi) + t2x * Math.sin(phi)) * sinCone;
      const wy = ndy * zCone + (t1y * Math.cos(phi) + t2y * Math.sin(phi)) * sinCone;
      const wz = ndz * zCone + (t1z * Math.cos(phi) + t2z * Math.sin(phi)) * sinCone;

      const speed = cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin);
      const spawnRad = (cfg.spawnRadius ?? 0) * Math.sqrt(Math.random());
      const spawnAng = Math.random() * Math.PI * 2;

      slot.active = true;
      slot.age = 0;
      slot.life = Math.max(0.06, cfg.lifeMin + Math.random() * (cfg.lifeMax - cfg.lifeMin));
      slot.x = cfg.x + Math.cos(spawnAng) * spawnRad;
      slot.y = cfg.y + Math.sin(spawnAng) * spawnRad;
      slot.z = cfg.z + (Math.random() - 0.5) * spawnRad * 0.4;
      slot.vx = wx * speed;
      slot.vy = wy * speed;
      slot.vz = wz * speed;
      slot.gravityZ = cfg.gravityZ;
      slot.drag = cfg.drag;
      slot.row = cfg.row;
      slot.flipbook = cfg.flipbook;
      slot.fixedFrame = cfg.fixedFrame ?? Math.floor(Math.random() * 8);
      slot.sizeStart = cfg.sizeStart;
      slot.sizeMid = cfg.sizeMid;
      slot.sizeEnd = cfg.sizeEnd;
      slot.r0 = _cStart.r;
      slot.g0 = _cStart.g;
      slot.b0 = _cStart.b;
      slot.r1 = _cMid.r;
      slot.g1 = _cMid.g;
      slot.b1 = _cMid.b;
      slot.r2 = _cEnd.r;
      slot.g2 = _cEnd.g;
      slot.b2 = _cEnd.b;
      slot.a0 = cfg.alphaStart;
      slot.a1 = cfg.alphaMid;
      slot.a2 = cfg.alphaEnd;
      slot.spin = Math.random() * Math.PI * 2;
      const sMin = cfg.spinMin ?? -2.2;
      const sMax = cfg.spinMax ?? 2.2;
      slot.spinVel = sMin + Math.random() * (sMax - sMin);
      slot.tailStretch = cfg.tailStretch ?? 0;
    }
  }

  public update(dt: number, camera: THREE.Camera): number {
    let count = 0;
    camera.getWorldDirection(_camForward);

    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }

      const t = s.age / s.life;
      if (s.drag > 0) {
        const damp = Math.exp(-s.drag * dt);
        s.vx *= damp;
        s.vy *= damp;
        s.vz *= damp;
      }
      s.vz += s.gravityZ * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.spin += s.spinVel * dt;

      const size = Math.max(0.5, eval3(s.sizeStart, s.sizeMid, s.sizeEnd, t));
      const r = eval3(s.r0, s.r1, s.r2, t);
      const g = eval3(s.g0, s.g1, s.g2, t);
      const b = eval3(s.b0, s.b1, s.b2, t);
      const a = Math.max(0, Math.min(1, eval3(s.a0, s.a1, s.a2, t)));

      const col = s.flipbook ? Math.min(7, Math.floor(t * 8)) : s.fixedFrame;
      getBakedAtlasUvRect(s.row, col, _uvRect);

      _pos.set(s.x, s.y, s.z);

      if (s.tailStretch > 0.01) {
        // WC3 Tail mode: align local +Y with particle velocity, facing camera
        _velVec.set(s.vx, s.vy, s.vz);
        const speed = _velVec.length();
        if (speed > 2) {
          _upVec.copy(_velVec).divideScalar(speed);
          _rightVec.crossVectors(_upVec, _camForward);
          if (_rightVec.lengthSq() < 1e-4) {
            _rightVec.set(1, 0, 0);
          } else {
            _rightVec.normalize();
          }
          _zAxis.crossVectors(_rightVec, _upVec).normalize();
          _rotMat.makeBasis(_rightVec, _upVec, _zAxis);
          _quat.setFromRotationMatrix(_rotMat);
          const stretch = 1 + Math.min(3.8, (speed / 260) * s.tailStretch);
          _scale.set(size * 0.72, size * stretch, 1);
        } else {
          _quat.copy(camera.quaternion);
          _spinQuat.setFromAxisAngle(_zAxis, s.spin);
          _quat.multiply(_spinQuat);
          _scale.set(size, size, 1);
        }
      } else {
        _quat.copy(camera.quaternion);
        _spinQuat.setFromAxisAngle(_zAxis, s.spin);
        _quat.multiply(_spinQuat);
        _scale.set(size, size, 1);
      }

      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(count, _mat4);

      const o = count * 4;
      this.uvData[o] = _uvRect[0];
      this.uvData[o + 1] = _uvRect[1];
      this.uvData[o + 2] = _uvRect[2];
      this.uvData[o + 3] = _uvRect[3];

      this.tintData[o] = r;
      this.tintData[o + 1] = g;
      this.tintData[o + 2] = b;
      this.tintData[o + 3] = a;

      count++;
    }

    this.activeCount = count;
    this.mesh.count = count;
    if (count > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.uvAttr.needsUpdate = true;
      this.tintAttr.needsUpdate = true;
    }
    return count;
  }

  public clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.slots[i].active = false;
    }
    this.activeCount = 0;
    this.mesh.count = 0;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class Wc3ParticlePool {
  public readonly group = new THREE.Group();
  private additiveBatch: InstancedParticleBatch;
  private alphaBatch: InstancedParticleBatch;
  private profile: VfxPerformanceProfile;

  constructor(atlasTex: THREE.Texture | null, profile: VfxPerformanceProfile) {
    this.profile = profile;
    this.additiveBatch = new InstancedParticleBatch(profile.maxAdditiveParticles, atlasTex, true);
    this.alphaBatch = new InstancedParticleBatch(profile.maxAlphaParticles, atlasTex, false);
    this.group.add(this.alphaBatch.mesh, this.additiveBatch.mesh);
  }

  public rebuildForProfile(atlasTex: THREE.Texture | null, nextProfile: VfxPerformanceProfile): void {
    this.profile = nextProfile;
    this.group.remove(this.alphaBatch.mesh, this.additiveBatch.mesh);
    this.alphaBatch.dispose();
    this.additiveBatch.dispose();
    this.additiveBatch = new InstancedParticleBatch(nextProfile.maxAdditiveParticles, atlasTex, true);
    this.alphaBatch = new InstancedParticleBatch(nextProfile.maxAlphaParticles, atlasTex, false);
    this.group.add(this.alphaBatch.mesh, this.additiveBatch.mesh);
  }

  public setAtlasTexture(tex: THREE.Texture | null): void {
    this.additiveBatch.setAtlasTexture(tex);
    this.alphaBatch.setAtlasTexture(tex);
  }

  public spawnBurst(cfg: Wc3EmitterConfig, bypassScaling = false): void {
    const scale = bypassScaling ? 1 : this.profile.particleCountMultiplier;
    if (cfg.blend === 'additive') {
      this.additiveBatch.spawn(cfg, scale);
    } else {
      this.alphaBatch.spawn(cfg, scale);
    }
  }

  public update(dt: number, camera: THREE.Camera): number {
    const addCount = this.additiveBatch.update(dt, camera);
    const alpCount = this.alphaBatch.update(dt, camera);
    return addCount + alpCount;
  }

  public get activeParticleCount(): number {
    return this.additiveBatch.activeCount + this.alphaBatch.activeCount;
  }

  public clear(): void {
    this.additiveBatch.clear();
    this.alphaBatch.clear();
  }

  public dispose(): void {
    this.additiveBatch.dispose();
    this.alphaBatch.dispose();
  }
}

// ============================================================================
// WC3 Ribbon Emitter Pool (RIBB)
// ============================================================================

export interface RibbonHandle {
  index: number;
  generation: number;
}

interface RibbonSlot {
  active: boolean;
  generation: number;
  age: number;
  maxAge: number;
  fadeOut: boolean;
  width: number;
  color: THREE.Color;
  pointCount: number;
  pointsX: Float32Array;
  pointsY: Float32Array;
  pointsZ: Float32Array;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  colors: Float32Array;
}

export class Wc3RibbonPool {
  public readonly group = new THREE.Group();
  private slots: RibbonSlot[] = [];
  private material: THREE.MeshBasicMaterial;
  private maxSegments: number;

  constructor(profile: VfxPerformanceProfile) {
    this.maxSegments = profile.ribbonSegments;
    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.allocatePool(profile.maxRibbons, profile.ribbonSegments);
  }

  private allocatePool(maxRibbons: number, segments: number): void {
    this.maxSegments = segments;
    for (let i = 0; i < maxRibbons; i++) {
      const vertCount = segments * 2;
      const positions = new Float32Array(vertCount * 3);
      const colors = new Float32Array(vertCount * 3);
      const indices: number[] = [];
      for (let s = 0; s < segments - 1; s++) {
        const a = s * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
      const geometry = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      const colAttr = new THREE.BufferAttribute(colors, 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', posAttr);
      geometry.setAttribute('color', colAttr);
      geometry.setIndex(indices);

      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 11;
      this.group.add(mesh);

      this.slots.push({
        active: false,
        generation: 1,
        age: 0,
        maxAge: 0.45,
        fadeOut: false,
        width: 18,
        color: new THREE.Color('#fbbf24'),
        pointCount: 0,
        pointsX: new Float32Array(segments),
        pointsY: new Float32Array(segments),
        pointsZ: new Float32Array(segments),
        mesh,
        geometry,
        positions,
        colors,
      });
    }
  }

  public rebuildForProfile(profile: VfxPerformanceProfile): void {
    this.disposeSlotsOnly();
    this.allocatePool(profile.maxRibbons, profile.ribbonSegments);
  }

  public acquire(colorHex: THREE.ColorRepresentation, width = 18, maxAge = 0.42): RibbonHandle | null {
    const idx = this.slots.findIndex((s) => !s.active);
    const slot = idx >= 0 ? this.slots[idx] : this.slots[0];
    if (!slot) return null;
    const slotIndex = idx >= 0 ? idx : 0;
    slot.active = true;
    slot.generation++;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.fadeOut = false;
    slot.width = width;
    slot.color.set(colorHex);
    slot.pointCount = 0;
    slot.mesh.visible = false;
    return { index: slotIndex, generation: slot.generation };
  }

  public pushPoint(handle: RibbonHandle | null, x: number, y: number, z: number): void {
    if (!handle) return;
    const slot = this.slots[handle.index];
    if (!slot || !slot.active || slot.generation !== handle.generation) return;

    if (slot.pointCount > 0) {
      const lx = slot.pointsX[0];
      const ly = slot.pointsY[0];
      const lz = slot.pointsZ[0];
      if ((x - lx) * (x - lx) + (y - ly) * (y - ly) + (z - lz) * (z - lz) < 16) {
        return;
      }
    }

    const limit = Math.min(slot.pointCount, this.maxSegments - 1);
    for (let i = limit; i > 0; i--) {
      slot.pointsX[i] = slot.pointsX[i - 1];
      slot.pointsY[i] = slot.pointsY[i - 1];
      slot.pointsZ[i] = slot.pointsZ[i - 1];
    }
    slot.pointsX[0] = x;
    slot.pointsY[0] = y;
    slot.pointsZ[0] = z;
    slot.pointCount = Math.min(this.maxSegments, slot.pointCount + 1);
  }

  public release(handle: RibbonHandle | null): void {
    if (!handle) return;
    const slot = this.slots[handle.index];
    if (!slot || slot.generation !== handle.generation) return;
    slot.fadeOut = true;
  }

  public update(dt: number, camera: THREE.Camera): number {
    let activeCount = 0;
    camera.getWorldDirection(_camForward);

    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.fadeOut && slot.age >= slot.maxAge) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      if (!slot.fadeOut && slot.age >= slot.maxAge * 2.5) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }

      if (slot.pointCount < 2) {
        slot.mesh.visible = false;
        activeCount++;
        continue;
      }

      const fadeAlpha = slot.fadeOut
        ? Math.max(0, 1 - slot.age / slot.maxAge)
        : 1;

      const n = slot.pointCount;
      for (let i = 0; i < this.maxSegments; i++) {
        const clampedIdx = Math.min(i, n - 1);
        const px = slot.pointsX[clampedIdx];
        const py = slot.pointsY[clampedIdx];
        const pz = slot.pointsZ[clampedIdx];

        const nextIdx = Math.min(clampedIdx + 1, n - 1);
        const prevIdx = Math.max(0, clampedIdx - 1);
        _velVec.set(
          slot.pointsX[prevIdx] - slot.pointsX[nextIdx],
          slot.pointsY[prevIdx] - slot.pointsY[nextIdx],
          slot.pointsZ[prevIdx] - slot.pointsZ[nextIdx]
        );
        if (_velVec.lengthSq() < 1e-4) {
          _rightVec.set(1, 0, 0);
        } else {
          _rightVec.crossVectors(_velVec, _camForward).normalize();
        }

        const lifeRatio = 1 - clampedIdx / Math.max(1, n - 1);
        const halfW = slot.width * 0.5 * lifeRatio * fadeAlpha;
        const vOff = i * 6;
        slot.positions[vOff] = px + _rightVec.x * halfW;
        slot.positions[vOff + 1] = py + _rightVec.y * halfW;
        slot.positions[vOff + 2] = pz + _rightVec.z * halfW;

        slot.positions[vOff + 3] = px - _rightVec.x * halfW;
        slot.positions[vOff + 4] = py - _rightVec.y * halfW;
        slot.positions[vOff + 5] = pz - _rightVec.z * halfW;

        const cScale = lifeRatio * fadeAlpha;
        slot.colors[vOff] = slot.color.r * cScale;
        slot.colors[vOff + 1] = slot.color.g * cScale;
        slot.colors[vOff + 2] = slot.color.b * cScale;

        slot.colors[vOff + 3] = slot.color.r * cScale;
        slot.colors[vOff + 4] = slot.color.g * cScale;
        slot.colors[vOff + 5] = slot.color.b * cScale;
      }

      slot.geometry.attributes.position.needsUpdate = true;
      slot.geometry.attributes.color.needsUpdate = true;
      slot.mesh.visible = true;
      activeCount++;
    }

    return activeCount;
  }

  public get activeRibbonCount(): number {
    return this.slots.filter((s) => s.active).length;
  }

  public clear(): void {
    for (const s of this.slots) {
      s.active = false;
      s.mesh.visible = false;
    }
  }

  private disposeSlotsOnly(): void {
    for (const s of this.slots) {
      this.group.remove(s.mesh);
      s.geometry.dispose();
    }
    this.slots = [];
  }

  public dispose(): void {
    this.disposeSlotsOnly();
    this.material.dispose();
  }
}

// ============================================================================
// Warcraft III Hero / Unit Elemental Ground Aura System
// ============================================================================

interface UnitAuraEntry {
  unitId: string;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  color: string;
  wispTimer: number;
  ultimateReady: boolean;
  isRuler: boolean;
}

export function getElementVisualTheme(element: ElementType): {
  primary: string;
  secondary: string;
  sealIndex: number;
  row: BakedAtlasRow;
} {
  switch (element) {
    case 'Fuego':
      return {
        primary: '#f97316',
        secondary: '#fef08a',
        sealIndex: 1,
        row: BakedAtlasRow.FireExplosion,
      };
    case 'Agua':
      return {
        primary: '#0ea5e9',
        secondary: '#bae6fd',
        sealIndex: 1,
        row: BakedAtlasRow.WaterBurst,
      };
    case 'Planta':
      return {
        primary: '#22c55e',
        secondary: '#d9f99d',
        sealIndex: 3,
        row: BakedAtlasRow.NaturePetals,
      };
    case 'Eléctrico':
      return {
        primary: '#eab308',
        secondary: '#e0f2fe',
        sealIndex: 1,
        row: BakedAtlasRow.LightningStrike,
      };
    case 'Volador':
      return {
        primary: '#38bdf8',
        secondary: '#e0f2fe',
        sealIndex: 2,
        row: BakedAtlasRow.WindVortex,
      };
    default:
      return {
        primary: '#a78bfa',
        secondary: '#fde68a',
        sealIndex: 0,
        row: BakedAtlasRow.MagicSigil,
      };
  }
}

export class Wc3AuraSystem {
  public readonly group = new THREE.Group();
  private auras = new Map<string, UnitAuraEntry>();
  private sealGeometries: THREE.PlaneGeometry[] = [];
  private auraAtlasTex: THREE.Texture | null;
  private customAuraTex: THREE.Texture | null = null;

  constructor(auraAtlasTex: THREE.Texture | null) {
    this.auraAtlasTex = auraAtlasTex;
    // Build 4 UV-cropped plane geometries for the 2x2 aura seal atlas
    for (let idx = 0; idx < 4; idx++) {
      const geo = new THREE.PlaneGeometry(108, 108);
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const u0 = col * 0.5;
      const v0 = 1 - (row + 1) * 0.5;
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, u0 + uv.getX(k) * 0.5, v0 + uv.getY(k) * 0.5);
      }
      uv.needsUpdate = true;
      this.sealGeometries.push(geo);
    }
  }

  public setCustomAuraTexture(tex: THREE.Texture | null): void {
    this.customAuraTex = tex;
    for (const entry of this.auras.values()) {
      entry.material.map = this.customAuraTex ?? this.auraAtlasTex;
      entry.material.needsUpdate = true;
    }
  }

  public syncUnitAura(opts: {
    unitId: string;
    x: number;
    y: number;
    z: number;
    element: ElementType;
    team: 'player' | 'enemy';
    isRuler: boolean;
    ultimateReady: boolean;
  }): void {
    const theme = getElementVisualTheme(opts.element);
    const sealIdx = opts.isRuler ? 0 : theme.sealIndex;
    const auraColor = opts.isRuler
      ? opts.team === 'player'
        ? '#fbbf24'
        : '#c084fc'
      : theme.primary;

    let entry = this.auras.get(opts.unitId);
    if (!entry) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.customAuraTex ?? this.auraAtlasTex,
        color: auraColor,
        transparent: true,
        opacity: opts.isRuler ? 0.62 : 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(this.sealGeometries[sealIdx], mat);
      mesh.renderOrder = 4;
      this.group.add(mesh);
      entry = {
        unitId: opts.unitId,
        mesh,
        material: mat,
        x: opts.x,
        y: opts.y,
        z: opts.z,
        color: auraColor,
        wispTimer: Math.random() * 0.5,
        ultimateReady: opts.ultimateReady,
        isRuler: opts.isRuler,
      };
      this.auras.set(opts.unitId, entry);
    } else {
      entry.x = opts.x;
      entry.y = opts.y;
      entry.z = opts.z;
      entry.ultimateReady = opts.ultimateReady;
      entry.material.color.set(opts.ultimateReady ? '#fde047' : auraColor);
    }
    entry.mesh.position.set(opts.x, opts.y, opts.z + 3.1);
  }

  public retainOnly(aliveUnitIds: Set<string>): void {
    for (const [id, entry] of this.auras.entries()) {
      if (!aliveUnitIds.has(id)) {
        this.group.remove(entry.mesh);
        entry.material.dispose();
        this.auras.delete(id);
      }
    }
  }

  public update(
    dt: number,
    timeSec: number,
    particlePool: Wc3ParticlePool,
    wispScale: number
  ): void {
    for (const entry of this.auras.values()) {
      const spinSpeed = entry.ultimateReady ? 1.55 : entry.isRuler ? 0.65 : 0.45;
      entry.mesh.rotation.z = timeSec * spinSpeed;
      const pulse = (entry.ultimateReady ? 1.15 : 0.96) + Math.sin(timeSec * 3.2 + entry.x * 0.02) * 0.06;
      entry.mesh.scale.set(pulse, pulse, 1);
      entry.material.opacity = entry.ultimateReady
        ? 0.68 + Math.sin(timeSec * 6) * 0.16
        : entry.isRuler
          ? 0.56
          : 0.4;

      if (wispScale <= 0) continue;
      const interval = (entry.ultimateReady ? 0.16 : 0.42) / Math.max(0.2, wispScale);
      entry.wispTimer += dt;
      if (entry.wispTimer >= interval) {
        entry.wispTimer = 0;
        particlePool.spawnBurst(
          {
            x: entry.x,
            y: entry.y,
            z: entry.z + 6,
            count: 1,
            blend: 'additive',
            row: BakedAtlasRow.MagicSigil,
            flipbook: false,
            fixedFrame: entry.ultimateReady ? 0 : 1,
            lifeMin: 0.55,
            lifeMax: 0.85,
            speedMin: 22,
            speedMax: 48,
            spreadRad: 0.45,
            dirX: 0,
            dirY: 0,
            dirZ: 1,
            gravityZ: 18,
            drag: 0.4,
            sizeStart: entry.ultimateReady ? 18 : 12,
            sizeMid: entry.ultimateReady ? 24 : 15,
            sizeEnd: 4,
            colorStart: entry.ultimateReady ? '#fef08a' : entry.color,
            colorMid: entry.color,
            colorEnd: '#ffffff',
            alphaStart: 0.0,
            alphaMid: 0.72,
            alphaEnd: 0,
            spawnRadius: 34,
          },
          true
        );
      }
    }
  }

  public clear(): void {
    for (const entry of this.auras.values()) {
      this.group.remove(entry.mesh);
      entry.material.dispose();
    }
    this.auras.clear();
  }

  public dispose(): void {
    this.clear();
    for (const g of this.sealGeometries) {
      g.dispose();
    }
  }
}
