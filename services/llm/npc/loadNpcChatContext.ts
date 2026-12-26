import { itemRepository } from '@/data/item';
import { monsterInstanceRepository } from '@/data/monster';
import { npcRepository } from '@/data/npc';
import { db } from '@/data/shared';
import type { RelationStance } from '@/domain/npc';
import type { QuestNpcRole, QuestStatus } from '@/domain/shared';
import { KnowledgeReveal, type TimeOfDay } from '@/domain/shared';
import { getCampaign } from '@/services/campaign/crud/getCampaign';
import { listLocationsByCampaign } from '@/services/location/crud/listLocationsByCampaign';
import { listNpcsByCampaign } from '@/services/npc/crud/listNpcsByCampaign';
import type { IClosedWorld } from '@/services/llm/shared/buildClosedWorldSection';
import { listNpcAcquaintancesDetailed } from '@/services/npc/acquaintance/listNpcAcquaintancesDetailed';
import { getNpc } from '@/services/npc/crud/getNpc';
import { listNpcKnowledgeForAgent } from '@/services/npc/knowledge/listNpcKnowledgeForAgent';
import { listNpcMemories } from '@/services/npc/memory/listNpcMemories';
import { listNpcMemoriesByAboutNpc } from '@/services/npc/memory/listNpcMemoriesByAboutNpc';
import { getNpcRelationOrDefault } from '@/services/npc/relation/getNpcRelationOrDefault';
import { getPlayer } from '@/services/player/crud/getPlayer';

const MEMORY_LIMIT = 10;

export interface INpcQuestContext {
  id: string;
  title: string;
  description: string;
  status: QuestStatus;
  /** Этап прохождения квеста, например poisoned или bait_placed; null, если этапа ещё нет. */
  progress: string | null;
  /** Роли этого NPC в квесте: giver, participant, target, witness. */
  roles: QuestNpcRole[];
  locationId: string | null;
  locationName: string | null;
  /** Состояние монстров в локации квеста; null, если у квеста нет локации или монстров там нет. */
  objective: {
    total: number;
    alive: number;
    dead: number;
    monsters: Array<{ name: string; alive: number; dead: number }>;
  } | null;
}

interface ILoadNpcChatContextParams {
  campaignId: string;
  npcId: string;
  playerId: string;
  passedCheck?: { skill: string; knowledgeId: string | null; passed: boolean };
  arrivalTitle?: string;
}

export interface INpcChatContext {
  npc: {
    id: string;
    name: string;
    title: string | null;
    appearance: string;
    personality: string;
    speech: string;
    habits: string;
    attitude: string | null;
    shopSpecialtyKey: string | null;
  };
  player: {
    id: string;
    name: string;
  };
  relation: {
    score: number;
    stance: RelationStance;
    note: string | null;
  };
  memories: Array<{
    summary: string;
    kind: string;
    importance: number;
    aboutName: string | null;
    aboutTitle: string | null;
  }>;
  aboutMeMemories: Array<{
    summary: string;
    kind: string;
    importance: number;
    fromName: string;
  }>;
  acquaintances: Array<{
    otherNpcId: string;
    name: string;
    title: string | null;
    note: string | null;
  }>;
  knowledge: Array<{
    title: string;
    content: string;
  }>;
  checkKnowledge: Array<{
    id: string;
    title: string;
    dc: number | null;
    skillHint: string | null;
    content: string | null;
  }>;
  clock: {
    dayIndex: number;
    timeOfDay: TimeOfDay;
  };
  arrivalTitle: string | null;
  /** Баланс NPC в медных: нужен, чтобы понимать, хватит ли на награду за квест. */
  npcCoinsCp: number;
  /** Квесты кампании, связанные с этим NPC через QuestNpc. */
  quests: INpcQuestContext[];
  /** Предметы в инвентаре этого NPC: их он может отдать игроку через give_item_to_player. */
  inventory: Array<{ id: string; name: string; catalogKey: string | null; quantity: number; description: string }>;
  allowWorldExpansion: boolean;
  /** Списки мира для закрытого сценария; null, если саморасширение включено. */
  closedWorld: IClosedWorld | null;
}

