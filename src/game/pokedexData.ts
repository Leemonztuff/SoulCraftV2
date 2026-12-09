/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CreatureInstance, CreatureSpecies, ElementType, MoveDef } from './types';

export const MOVES_DB: Record<string, MoveDef> = {
  placaje: {
    id: 'placaje',
    name: 'Placaje',
    type: 'Normal',
    power: 35,
    maxPp: 30,
    description: 'Carga frontal firme contra el rival.',
  },
  aranazo: {
    id: 'aranazo',
    name: 'Arañazo',
    type: 'Normal',
    power: 38,
    maxPp: 25,
    description: 'Golpe rápido con garras afiladas.',
  },
  ascuas: {
    id: 'ascuas',
    name: 'Ascuas',
    type: 'Fuego',
    power: 44,
    maxPp: 20,
    description: 'Lanza chispas ardientes hacia el objetivo.',
  },
  burbuja: {
    id: 'burbuja',
    name: 'Burbuja',
    type: 'Agua',
    power: 44,
    maxPp: 20,
    description: 'Dispara esferas de agua a presión.',
  },
  latigo_cepa: {
    id: 'latigo_cepa',
    name: 'Látigo Cepa',
    type: 'Planta',
    power: 44,
    maxPp: 20,
    description: 'Azota con lianas ágiles y flexibles.',
  },
  rafaga: {
    id: 'rafaga',
    name: 'Tornado',
    type: 'Volador',
    power: 40,
    maxPp: 25,
    description: 'Remolino de viento cortante.',
  },
  impactrueno: {
    id: 'impactrueno',
    name: 'Chispazo',
    type: 'Eléctrico',
    power: 42,
    maxPp: 25,
    description: 'Descarga eléctrica veloz.',
  },
};

export const CREATURE_SPECIES: CreatureSpecies[] = [
  {
    id: 'pyrokit',
    dexNumber: 1,
    name: 'Pyrokit',
    type: 'Fuego',
    category: 'Zorro Brasa',
    baseHp: 22,
    baseAttack: 14,
    baseDefense: 10,
    baseSpeed: 14,
    isStarter: true,
    habitat: 'Pueblo Brisa (Inicial)',
    description: 'Sus orejas irradian calor suave cuando confía en su entrenador.',
    colorPrimary: '#ea580c',
    colorSecondary: '#fde047',
    moves: ['ascuas', 'aranazo'],
  },
  {
    id: 'aquafin',
    dexNumber: 2,
    name: 'Aquafin',
    type: 'Agua',
    category: 'Nutria Coral',
    baseHp: 24,
    baseAttack: 12,
    baseDefense: 13,
    baseSpeed: 12,
    isStarter: true,
    habitat: 'Pueblo Brisa (Inicial)',
    description: 'Nada contra corriente con su aleta caudal luminosa.',
    colorPrimary: '#0284c7',
    colorSecondary: '#7dd3fc',
    moves: ['burbuja', 'placaje'],
  },
  {
    id: 'verdillo',
    dexNumber: 3,
    name: 'Verdillo',
    type: 'Planta',
    category: 'Brote Leal',
    baseHp: 23,
    baseAttack: 13,
    baseDefense: 12,
    baseSpeed: 12,
    isStarter: true,
    habitat: 'Pueblo Brisa (Inicial)',
    description: 'La hoja sobre su cabeza absorbe luz solar para recobrar fuerzas.',
    colorPrimary: '#16a34a',
    colorSecondary: '#bef264',
    moves: ['latigo_cepa', 'placaje'],
  },
  {
    id: 'brizave',
    dexNumber: 4,
    name: 'Brizave',
    type: 'Volador',
    category: 'Ave Ruta',
    baseHp: 18,
    baseAttack: 11,
    baseDefense: 9,
    baseSpeed: 15,
    isStarter: false,
    habitat: 'Ruta 1 Norte (Hierba Alta)',
    description: 'Planea sobre los senderos del norte anunciando a los viajeros nuevos.',
    colorPrimary: '#6366f1',
    colorSecondary: '#e2e8f0',
    moves: ['rafaga', 'placaje'],
  },
  {
    id: 'musgon',
    dexNumber: 5,
    name: 'Musgón',
    type: 'Planta',
    category: 'Erizo Musgo',
    baseHp: 20,
    baseAttack: 10,
    baseDefense: 13,
    baseSpeed: 9,
    isStarter: false,
    habitat: 'Ruta 1 Norte (Hierba Alta)',
    description: 'Se camufla entre los matorrales húmedos cerca del arroyo.',
    colorPrimary: '#15803d',
    colorSecondary: '#fbbf24',
    moves: ['latigo_cepa', 'placaje'],
  },
  {
    id: 'chispiri',
    dexNumber: 6,
    name: 'Chispiri',
    type: 'Eléctrico',
    category: 'Liebre Chispa',
    baseHp: 17,
    baseAttack: 13,
    baseDefense: 9,
    baseSpeed: 16,
    isStarter: false,
    habitat: 'Ruta 1 Norte (Hierba Alta)',
    description: 'Acumula estática corriendo entre las flores silvestres de la ruta.',
    colorPrimary: '#eab308',
    colorSecondary: '#fef08a',
    moves: ['impactrueno', 'aranazo'],
  },
];

