/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CREATURE_SPECIES,
  SEEDS_DB,
  SOLUTIONS_DB,
  SPECIES_BY_ID,
  createCreatureInstance,
} from './pokedexData';
import {
  BattleLootDrop,
  CreatureInstance,
  CreatureTemperament,
  GameState,
  InheritedSeedItem,
  SeedItemId,
  SolutionItemId,
} from './types';

export interface IncubationRecipeParams {
  seedId?: SeedItemId | null;
  inheritedSeedId?: string | null;
  solutionId: SolutionItemId | null;
  temperature: number; // 1..9
}

export interface IncubationPreview {
  speciesId: string;
  speciesName: string;
  temperament: CreatureTemperament;
  resonant: boolean;
  resonanceLabel: string;
  generation: number;
  projectedHp: number;
  projectedAttack: number;
  projectedDefense: number;
  projectedSpeed: number;
  projectedLifespan: number;
}

function clampTemp(temp: number): number {
  return Math.max(1, Math.min(9, Math.round(temp)));
}

function resolveSpeciesAndResonance(
  seedId: SeedItemId | null,
  inheritedSeed: InheritedSeedItem | null,
  solutionId: SolutionItemId | null,
  temperature: number
): { speciesId: string; resonant: boolean; resonanceLabel: string; temperament: CreatureTemperament } {
  const temp = clampTemp(temperature);

  if (inheritedSeed) {
    // Inherited seed preserves bloodline, or mutates if extreme temp + matching solution
    let speciesId = inheritedSeed.sourceSpeciesId;
    let resonant = temp >= 4 && temp <= 6;
    let resonanceLabel = resonant
      ? 'Resonancia Ancestral (Herencia Óptima)'
      : 'Eclosión Heredada Estable';

    if (solutionId === 'sol_eterea' && temp >= 8) {
      speciesId = 'chispiri';
      resonant = true;
      resonanceLabel = 'Mutación Etérea de Alta Temperatura';
    } else if (solutionId === 'sol_furia' && temp >= 7) {
      if (speciesId === 'verdillo') speciesId = 'pyrokit';
      resonant = true;
      resonanceLabel = 'Despertar Ígneo de Linaje';
    }

    const temperament: CreatureTemperament =
      solutionId && SOLUTIONS_DB[solutionId].preferredTemperament
        ? SOLUTIONS_DB[solutionId].preferredTemperament!
        : temp >= 7
          ? 'Audaz'
          : temp <= 3
            ? 'Cauto'
            : 'Leal';

    return { speciesId, resonant, resonanceLabel, temperament };
  }

  const chosenSeed = seedId ?? 'semilla_brote';
  let speciesId = 'verdillo';
  let resonant = false;
  let resonanceLabel = 'Incubación Estándar';

  switch (chosenSeed) {
    case 'semilla_brasa':
      if (temp >= 7) {
        speciesId = 'pyrokit';
        resonant = true;
        resonanceLabel = 'Temperatura Ideal (7–9) · +15% Vitalidad Ígnea';
      } else if (temp >= 4) {
        speciesId = solutionId === 'sol_eterea' ? 'chispiri' : 'pyrokit';
        resonanceLabel = 'Calor Templado';
      } else {
        speciesId = 'brizave';
        resonanceLabel = 'Enfriamiento · Mutación Aérea';
      }
      break;

    case 'semilla_marea':
      if (temp <= 3) {
        speciesId = 'aquafin';
        resonant = true;
        resonanceLabel = 'Temperatura Ideal (1–3) · +Resistencia de Marea';
      } else if (temp <= 6) {
        speciesId = 'aquafin';
        resonanceLabel = 'Agua Templada';
      } else {
        speciesId = 'musgon';
        resonanceLabel = 'Vapor Tibio · Mutación Musgosa';
      }
      break;

    case 'semilla_brote':
      if (temp >= 4 && temp <= 6) {
        speciesId = 'verdillo';
        resonant = true;
        resonanceLabel = 'Temperatura Ideal (4–6) · Florecimiento Pleno';
      } else if (temp <= 3) {
        speciesId = 'musgon';
        resonant = solutionId === 'sol_coraza';
        resonanceLabel = resonant ? 'Resonancia Férrea de Musgo' : 'Brote de Sombra Fría';
      } else {
        speciesId = 'brizave';
        resonanceLabel = 'Corriente Cálida · Espora Alada';
      }
      break;

    case 'semilla_viento':
      if (temp >= 4 && temp <= 7) {
        speciesId = 'brizave';
        resonant = true;
        resonanceLabel = 'Temperatura Ideal (4–7) · Vuelo Veloz';
      } else if (temp >= 8) {
        speciesId = 'chispiri';
        resonanceLabel = 'Tormenta Seca · Chispa Eléctrica';
      } else {
        speciesId = 'aquafin';
        resonanceLabel = 'Brisa Fría · Corriente Marina';
      }
      break;

    case 'semilla_chispa':
      if (temp >= 6 && temp <= 8) {
        speciesId = 'chispiri';
        resonant = true;
        resonanceLabel = 'Temperatura Ideal (6–8) · Sobrecarga Voltáica';
      } else if (temp >= 9) {
        speciesId = 'pyrokit';
        resonanceLabel = 'Ignición Extrema';
      } else {
        speciesId = 'brizave';
        resonanceLabel = 'Carga Ligera';
      }
      break;

    case 'semilla_alma': {
      resonant = true;
      if (temp <= 3) speciesId = 'aquafin';
      else if (temp <= 6) speciesId = 'verdillo';
      else speciesId = 'pyrokit';
      resonanceLabel = 'Resonancia Ancestral · +Stats Base';
      break;
    }
  }

  const temperament: CreatureTemperament =
    solutionId && SOLUTIONS_DB[solutionId].preferredTemperament
      ? SOLUTIONS_DB[solutionId].preferredTemperament!
      : temp >= 7
        ? 'Audaz'
        : temp <= 3
          ? 'Cauto'
          : 'Leal';

  return { speciesId, resonant, resonanceLabel, temperament };
}

