import {
  npcKnowledgeRepository,
  npcMemoryRepository,
  npcRelationRepository,
  npcRepository,
} from '@/data/npc';
import { playerRepository } from '@/data/player';
import { relationStance } from '@/domain/npc';
import type { ITestNpcChatState } from '@/domain/test-npc-chat';

interface IGetNpcChatStateParams {
  campaignId: string;
  npcId: string;
  playerId: string;
}

export const getNpcChatState = async ({
  campaignId,
  npcId,
  playerId,
}: IGetNpcChatStateParams): Promise<ITestNpcChatState> => {
  const npc = await npcRepository.getById(npcId);
  if (!npc) throw new Error('NPC не найден.');
  if (npc.campaignId !== campaignId) throw new Error('NPC не принадлежит этой кампании.');

  const player = await playerRepository.getById(playerId);
  if (!player) throw new Error('Игрок не найден.');
  if (player.campaignId !== campaignId) throw new Error('Игрок не принадлежит этой кампании.');

  const [relation, knowledge, memories] = await Promise.all([
    npcRelationRepository.get(npcId, playerId),
    npcKnowledgeRepository.listByNpcId(npcId),
    npcMemoryRepository.listByNpcId(npcId, { playerId }),
  ]);

  return {
    npc: {
      id: npc.id,
      name: npc.name,
      role: npc.title,
      personality: npc.personality,
      appearance: npc.appearance,
      shopSpecialtyKey: npc.shopSpecialtyKey,
    },
    player: {
      id: player.id,
      name: player.name,
      coins: player.coinsCp,
    },
    relation: relation
      ? {
          score: relation.score,
          stance: relationStance(relation.score),
          notes: relation.note,
          npcId: relation.npcId,
          playerId: relation.playerId,
        }
      : null,
    knowledge: knowledge.map((row) => ({
      id: row.id,
      topic: row.title,
      visibility: row.reveal,
      skill: row.skillHint,
      dc: row.dc,
      content: row.content,
    })),
    memories: memories.map((row) => ({
      id: row.id,
      summary: row.summary,
      importance: row.importance,
      createdAt: null,
    })),
  };
};
