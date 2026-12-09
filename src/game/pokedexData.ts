/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CreatureInstance,
  CreatureSpecies,
  CreatureTemperament,
  ElementType,
  MoveDef,
  SeedDef,
  SeedItemId,
  SolutionDef,
  SolutionItemId,
} from './types';

export const SEED_IDS: SeedItemId[] = [
  'semilla_brasa',
  'semilla_marea',
  'semilla_brote',
  'semilla_viento',
  'semilla_chispa',
  'semilla_alma',
];

export const SOLUTION_IDS: SolutionItemId[] = [
  'sol_vital',
  'sol_furia',
  'sol_coraza',
  'sol_eterea',
];

export const SEEDS_DB: Record<SeedItemId, SeedDef> = {
  semilla_brasa: {
    id: 'semilla_brasa',
    seedNumber: 1,
    name: 'Semilla Brasa',
    affinity: 'Fuego',
    description: 'Núcleo cálido que resuena con criaturas ígneas a temperaturas altas (7–9).',
    color: '#ea580c',
  },
  semilla_marea: {
    id: 'semilla_marea',
    seedNumber: 2,
    name: 'Semilla Marea',
    affinity: 'Agua',
    description: 'Cápsula perlada que eclosiona mejor en incubación fría (1–3).',
    color: '#0284c7',
  },
  semilla_brote: {
    id: 'semilla_brote',
    seedNumber: 3,
    name: 'Semilla Brote',
    affinity: 'Planta',
    description: 'Espora viva que florece a temperatura templada (4–6).',
    color: '#16a34a',
  },
  semilla_viento: {
    id: 'semilla_viento',
    seedNumber: 4,
    name: 'Semilla Céfiro',
    affinity: 'Volador',
    description: 'Semilla ligera de corrientes aéreas; afinidad con velocidad y rango.',
    color: '#6366f1',
  },
  semilla_chispa: {
    id: 'semilla_chispa',
    seedNumber: 5,
    name: 'Semilla Voltio',
    affinity: 'Eléctrico',
    description: 'Gema estática que despierta con calor medio-alto (6–8).',
    color: '#eab308',
  },
  semilla_alma: {
    id: 'semilla_alma',
    seedNumber: 9,
    name: 'Semilla Ancestral',
    affinity: 'Normal',
    description: 'Semilla rara de alta pureza. Otorga stats superiores y mayor ciclo vital.',
    color: '#f59e0b',
  },
};

export const SOLUTIONS_DB: Record<SolutionItemId, SolutionDef> = {
  sol_vital: {
    id: 'sol_vital',
    name: 'Solución Vital',
    effectLabel: '+4 PS · +3 Ciclo Vital',
    description: 'Refuerza la vitalidad celular y extiende la vida útil del souldoll.',
    color: '#10b981',
    hpBonus: 4,
    attackBonus: 0,
    defenseBonus: 1,
    speedBonus: 0,
    lifespanBonus: 3,
    preferredTemperament: 'Leal',
  },
  sol_furia: {
    id: 'sol_furia',
    name: 'Solución Ígnea',
    effectLabel: '+3 ATQ · Rasgo Audaz',
    description: 'Concentrado ofensivo que potencia ataques por flanco y espalda.',
    color: '#ef4444',
    hpBonus: 1,
    attackBonus: 3,
    defenseBonus: 0,
    speedBonus: 1,
    lifespanBonus: 0,
    preferredTemperament: 'Audaz',
  },
  sol_coraza: {
    id: 'sol_coraza',
    name: 'Solución Férrea',
    effectLabel: '+3 DEF · +2 PS · Rasgo Leal',
    description: 'Mineral líquido que endurece la defensa cerca del Ruler.',
    color: '#38bdf8',
    hpBonus: 2,
    attackBonus: 0,
    defenseBonus: 3,
    speedBonus: 0,
    lifespanBonus: 1,
    preferredTemperament: 'Leal',
  },
  sol_eterea: {
    id: 'sol_eterea',
    name: 'Solución Etérea',
    effectLabel: '+3 VEL · +2 Ciclo · Rasgo Cauto',
    description: 'Destilado astral que acelera reflejos y optimiza el desgaste vital.',
    color: '#a855f7',
    hpBonus: 1,
    attackBonus: 1,
    defenseBonus: 0,
    speedBonus: 3,
    lifespanBonus: 2,
    preferredTemperament: 'Cauto',
  },
};

