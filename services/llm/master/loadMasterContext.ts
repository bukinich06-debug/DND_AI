import { listItemsByLocation } from '@/services/item/crud/listItemsByLocation';
import { getCampaign } from '@/services/campaign/crud/getCampaign';
import { getPlayer } from '@/services/player/crud/getPlayer';
import { getPlayerLocation } from '@/services/player/location/getPlayerLocation';
import { loadLocationContext, type ILocationContext } from '@/services/location/loadLocationContext';
import type { IPlayerTravelState } from '@/domain/player';
import type { TimeOfDay } from '@/domain/shared';
import { db } from '@/data/shared';
import { itemRepository } from '@/data/item';
import { questRepository } from '@/data/quest';
import type { QuestStatus } from '@/domain/shared';
import { monsterInstanceRepository } from '@/data/monster';
import type { IClosedWorld } from '@/services/llm/shared/buildClosedWorldSection';

interface ILoadMasterContextParams {
  campaignId: string;
  playerId: string;
}

export interface IMasterContext {
  storySummary: string | null;
  world: ILocationContext;
  player: {
    id: string;
    name: string;
    hpMax: number;
    hpCurrent: number;
    hpTemp: number;
    hitDie: string;
    hitDiceLeft: number;
    level: number;
    conditions: string[];
    exhaustionLevel: number;
    shortRestsToday: number;
  };
  itemsHere: Array<{
    id: string;
    name: string;
    kind: string;
    quantity: number;
    isMagical: boolean;
    rarity: string | null;
  }>;
  /** Монстры текущей локации: живые и убитые (hpCurrent <= 0). */
  monstersHere: {
    alive: Array<{ id: string; name: string; catalogKey: string; hpCurrent: number; hpMax: number }>;
    dead: Array<{ id: string; name: string; catalogKey: string; hpCurrent: number; hpMax: number; status: 'убит' }>;
  };
  /** Инвентарь игрока: мастер видит его на любом ходу, в том числе после броска проверки. */
  playerInventory: Array<{
    id: string;
    name: string;
    catalogKey: string | null;
    quantity: number;
    equipSlot: string | null;
  }>;
  /** Доступные и активные квесты кампании с этапом прохождения. */
  quests: Array<{
    id: string;
    title: string;
    status: QuestStatus;
    progress: string | null;
    locationId: string | null;
  }>;
  travel: IPlayerTravelState | null;
  clock: {
    dayIndex: number;
    timeOfDay: TimeOfDay;
  };
  npcs: Array<{ name: string; title: string | null; location: string | null; shopSpecialtyKey: string | null }>;
  /** Списки мира для закрытого сценария; null, если саморасширение включено. */
  closedWorld: IClosedWorld | null;
  lastEncounterResult: {
    victory: boolean;
    outcome?: 'victory' | 'captured' | 'defeat' | 'fled' | 'abandoned';
    defeated: string[];
    survivors: string[];
    defeatedMonsters: Array<{ name: string; catalogKey: string }>;
    capturedBy?: string[];
    leftEnemies?: Array<{ name: string; catalogKey: string }>;
    heroSurvived?: boolean;
    heroFate?: 'dead' | 'stable' | 'revived';
  } | null;
}

