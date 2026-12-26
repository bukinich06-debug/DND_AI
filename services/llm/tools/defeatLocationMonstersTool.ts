import { db } from '@/data/shared';
import { consumeOneItem, findPlayerItemToConsume, parseOptionalId, type IConsumeSpec } from './consumePlayerItem';
import type { ILlmTool, IToolContext } from './types';

interface IArgs {
  monsterIds: string[] | null;
  consume: IConsumeSpec | null;
}

const parseArgs = (args: unknown): IArgs => {
  const raw = args && typeof args === 'object' ? (args as Record<string, unknown>) : {};
  let monsterIds: string[] | null = null;
  if (raw.monsterIds !== undefined && raw.monsterIds !== null) {
    if (!Array.isArray(raw.monsterIds) || raw.monsterIds.some((id) => typeof id !== 'string' || !id.trim()))
      throw new Error('monsterIds должен быть массивом id монстров.');
    monsterIds = (raw.monsterIds as string[]).map((id) => id.trim());
    if (monsterIds.length === 0) monsterIds = null;
  }
  const itemId = parseOptionalId(raw.consumeItemId, 'consumeItemId');
  const catalogKey = parseOptionalId(raw.consumeItemCatalogKey, 'consumeItemCatalogKey');
  return { monsterIds, consume: itemId || catalogKey ? { itemId, catalogKey } : null };
};

const refuse = (error: string) => ({ ok: false as const, error });

export const defeatLocationMonstersTool: ILlmTool = {
  name: 'defeat_location_monsters',
  description:
    'Помечает монстров текущей локации игрока убитыми без боя (hpCurrent = 0), например после того, как игрок успешно и незаметно отравил их еду. Без monsterIds убивает всех живых монстров локации, иначе только указанных (id из monstersHere.alive). Если передан consumeItemId или consumeItemCatalogKey (например ratPoison), тратит 1 шт. этого предмета из инвентаря игрока; если предмета нет, ничего не меняется. Отказ, если идёт бой, в локации нет живых монстров или провалена проверка игрока. Вызывай только после успешной проверки.',
  parameters: {
    type: 'object',
    properties: {
      monsterIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'ID живых монстров текущей локации из monstersHere.alive. Без этого поля убиваются все живые.',
      },
      consumeItemId: { type: 'string', description: 'ID расходуемого предмета игрока из search_player_items' },
      consumeItemCatalogKey: {
        type: 'string',
        description: 'Ключ расходуемого предмета в справочнике, например ratPoison',
      },
    },
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);
    if (!ctx.playerId) return refuse('Игрок не определён.');
    const playerId = ctx.playerId;

    if (ctx.passedCheck && !ctx.passedCheck.passed)
      return refuse('Проверка игрока провалена: монстры не побеждены, предмет не потрачен.');

    return db.$transaction(async (tx) => {
      const player = await tx.player.findUnique({
        where: { id: playerId },
        select: { campaignId: true, locationId: true },
      });
      if (!player || player.campaignId !== ctx.campaignId) return refuse('Игрок не найден в этой кампании.');
      if (!player.locationId) return refuse('У игрока нет текущей локации.');

      const activeCombat = await tx.encounter.findFirst({
        where: { campaignId: ctx.campaignId, status: 'active' },
        select: { id: true },
      });
      if (activeCombat) return refuse('Сейчас идёт бой: внебоевое устранение монстров недоступно.');

      const alive = await tx.monsterInstance.findMany({
        where: { campaignId: ctx.campaignId, locationId: player.locationId, hpCurrent: { gt: 0 } },
        orderBy: { name: 'asc' },
      });
      if (alive.length === 0) return refuse('В текущей локации нет живых монстров.');

      let targets = alive;
      if (parsed.monsterIds) {
        const aliveIds = new Set(alive.map((m) => m.id));
        const missing = parsed.monsterIds.filter((id) => !aliveIds.has(id));
        if (missing.length > 0) return refuse(`Среди живых монстров текущей локации нет: ${missing.join(', ')}.`);
        targets = alive.filter((m) => parsed.monsterIds?.includes(m.id));
      }

      let consumed: { itemId: string; name: string; catalogKey: string | null; left: number } | null = null;
      if (parsed.consume) {
        const item = await findPlayerItemToConsume(tx, ctx.campaignId, playerId, parsed.consume);
        if (!item) return refuse('У игрока нет нужного расходуемого предмета, монстры не тронуты.');
        const left = await consumeOneItem(tx, item);
        consumed = { itemId: item.id, name: item.name, catalogKey: item.catalogKey, left };
      }

      await tx.monsterInstance.updateMany({
        where: { id: { in: targets.map((m) => m.id) } },
        data: { hpCurrent: 0 },
      });

      return {
        ok: true as const,
        locationId: player.locationId,
        defeated: targets.map((m) => ({ id: m.id, name: m.name, catalogKey: m.catalogKey })),
        aliveLeft: alive.length - targets.length,
        consumed,
      };
    });
  },
};
