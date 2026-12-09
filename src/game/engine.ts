/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CREATURE_SPECIES,
  MOVES_DB,
  SPECIES_BY_ID,
  WILD_ROUTE_1_SPECIES,
  calculateMoveDamage,
  createCreatureInstance,
} from './pokedexData';
import { WORLD_MAPS, isPointInTallGrass } from './maps';
import {
  BattleLogEntry,
  BattleState,
  CreatureInstance,
  GameState,
  InteractablePlacement,
  MapId,
  NpcPlacement,
  PokedexEntryStatus,
  QuestStage,
} from './types';

let logSeq = 1;
function makeLog(text: string, tone: BattleLogEntry['tone'] = 'neutral'): BattleLogEntry {
  return { id: logSeq++, text, tone };
}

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
    },
    pokedex: createInitialPokedex(),
    starterModalOpen: false,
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
        title: 'Recoge Pokébolas y Pociones',
        hint: 'Abre el Cofre de Suministros (derecha de la plaza).',
      };
    case 'rival_battle':
      return {
        title: 'Duelo 1 vs 1 contra Rival Espejo',
        hint: 'Avanza al norte hacia el portón y enfrenta al Rival Espejo.',
      };
    case 'discover_route_1':
      return {
        title: 'Descubre la Ruta 1 Norte',
        hint: 'Cruza el Portón Norte al final del camino de Pueblo Brisa.',
      };
    case 'wild_encounter':
      return {
        title: 'Captura un Pokémon salvaje',
        hint: 'Camina por la Hierba Alta en Ruta 1 Norte y usa una Pokébola.',
      };
    case 'completed':
      return {
        title: 'Vertical Slice completado',
        hint: 'Explora Ruta 1 Norte, completa tu Pokédex o abre el Editor de Mapas.',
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
      } else if (item.kind === 'portal_north') actionLabel = 'Ir a Ruta 1';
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
  if (state.dialogue || state.battle || state.starterModalOpen) {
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
                  text: `Ya elegiste a ${state.party[0].nickname}. ¡Cuida bien de tu compañero!`,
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
        if (state.inventory.pokeballs > 0 || state.questStage === 'rival_battle' || state.questStage === 'discover_route_1' || state.questStage === 'wild_encounter' || state.questStage === 'completed') {
          return {
            ...state,
            dialogue: {
              lines: [
                {
                  speaker: 'Cofre de Suministros',
                  role: 'Objeto de Pueblo Brisa',
                  text: 'El cofre ya fue recogido. Llevas tus Pokébolas y Pociones en la Mochila.',
                },
              ],
              currentIndex: 0,
              onFinishAction: 'none',
            },
          };
        }
        return collectStarterSupplies(state);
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
                  text: 'El agua cristalina de Pueblo Brisa restaura por completo a cualquier equipo Pokémon.',
                },
              ],
              currentIndex: 0,
              onFinishAction: 'none',
            },
          };
        }
        return {
          ...healParty(state),
          toastMessage: '¡Tu equipo recuperó todos sus PS en la Fuente Curativa!',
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
                  role: 'Guardia del Portón Norte',
                  text: '¡Alto ahí! Antes de cruzar hacia Ruta 1 Norte debes demostrar tu nivel en un duelo 1 vs 1 conmigo.',
                },
              ],
              currentIndex: 0,
              onFinishAction: state.party.length > 0 && state.inventory.pokeballs > 0 ? 'start_rival_battle' : 'none',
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
              role: 'Guía de Pueblo Brisa',
              text: '¡Bienvenido a Pueblo Brisa! Usa el joystick o WASD para moverte por la aldea.',
            },
            {
              speaker: 'Prof. Roble',
              role: 'Guía de Pueblo Brisa',
              text: 'Tu aventura empieza eligiendo uno de los 3 compañeros iniciales en la Mesa de Iniciales (oeste de la plaza).',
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
              role: 'Guía de Pueblo Brisa',
              text: '¿Listo para conocer a Pyrokit, Aquafin y Verdillo? Te abro la Mesa de Iniciales ahora mismo.',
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
              role: 'Guía de Pueblo Brisa',
              text: `¡Excelente elección con ${state.party[0]?.nickname ?? 'tu compañero'}! Ahora recoge 5 Pokébolas y 3 Pociones en el Cofre de Suministros (este de la plaza).`,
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
              role: 'Guía de Pueblo Brisa',
              text: 'Ya tienes tu equipo y suministros. Habla con Rival Espejo junto al portón norte para tu primera batalla 1 vs 1.',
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
            role: 'Guía de Pueblo Brisa',
            text: 'He restaurado la energía de tu equipo. ¡Sigue explorando la Ruta 1 Norte y completa tu Pokédex!',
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
              role: 'Entrenador Desafiante',
              text: 'Aún no tienes ningún Pokémon. Elige tu inicial en la plaza antes de desafiarme.',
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
              role: 'Entrenador Desafiante',
              text: '¡No tan rápido! Recoge primero tus Pokébolas y Pociones del Cofre de Suministros para un duelo justo.',
            },
          ],
          currentIndex: 0,
          onFinishAction: 'none',
        },
      };
    }

    if (!state.defeatedRival) {
      const starterName = state.party[0]?.nickname ?? 'tu inicial';
      return {
        ...state,
        dialogue: {
          lines: [
            {
              speaker: 'Rival Espejo',
              role: 'Entrenador Desafiante',
              text: `¡Así que elegiste a ${starterName}! Yo entreno a su reflejo exacto. ¡Veamos quién domina mejor el combate 1 vs 1!`,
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
            role: 'Entrenador Desafiante',
            text: 'Buen combate. El portón hacia la Ruta 1 Norte está abierto. ¡Prueba capturar un Pokémon salvaje en la hierba alta!',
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
            text: '¡Bienvenido a Ruta 1 Norte! Camina entre la hierba alta brillante para encontrar Pokémon salvajes.',
          },
          {
            speaker: 'Guía Maya',
            role: 'Exploradora de Ruta 1',
            text: 'En tu primer encuentro, abre Mochila y lanza una Pokébola: ¡la captura está asegurada!',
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
  const starter = createCreatureInstance(speciesId, 5);
  return {
    ...state,
    party: [starter],
    pokedex: {
      ...state.pokedex,
      [speciesId]: { seen: true, caught: true },
    },
    starterModalOpen: false,
    questStage: 'acquire_items',
    toastMessage: `¡${starter.nickname} se unió a tu equipo! Ahora abre el Cofre de Suministros.`,
  };
}

export function collectStarterSupplies(state: GameState): GameState {
  const nextStage: QuestStage =
    state.party.length > 0 && !state.defeatedRival ? 'rival_battle' : state.questStage;

  return {
    ...state,
    inventory: {
      pokeballs: state.inventory.pokeballs + 5,
      potions: state.inventory.potions + 3,
    },
    questStage: nextStage,
    toastMessage: '¡Obtuviste 5× Pokébola y 3× Poción! Habla con Rival Espejo al norte.',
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

  const healedHp = Math.min(target.maxHp, target.currentHp + 15);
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
  const playerLead = state.party[0];
  if (!playerLead) return state;

  // Mirror NPC fields the exact mirror species at Lv. 4 (balanced 1v1 duel)
  const mirrorEnemy = createCreatureInstance(playerLead.speciesId, 4, {
    customHp: Math.max(16, playerLead.maxHp - 4),
    uid: `rival_mirror_${Date.now()}`,
  });
  mirrorEnemy.nickname = `${SPECIES_BY_ID[playerLead.speciesId].name} Espejo`;

  const battle: BattleState = {
    kind: 'rival_mirror',
    trainerName: 'Rival Espejo',
    guaranteedCapture: false,
    enemy: mirrorEnemy,
    activePartyIndex: 0,
    phase: 'command',
    captureStage: 'idle',
    turnCount: 1,
    logs: [
      makeLog(`¡Rival Espejo envió a ${mirrorEnemy.nickname} (Nv.${mirrorEnemy.level})!`, 'system'),
      makeLog(`¡Adelante, ${playerLead.nickname}! Elige tu movimiento o usa una Poción.`, 'player'),
    ],
  };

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
  if (state.party.length === 0 || state.battle) return state;
  const isFirstWild = !state.firstWildCaught;
  const speciesPool = WILD_ROUTE_1_SPECIES;
  const chosenSpecies =
    forcedSpeciesId && SPECIES_BY_ID[forcedSpeciesId]
      ? SPECIES_BY_ID[forcedSpeciesId]
      : isFirstWild
        ? speciesPool[0] // Brizave on first encounter
        : speciesPool[Math.floor(Math.random() * speciesPool.length)];

  const wildCreature = createCreatureInstance(chosenSpecies.id, 3, {
    uid: `wild_${chosenSpecies.id}_${Date.now()}`,
  });

  const battle: BattleState = {
    kind: 'wild',
    trainerName: null,
    guaranteedCapture: isFirstWild,
    enemy: wildCreature,
    activePartyIndex: 0,
    phase: 'command',
    captureStage: 'idle',
    turnCount: 1,
    logs: [
      makeLog(`¡Un ${wildCreature.nickname} salvaje (Nv.${wildCreature.level}) apareció entre la hierba!`, 'system'),
      makeLog(
        isFirstWild
          ? 'Consejo: Abre Mochila y lanza una Pokébola (captura asegurada en este primer encuentro).'
          : 'Puedes debilitarlo o lanzar una Pokébola desde Mochila.',
        'capture'
      ),
    ],
  };

  return {
    ...state,
    pokedex: {
      ...state.pokedex,
      [chosenSpecies.id]: {
        seen: true,
        caught: state.pokedex[chosenSpecies.id]?.caught ?? false,
      },
    },
    battle,
  };
}

function applyEnemyCounterAttack(
  playerCreature: CreatureInstance,
  enemy: CreatureInstance,
  logs: BattleLogEntry[],
  rngRoll = 0.95
): { nextPlayer: CreatureInstance; nextEnemy: CreatureInstance; defeated: boolean } {
  const enemyMoveSlot = enemy.moves[0];
  const enemyMove = MOVES_DB[enemyMoveSlot.moveId];
  const { damage, effectiveness } = calculateMoveDamage(enemy, playerCreature, enemyMove, rngRoll);
  const nextHp = Math.max(0, playerCreature.currentHp - damage);

  logs.push(
    makeLog(
      `${enemy.nickname} usó ${enemyMove.name} (-${damage} PS${effectiveness > 1 ? ', ¡muy eficaz!' : ''}).`,
      'enemy'
    )
  );

  return {
    nextPlayer: { ...playerCreature, currentHp: nextHp },
    nextEnemy: enemy,
    defeated: nextHp <= 0,
  };
}

export function executeBattleMove(
  state: GameState,
  moveIndex: number,
  rngRoll = 0.95
): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command') return state;

  const activeIdx = battle.activePartyIndex;
  const playerCreature = state.party[activeIdx];
  if (!playerCreature || playerCreature.currentHp <= 0) return state;

  const moveState = playerCreature.moves[moveIndex];
  if (!moveState || moveState.currentPp <= 0) return state;
  const moveDef = MOVES_DB[moveState.moveId];

  const logs = [...battle.logs];
  const { damage, effectiveness } = calculateMoveDamage(
    playerCreature,
    battle.enemy,
    moveDef,
    rngRoll
  );
  const nextEnemyHp = Math.max(0, battle.enemy.currentHp - damage);

  const updatedMoves = playerCreature.moves.map((m, i) =>
    i === moveIndex ? { ...m, currentPp: Math.max(0, m.currentPp - 1) } : m
  );
  let nextPlayer: CreatureInstance = { ...playerCreature, moves: updatedMoves };
  let nextEnemy: CreatureInstance = { ...battle.enemy, currentHp: nextEnemyHp };

  logs.push(
    makeLog(
      `¡${nextPlayer.nickname} usó ${moveDef.name}! Causó ${damage} de daño${effectiveness > 1 ? ' (¡Muy eficaz!)' : effectiveness < 1 ? ' (No muy eficaz)' : ''}.`,
      'player'
    )
  );

  if (nextEnemyHp <= 0) {
    logs.push(makeLog(`¡${nextEnemy.nickname} se debilitó!`, 'system'));
    // Gain XP
    const gainedXp = battle.kind === 'rival_mirror' ? 28 : 18;
    const totalXp = nextPlayer.xp + gainedXp;
    const leveledUp = totalXp >= nextPlayer.nextLevelXp;
    nextPlayer = leveledUp
      ? {
          ...nextPlayer,
          level: nextPlayer.level + 1,
          xp: totalXp - nextPlayer.nextLevelXp,
          nextLevelXp: (nextPlayer.level + 1) * 20,
          maxHp: nextPlayer.maxHp + 3,
          currentHp: Math.min(nextPlayer.maxHp + 3, nextPlayer.currentHp + 3),
          attack: nextPlayer.attack + 2,
          defense: nextPlayer.defense + 1,
          speed: nextPlayer.speed + 2,
        }
      : { ...nextPlayer, xp: totalXp };

    if (leveledUp) {
      logs.push(makeLog(`¡${nextPlayer.nickname} subió al nivel ${nextPlayer.level}!`, 'system'));
    }

    const nextParty = state.party.map((c, idx) => (idx === activeIdx ? nextPlayer : c));
    return {
      ...state,
      party: nextParty,
      battle: {
        ...battle,
        enemy: nextEnemy,
        phase: 'victory',
        logs: logs.slice(-6),
      },
    };
  }

  const counter = applyEnemyCounterAttack(nextPlayer, nextEnemy, logs, rngRoll);
  nextPlayer = counter.nextPlayer;
  const nextParty = state.party.map((c, idx) => (idx === activeIdx ? nextPlayer : c));

  if (counter.defeated) {
    logs.push(makeLog(`¡${nextPlayer.nickname} cayó debilitado!`, 'enemy'));
    return {
      ...state,
      party: nextParty,
      battle: {
        ...battle,
        enemy: nextEnemy,
        phase: 'defeat',
        logs: logs.slice(-6),
      },
    };
  }

  return {
    ...state,
    party: nextParty,
    battle: {
      ...battle,
      enemy: nextEnemy,
      turnCount: battle.turnCount + 1,
      logs: logs.slice(-6),
    },
  };
}

export function usePotionInBattle(state: GameState): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command' || state.inventory.potions <= 0) return state;

  const activeIdx = battle.activePartyIndex;
  const playerCreature = state.party[activeIdx];
  if (!playerCreature || playerCreature.currentHp >= playerCreature.maxHp) return state;

  const logs = [...battle.logs];
  const healed = Math.min(playerCreature.maxHp, playerCreature.currentHp + 15);
  let nextPlayer: CreatureInstance = { ...playerCreature, currentHp: healed };
  logs.push(makeLog(`Usaste Poción en ${nextPlayer.nickname} (PS ${healed}/${nextPlayer.maxHp}).`, 'player'));

  const counter = applyEnemyCounterAttack(nextPlayer, battle.enemy, logs);
  nextPlayer = counter.nextPlayer;
  const nextParty = state.party.map((c, idx) => (idx === activeIdx ? nextPlayer : c));

  return {
    ...state,
    party: nextParty,
    inventory: {
      ...state.inventory,
      potions: state.inventory.potions - 1,
    },
    battle: {
      ...battle,
      phase: counter.defeated ? 'defeat' : 'command',
      turnCount: battle.turnCount + 1,
      logs: logs.slice(-6),
    },
  };
}

export function throwPokeballInBattle(
  state: GameState,
  opts?: { instantResolve?: boolean }
): GameState {
  const battle = state.battle;
  if (!battle || battle.phase !== 'command') return state;

  if (battle.kind === 'rival_mirror') {
    return {
      ...state,
      battle: {
        ...battle,
        logs: [
          ...battle.logs,
          makeLog('¡No puedes lanzar Pokébolas al Pokémon de otro entrenador!', 'system'),
        ].slice(-6),
      },
    };
  }

  if (state.inventory.pokeballs <= 0) {
    return {
      ...state,
      battle: {
        ...battle,
        logs: [...battle.logs, makeLog('No te quedan Pokébolas en la Mochila.', 'system')].slice(-6),
      },
    };
  }

  const nextInventory = {
    ...state.inventory,
    pokeballs: state.inventory.pokeballs - 1,
  };

  if (!opts?.instantResolve) {
    return {
      ...state,
      inventory: nextInventory,
      battle: {
        ...battle,
        phase: 'animating_capture',
        captureStage: 'shaking',
        logs: [
          ...battle.logs,
          makeLog(`¡Lanzaste una Pokébola hacia ${battle.enemy.nickname}!`, 'capture'),
        ].slice(-6),
      },
    };
  }

  return resolvePokeballCapture({
    ...state,
    inventory: nextInventory,
  });
}

export function resolvePokeballCapture(state: GameState): GameState {
  const battle = state.battle;
  if (!battle) return state;

  // First wild encounter is always guaranteed capture; subsequent wild encounters in this vertical slice also succeed cleanly
  const hpRatio = battle.enemy.currentHp / Math.max(1, battle.enemy.maxHp);
  const captured = battle.guaranteedCapture || hpRatio <= 1.0;

  if (!captured) {
    return {
      ...state,
      battle: {
        ...battle,
        phase: 'command',
        captureStage: 'idle',
        logs: [...battle.logs, makeLog(`¡${battle.enemy.nickname} escapó de la Pokébola!`, 'enemy')].slice(-6),
      },
    };
  }

  const caughtSpeciesId = battle.enemy.speciesId;
  const nextParty =
    state.party.length < 6 ? [...state.party, { ...battle.enemy }] : state.party;

  return {
    ...state,
    party: nextParty,
    pokedex: {
      ...state.pokedex,
      [caughtSpeciesId]: { seen: true, caught: true },
    },
    firstWildCaught: true,
    questStage: state.questStage === 'wild_encounter' ? 'completed' : state.questStage,
    battle: {
      ...battle,
      phase: 'caught',
      captureStage: 'caught',
      logs: [
        ...battle.logs,
        makeLog(`¡${battle.enemy.nickname} fue capturado y registrado en la Pokédex!`, 'capture'),
      ].slice(-6),
    },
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
        logs: [...battle.logs, makeLog('¡No puedes huir de un duelo contra entrenador!', 'system')].slice(-6),
      },
    };
  }
  return {
    ...state,
    battle: null,
    toastMessage: 'Escapaste sin problemas.',
  };
}

export function finishBattle(state: GameState): GameState {
  const battle = state.battle;
  if (!battle) return state;

  if (battle.phase === 'defeat') {
    const pueblo = WORLD_MAPS.pueblo_brisa;
    const healed = healParty(state);
    return {
      ...healed,
      battle: null,
      player: {
        mapId: 'pueblo_brisa',
        worldX: pueblo.spawnX,
        worldY: pueblo.spawnY,
        facingRad: pueblo.spawnFacingRad,
      },
      toastMessage: 'Tu equipo fue restaurado en Pueblo Brisa. ¡Inténtalo de nuevo!',
    };
  }

  if (battle.kind === 'rival_mirror' && battle.phase === 'victory') {
    return {
      ...state,
      battle: null,
      defeatedRival: true,
      questStage: state.questStage === 'rival_battle' ? 'discover_route_1' : state.questStage,
      dialogue: {
        lines: [
          {
            speaker: 'Rival Espejo',
            role: 'Entrenador Desafiante',
            text: '¡Increíble duelo! Me has vencido limpiamente. Ya puedes cruzar el Portón Norte hacia la Ruta 1 Norte.',
          },
        ],
        currentIndex: 0,
        onFinishAction: 'none',
      },
    };
  }

  if (battle.phase === 'caught') {
    return {
      ...state,
      battle: null,
      bannerMessage:
        state.questStage === 'completed'
          ? {
              title: '¡Vertical Slice Completado!',
              subtitle: `${battle.enemy.nickname} capturado · Pokédex actualizada (${Object.values(state.pokedex).filter((d) => d.caught).length}/${CREATURE_SPECIES.length})`,
            }
          : null,
      toastMessage: `¡${battle.enemy.nickname} añadido a tu equipo!`,
    };
  }

  return {
    ...state,
    battle: null,
  };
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
            subtitle: 'Sendero silvestre · Entra en la hierba alta para tu primer encuentro',
          }
        : {
            title: 'Pueblo Brisa',
            subtitle: 'Aldea inicial y laboratorio de compañeros',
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
  if (state.dialogue || state.battle || state.starterModalOpen) {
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

  // Auto-trigger map portal when walking right onto the gate threshold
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

  // Tall grass wild encounter check in Ruta 1 Norte
  if (state.player.mapId === 'ruta_1_norte' && state.party.length > 0) {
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