export const loadMasterContext = async ({
  campaignId,
  playerId,
}: ILoadMasterContextParams): Promise<IMasterContext> => {
  if (!campaignId.trim()) throw new Error('campaignId обязателен.');
  if (!playerId.trim()) throw new Error('playerId обязателен.');

  const world = await loadLocationContext({ campaignId, playerId });
  const [
    player,
    itemsHere,
    monstersHere,
    loc,
    campaign,
    allNpcs,
    npcLocations,
    lastEncounter,
    playerItems,
    campaignQuests,
    story,
  ] = await Promise.all([
    getPlayer(playerId),
    listItemsByLocation(world.playerHere.id),
    monsterInstanceRepository.listByLocationId(world.playerHere.id),
    getPlayerLocation({ campaignId, playerId }),
    getCampaign(campaignId),
    db.npc.findMany({ where: { campaignId }, select: { id: true, name: true, title: true, shopSpecialtyKey: true } }),
    db.npcLocation.findMany({ where: { npc: { campaignId } }, select: { npcId: true, locationId: true, role: true } }),
    db.encounter.findFirst({
      where: { campaignId, status: 'ended' },
      orderBy: { id: 'desc' },
      include: { logs: { orderBy: { createdAt: 'desc' }, take: 1 } },
    }),
    itemRepository.listByPlayerId(playerId),
    questRepository.listByCampaignId(campaignId),
    db.campaign.findUnique({ where: { id: campaignId }, select: { storySummary: true } }),
  ]);

  if (player.campaignId !== campaignId) throw new Error('Игрок не принадлежит этой кампании.');

  const npcLocationMap = new Map(npcLocations.map((nl) => [nl.npcId, { locationId: nl.locationId, role: nl.role }]));

  const locations = await db.location.findMany({
    where: { id: { in: Array.from(new Set(npcLocations.map((nl) => nl.locationId))) } },
    select: { id: true, name: true },
  });
  const locationMap = new Map(locations.map((loc) => [loc.id, loc.name]));

  const npcs = allNpcs.map((npc) => {
    const nloc = npcLocationMap.get(npc.id);
    return {
      name: npc.name,
      title: npc.title,
      location: nloc ? (locationMap.get(nloc.locationId) ?? null) : null,
      shopSpecialtyKey: npc.shopSpecialtyKey,
    };
  });

  let lastEncounterResult = null;
  if (lastEncounter && lastEncounter.logs.length > 0) {
    const lastLog = lastEncounter.logs[0];
    if (lastLog.meta && typeof lastLog.meta === 'object') {
      const meta = lastLog.meta as {
        victory?: boolean;
        outcome?: 'victory' | 'captured' | 'defeat' | 'fled' | 'abandoned';
        defeated?: string[];
        survivors?: string[];
        defeatedMonsters?: Array<{ name: string; catalogKey: string }>;
        capturedBy?: string[];
        leftEnemies?: Array<{ name: string; catalogKey: string }>;
        heroSurvived?: boolean;
        heroFate?: 'dead' | 'stable' | 'revived';
      };
      if (
        meta.victory !== undefined &&
        meta.defeated !== undefined &&
        meta.survivors !== undefined &&
        meta.defeatedMonsters !== undefined
      ) {
        lastEncounterResult = {
          victory: meta.victory,
          outcome: meta.outcome,
          defeated: meta.defeated,
          survivors: meta.survivors,
          defeatedMonsters: meta.defeatedMonsters,
          capturedBy: meta.capturedBy,
          leftEnemies: meta.leftEnemies,
          heroSurvived: meta.heroSurvived,
          heroFate: meta.heroFate,
        };
      }
    }
  }

  let closedWorld: IClosedWorld | null = null;
  if (!campaign.allowWorldExpansion) {
    const allLocations = await db.location.findMany({
      where: { campaignId },
      select: { name: true, kind: true },
    });
    closedWorld = {
      npcs: allNpcs.map((n) => ({ name: n.name, title: n.title })),
      locations: allLocations.map((l) => ({ name: l.name, kind: l.kind })),
    };
  }

  return {
    storySummary: story?.storySummary ?? null,
    closedWorld,
    world,
    player: {
      id: player.id,
      name: player.name,
      hpMax: player.hpMax,
      hpCurrent: player.hpCurrent,
      hpTemp: player.hpTemp,
      hitDie: player.hitDie,
      hitDiceLeft: player.hitDiceLeft,
      level: player.level,
      conditions: player.conditions,
      exhaustionLevel: player.exhaustionLevel,
      shortRestsToday: player.shortRestDayIndex === campaign.dayIndex ? player.shortRestsToday : 0,
    },
    itemsHere: itemsHere.map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      quantity: item.quantity,
      isMagical: item.isMagical,
      rarity: item.rarity,
    })),
    monstersHere: {
      alive: monstersHere
        .filter((m) => m.hpCurrent > 0)
        .map((m) => ({ id: m.id, name: m.name, catalogKey: m.catalogKey, hpCurrent: m.hpCurrent, hpMax: m.hpMax })),
      dead: monstersHere
        .filter((m) => m.hpCurrent <= 0)
        .map((m) => ({
          id: m.id,
          name: m.name,
          catalogKey: m.catalogKey,
          hpCurrent: m.hpCurrent,
          hpMax: m.hpMax,
          status: 'убит' as const,
        })),
    },
    playerInventory: playerItems.map((item) => ({
      id: item.id,
      name: item.name,
      catalogKey: item.catalogKey,
      quantity: item.quantity,
      equipSlot: item.equipSlot,
    })),
    quests: campaignQuests
      .filter((q) => q.status === 'available' || q.status === 'active')
      .map((q) => ({
        id: q.id,
        title: q.title,
        status: q.status,
        progress: q.progress,
        locationId: q.locationId,
      })),
    travel: loc.travel,
    clock: {
      dayIndex: campaign.dayIndex,
      timeOfDay: campaign.timeOfDay,
    },
    npcs,
    lastEncounterResult,
  };
};
