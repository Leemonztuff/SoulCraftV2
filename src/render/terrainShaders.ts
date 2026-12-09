/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const TERRAIN_VERTEX_SHADER = /* glsl */ `
precision highp float;

in vec2 aTileCoord;
in vec4 aCornerHeights;  // x: zTL, y: zTR, z: zBR, w: zBL
in vec4 aTexLayers;      // x: base layer, y/z/w: overlay layers (-1 if unused)
in vec4 aTexVariants;    // x: base variant, y/z/w: overlay variants (1..15)
in vec4 aCornerEdgeMask; // x: edgeTL, y: edgeTR, z: edgeBR, w: edgeBL

uniform float uTileSize;
uniform vec2 uMapOffset;

out vec2 vTileUV;
out vec3 vNormal;
flat out vec4 vTexLayers;
flat out vec4 vTexVariants;
out float vEdgeFactor;
out vec3 vWorldPos;

void main() {
  // position.xy is in [0, 1] x [0, 1]:
  // (0,1)=TL, (1,1)=TR, (1,0)=BR, (0,0)=BL
  float u = position.x;
  float v = position.y;

  float zTL = aCornerHeights.x;
  float zTR = aCornerHeights.y;
  float zBR = aCornerHeights.z;
  float zBL = aCornerHeights.w;

  // Exact triangle-consistent height interpolation matching TL -> BR diagonal:
  // For u + v <= 1 (lower-left triangle TL-BL-BR): z = zBL + u*(zBR - zBL) + v*(zTL - zBL)
  // For u + v >  1 (upper-right triangle TL-BR-TR): z = zTR + (1-u)*(zTL - zTR) + (1-v)*(zBR - zTR)
  float worldZ;
  vec3 triNormal;
  if (u + v <= 1.00001) {
    worldZ = zBL + u * (zBR - zBL) + v * (zTL - zBL);
    vec3 edgeX = vec3(uTileSize, 0.0, zBR - zBL);
    vec3 edgeY = vec3(0.0, uTileSize, zTL - zBL);
    triNormal = normalize(cross(edgeX, edgeY));
  } else {
    worldZ = zTR + (1.0 - u) * (zTL - zTR) + (1.0 - v) * (zBR - zTR);
    vec3 edgeX = vec3(uTileSize, 0.0, zTR - zTL);
    vec3 edgeY = vec3(0.0, uTileSize, zTR - zBR);
    triNormal = normalize(cross(edgeX, edgeY));
  }

  float worldX = uMapOffset.x + (aTileCoord.x + u) * uTileSize;
  float worldY = uMapOffset.y + (aTileCoord.y + v) * uTileSize;

  float eBottom = mix(aCornerEdgeMask.w, aCornerEdgeMask.z, u);
  float eTop = mix(aCornerEdgeMask.x, aCornerEdgeMask.y, u);
  vEdgeFactor = mix(eBottom, eTop, v);

  vTileUV = vec2(u, v);
  vNormal = triNormal;
  vTexLayers = aTexLayers;
  vTexVariants = aTexVariants;
  vWorldPos = vec3(worldX, worldY, worldZ);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorldPos, 1.0);
}
`;

export const TERRAIN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray uTerrainAtlasArray;
uniform vec2 uAtlasSize;
uniform float uAtlasCols;
uniform float uShowGrid;
uniform float uWireframeTint;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundAmbientColor;

in vec2 vTileUV;
in vec3 vNormal;
flat in vec4 vTexLayers;
flat in vec4 vTexVariants;
in float vEdgeFactor;
in vec3 vWorldPos;

out vec4 fragColor;

vec4 sampleAtlasVariant(float layerIdx, float variant, vec2 tileUV) {
  float vInt = floor(variant + 0.5);
  float col = mod(vInt, uAtlasCols);
  float row = floor(vInt / uAtlasCols);

  vec2 cellSize = vec2(1.0 / uAtlasCols, 0.25);
  vec2 cellOrigin = vec2(col * cellSize.x, row * cellSize.y);
  vec2 halfTexel = vec2(0.5 / uAtlasSize.x, 0.5 / uAtlasSize.y);

  // tileUV.y = 1 at top (TL/TR), 0 at bottom (BL/BR); image row 0 is at top
  vec2 localUV = vec2(tileUV.x, 1.0 - tileUV.y);
  vec2 clampedLocal = clamp(localUV * cellSize, halfTexel, cellSize - halfTexel);
  vec2 atlasUV = cellOrigin + clampedLocal;

  return texture(uTerrainAtlasArray, vec3(atlasUV, layerIdx));
}

void main() {
  if (uWireframeTint > 0.5) {
    fragColor = vec4(0.95, 0.72, 0.28, 1.0);
    return;
  }

  // Layer 0: Base texture (always drawn opaque)
  vec3 color = vec3(0.25, 0.45, 0.2);
  if (vTexLayers.x >= 0.0) {
    color = sampleAtlasVariant(vTexLayers.x, vTexVariants.x, vTileUV).rgb;
  }

  // Layer 1..3: Transition overlays using BR*1 + BL*2 + TR*4 + TL*8 masks
  if (vTexLayers.y >= 0.0) {
    vec4 s1 = sampleAtlasVariant(vTexLayers.y, vTexVariants.y, vTileUV);
    color = mix(color, s1.rgb, s1.a);
  }
  if (vTexLayers.z >= 0.0) {
    vec4 s2 = sampleAtlasVariant(vTexLayers.z, vTexVariants.z, vTileUV);
    color = mix(color, s2.rgb, s2.a);
  }
  if (vTexLayers.w >= 0.0) {
    vec4 s3 = sampleAtlasVariant(vTexLayers.w, vTexVariants.w, vTileUV);
    color = mix(color, s3.rgb, s3.a);
  }

  // Hemisphere + directional sun lighting
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDirection);
  float nDotL = max(dot(N, L), 0.0);
  float hemi = 0.5 + 0.5 * N.z;
  vec3 ambient = mix(uGroundAmbientColor, uSkyColor, hemi);
  vec3 lit = color * (ambient * 0.72 + uSunColor * nDotL * 0.85);

  // Map-edge darkening
  lit *= mix(1.0, 0.28, clamp(vEdgeFactor, 0.0, 1.0));

  // Optional tile grid overlay
  if (uShowGrid > 0.5) {
    float edgeX = min(vTileUV.x, 1.0 - vTileUV.x);
    float edgeY = min(vTileUV.y, 1.0 - vTileUV.y);
    float diag = abs((vTileUV.x + vTileUV.y) - 1.0) * 0.7071;
    if (edgeX < 0.022 || edgeY < 0.022) {
      lit = mix(lit, vec3(0.95, 0.82, 0.35), 0.42);
    } else if (diag < 0.014) {
      lit = mix(lit, vec3(0.45, 0.72, 0.92), 0.22);
    }
  }

  // ACES Filmic tone mapping + Linear-to-sRGB encoding (WebGL2 GLSL3)
  vec3 x = lit * 1.05;
  vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  vec3 srgb = mix(
    mapped * 12.92,
    1.055 * pow(mapped, vec3(1.0 / 2.4)) - 0.055,
    step(vec3(0.0031308), mapped)
  );
  fragColor = vec4(srgb, 1.0);
}
`;
