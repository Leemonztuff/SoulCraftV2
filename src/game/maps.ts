/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createTerrainMap,
  getMapDimensionsInTiles,
  getTileCorners,
  getVertexGroundZ,
  isCliffTile,
} from '../terrain/grid';
import { BASE_LAYER_HEIGHT, TILE_SIZE, TerrainMapData, ZERO_HEIGHT } from '../terrain/types';
import {
  InteractablePlacement,
  MapId,
  MapPropPlacement,
  NpcPlacement,
  TallGrassPatch,
} from './types';

export interface WorldMapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  terrain: TerrainMapData;
  spawnX: number;
  spawnY: number;
  spawnFacingRad: number;
  npcs: NpcPlacement[];
  interactables: InteractablePlacement[];
  tallGrass: TallGrassPatch[];
  props: MapPropPlacement[];
  colliders: Array<{ x: number; y: number; radius: number }>;
  playableBounds: { minX: number; maxX: number; minY: number; maxY: number };
}

/**
 * Samples exact terrain ground Z at (worldX, worldY) using the same TL->BR
 * diagonal triangulation used by terrainMesh.ts.
 */
export function sampleTerrainWorldZ(
  map: TerrainMapData,
  worldX: number,
  worldY: number
): number {
  const { width, height } = getMapDimensionsInTiles(map);
  if (width <= 0 || height <= 0) return 0;

  const fx = (worldX - map.offsetX) / TILE_SIZE;
  const fy = (worldY - map.offsetY) / TILE_SIZE;

  const tx = Math.max(0, Math.min(width - 1, Math.floor(fx)));
  const ty = Math.max(0, Math.min(height - 1, Math.floor(fy)));
  const u = Math.max(0, Math.min(1, fx - tx));
  const v = Math.max(0, Math.min(1, fy - ty));

  const corners = getTileCorners(map, tx, ty);
  const zBL = getVertexGroundZ(corners.bl);
  const zBR = getVertexGroundZ(corners.br);
  const zTL = getVertexGroundZ(corners.tl);
  const zTR = getVertexGroundZ(corners.tr);

  // Diagonal from TL (0,1) to BR (1,0): u + v <= 1 is lower-left triangle (BL, BR, TL)
  if (u + v <= 1) {
    return zBL + u * (zBR - zBL) + v * (zTL - zBL);
  }
  return zTR + (1 - u) * (zTL - zTR) + (1 - v) * (zBR - zTR);
}

/**
 * Checks whether (worldX, worldY) is walkable (inside playable bounds, not water/cliff,
 * and outside solid prop colliders).
 */
export function isWorldPositionWalkable(
  def: WorldMapDefinition,
  worldX: number,
  worldY: number,
  playerRadius = 42
): boolean {
  const { minX, maxX, minY, maxY } = def.playableBounds;
  if (worldX < minX || worldX > maxX || worldY < minY || worldY > maxY) {
    return false;
  }

  const map = def.terrain;
  const { width, height } = getMapDimensionsInTiles(map);
  const fx = (worldX - map.offsetX) / TILE_SIZE;
  const fy = (worldY - map.offsetY) / TILE_SIZE;
  const tx = Math.max(0, Math.min(width - 1, Math.floor(fx)));
  const ty = Math.max(0, Math.min(height - 1, Math.floor(fy)));

  const corners = getTileCorners(map, tx, ty);
  if (isCliffTile(corners)) {
    return false;
  }
  if (
    corners.bl.isWater &&
    corners.br.isWater &&
    corners.tl.isWater &&
    corners.tr.isWater
  ) {
    return false;
  }

  for (const col of def.colliders) {
    const dx = worldX - col.x;
    const dy = worldY - col.y;
    if (dx * dx + dy * dy < (col.radius + playerRadius) * (col.radius + playerRadius)) {
      return false;
    }
  }

  return true;
}

export function isPointInTallGrass(
  def: WorldMapDefinition,
  worldX: number,
  worldY: number
): TallGrassPatch | null {
  for (const patch of def.tallGrass) {
    if (
      worldX >= patch.minX &&
      worldX <= patch.maxX &&
      worldY >= patch.minY &&
      worldY <= patch.maxY
    ) {
      return patch;
    }
  }
  return null;
}