export function createEmptySeedsRecord(): Record<SeedItemId, number> {
  return {
    semilla_brasa: 0,
    semilla_marea: 0,
    semilla_brote: 0,
    semilla_viento: 0,
    semilla_chispa: 0,
    semilla_alma: 0,
  };
}

export function createEmptySolutionsRecord(): Record<SolutionItemId, number> {
  return {
    sol_vital: 0,
    sol_furia: 0,
    sol_coraza: 0,
    sol_eterea: 0,
  };
}

export const MOVES_DB: Record<string, MoveDef> = {
  placaje: {
    id: 'placaje',
    name: 'Placaje',
    type: 'Normal',
    power: 34,
    maxPp: 30,
    range: 1,
    apCost: 2,
    description: 'Carga cuerpo a cuerpo contra una casilla adyacente.',
  },
  aranazo: {
    id: 'aranazo',
    name: 'Arañazo',
    type: 'Normal',
    power: 35,
    maxPp: 25,
    range: 1,
    apCost: 2,
    description: 'Golpe rápido con garras afiladas (alcance 1).',
  },
  ascuas: {
    id: 'ascuas',
    name: 'Ascuas',
    type: 'Fuego',
    power: 38,
    maxPp: 20,
    range: 2,
    apCost: 2,
    description: 'Lanza chispas ardientes hasta 2 casillas de distancia.',
  },
  burbuja: {
    id: 'burbuja',
    name: 'Burbuja',
    type: 'Agua',
    power: 38,
    maxPp: 20,
    range: 2,
    apCost: 2,
    description: 'Dispara esferas de agua a presión (alcance 2).',
  },
  latigo_cepa: {
    id: 'latigo_cepa',
    name: 'Látigo Cepa',
    type: 'Planta',
    power: 38,
    maxPp: 20,
    range: 2,
    apCost: 2,
    description: 'Azota con lianas ágiles hasta 2 casillas.',
  },
  rafaga: {
    id: 'rafaga',
    name: 'Tornado',
    type: 'Volador',
    power: 36,
    maxPp: 25,
    range: 3,
    apCost: 2,
    description: 'Remolino de viento cortante de largo alcance (alcance 3).',
  },
  impactrueno: {
    id: 'impactrueno',
    name: 'Chispazo',
    type: 'Eléctrico',
    power: 37,
    maxPp: 25,
    range: 2,
    apCost: 2,
    description: 'Descarga eléctrica veloz hasta 2 casillas.',
  },
  golpe_ruler: {
    id: 'golpe_ruler',
    name: 'Golpe de Báculo',
    type: 'Normal',
    power: 36,
    maxPp: 99,
    range: 1,
    apCost: 2,
    description: 'Ataque táctico del Ruler contra otro Ruler o souldolls cercanos.',
  },
  golpe_tellurico: {
    id: 'golpe_tellurico',
    name: 'Golpe Tellúrico',
    type: 'Fuego',
    power: 42,
    maxPp: 18,
    range: 1,
    apCost: 3,
    description: 'Golpe cuerpo a cuerpo que aturde al objetivo 1 turno si está en tierra/piedra.',
  },
  erupcion: {
    id: 'erupcion',
    name: 'Erupción',
    type: 'Fuego',
    power: 30,
    maxPp: 8,
    range: 0,
    apCost: 4,
    description: 'Daño en área 3×3 centrado en el usuario; empuja enemigos 1 casilla.',
  },
  rafaga_fria: {
    id: 'rafaga_fria',
    name: 'Ráfaga Fría',
    type: 'Volador',
    power: 36,
    maxPp: 20,
    range: 2,
    apCost: 2,
    description: 'Viento cortante que reduce la velocidad del objetivo por 2 turnos.',
  },
  velo_niebla: {
    id: 'velo_niebla',
    name: 'Velo de Niebla',
    type: 'Volador',
    power: 0,
    maxPp: 12,
    range: 3,
    apCost: 3,
    description: 'Crea niebla en 3×3; ataques a distancia tienen -15% precisión.',
  },
  brote_vital: {
    id: 'brote_vital',
    name: 'Brote Vital',
    type: 'Planta',
    power: 0,
    maxPp: 15,
    range: 1,
    apCost: 2,
    description: 'Cura +18 PS a un aliado adyacente.',
  },
  enraizar: {
    id: 'enraizar',
    name: 'Enraizar',
    type: 'Planta',
    power: 30,
    maxPp: 12,
    range: 2,
    apCost: 3,
    description: 'Inmoviliza al objetivo 1 turno; le otorga regeneración +4 PS/turno.',
  },
  impacto_voltio: {
    id: 'impacto_voltio',
    name: 'Impacto Voltio',
    type: 'Eléctrico',
    power: 38,
    maxPp: 18,
    range: 2,
    apCost: 2,
    description: 'Descarga veloz; ×1.5 daño y aturde si el objetivo está en agua.',
  },
  sobrecarga: {
    id: 'sobrecarga',
    name: 'Sobrecarga',
    type: 'Eléctrico',
    power: 35,
    maxPp: 8,
    range: 4,
    apCost: 4,
    description: 'Lanza un rayo en línea recta hasta 4 casillas; salta a un segundo enemigo.',
  },
  golpe_sombrio: {
    id: 'golpe_sombrio',
    name: 'Golpe Sombrío',
    type: 'Normal',
    power: 44,
    maxPp: 16,
    range: 1,
    apCost: 2,
    description: 'Daño crítico desde flanco/espalda; ignora armadura del objetivo.',
  },
  paso_sombrio: {
    id: 'paso_sombrio',
    name: 'Paso Sombrío',
    type: 'Normal',
    power: 35,
    maxPp: 10,
    range: 3,
    apCost: 3,
    description: 'Teletransporte a casilla vacía en 3×3 y ataque inmediato.',
  },
  onda_armonia: {
    id: 'onda_armonia',
    name: 'Onda de Armonía',
    type: 'Normal',
    power: 0,
    maxPp: 10,
    range: 1,
    apCost: 2,
    description: 'Aumenta ataque de aliados adyacentes +20% por 2 turnos.',
  },
  disonancia: {
    id: 'disonancia',
    name: 'Disonancia',
    type: 'Normal',
    power: 0,
    maxPp: 10,
    range: 3,
    apCost: 3,
    description: 'Reduce defensa de enemigos en 3×3 alrededor -15% por 2 turnos.',
  },
};