export const SPECIES_BY_ID: Record<string, CreatureSpecies> = Object.fromEntries(
  CREATURE_SPECIES.map((s) => [s.id, s])
);

export const STARTER_SPECIES: CreatureSpecies[] = CREATURE_SPECIES.filter((s) => s.isStarter);
export const WILD_ROUTE_1_SPECIES: CreatureSpecies[] = CREATURE_SPECIES.filter((s) => !s.isStarter);

export function getTypeEffectiveness(moveType: ElementType, defenderType: ElementType): number {
  if (moveType === 'Fuego') {
    if (defenderType === 'Planta') return 1.5;
    if (defenderType === 'Agua' || defenderType === 'Fuego') return 0.75;
  }
  if (moveType === 'Agua') {
    if (defenderType === 'Fuego') return 1.5;
    if (defenderType === 'Planta' || defenderType === 'Agua') return 0.75;
  }
  if (moveType === 'Planta') {
    if (defenderType === 'Agua') return 1.5;
    if (defenderType === 'Fuego' || defenderType === 'Planta' || defenderType === 'Volador') return 0.75;
  }
  if (moveType === 'Eléctrico') {
    if (defenderType === 'Agua' || defenderType === 'Volador') return 1.5;
    if (defenderType === 'Planta' || defenderType === 'Eléctrico') return 0.75;
  }
  if (moveType === 'Volador') {
    if (defenderType === 'Planta') return 1.5;
    if (defenderType === 'Eléctrico') return 0.75;
  }
  return 1.0;
}

let uidCounter = 1;

export function createCreatureInstance(
  speciesId: string,
  level: number,
  options?: { customHp?: number; uid?: string }
): CreatureInstance {
  const sp = SPECIES_BY_ID[speciesId];
  if (!sp) {
    throw new Error(`Especie desconocida: ${speciesId}`);
  }
  const lvScale = Math.max(0, level - 5);
  const maxHp = options?.customHp ?? Math.round(sp.baseHp + lvScale * 3.2);
  const attack = Math.round(sp.baseAttack + lvScale * 1.8);
  const defense = Math.round(sp.baseDefense + lvScale * 1.5);
  const speed = Math.round(sp.baseSpeed + lvScale * 1.7);

  return {
    uid: options?.uid ?? `${speciesId}_${Date.now()}_${uidCounter++}`,
    speciesId,
    nickname: sp.name,
    level,
    currentHp: maxHp,
    maxHp,
    attack,
    defense,
    speed,
    xp: 0,
    nextLevelXp: level * 20,
    moves: sp.moves.map((moveId) => {
      const m = MOVES_DB[moveId];
      return {
        moveId,
        currentPp: m.maxPp,
        maxPp: m.maxPp,
      };
    }),
  };
}

export function calculateMoveDamage(
  attacker: CreatureInstance,
  defender: CreatureInstance,
  move: MoveDef,
  rngRoll = 0.95
): { damage: number; effectiveness: number } {
  const defenderSpecies = SPECIES_BY_ID[defender.speciesId];
  const effectiveness = defenderSpecies
    ? getTypeEffectiveness(move.type, defenderSpecies.type)
    : 1.0;

  const raw =
    ((2 * attacker.level) / 5 + 2) *
    (move.power / 18) *
    (attacker.attack / Math.max(1, defender.defense)) *
    effectiveness *
    rngRoll;

  const damage = Math.max(2, Math.round(raw));
  return { damage, effectiveness };
}
