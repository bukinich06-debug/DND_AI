import { encounterParticipantRepository } from '@/data/encounter';
import { finishesDowned, getCatalogMonsterByKey } from '@/domain/monster';
import type { IOutLogMeta, TMonsterTurnEvent } from '@/domain/encounter';
import { moveInCombatTool } from '@/services/llm/tools/moveInCombatTool';
import { resolveMonsterAttackTool } from '@/services/llm/tools/resolveMonsterAttackTool';
import { collectMonsterTurnEvents, type IToolCallLike } from './collectMonsterTurnEvents';

interface IActVsDownedHeroInput {
  campaignId: string;
  encounterId: string;
  monsterInstanceId: string;
  monsterParticipantId: string;
  playerParticipantId: string;
  actorName: string;
  catalogKey: string;
}

interface IActVsDownedHeroResult {
  events: TMonsterTurnEvent[];
  toolCalls: IToolCallLike[];
}

const catalogFinishesDowned = (catalogKey: string): boolean => {
  try {
    return finishesDowned(getCatalogMonsterByKey(catalogKey));
  } catch {
    return false;
  }
};

export const shouldActVsDownedHero = (input: {
  playerHp: number;
  playerDead: boolean;
  hasLivingAlly: boolean;
}): boolean => input.playerHp <= 0 && !input.playerDead && !input.hasLivingAlly;

export const actVsDownedHero = async (input: IActVsDownedHeroInput): Promise<IActVsDownedHeroResult> => {
  if (!catalogFinishesDowned(input.catalogKey)) {
    await encounterParticipantRepository.update(input.monsterParticipantId, { isOut: true });
    const left: IOutLogMeta = {
      kind: 'out',
      name: input.actorName,
      reason: 'left',
      catalogKey: input.catalogKey,
    };
    return { events: [left], toolCalls: [] };
  }

  const ctx = {
    campaignId: input.campaignId,
    encounterId: input.encounterId,
    monsterInstanceId: input.monsterInstanceId,
  };
  const toolCalls: IToolCallLike[] = [];

  const participants = await encounterParticipantRepository.listByEncounterId(input.encounterId);
  const monsterParticipant = participants.find((p) => p.id === input.monsterParticipantId);
  const playerParticipant = participants.find((p) => p.id === input.playerParticipantId);
  if (!monsterParticipant || !playerParticipant) return { events: [], toolCalls };

  const distance = Math.abs(monsterParticipant.positionFeet - playerParticipant.positionFeet);
  if (distance > 5) {
    const moveArgs = { action: 'approach', targetParticipantId: input.playerParticipantId };
    const moveResult = await moveInCombatTool.execute(moveArgs, ctx);
    toolCalls.push({ name: 'move_in_combat', args: moveArgs, ok: true, result: moveResult });
  }

  const attackArgs = { targetParticipantId: input.playerParticipantId };
  const attackResult = await resolveMonsterAttackTool.execute(attackArgs, ctx);
  toolCalls.push({ name: 'resolve_monster_attack', args: attackArgs, ok: true, result: attackResult });

  return { events: collectMonsterTurnEvents(input.actorName, toolCalls), toolCalls };
};