export const CREATURE_SPECIES: CreatureSpecies[] = [
  {
    id: 'pyrokit',
    dexNumber: 1,
    name: 'Pyrokit',
    type: 'Fuego',
    category: 'Zorro Brasa',
    baseHp: 32,
    baseAttack: 14,
    baseDefense: 10,
    baseSpeed: 14,
    baseLifespan: 12,
    isStarter: true,
    habitat: 'Pueblo Brisa (Inicial) · Semilla Brasa',
    description: 'Sus orejas irradian calor suave. Ataca con fiereza en flancos.',
    colorPrimary: '#ea580c',
    colorSecondary: '#fde047',
    moves: ['ascuas', 'aranazo', 'golpe_tellurico', 'erupcion'],
  },
  {
    id: 'aquafin',
    dexNumber: 2,
    name: 'Aquafin',
    type: 'Agua',
    category: 'Nutria Coral',
    baseHp: 36,
    baseAttack: 12,
    baseDefense: 13,
    baseSpeed: 12,
    baseLifespan: 14,
    isStarter: true,
    habitat: 'Pueblo Brisa (Inicial) · Semilla Marea',
    description: 'Nada contra corriente y resiste asaltos tácticos prolongados.',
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
    baseHp: 34,
    baseAttack: 13,
    baseDefense: 12,
    baseSpeed: 12,
    baseLifespan: 14,
    isStarter: true,
    habitat: 'Pueblo Brisa (Inicial) · Semilla Brote',
    description: 'La hoja sobre su cabeza absorbe energía solar para cuidar al Ruler.',
    colorPrimary: '#16a34a',
    colorSecondary: '#bef264',
    moves: ['latigo_cepa', 'placaje', 'brote_vital', 'enraizar'],
  },
  {
    id: 'brizave',
    dexNumber: 4,
    name: 'Brizave',
    type: 'Volador',
    category: 'Ave Ruta',
    baseHp: 27,
    baseAttack: 12,
    baseDefense: 9,
    baseSpeed: 16,
    baseLifespan: 11,
    isStarter: false,
    habitat: 'Ruta 1 Norte (Hierba Alta) · Semilla Céfiro',
    description: 'Planea sobre las casillas y golpea a distancia con Tornado.',
    colorPrimary: '#6366f1',
    colorSecondary: '#e2e8f0',
    moves: ['rafaga', 'placaje', 'rafaga_fria', 'velo_niebla'],
  },
  {
    id: 'musgon',
    dexNumber: 5,
    name: 'Musgón',
    type: 'Planta',
    category: 'Erizo Musgo',
    baseHp: 32,
    baseAttack: 11,
    baseDefense: 14,
    baseSpeed: 9,
    baseLifespan: 15,
    isStarter: false,
    habitat: 'Ruta 1 Norte (Hierba Alta) · Semilla Brote',
    description: 'Guardián acorazado de matorrales; aguanta emboscadas con firmeza.',
    colorPrimary: '#15803d',
    colorSecondary: '#fbbf24',
    moves: ['latigo_cepa', 'placaje', 'enraizar'],
  },
  {
    id: 'chispiri',
    dexNumber: 6,
    name: 'Chispiri',
    type: 'Eléctrico',
    category: 'Liebre Chispa',
    baseHp: 26,
    baseAttack: 14,
    baseDefense: 9,
    baseSpeed: 17,
    baseLifespan: 11,
    isStarter: false,
    habitat: 'Ruta 1 Norte (Hierba Alta) · Semilla Voltio',
    description: 'Acumula estática en cada paso para flanquear al Ruler enemigo.',
    colorPrimary: '#eab308',
    colorSecondary: '#fef08a',
    moves: ['impactrueno', 'aranazo', 'impacto_voltio', 'sobrecarga'],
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

export function getUltimateMoveName(type: ElementType): string {
  switch (type) {
    case 'Fuego':
      return 'Supernova Carmesí';
    case 'Agua':
      return 'Maremoto Ancestral';
    case 'Planta':
      return 'Génesis Esmeralda';
    case 'Volador':
      return 'Tempestad Celeste';
    case 'Eléctrico':
      return 'Juicio Voltáico';
    default:
      return 'Pulso del Alma';
  }
}

let uidCounter = 1;

export function createCreatureInstance(
  speciesId: string,
  level: number,
  options?: {
    customHp?: number;
    uid?: string;
    temperament?: CreatureTemperament;
    generation?: number;
    bonusHp?: number;
    bonusAttack?: number;
    bonusDefense?: number;
    bonusSpeed?: number;
    bonusLifespan?: number;
  }
): CreatureInstance {
  const sp = SPECIES_BY_ID[speciesId];
  if (!sp) {
    throw new Error(`Especie desconocida: ${speciesId}`);
  }
  const lvScale = level - 5;
  const maxHp =
    options?.customHp ?? Math.max(18, Math.round(sp.baseHp + lvScale * 3.0)) + (options?.bonusHp ?? 0);
  const attack = Math.max(7, Math.round(sp.baseAttack + lvScale * 1.6)) + (options?.bonusAttack ?? 0);
  const defense = Math.max(6, Math.round(sp.baseDefense + lvScale * 1.4)) + (options?.bonusDefense ?? 0);
  const speed = Math.max(7, Math.round(sp.baseSpeed + lvScale * 1.5)) + (options?.bonusSpeed ?? 0);
  const maxLifespan = sp.baseLifespan + (options?.bonusLifespan ?? 0);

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
    lifespan: maxLifespan,
    maxLifespan,
    temperament: options?.temperament ?? 'Leal',
    generation: options?.generation ?? 1,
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
  attacker: { level: number; attack: number },
  defender: { speciesId: string | null; defense: number },
  move: MoveDef,
  rngRoll = 0.95,
  extraMultiplier = 1.0
): { damage: number; effectiveness: number } {
  const defenderSpecies = defender.speciesId ? SPECIES_BY_ID[defender.speciesId] : undefined;
  const effectiveness = defenderSpecies
    ? getTypeEffectiveness(move.type, defenderSpecies.type)
    : 1.0;

  const raw =
    ((2 * attacker.level) / 5 + 2) *
    (move.power / 18) *
    (attacker.attack / Math.max(1, defender.defense)) *
    effectiveness *
    extraMultiplier *
    rngRoll;

  const damage = Math.max(2, Math.round(raw));
  return { damage, effectiveness };
}
