/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { MapPropPlacement } from '../game/types';
import { TerrainMapData } from '../terrain/types';
import type { EngineActor } from './engineActors';
import type { GameObjective, PlugAndPlayLogicRule } from '../engine/logicPlugAndPlay';

export type AtmospherePresetId = 'daylight' | 'sunset' | 'night' | 'storm' | 'custom';
export type ViewportShadingMode = 'lit' | 'unlit' | 'normals';

export interface EngineEnvironmentSettings {
  preset: AtmospherePresetId;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  sunIntensity: number;
  ambientIntensity: number;
  exposure: number;
  fogDensity: number;
  shadowsEnabled: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  waterWaveScale: number;
}

export interface AtmosphereColorPalette {
  id: Exclude<AtmospherePresetId, 'custom'>;
  label: string;
  skyZenith: string;
  skyHorizon: string;
  sunColor: string;
  groundAmbient: string;
  fogColor: string;
  shallowLightColor: string;
  shallowMidColor: string;
  deepWaterColor: string;
}

export interface SceneOutlinerNode {
  id: string;
  kind: 'light' | 'atmosphere' | 'water' | 'terrain' | 'prop' | 'entity' | 'trigger' | 'vfx_emitter' | 'spawn';
  label: string;
  subtitle?: string;
  visible: boolean;
  selectable: boolean;
  placedId?: string;
  actorId?: string;
  worldX?: number;
  worldY?: number;
  worldZ?: number;
}

export interface EngineSceneDocument {
  format: 'soulcraft-engine-scene';
  version: 1;
  name: string;
  savedAt: string;
  environment: EngineEnvironmentSettings;
  shadingMode?: ViewportShadingMode;
  terrain: TerrainMapData;
  props: MapPropPlacement[];
  actors?: EngineActor[];
  logicRules?: PlugAndPlayLogicRule[];
  objectives?: GameObjective[];
}

export const ATMOSPHERE_PALETTES: Record<
  Exclude<AtmospherePresetId, 'custom'>,
  AtmosphereColorPalette
> = {
  daylight: {
    id: 'daylight',
    label: 'Mediodía',
    skyZenith: '#1d4f91',
    skyHorizon: '#a4d4f5',
    sunColor: '#fff2d6',
    groundAmbient: '#5a5042',
    fogColor: '#8ebcd9',
    shallowLightColor: '#3db8c4',
    shallowMidColor: '#1c739e',
    deepWaterColor: '#0e3d6b',
  },
  sunset: {
    id: 'sunset',
    label: 'Atardecer',
    skyZenith: '#231942',
    skyHorizon: '#ee884b',
    sunColor: '#ffae63',
    groundAmbient: '#4f3834',
    fogColor: '#be6f58',
    shallowLightColor: '#489ba6',
    shallowMidColor: '#25587a',
    deepWaterColor: '#13284a',
  },
  night: {
    id: 'night',
    label: 'Noche',
    skyZenith: '#070d1e',
    skyHorizon: '#1c3554',
    sunColor: '#a4cbff',
    groundAmbient: '#222d3d',
    fogColor: '#122238',
    shallowLightColor: '#246c80',
    shallowMidColor: '#123e5c',
    deepWaterColor: '#081b33',
  },
  storm: {
    id: 'storm',
    label: 'Tormenta',
    skyZenith: '#141d29',
    skyHorizon: '#425669',
    sunColor: '#c7ddf2',
    groundAmbient: '#363f47',
    fogColor: '#354859',
    shallowLightColor: '#327885',
    shallowMidColor: '#194961',
    deepWaterColor: '#0b2438',
  },
};

export const ENGINE_ENVIRONMENT_PRESETS: Record<
  Exclude<AtmospherePresetId, 'custom'>,
  EngineEnvironmentSettings
