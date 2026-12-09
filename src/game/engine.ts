/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { formatLootSummary } from './alchemy';
import {
  CREATURE_SPECIES,
  createCreatureInstance,
  createEmptySeedsRecord,
  createEmptySolutionsRecord,
} from './pokedexData';
import { WORLD_MAPS, isPointInTallGrass } from './maps';
import {
  createRivalTacticalBattle,
  createWildTacticalBattle,
} from './tacticalBattle';
import {
  GameState,
  InteractablePlacement,
  MapId,
  NpcPlacement,
  PokedexEntryStatus,
  QuestStage,
  SeedItemId,
  SolutionItemId,
} from './types';

export function createInitialPokedex(): Record<string, PokedexEntryStatus> {
  const dex: Record<string, PokedexEntryStatus> = {};
  for (const sp of CREATURE_SPECIES) {
    dex[sp.id] = { seen: false, caught: false };
  }
  return dex;
}

export function createInitialGameState(): GameState {
  const pueblo = WORLD_MAPS.pueblo_brisa;
  return {
    questStage: 'talk_guide',
    player: {
      mapId: 'pueblo_brisa',
      worldX: pueblo.spawnX,
      worldY: pueblo.spawnY,
      facingRad: pueblo.spawnFacingRad,
    },
    discoveredMaps: ['pueblo_brisa'],
    party: [],
    inventory: {
      pokeballs: 0,
      potions: 0,
      gold: 100,
      seeds: createEmptySeedsRecord(),
      solutions: createEmptySolutionsRecord(),
      inheritedSeeds: [],
    },
    pokedex: createInitialPokedex(),
    starterModalOpen: false,
    incubatorModalOpen: false,
    dialogue: null,
    battle: null,
    bannerMessage: null,
    toastMessage: null,
    defeatedRival: false,
    firstWildCaught: false,
    grassStepAccumulator: 0,
    totalSteps: 0,
  };
}

export function getQuestObjectiveText(stage: QuestStage): { title: string; hint: string } {
  switch (stage) {
    case 'talk_guide':
      return {
        title: 'Habla con el Prof. Roble',
        hint: 'Camina hacia el centro de Pueblo Brisa y pulsa Interactuar.',
      };
    case 'choose_starter':
      return {
        title: 'Elige tu compañero inicial',
        hint: 'Acércate a la Mesa de Iniciales (izquierda de la plaza) o habla con el Profesor.',
      };
    case 'acquire_items':
      return {
        title: 'Recoge Semillas y Soluciones',
        hint: 'Abre el Cofre de Suministros (derecha de la plaza) y prueba la Incubadora.',
      };
    case 'rival_battle':
      return {
        title: 'Duelo Táctico contra Rival Espejo',
        hint: 'Avanza al norte hacia el portón y vence al Ruler rival en el tablero.',
      };
    case 'discover_route_1':
      return {
        title: 'Descubre la Ruta 1 Norte',
        hint: 'Cruza el Portón Norte al final del camino de Pueblo Brisa.',
      };
    case 'wild_encounter':
      return {
        title: 'Combate en Hierba Alta por Semillas',
        hint: 'Camina por la Hierba Alta en Ruta 1 Norte, pelea y obtén Semillas y Soluciones.',
      };
    case 'completed':
      return {
        title: 'Maestro Ruler & Alquimista',
        hint: 'Incuba nuevas generaciones, haz renacer semillas o edita el terreno 3D.',
      };
  }
}

export interface NearbyInteractionTarget {
  type: 'npc' | 'interactable';
  id: string;
  label: string;
  actionLabel: string;
  distance: number;
  npc?: NpcPlacement;
  interactable?: InteractablePlacement;
}

export function getEffectiveNpcPosition(
  npc: NpcPlacement,
  state: GameState
): { worldX: number; worldY: number } {
  if (npc.id === 'npc_rival_espejo' && state.defeatedRival) {
    return { worldX: 195, worldY: npc.worldY };
  }
  return { worldX: npc.worldX, worldY: npc.worldY };
}