export function createPuebloBrisaDefinition(): WorldMapDefinition {
  const map = createTerrainMap(32, 32, {
    tileset: 'L',
    customTileset: 1,
    groundTextures: ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'],
    cliffTextures: ['CLdi', 'CLgr'],
    defaultGroundTexture: 4, // Lgrs grass
  });

  const w = map.widthInVertices;
  const h = map.heightInVertices;

  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const v = map.vertices[vy * w + vx];
      v.groundVariation = (vx * 5 + vy * 11) % 16;
      v.cliffVariation = (vx * 3 + vy * 7) % 4;

      const gentleWave = Math.sin(vx * 0.32) * Math.cos(vy * 0.28) * 38;
      v.groundHeight = Math.round(ZERO_HEIGHT + gentleWave);
      v.layerHeight = BASE_LAYER_HEIGHT;
      v.groundTexture = 4; // grass

      // Natural raised perimeter cliffs (except northern gate opening vx 14..18)
      const isNorthGateCorridor = vx >= 14 && vx <= 18 && vy >= 22;
      if (!isNorthGateCorridor && (vx <= 4 || vx >= 28 || vy <= 4 || vy >= 28)) {
        v.layerHeight = 3;
        v.cliffTexture = 1;
        v.groundTexture = 3;
      }

      // Central north-south avenue (vx 15..17, vy 8..27)
      if (vx >= 15 && vx <= 17 && vy >= 8 && vy <= 27) {
        v.groundTexture = 0; // dirt road
        v.groundHeight = ZERO_HEIGHT;
      } else if (vx >= 14 && vx <= 18 && vy >= 12 && vy <= 18) {
        // Central village plaza
        v.groundTexture = 5; // stone/trimmed grass plaza
        v.groundHeight = ZERO_HEIGHT;
      }

      // East-west cross path to Lab & Supply Crate
      if (vy >= 15 && vy <= 16 && vx >= 11 && vx <= 21) {
        v.groundTexture = 0;
        v.groundHeight = ZERO_HEIGHT;
      }

      // Scenic village pond on southwest
      const pondDist = Math.hypot((vx - 9.5) / 2.6, (vy - 10.5) / 2.3);
      if (pondDist <= 1.25) {
        v.waterHeight = ZERO_HEIGHT;
        v.groundTexture = 1;
        if (pondDist <= 0.88) {
          v.isWater = true;
          v.groundHeight = ZERO_HEIGHT - 160;
        }
      }
    }
  }

  const props: MapPropPlacement[] = [
    // Lab / Ayuntamiento on West Plaza
    { slotName: 'ayuntamiento', worldX: -540, worldY: 160, rotationDeg: 90, scale: 1.0, player: 1 },
    // Village homes
    { slotName: 'casa_01', worldX: -580, worldY: -440, rotationDeg: 45, scale: 1.0, player: 0 },
    { slotName: 'casa_01', worldX: 560, worldY: -420, rotationDeg: -45, scale: 1.0, player: 3 },
    { slotName: 'tienda_01', worldX: 540, worldY: 180, rotationDeg: -90, scale: 1.0, player: 4 },
    // Plaza healing fountain (west plaza beside the Lab)
    { slotName: 'fuente_01', worldX: -260, worldY: 260, rotationDeg: 0, scale: 0.9, player: 1 },
    // Northern Gate Twin Towers
    { slotName: 'torre_01', worldX: -220, worldY: 1100, rotationDeg: 0, scale: 1.05, player: 0 },
    { slotName: 'torre_01', worldX: 220, worldY: 1100, rotationDeg: 0, scale: 1.05, player: 0 },
    // Torches flanking the road
    { slotName: 'antorcha_01', worldX: -165, worldY: -120, rotationDeg: 0, scale: 0.95 },
    { slotName: 'antorcha_01', worldX: 165, worldY: -120, rotationDeg: 0, scale: 0.95 },
    { slotName: 'antorcha_01', worldX: -165, worldY: 540, rotationDeg: 0, scale: 0.95 },
    { slotName: 'antorcha_01', worldX: 165, worldY: 540, rotationDeg: 0, scale: 0.95 },
    // Trees & bushes
    { slotName: 'arbol_01', worldX: -880, worldY: 560, rotationDeg: 15, scale: 1.1 },
    { slotName: 'arbol_02', worldX: -940, worldY: -120, rotationDeg: 40, scale: 1.15 },
    { slotName: 'arbol_01', worldX: 880, worldY: 600, rotationDeg: 110, scale: 1.1 },
    { slotName: 'arbol_02', worldX: 920, worldY: -160, rotationDeg: 220, scale: 1.1 },
    { slotName: 'arbol_otono', worldX: -480, worldY: 780, rotationDeg: 60, scale: 1.05 },
    { slotName: 'arbol_01', worldX: 520, worldY: 820, rotationDeg: 130, scale: 1.05 },
    { slotName: 'arbusto_01', worldX: -320, worldY: -640, rotationDeg: 20, scale: 1.0 },
    { slotName: 'arbusto_01', worldX: 320, worldY: -640, rotationDeg: 95, scale: 1.0 },
    { slotName: 'roca_01', worldX: -840, worldY: -760, rotationDeg: 35, scale: 1.1 },
    { slotName: 'barril_01', worldX: 430, worldY: 90, rotationDeg: 0, scale: 0.9 },
  ];

  const colliders = [
    { x: -540, y: 160, radius: 175 }, // Lab
    { x: -580, y: -440, radius: 115 }, // House W
    { x: 560, y: -420, radius: 115 }, // House E
    { x: 540, y: 180, radius: 125 }, // Market
    { x: -260, y: 260, radius: 75 }, // Fountain
    { x: -220, y: 1100, radius: 75 }, // North tower W
    { x: 220, y: 1100, radius: 75 }, // North tower E
    { x: -240, y: -40, radius: 55 }, // Starter table
    { x: 240, y: -40, radius: 48 }, // Supply chest
  ];

  const npcs: NpcPlacement[] = [
    {
      id: 'npc_profesor',
      name: 'Prof. Roble',
      role: 'Guía de Pueblo Brisa',
      mapId: 'pueblo_brisa',
      worldX: 0,
      worldY: -250,
      facingRad: -Math.PI / 2,
      bodyColor: '#f8fafc',
      accentColor: '#0ea5e9',
      hatColor: '#64748b',
      interactRadius: 160,
    },
    {
      id: 'npc_rival_espejo',
      name: 'Rival Espejo',
      role: 'Entrenador Desafiante',
      mapId: 'pueblo_brisa',
      worldX: 0,
      worldY: 740,
      facingRad: -Math.PI / 2,
      bodyColor: '#7c3aed',
      accentColor: '#f59e0b',
      hatColor: '#1e1b4b',
      interactRadius: 165,
    },
  ];

  const interactables: InteractablePlacement[] = [
    {
      id: 'obj_starter_table',
      kind: 'starter_table',
      label: 'Mesa de 3 Iniciales',
      mapId: 'pueblo_brisa',
      worldX: -240,
      worldY: -40,
      interactRadius: 165,
    },
    {
      id: 'obj_supply_chest',
      kind: 'supply_chest',
      label: 'Cofre de Suministros',
      mapId: 'pueblo_brisa',
      worldX: 240,
      worldY: -40,
      interactRadius: 165,
    },
    {
      id: 'obj_heal_fountain',
      kind: 'heal_fountain',
      label: 'Fuente Curativa',
      mapId: 'pueblo_brisa',
      worldX: -260,
      worldY: 260,
      interactRadius: 175,
    },
    {
      id: 'obj_incubator',
      kind: 'incubator',
      label: 'Incubadora Alquímica (Tienda)',
      mapId: 'pueblo_brisa',
      worldX: 390,
      worldY: 160,
      interactRadius: 180,
    },
    {
      id: 'obj_portal_north',
      kind: 'portal_north',
      label: 'Salida a Ruta 1 Norte',
      mapId: 'pueblo_brisa',
      worldX: 0,
      worldY: 1120,
      interactRadius: 175,
    },
  ];

  return {
    id: 'pueblo_brisa',
    name: 'Pueblo Brisa',
    subtitle: 'Aldea inicial y laboratorio de compañeros',
    terrain: map,
    spawnX: 0,
    spawnY: -640,
    spawnFacingRad: Math.PI / 2,
    npcs,
    interactables,
    tallGrass: [],
    props,
    colliders,
    playableBounds: { minX: -1280, maxX: 1280, minY: -1200, maxY: 1220 },
  };
}