> = {
  daylight: {
    preset: 'daylight',
    sunAzimuthDeg: 310,
    sunElevationDeg: 52,
    sunIntensity: 1.45,
    ambientIntensity: 0.96,
    exposure: 1.06,
    fogDensity: 0.28,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.25,
    bloomThreshold: 0.86,
    bloomRadius: 0.42,
    waterWaveScale: 1.0,
  },
  sunset: {
    preset: 'sunset',
    sunAzimuthDeg: 225,
    sunElevationDeg: 18,
    sunIntensity: 1.68,
    ambientIntensity: 0.84,
    exposure: 1.12,
    fogDensity: 0.44,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.36,
    bloomThreshold: 0.8,
    bloomRadius: 0.54,
    waterWaveScale: 1.1,
  },
  night: {
    preset: 'night',
    sunAzimuthDeg: 135,
    sunElevationDeg: 34,
    sunIntensity: 0.85,
    ambientIntensity: 0.78,
    exposure: 0.98,
    fogDensity: 0.48,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.44,
    bloomThreshold: 0.72,
    bloomRadius: 0.58,
    waterWaveScale: 0.85,
  },
  storm: {
    preset: 'storm',
    sunAzimuthDeg: 75,
    sunElevationDeg: 28,
    sunIntensity: 0.98,
    ambientIntensity: 0.9,
    exposure: 0.96,
    fogDensity: 0.68,
    shadowsEnabled: true,
    bloomEnabled: true,
    bloomStrength: 0.38,
    bloomThreshold: 0.76,
    bloomRadius: 0.52,
    waterWaveScale: 1.55,
  },
};

export function createDefaultEngineEnvironment(
  preset: Exclude<AtmospherePresetId, 'custom'> = 'daylight'
): EngineEnvironmentSettings {
  return { ...ENGINE_ENVIRONMENT_PRESETS[preset] };
}

export function getAtmospherePalette(preset: AtmospherePresetId): AtmosphereColorPalette {
  if (preset === 'custom') return ATMOSPHERE_PALETTES.daylight;
  return ATMOSPHERE_PALETTES[preset] ?? ATMOSPHERE_PALETTES.daylight;
}

/**
 * Converts azimuth/elevation angles (in degrees) to a normalized Z-up direction vector
 * pointing FROM the origin TOWARD the sun/moon.
 */
export function sunAnglesToDirection(
  azimuthDeg: number,
  elevationDeg: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const clampedEl = Math.max(4, Math.min(88, elevationDeg));
  const azRad = THREE.MathUtils.degToRad(azimuthDeg);
  const elRad = THREE.MathUtils.degToRad(clampedEl);
  const cosEl = Math.cos(elRad);
  out.set(cosEl * Math.cos(azRad), cosEl * Math.sin(azRad), Math.sin(elRad)).normalize();
  return out;
}

export function computeFogDistances(fogDensity: number): { near: number; far: number } {
  const d = Math.max(0, Math.min(1, fogDensity));
  if (d <= 0.01) {
    return { near: 20000, far: 45000 };
  }
  const near = THREE.MathUtils.lerp(5600, 950, d);
  const far = THREE.MathUtils.lerp(18500, 4800, d);
  return { near, far };
}

export function applyShadowFlags(
  root: THREE.Object3D,
  castShadow: boolean,
  receiveShadow: boolean
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    const isTransparentOverlay =
      !Array.isArray(mat) && Boolean(mat?.transparent && mat.depthWrite === false);
    if (isTransparentOverlay) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      return;
    }
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;
  });
}

const SKY_DOME_VERTEX_SHADER = /* glsl */ `
precision highp float;
out vec3 vLocalDir;
void main() {
  vLocalDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_DOME_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uSunGlow;
uniform float uExposure;
uniform float uLinearOutput;

in vec3 vLocalDir;
out vec4 fragColor;

void main() {
  vec3 dir = normalize(vLocalDir);
  float up = clamp(dir.z, 0.0, 1.0);
  float horizonBand = pow(1.0 - up, 2.5);
  vec3 sky = mix(uZenithColor, uHorizonColor, horizonBand);

  if (dir.z < 0.0) {
    sky = mix(uHorizonColor, uHorizonColor * 0.45, clamp(-dir.z * 3.0, 0.0, 1.0));
  }

  float sunCos = max(dot(dir, normalize(uSunDirection)), 0.0);
  float halo = pow(sunCos, 10.0) * 0.42 * uSunGlow;
  float disc = smoothstep(0.9965, 0.9992, sunCos) * 1.55 * uSunGlow;
  vec3 col = sky + uSunColor * (halo + disc);

  if (uLinearOutput > 0.5) {
    fragColor = vec4(col, 1.0);
    return;
  }

  vec3 x = col * uExposure;
  vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  vec3 srgb = mix(
    mapped * 12.92,
    1.055 * pow(mapped, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), mapped)
  );
  fragColor = vec4(srgb, 1.0);
}
`;

