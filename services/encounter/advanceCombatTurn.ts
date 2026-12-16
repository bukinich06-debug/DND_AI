'use server';

import { encounterRepository, encounterParticipantRepository, encounterLogRepository } from '@/data/encounter';
import { monsterInstanceRepository } from '@/data/monster';
import { npcRepository } from '@/data/npc';
import { playerRepository } from '@/data/player';
import { runMonsterCombatTurn } from '@/services/llm/monster/runMonsterCombatTurn';
import { looksLikeAttack } from '@/services/llm/monster/parseMonsterReply';
import {
  deathSaveToFact,
  factsFromMonsterEvents,
  resolveHeroCombatState,
} from '@/services/llm/combat/narrate/collectNarrationFacts';
import { loadRecentMasterLines } from '@/services/llm/combat/narrate/loadRecentMasterLines';
import { narrateCombat } from '@/services/llm/combat/narrate/narrateCombat';
import type { THeroCombatState } from '@/services/llm/combat/narrate/types';
import { getActiveEncounter } from './getActiveEncounter';
import { resetActionEconomy } from './actionEconomy';
import { checkEncounterEnd } from './checkEncounterEnd';
import { makeDeathSave } from '@/services/player/deathSaves/makeDeathSave';
import { actVsDownedHero, shouldActVsDownedHero } from '@/services/encounter/helpers/actVsDownedHero';
import {
  collectMonsterTurnEvents,
  hasErrorCode,
  toolCallsHaveAttackRoll,
  type IToolCallLike,
} from '@/services/encounter/helpers/collectMonsterTurnEvents';
import {
  formatDeathSaveMessage,
  formatMonsterTurnMessage,
  formatStableMessage,
  type IDeathSaveLogMeta,
  type TMonsterTurnEvent,
  type IEncounterResult,
} from '@/domain/encounter';

interface IAdvanceCombatTurnInput {
  campaignId: string;
  playerId?: string;
  playerEndedTurn?: boolean;
}

interface ILogEntry {
  actorName: string | null;
  message: string;
  meta?: unknown;
}

const appendMasterNarration = async (input: {
  encounterId: string;
  events: TMonsterTurnEvent[];
  heroName?: string;
  heroState?: THeroCombatState;
  logEntries: ILogEntry[];
}) => {
  const facts = factsFromMonsterEvents(input.events, {
    heroName: input.heroName,
    heroState: input.heroState,
  });
  const recentLines = await loadRecentMasterLines(input.encounterId);
  const narration = await narrateCombat({
    facts,
    recentLines,
    includeMoves: true,
    scene: { heroName: input.heroName, heroState: input.heroState },
  });
  if (!narration) return;

  const masterEntry: ILogEntry = {
    actorName: 'Мастер боя',
    message: narration,
    meta: { kind: 'master_say' },
  };
  await encounterLogRepository.create({
    encounterId: input.encounterId,
    ...masterEntry,
  });
  input.logEntries.push(masterEntry);
};

const appendDeathSaveNarration = async (input: {
  encounterId: string;
  deathMeta: IDeathSaveLogMeta;
  logEntries: ILogEntry[];
}) => {
  if (!input.deathMeta.isDead && !input.deathMeta.isRevived) return;

  const facts = [deathSaveToFact(input.deathMeta)];
  const recentLines = await loadRecentMasterLines(input.encounterId);
  const narration = await narrateCombat({
    facts,
    recentLines,
    scene: {
      heroName: input.deathMeta.actor,
      heroState: input.deathMeta.isDead ? 'dead' : input.deathMeta.isRevived ? 'conscious' : 'unconscious',
    },
  });
  if (!narration) return;

  const masterEntry: ILogEntry = {
    actorName: 'Мастер боя',
    message: narration,
    meta: { kind: 'master_say' },
  };
  await encounterLogRepository.create({
    encounterId: input.encounterId,
    ...masterEntry,
  });
  input.logEntries.push(masterEntry);
};