export function findNearestInteractable(state: GameState): NearbyInteractionTarget | null {
  const def = WORLD_MAPS[state.player.mapId];
  let best: NearbyInteractionTarget | null = null;

  for (const npc of def.npcs) {
    const pos = getEffectiveNpcPosition(npc, state);
    const dist = Math.hypot(state.player.worldX - pos.worldX, state.player.worldY - pos.worldY);
    if (dist <= npc.interactRadius && (!best || dist < best.distance)) {
      best = {
        type: 'npc',
        id: npc.id,
        label: npc.name,
        actionLabel: npc.id === 'npc_rival_espejo' && !state.defeatedRival ? 'Desafiar' : 'Hablar',
        distance: dist,
        npc,
      };
    }
  }

  for (const item of def.interactables) {
    const dist = Math.hypot(state.player.worldX - item.worldX, state.player.worldY - item.worldY);
    if (dist <= item.interactRadius && (!best || dist < best.distance)) {
      let actionLabel = 'Examinar';
      if (item.kind === 'starter_table') {
        actionLabel = state.party.length > 0 ? 'Examinar' : 'Elegir Inicial';
      } else if (item.kind === 'supply_chest') {
        const chestOpened =
          state.questStage !== 'talk_guide' &&
          state.questStage !== 'choose_starter' &&
          state.questStage !== 'acquire_items';
        actionLabel = chestOpened ? 'Examinar' : 'Abrir Cofre';
      } else if (item.kind === 'incubator') actionLabel = 'Incubar / Renacer';
      else if (item.kind === 'portal_north') actionLabel = 'Ir a Ruta 1';
      else if (item.kind === 'portal_south') actionLabel = 'Ir a Pueblo';
      else if (item.kind === 'heal_fountain') actionLabel = 'Curar Equipo';

      best = {
        type: 'interactable',
        id: item.id,
        label: item.label,
        actionLabel,
        distance: dist,
        interactable: item,
      };
    }
  }

  return best;
}

export function interactWithTarget(state: GameState, target: NearbyInteractionTarget): GameState {
  if (state.dialogue || state.battle || state.starterModalOpen || state.incubatorModalOpen) {
    return state;
  }

  if (target.type === 'npc' && target.npc) {
    return buildNpcDialogue(state, target.npc.id);
  }

  if (target.type === 'interactable' && target.interactable) {
    switch (target.interactable.kind) {
      case 'starter_table': {
        if (state.party.length > 0) {
          return {
            ...state,
            dialogue: {
              lines: [
                {
                  speaker: 'Mesa de Iniciales',
                  role: 'Laboratorio Brisa',
                  text: `Ya elegiste a ${state.party[0].nickname}. Puedes incubar más compañeros en la Incubadora Alquímica junto a la tienda.`,
                },
              ],
              currentIndex: 0,
              onFinishAction: 'none',
            },
          };
        }
        if (state.questStage === 'talk_guide') {
          return {
            ...state,
            questStage: 'choose_starter',
            starterModalOpen: true,
          };
        }
        return {
          ...state,
          starterModalOpen: true,
        };
      }

      case 'supply_chest': {
        if (
          state.questStage === 'rival_battle' ||
          state.questStage === 'discover_route_1' ||
          state.questStage === 'wild_encounter' ||
          state.questStage === 'completed'
        ) {
          return {
            ...state,
            dialogue: {
              lines: [
                {
                  speaker: 'Cofre de Suministros',
                  role: 'Objeto de Pueblo Brisa',
                  text: 'Ya recogiste las Semillas, Soluciones y Pociones iniciales.',
                },
              ],
              currentIndex: 0,
              onFinishAction: 'none',
            },
          };
        }
        return collectStarterSupplies(state);
      }

      case 'incubator': {
        return {
          ...state,
          incubatorModalOpen: true,
        };
      }

      case 'heal_fountain': {
        if (state.party.length === 0) {
          return {
            ...state,
            dialogue: {
              lines: [
                {
                  speaker: 'Fuente Curativa',
                  role: 'Plaza Central',
                  text: 'El agua cristalina restaura PS y PP de tu escuadrón antes de cada batalla táctica.',
                },
              ],
              currentIndex: 0,
              onFinishAction: 'none',
            },
          };
        }
        return {
          ...healParty(state),
          toastMessage: '¡Tu escuadrón recuperó todos sus PS en la Fuente Curativa!',
        };
      }

      case 'portal_north': {
        if (!state.defeatedRival) {
          return {
            ...state,
            dialogue: {
              lines: [
                {
                  speaker: 'Rival Espejo',
                  role: 'Ruler del Portón Norte',
                  text: '¡Alto ahí! Antes de cruzar hacia Ruta 1 Norte debes vencerme en un combate táctico por casillas.',
                },
              ],
              currentIndex: 0,
              onFinishAction:
                state.party.length > 0 && state.questStage !== 'acquire_items'
                  ? 'start_rival_battle'
                  : 'none',
            },
          };
        }
        return transitionToMap(state, 'ruta_1_norte');
      }

      case 'portal_south': {
        return transitionToMap(state, 'pueblo_brisa');
      }
    }
  }

  return state;
}

