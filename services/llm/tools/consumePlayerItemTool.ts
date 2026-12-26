import { db } from '@/data/shared';
import { consumeOneItem, findPlayerItemToConsume, parseOptionalId } from './consumePlayerItem';
import type { ILlmTool, IToolContext } from './types';

interface IArgs {
  itemId: string | null;
  catalogKey: string | null;
}

const parseArgs = (args: unknown): IArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы расхода предмета обязательны.');
  const raw = args as Record<string, unknown>;
  const itemId = parseOptionalId(raw.itemId, 'itemId');
  const catalogKey = parseOptionalId(raw.catalogKey, 'catalogKey');
  if (!itemId && !catalogKey) throw new Error('Укажи itemId или catalogKey предмета.');
  return { itemId, catalogKey };
};

const refuse = (error: string) => ({ ok: false as const, error });

export const consumePlayerItemTool: ILlmTool = {
  name: 'consume_player_item',
  description:
    'Тратит 1 шт. расходуемого предмета из инвентаря игрока: предмет используется или подкладывается и исчезает, на пол не падает. Укажи itemId (из search_player_items) или catalogKey (например ratBait). Если предмета у игрока нет, вернёт ok: false. Для броска предмета на пол используй drop_item.',
  parameters: {
    type: 'object',
    properties: {
      itemId: { type: 'string', description: 'ID предмета у игрока из search_player_items' },
      catalogKey: { type: 'string', description: 'Ключ предмета в справочнике, например ratBait' },
    },
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);
    if (!ctx.playerId) return refuse('Игрок не определён.');
    const playerId = ctx.playerId;

    if (ctx.passedCheck && !ctx.passedCheck.passed) return refuse('Проверка игрока провалена: предмет не потрачен.');

    return db.$transaction(async (tx) => {
      const item = await findPlayerItemToConsume(tx, ctx.campaignId, playerId, parsed);
      if (!item) return refuse('Такого предмета нет в инвентаре игрока, тратить нечего.');
      const left = await consumeOneItem(tx, item);
      return { ok: true as const, itemId: item.id, name: item.name, catalogKey: item.catalogKey, consumed: 1, left };
    });
  },
};