export function previewIncubation(
  state: GameState,
  params: IncubationRecipeParams
): IncubationPreview | null {
  const inheritedSeed = params.inheritedSeedId
    ? state.inventory.inheritedSeeds.find((s) => s.id === params.inheritedSeedId) ?? null
    : null;
  const seedId = params.seedId ?? null;

  if (!inheritedSeed && !seedId) return null;

  const { speciesId, resonant, resonanceLabel, temperament } = resolveSpeciesAndResonance(
    seedId,
    inheritedSeed,
    params.solutionId,
    params.temperature
  );
  const sp = SPECIES_BY_ID[speciesId] ?? CREATURE_SPECIES[0];
  const sol = params.solutionId ? SOLUTIONS_DB[params.solutionId] : null;
  const ancestralBonus = seedId === 'semilla_alma' ? 3 : 0;
  const resBonus = resonant ? 2 : 0;

  const bonusHp = (sol?.hpBonus ?? 0) + (inheritedSeed?.bonusHp ?? 0) + ancestralBonus + resBonus;
  const bonusAttack =
    (sol?.attackBonus ?? 0) + (inheritedSeed?.bonusAttack ?? 0) + ancestralBonus + (resonant ? 1 : 0);
  const bonusDefense =
    (sol?.defenseBonus ?? 0) + (inheritedSeed?.bonusDefense ?? 0) + ancestralBonus + (resonant ? 1 : 0);
  const bonusSpeed =
    (sol?.speedBonus ?? 0) + (inheritedSeed?.bonusSpeed ?? 0) + ancestralBonus;
  const bonusLifespan =
    (sol?.lifespanBonus ?? 0) + (inheritedSeed?.bonusLifespan ?? 0) + (resonant ? 2 : 0) + (seedId === 'semilla_alma' ? 3 : 0);

  return {
    speciesId: sp.id,
    speciesName: sp.name,
    temperament,
    resonant,
    resonanceLabel,
    generation: inheritedSeed ? inheritedSeed.generation + 1 : 1,
    projectedHp: sp.baseHp + bonusHp,
    projectedAttack: sp.baseAttack + bonusAttack,
    projectedDefense: sp.baseDefense + bonusDefense,
    projectedSpeed: sp.baseSpeed + bonusSpeed,
    projectedLifespan: sp.baseLifespan + bonusLifespan,
  };
}