function buildNpcDialogue(state: GameState, npcId: string): GameState {
  if (npcId === 'npc_profesor') {
    if (state.questStage === 'talk_guide') {
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Prof. Roble',
              role: 'Maestro Ruler de Pueblo Brisa',
              text: '¡Bienvenido, joven Ruler! En este mundo combates junto a tus monstruos sobre tableros tácticos usando AP, orbes y flanqueos.',
            },
            {
              speaker: 'Prof. Roble',
              role: 'Maestro Ruler de Pueblo Brisa',
              text: 'Elige tu primer compañero en la Mesa de Iniciales (oeste de la plaza). Cuando su ciclo vital acabe, ¡podrá renacer en una Semilla más fuerte!',
            },
          ],
          currentIndex: 0,
          onFinishAction: 'advance_to_starter',
        },
      };
    }

    if (state.questStage === 'choose_starter') {
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Prof. Roble',
              role: 'Maestro Ruler de Pueblo Brisa',
              text: '¿Listo para elegir entre Pyrokit, Aquafin o Verdillo? Te abro la Mesa de Iniciales.',
            },
          ],
          currentIndex: 0,
          onFinishAction: 'open_starter_modal',
        },
      };
    }

    if (state.questStage === 'acquire_items') {
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Prof. Roble',
              role: 'Maestro Ruler de Pueblo Brisa',
              text: `¡Buena elección con ${state.party[0]?.nickname ?? 'tu compañero'}! Recoge tus Semillas, Soluciones y Pociones en el Cofre de Suministros (este de la plaza).`,
            },
          ],
          currentIndex: 0,
          onFinishAction: 'none',
        },
      };
    }

    if (state.questStage === 'rival_battle') {
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Prof. Roble',
              role: 'Maestro Ruler de Pueblo Brisa',
              text: 'Consejo: puedes incubar otra semilla en la Incubadora Alquímica (junto a la tienda) antes de retar a Rival Espejo en el portón norte.',
            },
          ],
          currentIndex: 0,
          onFinishAction: 'none',
        },
      };
    }

    return {
      ...healParty(state),
      dialogue: {
        lines: [
          {
            speaker: 'Prof. Roble',
            role: 'Maestro Ruler de Pueblo Brisa',
            text: 'He curado a tu escuadrón. Recuerda recolectar Semillas y Soluciones en la hierba alta de Ruta 1 Norte y experimentar con la Temperatura en la Incubadora.',
          },
        ],
        currentIndex: 0,
        onFinishAction: 'none',
      },
    };
  }

  if (npcId === 'npc_rival_espejo') {
    if (state.party.length === 0) {
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Rival Espejo',
              role: 'Ruler Desafiante',
              text: 'Un Ruler sin monstruos no puede invocar en el tablero. Elige tu inicial primero.',
            },
          ],
          currentIndex: 0,
          onFinishAction: 'none',
        },
      };
    }

    if (state.questStage === 'acquire_items') {
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Rival Espejo',
              role: 'Ruler Desafiante',
              text: 'Recoge primero tus Semillas, Soluciones y Pociones del Cofre de Suministros para un combate táctico justo.',
            },
          ],
          currentIndex: 0,
          onFinishAction: 'none',
        },
      };
    }

    if (!state.defeatedRival) {
      const starterName = state.party[0]?.nickname ?? 'tu monstruo';
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Rival Espejo',
              role: 'Ruler Desafiante',
              text: `¡Así que comandas a ${starterName}! Veamos quién posiciona mejor sus flancos y protege a su Ruler en el tablero 7×7.`,
            },
          ],
          currentIndex: 0,
          onFinishAction: 'start_rival_battle',
        },
      };
    }

    return {
      ...state,
      dialogue: {
        lines: [
          {
            speaker: 'Rival Espejo',
            role: 'Ruler Desafiante',
            text: 'Gran táctica. El portón hacia Ruta 1 Norte está libre: entra en la hierba alta para combatir por Semillas y Soluciones.',
          },
        ],
        currentIndex: 0,
        onFinishAction: 'none',
      },
    };
  }

  if (npcId === 'npc_exploradora') {
    return {
      ...state,
      dialogue: {
        lines: [
          {
            speaker: 'Guía Maya',
            role: 'Exploradora de Ruta 1',
            text: '¡Bienvenido a Ruta 1 Norte! La hierba alta está llena de manadas salvajes.',
          },
          {
            speaker: 'Guía Maya',
            role: 'Exploradora de Ruta 1',
            text: 'Al vencerlas en combate táctico soltarán Semillas y Soluciones para tu Incubadora. ¡Vigila el Ciclo de Vida de tus monstruos!',
          },
        ],
        currentIndex: 0,
        onFinishAction: 'none',
      },
    };
  }

  return state;
}

