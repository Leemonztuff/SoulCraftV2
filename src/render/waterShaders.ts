/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const WATER_VERTEX_SHADER = /* glsl */ `
precision highp float;

in vec2 aTileCoord;
in vec4 aWaterCornerHeights;  // x: wzTL, y: wzTR, z: wzBR, w: wzBL
in vec4 aGroundCornerHeights; // x: gzTL, y: gzTR, z: gzBR, w: gzBL
in vec4 aCornerLayerOffsets;  // x: offTL, y: offTR, z: offBR, w: offBL
in vec4 aCornerWaterFlags;    // x: flagTL, y: flagTR, z: flagBR, w: flagBL

uniform float uTileSize;
uniform vec2 uMapOffset;
uniform float uTime;
uniform float uWaveScale;

out vec2 vTileUV;
out vec3 vWorldPos;
out float vWaterZ;
flat out vec4 vGroundCornerHeights;
flat out vec4 vCornerLayerOffsets;
flat out vec4 vCornerWaterFlags;

float interpTLBR(vec4 corners, float u, float v) {
  // TL = corners.x (0,1), TR = corners.y (1,1), BR = corners.z (1,0), BL = corners.w (0,0)
  if (u + v <= 1.0) {
    return corners.w + (corners.z - corners.w) * u + (corners.x - corners.w) * v;
  }
  return corners.z + (corners.x - corners.y) * (1.0 - u) + (corners.y - corners.z) * v;
}

void main() {
  float u = position.x;
  float v = position.y;

  float worldX = uMapOffset.x + (aTileCoord.x + u) * uTileSize;
  float worldY = uMapOffset.y + (aTileCoord.y + v) * uTileSize;

  float baseWaterZ = interpTLBR(aWaterCornerHeights, u, v);
  float approxGroundZ = interpTLBR(aGroundCornerHeights, u, v);
  float waterFlag = interpTLBR(aCornerWaterFlags, u, v);
  float approxDepth = (baseWaterZ - approxGroundZ) * waterFlag;

  // Gentle surface wave suppressed near zero-depth shorelines so edges never pop
  float waveAmp = smoothstep(2.0, 26.0, approxDepth) * 2.2 * uWaveScale;
  float wave =
    (sin(worldX * 0.022 + uTime * 1.9) * 0.55 + cos(worldY * 0.026 - uTime * 1.55) * 0.45) *
    waveAmp;

  float waterZ = baseWaterZ + wave;

  vTileUV = vec2(u, v);
  vWorldPos = vec3(worldX, worldY, waterZ);
  vWaterZ = waterZ;
  vGroundCornerHeights = aGroundCornerHeights;
  vCornerLayerOffsets = aCornerLayerOffsets;
  vCornerWaterFlags = aCornerWaterFlags;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorldPos, 1.0);
}
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

#define MAX_POINT_LIGHTS 8

uniform float uTime;
uniform float uShowGrid;
uniform float uWireframeTint;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uShallowLightColor;
uniform vec3 uShallowMidColor;
uniform vec3 uDeepColor;
uniform float uSunIntensity;
uniform float uWaveScale;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform float uExposure;
uniform float uLinearOutput;
uniform float uShadingMode;
uniform int uPointLightCount;
uniform vec3 uPointLightPositions[MAX_POINT_LIGHTS];
uniform vec3 uPointLightColors[MAX_POINT_LIGHTS];
uniform float uPointLightRanges[MAX_POINT_LIGHTS];

in vec2 vTileUV;
in vec3 vWorldPos;
in float vWaterZ;
flat in vec4 vGroundCornerHeights;
flat in vec4 vCornerLayerOffsets;
flat in vec4 vCornerWaterFlags;

out vec4 fragColor;

float interpTLBR(vec4 corners, float u, float v) {
  if (u + v <= 1.0) {
    return corners.w + (corners.z - corners.w) * u + (corners.x - corners.w) * v;
  }
  return corners.z + (corners.x - corners.y) * (1.0 - u) + (corners.y - corners.z) * v;
}

float evalCliffEdgeZ(float c0, float c1, float t) {
  if (abs(c0 - c1) < 0.01) {
    return c0 * 128.0;
  }
  float s = smoothstep(0.16, 0.84, t);
  if (abs(c1 - c0) >= 1.5) {
    s = smoothstep(0.1, 0.42, t) * 0.5 + smoothstep(0.58, 0.9, t) * 0.5;
  }
  return mix(c0, c1, s) * 128.0;
}

float evalUnderlyingGroundZ(vec2 uv) {
  float u = uv.x;
  float v = uv.y;
  float maxOff = max(
    max(vCornerLayerOffsets.x, vCornerLayerOffsets.y),
    max(vCornerLayerOffsets.z, vCornerLayerOffsets.w)
  );

  if (maxOff < 0.5) {
    return interpTLBR(vGroundCornerHeights, u, v);
  }

  // Match Coons smoothstep cliff profile so shoreline foam & alpha hug cliff banks
  vec4 devCorners = vGroundCornerHeights - vCornerLayerOffsets * 128.0;
  float baseDev = interpTLBR(devCorners, u, v);

  float zBot = evalCliffEdgeZ(vCornerLayerOffsets.w, vCornerLayerOffsets.z, u);
  float zTop = evalCliffEdgeZ(vCornerLayerOffsets.x, vCornerLayerOffsets.y, u);
  float zLeft = evalCliffEdgeZ(vCornerLayerOffsets.w, vCornerLayerOffsets.x, v);
  float zRight = evalCliffEdgeZ(vCornerLayerOffsets.z, vCornerLayerOffsets.y, v);
  float zBil = mix(
    mix(vCornerLayerOffsets.w, vCornerLayerOffsets.z, u),
    mix(vCornerLayerOffsets.x, vCornerLayerOffsets.y, u),
    v
  ) * 128.0;

  return baseDev + mix(zBot, zTop, v) + mix(zLeft, zRight, u) - zBil;
}

float waveHeightField(vec2 p, float t) {
  float w1 = sin(dot(p, vec2(0.049, 0.023)) + t * 1.9);
  float w2 = cos(dot(p, vec2(-0.031, 0.058)) - t * 1.55);
  float w3 = sin(dot(p, vec2(0.077, -0.044)) + t * 2.35) * 0.55;
  float w4 = cos(dot(p, vec2(0.021, 0.093)) - t * 2.75) * 0.35;
  return w1 + w2 + w3 + w4;
}

void main() {
  if (uWireframeTint > 0.5) {
    fragColor = vec4(0.28, 0.78, 0.96, 0.8);
    return;
  }

  float waterPresence = smoothstep(0.02, 0.28, interpTLBR(vCornerWaterFlags, vTileUV.x, vTileUV.y));
  float groundZ = evalUnderlyingGroundZ(vTileUV);
  float depth = vWaterZ - groundZ;

  if (depth <= 0.0 || waterPresence <= 0.005) {
    discard;
  }

  // Multi-directional animated surface normal via finite differences
  float eps = 3.5;
  float hC = waveHeightField(vWorldPos.xy, uTime);
  float hX = waveHeightField(vWorldPos.xy + vec2(eps, 0.0), uTime);
  float hY = waveHeightField(vWorldPos.xy + vec2(0.0, eps), uTime);
  vec3 N = normalize(vec3((hC - hX) * 0.115, (hC - hY) * 0.115, 1.0));

  if (uShadingMode > 1.5) {
    fragColor = vec4(N * 0.5 + 0.5, 0.85);
    return;
  }

  // Depth-based shallow (10..64) & deep (64..72+) color and opacity
  float shoreT = smoothstep(0.0, 10.0, depth);
  float shallowT = smoothstep(10.0, 64.0, depth);
  float deepT = smoothstep(64.0, 72.0, depth);

  vec3 baseColor = mix(uShallowLightColor, uShallowMidColor, shallowT);
  baseColor = mix(baseColor, uDeepColor, deepT);

  // Subtle submerged caustics shimmer in shallow water only
  float caustic = max(0.0, sin(vWorldPos.x * 0.072 + vWorldPos.y * 0.031 + uTime * 2.2) * cos(vWorldPos.y * 0.068 - vWorldPos.x * 0.027 - uTime * 1.8));
  baseColor += vec3(0.06, 0.11, 0.12) * caustic * (1.0 - deepT) * shoreT;

  // Animated shoreline foam ribbon hugging depth 1..13
  float foamNoise = 0.5 + 0.5 * sin(vWorldPos.x * 0.065 + vWorldPos.y * 0.055 - uTime * 2.3);
  float foamBand = (1.0 - smoothstep(2.0, 14.0, depth)) * shoreT;
  float foam = foamBand * smoothstep(0.28, 0.78, foamNoise + 0.25) * 0.65;

  vec3 waterRgb;
  if (uShadingMode > 0.5) {
    waterRgb = mix(baseColor, vec3(0.86, 0.94, 0.96), foam);
  } else {
    // Lighting: sky Fresnel + directional sun specular glints + dynamic point light glints
    vec3 L = normalize(uSunDirection);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float spec = pow(max(dot(N, H), 0.0), 60.0);
    float diffuse = 0.52 + 0.48 * max(dot(N, L), 0.0);

    waterRgb = baseColor * diffuse * max(0.55, uSunIntensity * 0.72)
                  + uSkyColor * fresnel * 0.36
                  + uSunColor * spec * (0.72 * uSunIntensity);

    for (int i = 0; i < MAX_POINT_LIGHTS; i++) {
      if (i >= uPointLightCount) break;
      vec3 pVec = uPointLightPositions[i] - vWorldPos;
      float pDist = length(pVec);
      float pRange = max(uPointLightRanges[i], 1.0);
      if (pDist < pRange) {
        vec3 pDir = pVec / max(pDist, 0.001);
        float atten = 1.0 - (pDist / pRange);
        atten = atten * atten;
        vec3 pHalf = normalize(pDir + V);
        float pSpec = pow(max(dot(N, pHalf), 0.0), 42.0);
        waterRgb += baseColor * uPointLightColors[i] * (atten * 0.45)
                  + uPointLightColors[i] * (pSpec * atten * 0.75);
      }
    }

    waterRgb = mix(waterRgb, vec3(0.86, 0.94, 0.96), foam);
  }

  float shallowAlpha = mix(0.42, 0.72, shallowT);
  float baseAlpha = mix(shallowAlpha, 0.92, deepT);
  float alpha = clamp(max(shoreT * baseAlpha, foam * 0.75) * waterPresence, 0.0, 0.96);

  if (uShowGrid > 0.5) {
    float edgeX = min(vTileUV.x, 1.0 - vTileUV.x);
    float edgeY = min(vTileUV.y, 1.0 - vTileUV.y);
    if (edgeX < 0.022 || edgeY < 0.022) {
      waterRgb = mix(waterRgb, vec3(0.55, 0.92, 1.0), 0.38);
    }
  }

  if (uShadingMode < 0.5) {
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogRange.x, uFogRange.y, camDist);
    waterRgb = mix(waterRgb, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }

  if (uLinearOutput > 0.5) {
    fragColor = vec4(waterRgb, alpha);
    return;
  }

  // ACES Filmic tone mapping + Linear-to-sRGB encoding
  vec3 x = waterRgb * uExposure;
  vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  vec3 srgb = mix(
    mapped * 12.92,
    1.055 * pow(mapped, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), mapped)
  );
  fragColor = vec4(srgb, alpha);
}
`;
