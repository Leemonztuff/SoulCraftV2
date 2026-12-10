/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const CLIFF_VERTEX_SHADER = /* glsl */ `
precision highp float;

in float aIsInstanced;
in float aWallFactor;
in vec4 aCornerGroundTex; // x: texTL, y: texTR, z: texBR, w: texBL
in vec2 aMidGroundTex;    // x: midA, y: midB
in vec4 aPlacement;       // x: worldOriginX, y: worldOriginY, z: baseLayerZ, w: cliffTexIndex
in vec4 aCornerDevs;      // x: devTL, y: devTR, z: devBR, w: devBL
in vec2 aMidDevs;         // x: midA, y: midB (for 2-tile ramps)
in vec2 aSpanScale;       // x: spanX (1.0 or 2.0), y: spanY (1.0 or 2.0)

uniform float uTileSize;
uniform float uUseInstanceAttrs;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vLocalUV;
out float vWallFactor;
flat out float vCliffTexIndex;
flat out float vIsRampSlope;
flat out vec4 vCornerGroundTex;
flat out vec2 vMidGroundTex;
flat out vec2 vSpanScale;

float evaluateDeformation(vec2 uvCoord, vec4 corners, vec2 mids, vec2 span) {
  if (span.y > 1.5) {
    // 1x2 vertical ramp: bottom half [0..0.5] -> BL/BR to midA/midB, top half [0.5..1] -> midA/midB to TL/TR
    if (uvCoord.y <= 0.5) {
      float t = uvCoord.y * 2.0;
      float left = mix(corners.w, mids.x, t);
      float right = mix(corners.z, mids.y, t);
      return mix(left, right, uvCoord.x);
    } else {
      float t = (uvCoord.y - 0.5) * 2.0;
      float left = mix(mids.x, corners.x, t);
      float right = mix(mids.y, corners.y, t);
      return mix(left, right, uvCoord.x);
    }
  } else if (span.x > 1.5) {
    // 2x1 horizontal ramp: left half [0..0.5] -> BL/TL to midA/midB, right half [0.5..1] -> midA/midB to BR/TR
    if (uvCoord.x <= 0.5) {
      float t = uvCoord.x * 2.0;
      float bot = mix(corners.w, mids.x, t);
      float top = mix(corners.x, mids.y, t);
      return mix(bot, top, uvCoord.y);
    } else {
      float t = (uvCoord.x - 0.5) * 2.0;
      float bot = mix(mids.x, corners.z, t);
      float top = mix(mids.y, corners.y, t);
      return mix(bot, top, uvCoord.y);
    }
  }

  float devBot = mix(corners.w, corners.z, uvCoord.x);
  float devTop = mix(corners.x, corners.y, uvCoord.x);
  return mix(devBot, devTop, uvCoord.y);
}

void main() {
  vec2 localUV = uv;

  vec3 worldPos;
  if (uUseInstanceAttrs > 0.5) {
    float devZ = evaluateDeformation(localUV, aCornerDevs, aMidDevs, aSpanScale);

    worldPos = vec3(
      aPlacement.x + position.x * aSpanScale.x * uTileSize,
      aPlacement.y + position.y * aSpanScale.y * uTileSize,
      aPlacement.z + position.z + devZ
    );
    vCliffTexIndex = aPlacement.w;
    vIsRampSlope = aIsInstanced;
    vCornerGroundTex = aCornerGroundTex;
    vMidGroundTex = aMidGroundTex;
    vSpanScale = aSpanScale;
  } else {
    worldPos = position;
    vCliffTexIndex = 0.0;
    vIsRampSlope = 0.0;
    vCornerGroundTex = vec4(0.0);
    vMidGroundTex = vec2(0.0);
    vSpanScale = vec2(1.0);
  }

  vWorldPos = worldPos;
  vNormal = normalize(normal);
  vLocalUV = localUV;
  vWallFactor = aWallFactor;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
`;

export const CLIFF_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp sampler2DArray;