export function advanceDialogue(state: GameState): GameState {
  if (!state.dialogue) return state;
  const nextIndex = state.dialogue.currentIndex + 1;
  if (nextIndex < state.dialogue.lines.length) {
    return {
      ...state,
      dialogue: {
        ...state.dialogue,
        currentIndex: nextIndex,
      },
    };
  }

  const action = state.dialogue.onFinishAction;
  const cleared: GameState = { ...state, dialogue: null };

  switch (action) {
    case 'advance_to_starter':
      return {
        ...cleared,
        questStage: 'choose_starter',
      };
    case 'open_starter_modal':
      return {
        ...cleared,
        starterModalOpen: true,
      };
    case 'open_incubator':
      return {
        ...cleared,
        incubatorModalOpen: true,
      };
    case 'grant_supply_items':
      return collectStarterSupplies(cleared);
    case 'start_rival_battle':
      return startRivalBattle(cleared);
    case 'heal_party':
      return healParty(cleared);
    case 'enter_route_1':
      return transitionToMap(cleared, 'ruta_1_norte');
    case 'return_pueblo':
      return transitionToMap(cleared, 'pueblo_brisa');
    default:
      return cleared;
  }
}

export function chooseStarter(state: GameState, speciesId: string): GameState {
  if (state.party.length > 0) return state;
  const starter = createCreatureInstance(speciesId, 5, { temperament: 'Leal', generation: 1 });
  return {
    ...state,
    party: [starter],
    pokedex: {
      ...state.pokedex,
      [speciesId]: { seen: true, caught: true },
    },
    starterModalOpen: false,
    questStage: 'acquire_items',
    toastMessage: `¡${starter.nickname} se unió a tu equipo! Abre el Cofre de Suministros.`,
  };
}