export function incubateSeed(
  state: GameState,
  params: IncubationRecipeParams
): { nextState: GameState; hatched: CreatureInstance | null; error?: string } {
  if (state.party.length >= 6) {
    return {
      nextState: state,
      hatched: null,
      error: 'Tu equipo ya tiene 6 monstruos. Haz renacer en semilla a un veterano para liberar espacio.',
    };
  }

  const inheritedSeed = params.inheritedSeedId
    ? state.inventory.inheritedSeeds.find((s) => s.id === params.inheritedSeedId) ?? null
    : null;
  const seedId = params.seedId ?? null;

  if (!inheritedSeed && (!seedId || (state.inventory.seeds[seedId] ?? 0) <= 0)) {
    return {
      nextState: state,
      hatched: null,
      error: 'No tienes esa semilla disponible en tu Mochila.',
    };
  }

  if (params.solutionId && (state.inventory.solutions[params.solutionId] ?? 0) <= 0) {
    return {
      nextState: state,
      hatched: null,
      error: 'No tienes unidades suficientes de la solución elegida.',
    };
  }

  const preview = previewIncubation(state, params);
  if (!preview) {
    return { nextState: state, hatched: null, error: 'Selecciona una semilla para incubar.' };
  }

  const sp = SPECIES_BY_ID[preview.speciesId];
  const hatched = createCreatureInstance(preview.speciesId, inheritedSeed ? 5 : 4, {
    temperament: preview.temperament,
    generation: preview.generation,
    bonusHp: preview.projectedHp - sp.baseHp,
    bonusAttack: preview.projectedAttack - sp.baseAttack,
    bonusDefense: preview.projectedDefense - sp.baseDefense,
    bonusSpeed: preview.projectedSpeed - sp.baseSpeed,
    bonusLifespan: preview.projectedLifespan - sp.baseLifespan,
  });

  if (inheritedSeed) {
    hatched.nickname = `${sp.name} II`.replace(' II', ` G${preview.generation}`);
  }

  const nextSeeds = { ...state.inventory.seeds };
  if (!inheritedSeed && seedId) {
    nextSeeds[seedId] = Math.max(0, (nextSeeds[seedId] ?? 0) - 1);
  }

  const nextSolutions = { ...state.inventory.solutions };
  if (params.solutionId) {
    nextSolutions[params.solutionId] = Math.max(0, (nextSolutions[params.solutionId] ?? 0) - 1);
  }

  const nextInherited = inheritedSeed
    ? state.inventory.inheritedSeeds.filter((s) => s.id !== inheritedSeed.id)
    : state.inventory.inheritedSeeds;

  const nextState: GameState = {
    ...state,
    party: [...state.party, hatched],
    inventory: {
      ...state.inventory,
      seeds: nextSeeds,
      solutions: nextSolutions,
      inheritedSeeds: nextInherited,
    },
    pokedex: {
      ...state.pokedex,
      [hatched.speciesId]: { seen: true, caught: true },
    },
    toastMessage: `¡Eclosionó ${hatched.nickname} (Gen ${hatched.generation} · ${hatched.temperament})!`,
  };

  return { nextState, hatched };
}

let rebornSeq = 1;

export function createInheritedSeedFromCreature(
  creature: CreatureInstance,
  reason: 'lifespan' | 'defeated' | 'manual'
): InheritedSeedItem {
  const sp = SPECIES_BY_ID[creature.speciesId];
  const levelBonus = Math.max(1, Math.floor(creature.level / 2));
  const genBonus = Math.min(8, creature.generation);
  const longevityExtra = reason === 'manual' || reason === 'lifespan' ? 2 : 1;

  return {
    id: `reborn_${creature.speciesId}_${Date.now()}_${rebornSeq++}`,
    name: `Semilla Renacida · ${sp?.name ?? creature.nickname} (Gen ${creature.generation})`,
    sourceSpeciesId: creature.speciesId,
    generation: creature.generation,
    bonusHp: Math.min(18, levelBonus + genBonus + 1),
    bonusAttack: Math.min(12, Math.max(1, Math.floor(levelBonus * 0.8) + genBonus)),
    bonusDefense: Math.min(12, Math.max(1, Math.floor(levelBonus * 0.7) + genBonus)),
    bonusSpeed: Math.min(12, Math.max(1, Math.floor(levelBonus * 0.7) + genBonus)),
    bonusLifespan: longevityExtra,
    originNickname: creature.nickname,
  };
}