const formatMonsterErrorNote = (result: unknown, fallback?: string): string => {
  if (typeof result === 'object' && result !== null) {
    const res = result as { errorCode?: string; targetName?: string };
    const target = res.targetName ? ` до ${res.targetName}` : '';
    if (res.errorCode === 'OUT_OF_REACH') return `не дотянулся${target}`;
    if (res.errorCode === 'TARGET_DOWN') return 'цель без сознания, атака невозможна';
    if (res.errorCode === 'ALLIED_TARGET') return 'нельзя атаковать союзника';
    if (res.errorCode === 'INVALID_TARGET') return 'нельзя атаковать эту цель';
    if (res.errorCode === 'ACTION_ALREADY_USED') return 'действие уже использовано';
    if (res.errorCode === 'BONUS_ACTION_ALREADY_USED') return 'бонусное действие уже использовано';
    if (res.errorCode === 'TRAIT_UNAVAILABLE') return 'нет такой черты';
    if (res.errorCode === 'ALREADY_IN_REACH') return 'уже вплотную, Агрессивный не нужен';
    if (res.errorCode === 'TARGET_REQUIRED') return 'нужна цель для Агрессивного';
    if (res.errorCode === 'UNKNOWN_ACTION') return 'действие невозможно';
    if (res.errorCode === 'TARGET_OUT') return 'цель уже выбыла из боя';
    if (res.errorCode === 'MOVEMENT_EXCEEDED') return 'не может двигаться дальше';
    if (res.errorCode) return 'действие невозможно';
  }
  return fallback || 'действие невозможно';
};

export interface IAdvanceCombatTurnResult {
  success: boolean;
  error?: string;
  errorCode?: string;
  encounter: Awaited<ReturnType<typeof getActiveEncounter>>['encounter'];
  newLogEntries: ILogEntry[];
  encounterEnded?: boolean;
  encounterResult?: IEncounterResult;
}