export function createRuta1NorteDefinition(): WorldMapDefinition {
  const map = createTerrainMap(32, 32, {
    tileset: 'L',
    customTileset: 1,
    groundTextures: ['Ldrt', 'Ldro', 'Ldrg', 'Lrok', 'Lgrs', 'Lgrd'],
    cliffTextures: ['CLdi', 'CLgr'],
    defaultGroundTexture: 4,
  });

  const w = map.widthInVertices;
  const h = map.heightInVertices;

  for (let vy = 0; vy < h; vy++) {
    for (let vx = 0; vx < w; vx++) {
      const v = map.vertices[vy * w + vx];
      v.groundVariation = (vx * 7 + vy * 13) % 16;
      v.cliffVariation = (vx * 5 + vy * 3) % 4;

      const hillWave = Math.sin(vx * 0.22) * 55 + Math.cos(vy * 0.25) * 45;
      v.groundHeight = Math.round(ZERO_HEIGHT + hillWave);
      v.layerHeight = BASE_LAYER_HEIGHT;
      v.groundTexture = 4;

      // Natural raised forest cliffs on far outer flanks
      const isSouthEntry = vx >= 14 && vx <= 18 && vy <= 8;
      if (!isSouthEntry && (vx <= 3 || vx >= 29 || vy <= 3 || vy >= 29)) {
        v.layerHeight = 3;
        v.cliffTexture = 0;
        v.groundTexture = 3;
      }

      // Winding dirt trail northwards
      const trailCenter = 16 + Math.sin((vy - 6) * 0.24) * 3.0;
      if (Math.abs(vx - trailCenter) <= 1.35 && vy >= 5 && vy <= 27) {
        v.groundTexture = 0;
        v.groundHeight = ZERO_HEIGHT + 12;
      } else if (Math.abs(vx - trailCenter) <= 2.3 && vy >= 5 && vy <= 27) {
        v.groundTexture = 2; // grassy dirt edge
      }

      // Lush stream on far east side
      const streamDist = Math.hypot((vx - 24.5) / 2.2, (vy - 18) / 5.5);
      if (streamDist <= 1.15) {
        v.waterHeight = ZERO_HEIGHT;
        v.groundTexture = 1;
        if (streamDist <= 0.78) {
          v.isWater = true;
          v.groundHeight = ZERO_HEIGHT - 150;
        }
      }
    }
  }

  const tallGrass: TallGrassPatch[] = [
    { id: 'grass_center', mapId: 'ruta_1_norte', minX: -260, maxX: 280, minY: -280, maxY: 160 },
    { id: 'grass_west', mapId: 'ruta_1_norte', minX: -820, maxX: -320, minY: 220, maxY: 740 },
    { id: 'grass_north', mapId: 'ruta_1_norte', minX: 160, maxX: 700, minY: 420, maxY: 920 },
  ];

  const props: MapPropPlacement[] = [
    { slotName: 'torre_01', worldX: -220, worldY: -1080, rotationDeg: 0, scale: 0.95, player: 0 },
    { slotName: 'torre_01', worldX: 220, worldY: -1080, rotationDeg: 0, scale: 0.95, player: 0 },
    { slotName: 'arbol_02', worldX: -760, worldY: -540, rotationDeg: 25, scale: 1.2 },
    { slotName: 'arbol_01', worldX: 760, worldY: -460, rotationDeg: 80, scale: 1.15 },
    { slotName: 'arbol_otono', worldX: -940, worldY: 160, rotationDeg: 45, scale: 1.15 },
    { slotName: 'arbol_01', worldX: -480, worldY: 960, rotationDeg: 140, scale: 1.2 },
    { slotName: 'arbol_02', worldX: 480, worldY: 1020, rotationDeg: 210, scale: 1.2 },
    { slotName: 'roca_01', worldX: -520, worldY: -180, rotationDeg: 10, scale: 1.0 },
    { slotName: 'roca_01', worldX: 620, worldY: 120, rotationDeg: 70, scale: 1.1 },
    { slotName: 'ruina_01', worldX: 0, worldY: 1020, rotationDeg: 0, scale: 1.1 },
    { slotName: 'antorcha_01', worldX: -165, worldY: -780, rotationDeg: 0, scale: 0.95 },
    { slotName: 'antorcha_01', worldX: 165, worldY: -780, rotationDeg: 0, scale: 0.95 },
  ];

  const colliders = [
    { x: -220, y: -1080, radius: 70 },
    { x: 220, y: -1080, radius: 70 },
    { x: -520, y: -180, radius: 60 },
    { x: 620, y: 120, radius: 65 },
    { x: 0, y: 1020, radius: 75 },
  ];

  const npcs: NpcPlacement[] = [
    {
      id: 'npc_exploradora',
      name: 'Guía Maya',
      role: 'Exploradora de Ruta 1',
      mapId: 'ruta_1_norte',
      worldX: -210,
      worldY: -620,
      facingRad: -0.4,
      bodyColor: '#059669',
      accentColor: '#fde047',
      hatColor: '#78350f',
      interactRadius: 165,
    },
  ];

  const interactables: InteractablePlacement[] = [
    {
      id: 'obj_portal_south',
      kind: 'portal_south',
      label: 'Volver a Pueblo Brisa',
      mapId: 'ruta_1_norte',
      worldX: 0,
      worldY: -1080,
      interactRadius: 175,
    },
    {
      id: 'obj_portal_north',
      kind: 'portal_north',
      label: 'Entrar a Santuario Bruma (Ruta 2)',
      mapId: 'ruta_1_norte',
      worldX: 0,
      worldY: 1080,
      interactRadius: 175,
    },
  ];

  return {
    id: 'ruta_1_norte',
    name: 'Ruta 1 Norte',
    subtitle: 'Sendero silvestre y hierba alta',
    terrain: map,
    spawnX: 0,
    spawnY: -840,
    spawnFacingRad: Math.PI / 2,
    npcs,
    interactables,
    tallGrass,
    props,
    colliders,
    playableBounds: { minX: -1280, maxX: 1280, minY: -1200, maxY: 1220 },
  };
}