export function collectStarterSupplies(state: GameState): GameState {
  const nextStage: QuestStage =
    state.party.length > 0 && !state.defeatedRival ? 'rival_battle' : state.questStage;

  return {
    ...state,
    inventory: {
      ...state.inventory,
      pokeballs: state.inventory.pokeballs + 3,
      potions: state.inventory.potions + 3,
      gold: state.inventory.gold + 120,
      seeds: {
        ...state.inventory.seeds,
        semilla_brasa: (state.inventory.seeds.semilla_brasa ?? 0) + 1,
        semilla_marea: (state.inventory.seeds.semilla_marea ?? 0) + 1,
        semilla_brote: (state.inventory.seeds.semilla_brote ?? 0) + 1,
      },
      solutions: {
        ...state.inventory.solutions,
        sol_vital: (state.inventory.solutions.sol_vital ?? 0) + 1,
        sol_furia: (state.inventory.solutions.sol_furia ?? 0) + 1,
      },
    },
    questStage: nextStage,
    toastMessage: '¡Obtuviste 3 Semillas, 2 Soluciones, 3× Poción y 120 Oro!',
  };
}

export function healParty(state: GameState): GameState {
  return {
    ...state,
    party: state.party.map((c) => ({
      ...c,
      currentHp: c.maxHp,
      moves: c.moves.map((m) => ({ ...m, currentPp: m.maxPp })),
    })),
  };
}

export function usePotionOutOfBattle(state: GameState, partyIndex: number): GameState {
  if (state.inventory.potions <= 0) return state;
  const target = state.party[partyIndex];
  if (!target || target.currentHp >= target.maxHp) return state;

  const healedHp = Math.min(target.maxHp, target.currentHp + 18);
  const nextParty = state.party.map((c, idx) =>
    idx === partyIndex ? { ...c, currentHp: healedHp } : c
  );

  return {
    ...state,
    party: nextParty,
    inventory: {
      ...state.inventory,
      potions: state.inventory.potions - 1,
    },
    toastMessage: `${target.nickname} recuperó PS (${healedHp}/${target.maxHp}).`,
  };
}

export function startRivalBattle(state: GameState): GameState {
  if (state.party.length === 0) return state;
  const battle = createRivalTacticalBattle(state);
  return {
    ...state,
    dialogue: null,
    battle,
  };
}

export function startWildEncounter(
  state: GameState,
  forcedSpeciesId?: string
): GameState {
  if (!state.party.some((p) => p.currentHp > 0) || state.battle) return state;
  const battle = createWildTacticalBattle(state, forcedSpeciesId);

  const nextDex = { ...state.pokedex };
  for (const u of battle.units) {
    if (u.team === 'enemy' && u.speciesId && nextDex[u.speciesId]) {
      nextDex[u.speciesId] = { ...nextDex[u.speciesId], seen: true };
    }
  }

  return {
    ...state,
    pokedex: nextDex,
    battle,
  };
}

export function fleeWildBattle(state: GameState): GameState {
  const battle = state.battle;
  if (!battle) return state;
  if (battle.kind === 'rival_mirror') {
    return {
      ...state,
      battle: {
        ...battle,
        logs: [
          ...battle.logs,
          { id: Date.now(), text: '¡No puedes huir de un duelo contra otro Ruler!', tone: 'system' as const },
        ].slice(-6),
      },
    };
  }
  return {
    ...state,
    battle: null,
    toastMessage: 'Te retiraste del combate táctico.',
  };
}