export function rebirthCreatureInParty(
  state: GameState,
  partyIndex: number
): { nextState: GameState; seed: InheritedSeedItem | null; error?: string } {
  const creature = state.party[partyIndex];
  if (!creature) {
    return { nextState: state, seed: null, error: 'Monstruo no encontrado.' };
  }

  // Keep at least 1 active creature unless the player already has another seed to hatch
  const totalSeedsAvailable =
    Object.values(state.inventory.seeds).reduce((acc, n) => acc + n, 0) +
    state.inventory.inheritedSeeds.length;
  if (state.party.length <= 1 && totalSeedsAvailable === 0) {
    return {
      nextState: state,
      seed: null,
      error: 'Necesitas otro monstruo o al menos 1 semilla en reserva antes de renacer a tu único compañero.',
    };
  }

  const rebornSeed = createInheritedSeedFromCreature(creature, 'manual');
  const nextParty = state.party.filter((_, idx) => idx !== partyIndex);

  return {
    nextState: {
      ...state,
      party: nextParty,
      inventory: {
        ...state.inventory,
        inheritedSeeds: [...state.inventory.inheritedSeeds, rebornSeed],
      },
      toastMessage: `${creature.nickname} renació en ${rebornSeed.name}. ¡Incúbala para subir a Gen ${creature.generation + 1}!`,
    },
    seed: rebornSeed,
  };
}

export function rollWildTallGrassLoot(
  defeatedSpeciesIds: string[],
  rngRoll = Math.random()
): BattleLootDrop {
  const seeds: Partial<Record<SeedItemId, number>> = {};
  const solutions: Partial<Record<SolutionItemId, number>> = {};

  const speciesToSeed: Record<string, SeedItemId> = {
    pyrokit: 'semilla_brasa',
    aquafin: 'semilla_marea',
    verdillo: 'semilla_brote',
    brizave: 'semilla_viento',
    musgon: 'semilla_brote',
    chispiri: 'semilla_chispa',
  };

  for (const spId of defeatedSpeciesIds) {
    const seedId = speciesToSeed[spId] ?? 'semilla_brote';
    seeds[seedId] = (seeds[seedId] ?? 0) + 1;
  }

  // Guarantee at least 1 seed + 1 solution per wild tall grass tactical battle
  if (Object.keys(seeds).length === 0) {
    seeds.semilla_viento = 1;
  }

  if (rngRoll < 0.25) {
    solutions.sol_vital = 1;
  } else if (rngRoll < 0.5) {
    solutions.sol_furia = 1;
  } else if (rngRoll < 0.75) {
    solutions.sol_coraza = 1;
  } else {
    solutions.sol_eterea = 1;
  }

  if (rngRoll > 0.8) {
    seeds.semilla_alma = (seeds.semilla_alma ?? 0) + 1;
  }

  return {
    gold: 45 + defeatedSpeciesIds.length * 25,
    xp: 22 + defeatedSpeciesIds.length * 10,
    seeds,
    solutions,
    rebornSeeds: [],
  };
}

export function formatLootSummary(drop: BattleLootDrop): string {
  const parts: string[] = [];
  if (drop.gold > 0) parts.push(`${drop.gold} Oro`);
  for (const [k, count] of Object.entries(drop.seeds)) {
    if (count && count > 0) {
      parts.push(`${count}× ${SEEDS_DB[k as SeedItemId]?.name ?? k}`);
    }
  }
  for (const [k, count] of Object.entries(drop.solutions)) {
    if (count && count > 0) {
      parts.push(`${count}× ${SOLUTIONS_DB[k as SolutionItemId]?.name ?? k}`);
    }
  }
  if (drop.rebornSeeds.length > 0) {
    parts.push(`${drop.rebornSeeds.length}× Semilla Renacida`);
  }
  return parts.join(' · ');
}
