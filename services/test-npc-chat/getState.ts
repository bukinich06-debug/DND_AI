'use server';

import { npcRelationRepository } from '@/data/npc';
import { toCoins } from '@/domain/coins';
import { relationStance } from '@/domain/npc';
import { isDevToolsEnabled } from '@/domain/shared';
import { getCreatedAt, type INpcChatTestState } from '@/domain/test-npc-chat';
import { getNpc } from '@/services/npc/crud/getNpc';
import { listNpcKnowledge } from '@/services/npc/crud/listNpcKnowledge';
import { listNpcMemories } from '@/services/npc/memory/listNpcMemories';
import { getPlayer } from '@/services/player/crud/getPlayer';

interface IGetStateParams {
  campaignId: string;
  npcId: string;
  playerId: string;
}

export const getState = async ({ campaignId, npcId, playerId }: IGetStateParams): Promise<INpcChatTestState> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const [npc, player] = await Promise.all([getNpc(npcId), getPlayer(playerId)]);
  if (npc.campaignId !== campaignId) throw new Error('NPC не принадлежит этой кампании.');
  if (player.campaignId !== campaignId) throw new Error('Игрок не принадлежит этой кампании.');

  const [relation, knowledge, memories] = await Promise.all([
    npcRelationRepository.get(npcId, playerId),
    listNpcKnowledge(npcId),
    listNpcMemories(npcId),
  ]);

  return {
    npc: {
      id: npc.id,
      name: npc.name,
      role: npc.title,
      personality: npc.personality,
      appearance: npc.appearance,
      shopSpecialtyKey: npc.shopSpecialtyKey,
      coins: toCoins(npc.coinsCp ?? 0),
    },
    player: { id: player.id, name: player.name, coins: toCoins(player.coinsCp) },
    relation: relation && { score: relation.score, stance: relationStance(relation.score), notes: relation.note },
    knowledge: knowledge.map((item) => ({
      id: item.id,
      topic: item.title,
      visibility: item.reveal,
      skill: item.skillHint,
      dc: item.dc,
      content: item.content,
    })),
    memories: memories
      .filter((item) => item.playerId === playerId || item.playerId === null)
      .map((item) => ({
        id: item.id,
        summary: item.summary,
        importance: item.importance,
        createdAt: getCreatedAt(item.id),
      }))
      .sort((a, b) => b.id.localeCompare(a.id)),
  };
};