export interface AtmosphericSkyDome {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (
    sunDirection: THREE.Vector3,
    palette: AtmosphereColorPalette,
    centerX: number,
    centerY: number,
    options?: { sunGlow?: number; exposure?: number; linearOutput?: boolean }
  ) => void;
  dispose: () => void;
}

export function createAtmosphericSkyDome(): AtmosphericSkyDome {
  const geometry = new THREE.SphereGeometry(18500, 32, 20);
  geometry.rotateX(Math.PI / 2); // Align sphere poles to +Z (Z-up)

  const initialPalette = ATMOSPHERE_PALETTES.daylight;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: SKY_DOME_VERTEX_SHADER,
    fragmentShader: SKY_DOME_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(initialPalette.skyZenith) },
      uHorizonColor: { value: new THREE.Color(initialPalette.skyHorizon) },
      uSunDirection: { value: sunAnglesToDirection(310, 52) },
      uSunColor: { value: new THREE.Color(initialPalette.sunColor) },
      uSunGlow: { value: 1.0 },
      uExposure: { value: 1.06 },
      uLinearOutput: { value: 0.0 },
    },
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    material,
    update: (sunDirection, palette, centerX, centerY, options) => {
      mesh.position.set(centerX, centerY, 0);
      (material.uniforms.uZenithColor.value as THREE.Color).set(palette.skyZenith);
      (material.uniforms.uHorizonColor.value as THREE.Color).set(palette.skyHorizon);
      (material.uniforms.uSunDirection.value as THREE.Vector3).copy(sunDirection).normalize();
      (material.uniforms.uSunColor.value as THREE.Color).set(palette.sunColor);
      material.uniforms.uSunGlow.value = options?.sunGlow ?? 1.0;
      material.uniforms.uExposure.value = options?.exposure ?? 1.06;
      material.uniforms.uLinearOutput.value = options?.linearOutput ? 1.0 : 0.0;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

export function serializeEngineSceneDocument(params: {
  name: string;
  environment: EngineEnvironmentSettings;
  shadingMode?: ViewportShadingMode;
  terrain: TerrainMapData;
  props: MapPropPlacement[];
  actors?: EngineActor[];
  logicRules?: PlugAndPlayLogicRule[];
  objectives?: GameObjective[];
}): string {
  const doc: EngineSceneDocument = {
    format: 'soulcraft-engine-scene',
    version: 1,
    name: params.name,
    savedAt: new Date().toISOString(),
    environment: { ...params.environment },
    shadingMode: params.shadingMode ?? 'lit',
    terrain: params.terrain,
    props: params.props,
    actors: params.actors ?? [],
    logicRules: params.logicRules ?? [],
    objectives: params.objectives ?? [],
  };
  return JSON.stringify(doc, null, 2);
}

export function parseEngineSceneDocument(rawJson: string): EngineSceneDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('El archivo de escena no contiene JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estructura de escena inválida.');
  }
  const obj = parsed as Partial<EngineSceneDocument>;
  if (obj.format !== 'soulcraft-engine-scene' || obj.version !== 1) {
    throw new Error('Formato no compatible. Se esperaba un archivo .soulscene.json (v1).');
  }
  if (!obj.terrain || !Array.isArray(obj.terrain.vertices)) {
    throw new Error('La escena no incluye datos válidos de terreno.');
  }
  const expectedCount = obj.terrain.widthInVertices * obj.terrain.heightInVertices;
  if (expectedCount <= 0 || obj.terrain.vertices.length !== expectedCount) {
    throw new Error('Las dimensiones de vértices de la escena están corruptas.');
  }

  const baseEnv = createDefaultEngineEnvironment(
    obj.environment?.preset && obj.environment.preset !== 'custom'
      ? obj.environment.preset
      : 'daylight'
  );

  return {
    format: 'soulcraft-engine-scene',
    version: 1,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Escena Soulcraft',
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
    environment: {
      ...baseEnv,
      ...(obj.environment ?? {}),
    },
    shadingMode:
      obj.shadingMode === 'unlit' || obj.shadingMode === 'normals' ? obj.shadingMode : 'lit',
    terrain: obj.terrain,
    props: Array.isArray(obj.props) ? obj.props : [],
    actors: Array.isArray(obj.actors) ? obj.actors : [],
    logicRules: Array.isArray(obj.logicRules) ? obj.logicRules : [],
    objectives: Array.isArray(obj.objectives) ? obj.objectives : [],
  };
}