export function finishBattle(state: GameState): GameState {
  const battle = state.battle;
  if (!battle) return state;

  // Apply any reborn seeds earned during battle & remove reborn creatures from party
  const rebornNames = new Set(battle.rebornDuringBattle.map((s) => s.originNickname));
  const rebornByUid = new Set<string>();
  for (const c of state.party) {
    if (rebornNames.has(c.nickname) && !battle.units.some((u) => u.partyUid === c.uid && u.hp > 0)) {
      rebornByUid.add(c.uid);
    }
  }

  const syncedParty = state.party
    .filter((c) => !rebornByUid.has(c.uid))
    .map((c) => {
      const unit = battle.units.find((u) => u.partyUid === c.uid);
      if (!unit) return c;
      let next = {
        ...c,
        currentHp: Math.max(1, Math.min(c.maxHp, unit.hp)),
        lifespan: Math.max(1, unit.lifespan),
        moves: unit.moves.map((m) => ({ ...m })),
      };
      if (battle.phase === 'victory' && battle.pendingDrops.xp > 0) {
        const totalXp = next.xp + battle.pendingDrops.xp;
        if (totalXp >= next.nextLevelXp) {
          next = {
            ...next,
            level: next.level + 1,
            xp: totalXp - next.nextLevelXp,
            nextLevelXp: (next.level + 1) * 20,
            maxHp: next.maxHp + 3,
            currentHp: Math.min(next.maxHp + 3, next.currentHp + 3),
            attack: next.attack + 2,
            defense: next.defense + 1,
            speed: next.speed + 2,
          };
        } else {
          next = { ...next, xp: totalXp };
        }
      }
      return next;
    });

  const nextInheritedSeeds = [
    ...state.inventory.inheritedSeeds,
    ...battle.rebornDuringBattle,
  ];

  if (battle.phase === 'defeat') {
    const pueblo = WORLD_MAPS.pueblo_brisa;
    const healed = healParty({
      ...state,
      party: syncedParty,
      inventory: {
        ...state.inventory,
        inheritedSeeds: nextInheritedSeeds,
      },
    });
    return {
      ...healed,
      battle: null,
      player: {
        mapId: 'pueblo_brisa',
        worldX: pueblo.spawnX,
        worldY: pueblo.spawnY,
        facingRad: pueblo.spawnFacingRad,
      },
      toastMessage:
        nextInheritedSeeds.length > state.inventory.inheritedSeeds.length
          ? 'Tu Ruler volvió a Pueblo Brisa con Semillas Renacidas conservadas.'
          : 'Tu Ruler fue restaurado en Pueblo Brisa. ¡Inténtalo de nuevo!',
    };
  }

  // Merge Victory Drops (Seeds, Solutions, Gold)
  const nextSeeds = { ...state.inventory.seeds };
  for (const [k, count] of Object.entries(battle.pendingDrops.seeds)) {
    const sid = k as SeedItemId;
    nextSeeds[sid] = (nextSeeds[sid] ?? 0) + (count ?? 0);
  }
  const nextSolutions = { ...state.inventory.solutions };
  for (const [k, count] of Object.entries(battle.pendingDrops.solutions)) {
    const solid = k as SolutionItemId;
    nextSolutions[solid] = (nextSolutions[solid] ?? 0) + (count ?? 0);
  }

  const nextDex = { ...state.pokedex };
  for (const u of battle.units) {
    if (u.team === 'enemy' && u.speciesId && nextDex[u.speciesId]) {
      nextDex[u.speciesId] = { seen: true, caught: true };
    }
  }

  const baseUpdated: GameState = {
    ...state,
    party: syncedParty,
    pokedex: nextDex,
    inventory: {
      ...state.inventory,
      gold: state.inventory.gold + battle.pendingDrops.gold,
      seeds: nextSeeds,
      solutions: nextSolutions,
      inheritedSeeds: nextInheritedSeeds,
    },
    battle: null,
  };

  if (battle.kind === 'rival_mirror' && battle.phase === 'victory') {
    return {
      ...baseUpdated,
      defeatedRival: true,
      questStage: state.questStage === 'rival_battle' ? 'discover_route_1' : state.questStage,
      dialogue: {
        lines: [
          {
            speaker: 'Rival Espejo',
            role: 'Ruler Desafiante',
            text: '¡Impresionante dominio táctico! Has protegido a tu Ruler y superado mis líneas. Ya puedes cruzar hacia Ruta 1 Norte.',
          },
        ],
        currentIndex: 0,
        onFinishAction: 'none',
      },
      toastMessage: `Botín obtenido: ${formatLootSummary(battle.pendingDrops)}`,
    };
  }

  if (battle.kind === 'wild' && battle.phase === 'victory') {
    const lootText = formatLootSummary(battle.pendingDrops);
    const completedNow = state.questStage === 'wild_encounter';
    return {
      ...baseUpdated,
      firstWildCaught: true,
      questStage: completedNow ? 'completed' : state.questStage,
      bannerMessage: completedNow
        ? {
            title: '¡Botín de Hierba Alta Conseguido!',
            subtitle: `${lootText} · Vuelve a Pueblo Brisa para incubar en la Tienda`,
          }
        : null,
      toastMessage: `Botín obtenido: ${lootText}`,
    };
  }

  return baseUpdated;
}

