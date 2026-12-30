import { db } from '@/data/shared';
import { isTurnTraceEnabled } from './turnTrace';

/** Компактный снимок состояния БД для сравнения до и после хода. */
export interface ITurnStateSnapshot {
  player: {
    id: string;
    locationId: string | null;
    locationName: string | null;
    coinsCp: number;
    hpCurrent: number;
  } | null;
  quests: Array<{ id: string; title: string; status: string; progress: string | null }>;
  playerItems: Array<{ catalogKey: string | null; name: string; quantity: number }>;
  monstersHere: Array<{ id: string; name: string; hpCurrent: number; hpMax: number }>;
  activeEncounter: { id: string; status: string; round: number } | null;
}

/**
 * Снимает состояние БД. Вызывать только при isTurnTraceEnabled();
 * при выключенном флаге сразу возвращает null без запросов в БД.
 */
export const snapshotTurnState = async (campaignId: string, playerId: string): Promise<ITurnStateSnapshot | null> => {
  if (!isTurnTraceEnabled()) return null;
  try {
    const player = await db.player.findUnique({
      where: { id: playerId },
      select: {
        id: true,
        locationId: true,
        coinsCp: true,
        hpCurrent: true,
        location: { select: { name: true } },
      },
    });

    const [quests, items, monsters, encounter] = await Promise.all([
      db.quest.findMany({
        where: { campaignId },
        select: { id: true, title: true, status: true, progress: true },
        orderBy: { title: 'asc' },
      }),
      db.item.findMany({
        where: { playerId },
        select: { catalogKey: true, name: true, quantity: true },
        orderBy: { name: 'asc' },
      }),
      player?.locationId
        ? db.monsterInstance.findMany({
            where: { campaignId, locationId: player.locationId },
            select: { id: true, name: true, hpCurrent: true, hpMax: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
      db.encounter.findFirst({
        where: { campaignId, status: 'active' },
        select: { id: true, status: true, round: true },
        orderBy: { round: 'desc' },
      }),
    ]);

    return {
      player: player
        ? {
            id: player.id,
            locationId: player.locationId,
            locationName: player.location?.name ?? null,
            coinsCp: player.coinsCp,
            hpCurrent: player.hpCurrent,
          }
        : null,
      quests: quests.map((q) => ({ id: q.id, title: q.title, status: String(q.status), progress: q.progress })),
      playerItems: items.map((i) => ({ catalogKey: i.catalogKey, name: i.name, quantity: i.quantity })),
      monstersHere: monsters.map((m) => ({ id: m.id, name: m.name, hpCurrent: m.hpCurrent, hpMax: m.hpMax })),
      activeEncounter: encounter
        ? { id: encounter.id, status: String(encounter.status), round: encounter.round }
        : null,
    };
  } catch {
    return null;
  }
};

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Возвращает только изменившиеся поля: для игрока по ключам { before, after },
 * для списков и боя { before, after }. Если ничего не изменилось, возвращает {}.
 */
export const diffTurnState = (
  before: ITurnStateSnapshot | null,
  after: ITurnStateSnapshot | null
): Record<string, unknown> | null => {
  if (!before || !after) return null;
  const changes: Record<string, unknown> = {};

  if (!same(before.player, after.player)) {
    const player: Record<string, unknown> = {};
    const keys = ['id', 'locationId', 'locationName', 'coinsCp', 'hpCurrent'] as const;
    for (const key of keys) {
      const b = before.player ? before.player[key] : null;
      const a = after.player ? after.player[key] : null;
      if (!same(b, a)) player[key] = { before: b, after: a };
    }
    changes.player = player;
  }

  for (const key of ['quests', 'playerItems', 'monstersHere', 'activeEncounter'] as const) {
    if (!same(before[key], after[key])) changes[key] = { before: before[key], after: after[key] };
  }

  return changes;
};