export const advanceCombatTurn = async (input: IAdvanceCombatTurnInput): Promise<IAdvanceCombatTurnResult> => {
  const encounter = await encounterRepository.getActiveByCampaignId(input.campaignId);

  if (!encounter) {
    return {
      success: false,
      error: 'Активная боевая сцена не найдена.',
      encounter: null,
      newLogEntries: [],
    };
  }

  const participants = await encounterParticipantRepository.listByEncounterId(encounter.id);

  if (participants.length === 0) {
    return {
      success: false,
      error: 'Нет участников боя.',
      encounter: null,
      newLogEntries: [],
    };
  }

  const orderedParticipants = [...participants].sort((a, b) => a.order - b.order);

  const activeParticipants = orderedParticipants.filter((p) => !p.isOut);

  if (activeParticipants.length === 0) {
    return {
      success: false,
      error: 'Все участники выведены из боя.',
      encounter: null,
      newLogEntries: [],
    };
  }

  const currentParticipant = orderedParticipants[encounter.currentTurnIndex];

  if (!currentParticipant) {
    return {
      success: false,
      error: 'Текущий участник не найден.',
      encounter: null,
      newLogEntries: [],
    };
  }

  if (currentParticipant.isOut && !currentParticipant.monsterInstanceId) {
    return {
      success: false,
      error: 'Текущий участник выведен из боя.',
      encounter: null,
      newLogEntries: [],
    };
  }

  const newLogEntries: ILogEntry[] = [];

  if (currentParticipant.playerId) {
    const player = await playerRepository.getById(currentParticipant.playerId);
    if (!player) throw new Error('Игрок не найден.');

    if (!input.playerEndedTurn) {
      const playerCanAct = player.hpCurrent > 0 && !player.dead && !player.isStable;
      if (playerCanAct) {
        return {
          success: false,
          error: 'Нельзя продвинуть ход во время хода игрока. Игрок должен совершить действия или явно завершить ход.',
          errorCode: 'PLAYER_TURN_ACTIVE',
          encounter: null,
          newLogEntries: [],
        };
      }
    }

    if (player.dead && !currentParticipant.isOut) {
      await encounterParticipantRepository.update(currentParticipant.id, { isOut: true });
    }

    if (player.hpCurrent === 0 && !player.dead && !player.isStable) {
      const deathSaveResult = await makeDeathSave({
        playerId: player.id,
        campaignId: input.campaignId,
      });

      const deathMeta: IDeathSaveLogMeta = {
        kind: 'death_save',
        actor: player.name,
        roll: deathSaveResult.roll,
        success: deathSaveResult.success,
        isNat1: deathSaveResult.roll === 1,
        isNat20: deathSaveResult.roll === 20,
        deathSaveSuccess: deathSaveResult.deathSaveSuccess,
        deathSaveFail: deathSaveResult.deathSaveFail,
        isDead: deathSaveResult.isDead,
        isStable: deathSaveResult.isStable,
        isRevived: deathSaveResult.isRevived,
      };

      await appendDeathSaveNarration({
        encounterId: encounter.id,
        deathMeta,
        logEntries: newLogEntries,
      });

      const logEntry = {
        actorName: player.name,
        message: formatDeathSaveMessage(deathMeta),
        meta: deathMeta,
      };
      await encounterLogRepository.create({
        encounterId: encounter.id,
        ...logEntry,
      });
      newLogEntries.push(logEntry);

      if (deathSaveResult.isDead) {
        await encounterParticipantRepository.update(currentParticipant.id, { isOut: true });
      }

      if (deathSaveResult.isRevived) {
        const endCheck = await checkEncounterEnd({ encounterId: encounter.id });
        const revivedEncounter = await getActiveEncounter({
          campaignId: input.campaignId,
          playerId: input.playerId,
        });

        return {
          success: true,
          encounter: revivedEncounter.encounter,
          newLogEntries,
          encounterEnded: endCheck.ended,
          encounterResult: endCheck.result ?? revivedEncounter.encounterResult ?? undefined,
        };
      }
    } else if (player.hpCurrent === 0 && player.isStable) {
      const stableEntry = {
        actorName: player.name,
        message: formatStableMessage(player.name),
        meta: { kind: 'stable', actor: player.name },
      };
      await encounterLogRepository.create({
        encounterId: encounter.id,
        ...stableEntry,
      });
      newLogEntries.push(stableEntry);
    }
  } else if (currentParticipant.monsterInstanceId) {
    const monsterInstance = await monsterInstanceRepository.getById(currentParticipant.monsterInstanceId);
    const actorName = monsterInstance?.name ?? 'Монстр';
    const monsterCannotAct = currentParticipant.isOut || !monsterInstance || monsterInstance.hpCurrent <= 0;

    if (monsterCannotAct) {
      if (!currentParticipant.isOut)
        await encounterParticipantRepository.update(currentParticipant.id, { isOut: true });
    } else {
      try {
        const playerParticipant = orderedParticipants.find((p) => p.playerId);
        const hasLivingAlly = orderedParticipants.some((p) => p.npcId && !p.isOut);
        const hero = playerParticipant?.playerId ? await playerRepository.getById(playerParticipant.playerId) : null;
        const useDownedStub =
          hero != null &&
          playerParticipant != null &&
          shouldActVsDownedHero({
            playerHp: hero.hpCurrent,
            playerDead: hero.dead,
            hasLivingAlly,
          });

        if (useDownedStub && playerParticipant && monsterInstance) {
          const stub = await actVsDownedHero({
            campaignId: input.campaignId,
            encounterId: encounter.id,
            monsterInstanceId: currentParticipant.monsterInstanceId,
            monsterParticipantId: currentParticipant.id,
            playerParticipantId: playerParticipant.id,
            actorName,
            catalogKey: monsterInstance.catalogKey,
          });
          const message = formatMonsterTurnMessage(undefined, stub.events);
          if (stub.events.length > 0) {
            await appendMasterNarration({
              encounterId: encounter.id,
              events: stub.events,
              heroName: hero?.name,
              heroState: hero
                ? resolveHeroCombatState({ hpCurrent: hero.hpCurrent, dead: hero.dead })
                : undefined,
              logEntries: newLogEntries,
            });
            const combinedEntry = {
              actorName,
              message,
              meta: { kind: 'monster_turn', events: stub.events },
            };
            await encounterLogRepository.create({
              encounterId: encounter.id,
              ...combinedEntry,
            });
            newLogEntries.push(combinedEntry);
          }
        } else {
          const monsterResult = await runMonsterCombatTurn({
            campaignId: input.campaignId,
            encounterId: encounter.id,
            monsterInstanceId: currentParticipant.monsterInstanceId,
          });

          const events: TMonsterTurnEvent[] = collectMonsterTurnEvents(actorName, monsterResult.toolCalls);
          const errorNotes: string[] = [];
          const hasAttackRoll = toolCallsHaveAttackRoll(monsterResult.toolCalls);

          for (const tc of monsterResult.toolCalls as IToolCallLike[]) {
            if (tc.name === 'use_monster_bonus') {
              if (!tc.ok) errorNotes.push(formatMonsterErrorNote(tc.result, tc.error || 'действие невозможно'));
              continue;
            }
            if (tc.name !== 'resolve_monster_attack' && tc.name !== 'move_in_combat') continue;
            if (tc.ok && hasErrorCode(tc.result)) {
              if (tc.name === 'move_in_combat') continue;
              errorNotes.push(formatMonsterErrorNote(tc.result));
            } else if (!tc.ok) {
              errorNotes.push(formatMonsterErrorNote(tc.result, tc.error || 'действие невозможно'));
            }
          }

          const say = monsterResult.say.trim();
          const sayIsRussian = /[а-яё]/i.test(say);
          const sayIsAttack = looksLikeAttack(say);
          const sayForLog = say && sayIsRussian && (!sayIsAttack || hasAttackRoll) ? say : undefined;
          const message = formatMonsterTurnMessage(sayForLog, events);

          if (events.length > 0) {
            await appendMasterNarration({
              encounterId: encounter.id,
              events,
              heroName: hero?.name,
              heroState: hero
                ? resolveHeroCombatState({ hpCurrent: hero.hpCurrent, dead: hero.dead })
                : undefined,
              logEntries: newLogEntries,
            });
            const combinedEntry = {
              actorName,
              message,
              meta: {
                kind: 'monster_turn',
                say: monsterResult.say,
                events,
              },
            };
            await encounterLogRepository.create({
              encounterId: encounter.id,
              ...combinedEntry,
            });
            newLogEntries.push(combinedEntry);
          } else if (errorNotes.length > 0) {
            const errorEntry = {
              actorName,
              message: errorNotes.join('; '),
              meta: { kind: 'monster_turn', errorCodes: true, say: monsterResult.say, events: [] },
            };
            await encounterLogRepository.create({
              encounterId: encounter.id,
              ...errorEntry,
            });
            newLogEntries.push(errorEntry);
          } else if (say && sayIsRussian && !sayIsAttack) {
            const sayEntry = {
              actorName,
              message: `«${say}»`,
              meta: { kind: 'monster_turn', say, events: [] },
            };
            await encounterLogRepository.create({
              encounterId: encounter.id,
              ...sayEntry,
            });
            newLogEntries.push(sayEntry);
          }
        }
      } catch (monsterError) {
        const errorEntry = {
          actorName,
          message: `${actorName} медлит (ошибка хода монстра).`,
          meta: { error: monsterError instanceof Error ? monsterError.message : String(monsterError) },
        };
        await encounterLogRepository.create({
          encounterId: encounter.id,
          ...errorEntry,
        });
        newLogEntries.push(errorEntry);
      }
    }
  } else if (currentParticipant.npcId) {
    const npc = await npcRepository.getById(currentParticipant.npcId);
    const npcName = npc?.name ?? 'NPC';

    const skipEntry = {
      actorName: npcName,
      message: 'Ход NPC пропущен (не реализован).',
    };
    await encounterLogRepository.create({
      encounterId: encounter.id,
      ...skipEntry,
    });
    newLogEntries.push(skipEntry);
  }

  const freshParticipants = await encounterParticipantRepository.listByEncounterId(encounter.id);
  const freshOrdered = [...freshParticipants].sort((a, b) => a.order - b.order);

  for (const p of freshOrdered) {
    if (p.playerId) {
      const player = await playerRepository.getById(p.playerId);
      if (player?.dead && !p.isOut) {
        await encounterParticipantRepository.update(p.id, { isOut: true });
      }
    } else if (p.monsterInstanceId) {
      const monster = await monsterInstanceRepository.getById(p.monsterInstanceId);
      if (monster && monster.hpCurrent <= 0 && !p.isOut) {
        await encounterParticipantRepository.update(p.id, { isOut: true });
      }
    }
  }

  const finalParticipants = await encounterParticipantRepository.listByEncounterId(encounter.id);
  const finalOrdered = [...finalParticipants].sort((a, b) => a.order - b.order);

  let nextTurnIndex = encounter.currentTurnIndex + 1;
  let nextRound = encounter.round;

  while (nextTurnIndex < finalOrdered.length && finalOrdered[nextTurnIndex].isOut) {
    nextTurnIndex++;
  }

  if (nextTurnIndex >= finalOrdered.length) {
    nextRound++;
    nextTurnIndex = 0;

    while (nextTurnIndex < finalOrdered.length && finalOrdered[nextTurnIndex].isOut) {
      nextTurnIndex++;
    }
  }

  const updateResult = await encounterRepository.updateConditional(
    encounter.id,
    encounter.currentTurnIndex,
    encounter.round,
    {
      currentTurnIndex: nextTurnIndex,
      round: nextRound,
    }
  );

  if (!updateResult.success) {
    return {
      success: false,
      error: 'Ход уже был продвинут другим запросом.',
      errorCode: 'ALREADY_ADVANCED',
      encounter: null,
      newLogEntries: [],
    };
  }

  const newCurrentParticipant = orderedParticipants[nextTurnIndex];
  if (newCurrentParticipant) {
    await resetActionEconomy(newCurrentParticipant.id);
  }

  const endCheck = await checkEncounterEnd({ encounterId: encounter.id });

  const updatedEncounter = await getActiveEncounter({
    campaignId: input.campaignId,
    playerId: input.playerId,
  });

  return {
    success: true,
    encounter: updatedEncounter.encounter,
    newLogEntries,
    encounterEnded: endCheck.ended,
    encounterResult: endCheck.result ?? updatedEncounter.encounterResult ?? undefined,
  };
};