#define MAX_POINT_LIGHTS 8

uniform sampler2DArray uCliffRockArray;
uniform sampler2DArray uGroundAtlasArray;
uniform float uGroundLayerIndex;
uniform float uWireframeTint;
uniform float uShowGrid;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundAmbientColor;
uniform float uSunIntensity;
uniform float uAmbientIntensity;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform float uExposure;
uniform float uLinearOutput;
uniform float uShadingMode;
uniform int uPointLightCount;
uniform vec3 uPointLightPositions[MAX_POINT_LIGHTS];
uniform vec3 uPointLightColors[MAX_POINT_LIGHTS];
uniform float uPointLightRanges[MAX_POINT_LIGHTS];

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vLocalUV;
in float vWallFactor;
flat in float vCliffTexIndex;
flat in float vIsRampSlope;
flat in vec4 vCornerGroundTex;
flat in vec2 vMidGroundTex;
flat in vec2 vSpanScale;

out vec4 fragColor;

vec3 sampleTriplanarRock(vec3 worldPos, vec3 N, float layerIdx) {
  vec3 weights = pow(abs(N), vec3(4.0));
  weights /= max(weights.x + weights.y + weights.z, 0.0001);

  float scale = 1.0 / 160.0;
  vec2 uvX = fract(worldPos.yz * scale);
  vec2 uvY = fract(worldPos.xz * scale);
  vec2 uvZ = fract(worldPos.xy * scale);

  vec3 texX = texture(uCliffRockArray, vec3(uvX, layerIdx)).rgb;
  vec3 texY = texture(uCliffRockArray, vec3(uvY, layerIdx)).rgb;
  vec3 texZ = texture(uCliffRockArray, vec3(uvZ, layerIdx)).rgb;

  return texX * weights.x + texY * weights.y + texZ * weights.z;
}

vec3 sampleBaseGroundTile(vec2 worldXY, float layerIdx) {
  // Sample slot 0 (top-left quarter) of the 4x4 ground atlas repeating every 128 units
  vec2 tileFrac = fract(worldXY / 128.0);
  vec2 cellUV = vec2(tileFrac.x * 0.25, (1.0 - tileFrac.y) * 0.25);
  cellUV = clamp(cellUV, vec2(0.001), vec2(0.249));
  return texture(uGroundAtlasArray, vec3(cellUV, floor(max(layerIdx, 0.0) + 0.5))).rgb;
}

vec3 sampleBlendedGround(vec2 worldXY, vec2 uvCoord, vec4 corners, vec2 mids, vec2 span) {
  float tl = corners.x;
  float tr = corners.y;
  float br = corners.z;
  float bl = corners.w;
  float fx = uvCoord.x;
  float fy = uvCoord.y;

  if (span.y > 1.5) {
    if (uvCoord.y <= 0.5) {
      fy = uvCoord.y * 2.0;
      tl = mids.x;
      tr = mids.y;
    } else {
      fy = (uvCoord.y - 0.5) * 2.0;
      bl = mids.x;
      br = mids.y;
    }
  } else if (span.x > 1.5) {
    if (uvCoord.x <= 0.5) {
      fx = uvCoord.x * 2.0;
      br = mids.x;
      tr = mids.y;
    } else {
      fx = (uvCoord.x - 0.5) * 2.0;
      bl = mids.x;
      tl = mids.y;
    }
  }

  if (abs(tl - tr) < 0.1 && abs(tl - br) < 0.1 && abs(tl - bl) < 0.1) {
    return sampleBaseGroundTile(worldXY, tl);
  }

  vec3 cBL = sampleBaseGroundTile(worldXY, bl);
  vec3 cBR = sampleBaseGroundTile(worldXY, br);
  vec3 cTL = sampleBaseGroundTile(worldXY, tl);
  vec3 cTR = sampleBaseGroundTile(worldXY, tr);
  float wx = smoothstep(0.12, 0.88, fx);
  float wy = smoothstep(0.12, 0.88, fy);
  return mix(mix(cBL, cBR, wx), mix(cTL, cTR, wx), wy);
}

