'use server';

import { playerDeclaredMove, type IEncounterResult } from '@/domain/encounter';
import { restoreCombatTurnSnapshot, takeCombatTurnSnapshot } from '@/data/encounter';
import { advanceCombatTurn } from '@/services/encounter/advanceCombatTurn';
import { checkEncounterEnd } from '@/services/encounter/checkEncounterEnd';
import { getActiveEncounter } from '@/services/encounter/getActiveEncounter';
import {
  factsFromPlayerToolCalls,
  resolveHeroCombatState,
  shouldNarrateFacts,
} from '@/services/llm/combat/narrate/collectNarrationFacts';
import { loadRecentMasterLines } from '@/services/llm/combat/narrate/loadRecentMasterLines';
import { narrateCombat } from '@/services/llm/combat/narrate/narrateCombat';
import { buildCombatPrompt } from './buildCombatPrompt';
import { analyzeCombatRejection } from './helpers/analyzeCombatRejection';
import { loadCombatAgentContext } from './loadCombatAgentContext';
import { runCombatToolLoop, type IToolCallLog } from './runCombatToolLoop';

interface IRunPlayerCombatTurnParams {
  campaignId: string;
  encounterId: string;
  playerId: string;
  playerAction: string;
}

export interface IRunPlayerCombatTurnResult {
  playerName: string;
  say: string;
  do: string | null;
  narration: string | null;
  toolCalls: IToolCallLog[];
  actionRejected: boolean;
  rejectionReason: string | null;
  encounterEnded?: boolean;
  encounterResult?: IEncounterResult;
  encounter?: Awaited<ReturnType<typeof getActiveEncounter>>['encounter'];
}

const LEAKED_TOOL_SAY_RE = /resolve_|list_combat|move_player|use_player|tool|вызыва/i;
const TOOL_LIMIT_ERROR = 'Превышен лимит вызовов tools за один ход игрока.';

const sanitizeSay = (say: string): string => (LEAKED_TOOL_SAY_RE.test(say) ? '' : say);

export const runPlayerCombatTurn = async (input: IRunPlayerCombatTurnParams): Promise<IRunPlayerCombatTurnResult> => {
  if (!input.campaignId.trim()) throw new Error('campaignId обязателен.');
  if (!input.encounterId.trim()) throw new Error('encounterId обязателен.');
  if (!input.playerId.trim()) throw new Error('playerId обязателен.');
  if (!input.playerAction.trim()) throw new Error('playerAction обязателен.');

  const ctx = await loadCombatAgentContext({
    campaignId: input.campaignId,
    encounterId: input.encounterId,
    playerId: input.playerId,
  });

  if (ctx.encounter.status !== 'active') throw new Error('Боевая сцена не активна.');

  const orderedParticipants = [...ctx.participants].sort((a, b) => a.order - b.order);
  const currentParticipant = orderedParticipants[ctx.encounter.currentTurnIndex];

  if (!currentParticipant || currentParticipant.isOut || currentParticipant.playerId !== input.playerId)
    throw new Error('NOT_PLAYER_TURN: Сейчас не ход этого игрока.');

  if (ctx.player.hpCurrent <= 0) {
    const advanced = await advanceCombatTurn({
      campaignId: input.campaignId,
      playerId: input.playerId,
      playerEndedTurn: true,
    });
    return {
      playerName: ctx.player.name,
      say: '',
      do: null,
      narration: null,
      toolCalls: [],
      actionRejected: false,
      rejectionReason: null,
      encounterEnded: advanced.encounterEnded,
      encounterResult: advanced.encounterResult,
      encounter: advanced.encounter,
    };
  }

  const declaredMove = playerDeclaredMove(input.playerAction);
  const system = buildCombatPrompt(ctx, input.playerAction);
  const snapshot = await takeCombatTurnSnapshot({
    encounterId: input.encounterId,
    playerId: input.playerId,
  });

  const rollback = async () => {
    await restoreCombatTurnSnapshot(snapshot);
  };

  let reply: Awaited<ReturnType<typeof runCombatToolLoop>>;
  try {
    reply = await runCombatToolLoop({
      system,
      ctx: {
        campaignId: input.campaignId,
        playerId: input.playerId,
        encounterId: input.encounterId,
        playerAction: input.playerAction,
        declaredMove,
      },
    });
  } catch (error) {
    await rollback();
    const message = error instanceof Error ? error.message : 'Неизвестная ошибка';
    if (message === TOOL_LIMIT_ERROR) {
      return {
        playerName: ctx.player.name,
        say: '',
        do: null,
        narration: null,
        toolCalls: [],
        actionRejected: true,
        rejectionReason: 'Не удалось разобрать действие. Попробуйте сформулировать иначе.',
      };
    }
    throw error;
  }

  const rejection = analyzeCombatRejection({
    toolCalls: reply.toolCalls,
    llmRejection: reply.rejection,
    declaredMove,
  });
  console.log('[combat-loop] analyzeRejection', {
    rejected: rejection.rejected,
    reason: rejection.reason,
  });

  if (rejection.rejected) {
    await rollback();
    const encounterState = await getActiveEncounter({
      campaignId: input.campaignId,
      playerId: input.playerId,
    });
    return {
      playerName: ctx.player.name,
      say: '',
      do: null,
      narration: null,
      toolCalls: reply.toolCalls,
      actionRejected: true,
      rejectionReason: rejection.reason,
      encounter: encounterState.encounter,
    };
  }

  const facts = factsFromPlayerToolCalls(reply.toolCalls, ctx.player.name);
  const needsNarration = shouldNarrateFacts(facts);
  let narration: string | null = null;
  if (needsNarration) {
    const recentLines = await loadRecentMasterLines(input.encounterId);
    const heroDownFact = facts.find(
      (fact) =>
        fact.kind === 'attack' &&
        fact.target === ctx.player.name &&
        (fact.targetFate === 'unconscious' || fact.targetFate === 'dead')
    );
    const heroState =
      heroDownFact && heroDownFact.kind === 'attack'
        ? heroDownFact.targetFate === 'dead'
          ? 'dead'
          : 'unconscious'
        : resolveHeroCombatState({ hpCurrent: ctx.player.hpCurrent, dead: false });
    narration = await narrateCombat({
      facts,
      recentLines,
      scene: { heroName: ctx.player.name, heroState },
    });
  }

  // При атаках/провокациях агент боя не дублирует исход; при сбое рассказчика остаётся только краткий лог.
  const agentSay = sanitizeSay(reply.say);
  const say = needsNarration ? '' : agentSay;
  const endCheck = await checkEncounterEnd({ encounterId: input.encounterId });

  if (endCheck.ended) {
    const encounterState = await getActiveEncounter({
      campaignId: input.campaignId,
      playerId: input.playerId,
    });

    return {
      playerName: ctx.player.name,
      say,
      do: reply.do,
      narration,
      toolCalls: reply.toolCalls,
      actionRejected: false,
      rejectionReason: null,
      encounterEnded: true,
      encounterResult: endCheck.result ?? encounterState.encounterResult ?? undefined,
      encounter: encounterState.encounter,
    };
  }

  return {
    playerName: ctx.player.name,
    say,
    do: reply.do,
    narration,
    toolCalls: reply.toolCalls,
    actionRejected: false,
    rejectionReason: null,
  };
};