function createSanctuaryBrumaDefinition(): WorldMapDefinition {
  const map = createTerrainMap(32, 32);
  map.offsetX = -1024;
  map.offsetY = -1024;
  map.groundTextures = ['LavaDirt', 'Blight', 'Rock'];

  for (let i = 0; i < map.vertices.length; i++) {
    const v = map.vertices[i];
    const x = (i % map.widthInVertices) - map.widthInVertices / 2;
    const y = Math.floor(i / map.widthInVertices) - map.heightInVertices / 2;
    const groundZ = Math.max(0, Math.sin(x * 0.08) * 12 + Math.cos(y * 0.08) * 12);
    v.groundHeight = Math.round(8192 + groundZ * 4);
  }

  const tallGrass: TallGrassPatch[] = [
    { id: 'sanctuary_grass', mapId: 'sanctuary_bruma', minX: -600, maxX: 600, minY: -600, maxY: 600 },
  ];

  const props: MapPropPlacement[] = [
    { slotName: 'torre_01', worldX: 0, worldY: 820, rotationDeg: 0, scale: 1.15, player: 1 },
    { slotName: 'antorcha_01', worldX: -180, worldY: 640, rotationDeg: 0, scale: 1.0 },
    { slotName: 'antorcha_01', worldX: 180, worldY: 640, rotationDeg: 0, scale: 1.0 },
    { slotName: 'arbol_otono', worldX: -740, worldY: -420, rotationDeg: 30, scale: 1.2 },
    { slotName: 'arbol_otono', worldX: 740, worldY: -420, rotationDeg: 120, scale: 1.2 },
  ];

  const colliders = [
    { x: 0, y: 820, radius: 80 },
  ];

  const npcs: NpcPlacement[] = [
    {
      id: 'npc_jefe_bruma',
      name: 'Maestro Ignis',
      role: 'Guardián del Santuario Bruma',
      mapId: 'sanctuary_bruma',
      worldX: 0,
      worldY: 580,
      facingRad: -Math.PI / 2,
      bodyColor: '#b91c1c',
      accentColor: '#f59e0b',
      hatColor: '#7f1d1d',
      interactRadius: 180,
    },
  ];

  const interactables: InteractablePlacement[] = [
    {
      id: 'obj_portal_south',
      kind: 'portal_south',
      label: 'Volver a Ruta 1 Norte',
      mapId: 'sanctuary_bruma',
      worldX: 0,
      worldY: -920,
      interactRadius: 175,
    },
  ];

  return {
    id: 'sanctuary_bruma',
    name: 'Santuario Bruma (Ruta 2)',
    subtitle: 'Templo ancestral y prueba del Maestro Ignis',
    terrain: map,
    spawnX: 0,
    spawnY: -800,
    spawnFacingRad: Math.PI / 2,
    npcs,
    interactables,
    tallGrass,
    props,
    colliders,
    playableBounds: { minX: -1100, maxX: 1100, minY: -1100, maxY: 1100 },
  };
}

export const GAME_MAP_IDS: MapId[] = ['pueblo_brisa', 'ruta_1_norte', 'sanctuary_bruma'];

export const WORLD_MAPS: Record<MapId, WorldMapDefinition> = {
  pueblo_brisa: createPuebloBrisaDefinition(),
  ruta_1_norte: createRuta1NorteDefinition(),
  sanctuary_bruma: createSanctuaryBrumaDefinition(),
};

export function cloneTerrainMap(map: TerrainMapData): TerrainMapData {
  return {
    ...map,
    groundTextures: [...map.groundTextures],
    cliffTextures: [...map.cliffTextures],
    vertices: map.vertices.map((v) => ({ ...v })),
  };
}

export function syncGameMapFromEditor(
  mapId: MapId,
  editedTerrain: TerrainMapData,
  editedProps?: MapPropPlacement[]
): void {
  const target = WORLD_MAPS[mapId];
  target.terrain = cloneTerrainMap(editedTerrain);
  if (editedProps) {
    target.props = editedProps.map((p) => ({ ...p }));
  }
}