export function transitionToMap(state: GameState, targetMapId: MapId): GameState {
  const targetDef = WORLD_MAPS[targetMapId];
  const isNewDiscovery = !state.discoveredMaps.includes(targetMapId);

  let spawnX = targetDef.spawnX;
  let spawnY = targetDef.spawnY;
  let facingRad = targetDef.spawnFacingRad;

  if (targetMapId === 'pueblo_brisa' && state.player.mapId === 'ruta_1_norte') {
    spawnX = 0;
    spawnY = 920;
    facingRad = -Math.PI / 2;
  }

  const nextStage: QuestStage =
    targetMapId === 'ruta_1_norte' && state.questStage === 'discover_route_1'
      ? 'wild_encounter'
      : state.questStage;

  return {
    ...state,
    player: {
      mapId: targetMapId,
      worldX: spawnX,
      worldY: spawnY,
      facingRad,
    },
    discoveredMaps: isNewDiscovery
      ? [...state.discoveredMaps, targetMapId]
      : state.discoveredMaps,
    questStage: nextStage,
    grassStepAccumulator: 0,
    bannerMessage:
      targetMapId === 'ruta_1_norte'
        ? {
            title: isNewDiscovery ? 'Nuevo Mapa Descubierto: Ruta 1 Norte' : 'Ruta 1 Norte',
            subtitle: 'Hierba alta activa · Pelea para obtener Semillas y Soluciones',
          }
        : {
            title: 'Pueblo Brisa',
            subtitle: 'Aldea inicial, Incubadora Alquímica y Fuente Curativa',
          },
  };
}

export function stepPlayerMovement(
  state: GameState,
  nextX: number,
  nextY: number,
  facingRad: number,
  distanceMoved: number
): GameState {
  if (state.dialogue || state.battle || state.starterModalOpen || state.incubatorModalOpen) {
    return state;
  }

  const def = WORLD_MAPS[state.player.mapId];
  let nextState: GameState = {
    ...state,
    player: {
      ...state.player,
      worldX: nextX,
      worldY: nextY,
      facingRad,
    },
    totalSteps: state.totalSteps + distanceMoved,
  };

  for (const item of def.interactables) {
    if (item.kind === 'portal_north' && state.defeatedRival) {
      const dist = Math.hypot(nextX - item.worldX, nextY - item.worldY);
      if (dist < 105) {
        return transitionToMap(nextState, 'ruta_1_norte');
      }
    }
    if (item.kind === 'portal_south') {
      const dist = Math.hypot(nextX - item.worldX, nextY - item.worldY);
      if (dist < 105) {
        return transitionToMap(nextState, 'pueblo_brisa');
      }
    }
  }

  // Tall grass tactical wild encounter in Ruta 1 Norte requires at least one alive monster
  if (state.player.mapId === 'ruta_1_norte' && state.party.some((p) => p.currentHp > 0)) {
    const inGrass = isPointInTallGrass(def, nextX, nextY);
    if (inGrass) {
      const acc = nextState.grassStepAccumulator + distanceMoved;
      const threshold = state.firstWildCaught ? 420 : 190;
      if (acc >= threshold) {
        return startWildEncounter({ ...nextState, grassStepAccumulator: 0 });
      }
      nextState = { ...nextState, grassStepAccumulator: acc };
    } else if (nextState.grassStepAccumulator > 0) {
      nextState = { ...nextState, grassStepAccumulator: 0 };
    }
  }

  return nextState;
}