void main() {
  if (uWireframeTint > 0.5) {
    fragColor = vec4(0.88, 0.55, 0.35, 1.0);
    return;
  }

  vec3 N = normalize(vNormal);
  if (uShadingMode > 1.5) {
    fragColor = vec4(N * 0.5 + 0.5, 1.0);
    return;
  }

  vec3 rockColor = sampleTriplanarRock(vWorldPos, N, floor(vCliffTexIndex + 0.5));
  vec3 topSoil = sampleBlendedGround(vWorldPos.xy, vLocalUV, vCornerGroundTex, vMidGroundTex, vSpanScale);

  vec3 albedo;
  if (vIsRampSlope > 0.5) {
    // Walkable ramp: blend earth/ground texture on walkable surface with rock edges
    float walkableFactor = smoothstep(0.45, 0.82, N.z);
    albedo = mix(rockColor, topSoil, walkableFactor);
  } else {
    // Cliff face: triplanar rock on steep slopes and mid-ledges, plateau ground cap on flat rims
    float capBlend = smoothstep(0.76, 0.94, N.z) * (1.0 - clamp(vWallFactor, 0.0, 1.0));
    albedo = mix(rockColor, topSoil, capBlend);
  }

  vec3 lit;
  if (uShadingMode > 0.5) {
    lit = albedo;
  } else {
    // Lighting + subtle vertical crevice shading (matches terrainShaders.ts on flat surfaces)
    vec3 L = normalize(uSunDirection);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);
    float nDotL = max(dot(N, L), 0.0);
    float hemi = 0.5 + 0.5 * N.z;
    vec3 ambient = mix(uGroundAmbientColor, uSkyColor, hemi) * uAmbientIntensity;
    float creviceAO = mix(0.68, 1.0, smoothstep(0.0, 0.78, N.z));
    float spec = pow(max(dot(N, H), 0.0), 20.0) * 0.06 * uSunIntensity;

    lit = albedo * creviceAO * (ambient * 0.68 + uSunColor * (nDotL * 0.62 * uSunIntensity))
             + uSunColor * spec;

    for (int i = 0; i < MAX_POINT_LIGHTS; i++) {
      if (i >= uPointLightCount) break;
      vec3 pVec = uPointLightPositions[i] - vWorldPos;
      float pDist = length(pVec);
      float pRange = max(uPointLightRanges[i], 1.0);
      if (pDist < pRange) {
        vec3 pDir = pVec / max(pDist, 0.001);
        float atten = 1.0 - (pDist / pRange);
        atten = atten * atten;
        float pDiff = max(dot(N, pDir), 0.0);
        vec3 pHalf = normalize(pDir + V);
        float pSpec = pow(max(dot(N, pHalf), 0.0), 18.0);
        lit += albedo * uPointLightColors[i] * (atten * (0.18 + 0.95 * pDiff))
             + uPointLightColors[i] * (pSpec * atten * 0.14);
      }
    }
  }

  if (uShowGrid > 0.5) {
    vec2 cellFrac = fract(vWorldPos.xy / 128.0);
    float edgeX = min(cellFrac.x, 1.0 - cellFrac.x);
    float edgeY = min(cellFrac.y, 1.0 - cellFrac.y);
    if (edgeX < 0.025 || edgeY < 0.025) {
      lit = mix(lit, vec3(0.95, 0.82, 0.35), 0.42);
    }
  }

  if (uShadingMode < 0.5) {
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogRange.x, uFogRange.y, camDist);
    lit = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }

  if (uLinearOutput > 0.5) {
    fragColor = vec4(lit, 1.0);
    return;
  }

  // ACES Filmic tone mapping + Linear-to-sRGB encoding
  vec3 x = lit * uExposure;
  vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  vec3 srgb = mix(
    mapped * 12.92,
    1.055 * pow(mapped, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), mapped)
  );
  fragColor = vec4(srgb, 1.0);
}
`;