export const loadNpcChatContext = async ({
  campaignId,
  npcId,
  playerId,
  passedCheck,
  arrivalTitle,
}: ILoadNpcChatContextParams): Promise<INpcChatContext> => {
  if (!campaignId.trim()) throw new Error('campaignId обязателен.');
  if (!npcId.trim()) throw new Error('npcId обязателен.');
  if (!playerId.trim()) throw new Error('playerId обязателен.');

  const npc = await getNpc(npcId);
  if (npc.campaignId !== campaignId) throw new Error('NPC не принадлежит этой кампании.');

  const [player, campaign] = await Promise.all([getPlayer(playerId), getCampaign(campaignId)]);
  if (player.campaignId !== campaignId) throw new Error('Игрок не принадлежит этой кампании.');

  const relation = await getNpcRelationOrDefault(npcId, playerId, campaignId);

  const allMemories = await listNpcMemories(npcId);
  const filtered = allMemories.filter((m) => m.playerId === playerId || m.playerId === null).slice(0, MEMORY_LIMIT);

  const aboutIds = [...new Set(filtered.map((m) => m.aboutNpcId).filter(Boolean))] as string[];
  const aboutById = new Map<string, { name: string; title: string | null }>();
  for (const id of aboutIds) {
    const about = await npcRepository.getById(id);
    if (about) aboutById.set(id, { name: about.name, title: about.title });
  }

  const memories = filtered.map((m) => {
    const about = m.aboutNpcId ? aboutById.get(m.aboutNpcId) : undefined;
    return {
      summary: m.summary,
      kind: m.kind,
      importance: m.importance,
      aboutName: about?.name ?? null,
      aboutTitle: about?.title ?? null,
    };
  });

  const aboutMeRaw = (await listNpcMemoriesByAboutNpc(npcId)).slice(0, MEMORY_LIMIT);
  const fromIds = [...new Set(aboutMeRaw.map((m) => m.npcId))];
  const fromById = new Map<string, string>();
  for (const id of fromIds) {
    const from = await npcRepository.getById(id);
    if (from) fromById.set(id, from.name);
  }
  const aboutMeMemories = aboutMeRaw.map((m) => ({
    summary: m.summary,
    kind: m.kind,
    importance: m.importance,
    fromName: fromById.get(m.npcId) ?? 'неизвестный',
  }));

  const questLinks = await db.questNpc.findMany({
    where: { npcId, quest: { campaignId } },
    include: { quest: { include: { location: { select: { name: true } } } } },
    orderBy: { quest: { title: 'asc' } },
  });
  const questById = new Map<string, INpcQuestContext>();
  for (const link of questLinks) {
    const existing = questById.get(link.questId);
    if (existing) {
      existing.roles.push(link.role as QuestNpcRole);
      continue;
    }
    const q = link.quest;
    let objective: INpcQuestContext['objective'] = null;
    if (q.locationId) {
      const monsters = (await monsterInstanceRepository.listByLocationId(q.locationId)).filter(
        (m) => m.campaignId === campaignId
      );
      if (monsters.length > 0) {
        const byName = new Map<string, { name: string; alive: number; dead: number }>();
        for (const m of monsters) {
          const row = byName.get(m.name) ?? { name: m.name, alive: 0, dead: 0 };
          if (m.hpCurrent > 0) row.alive += 1;
          else row.dead += 1;
          byName.set(m.name, row);
        }
        const alive = monsters.filter((m) => m.hpCurrent > 0).length;
        objective = {
          total: monsters.length,
          alive,
          dead: monsters.length - alive,
          monsters: [...byName.values()],
        };
      }
    }
    questById.set(link.questId, {
      id: q.id,
      title: q.title,
      description: q.description,
      status: q.status as QuestStatus,
      progress: q.progress,
      roles: [link.role as QuestNpcRole],
      locationId: q.locationId,
      locationName: q.location?.name ?? null,
      objective,
    });
  }
  const quests = [...questById.values()];

  const inventory = (await itemRepository.listByOwnerId({ kind: 'npc', id: npcId })).map((item) => ({
    id: item.id,
    name: item.name,
    catalogKey: item.catalogKey,
    quantity: item.quantity,
    description: item.description,
  }));

  const acquaintances = await listNpcAcquaintancesDetailed(npcId);

  const openKnowledge = await listNpcKnowledgeForAgent(npcId, {
    reveal: KnowledgeReveal.open,
    campaignId,
  });
  const knowledge = openKnowledge
    .filter((k) => typeof k.content === 'string' && k.content.trim())
    .map((k) => ({
      title: k.title,
      content: k.content as string,
    }));

  const checkRows = await listNpcKnowledgeForAgent(npcId, {
    reveal: KnowledgeReveal.check,
    campaignId,
    passedCheck,
  });
  const checkKnowledge = checkRows.map((k) => ({
    id: k.id,
    title: k.title,
    dc: k.dc,
    skillHint: k.skillHint,
    content: typeof k.content === 'string' && k.content.trim() ? k.content : null,
  }));

  let closedWorld: IClosedWorld | null = null;
  if (!campaign.allowWorldExpansion) {
    const [allNpcs, allLocations] = await Promise.all([
      listNpcsByCampaign(campaignId),
      listLocationsByCampaign(campaignId),
    ]);
    closedWorld = {
      npcs: allNpcs.map((n) => ({ name: n.name, title: n.title })),
      // Секретные места не раскрываем NPC через общий список.
      locations: allLocations.filter((l) => !l.isSecret).map((l) => ({ name: l.name, kind: l.kind })),
    };
  }

  return {
    allowWorldExpansion: campaign.allowWorldExpansion,
    closedWorld,
    npc: {
      id: npc.id,
      name: npc.name,
      title: npc.title,
      appearance: npc.appearance,
      personality: npc.personality,
      speech: npc.speech,
      habits: npc.habits,
      attitude: npc.attitude,
      shopSpecialtyKey: npc.shopSpecialtyKey,
    },
    player: {
      id: player.id,
      name: player.name,
    },
    relation: {
      score: relation.score,
      stance: relation.stance,
      note: relation.note,
    },
    memories,
    aboutMeMemories,
    acquaintances,
    knowledge,
    checkKnowledge,
    clock: {
      dayIndex: campaign.dayIndex,
      timeOfDay: campaign.timeOfDay,
    },
    arrivalTitle: arrivalTitle?.trim() || null,
    npcCoinsCp: npc.coinsCp,
    quests,
    inventory,
  };
};
