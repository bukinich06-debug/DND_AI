import { db } from '@/data/shared';
import type { ILlmTool, IToolContext } from './types';

interface IArgs {
  itemId: string;
  quantity: number;
}

const parseArgs = (args: unknown): IArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы передачи предмета обязательны.');
  const raw = args as Record<string, unknown>;
  if (typeof raw.itemId !== 'string' || !raw.itemId.trim()) throw new Error('itemId обязателен.');
  let quantity = 1;
  if (raw.quantity !== undefined && raw.quantity !== null) {
    if (typeof raw.quantity !== 'number' || !Number.isInteger(raw.quantity) || raw.quantity < 1)
      throw new Error('quantity должен быть целым числом от 1.');
    quantity = raw.quantity;
  }
  return { itemId: raw.itemId.trim(), quantity };
};

const refuse = (error: string) => ({ ok: false as const, error });

export const giveNpcItemToPlayerTool: ILlmTool = {
  name: 'give_item_to_player',
  description:
    'Передаёт предмет из инвентаря текущего NPC игроку, с которым он говорит. itemId бери из раздела «Твой инвентарь» в снимке NPC. quantity по умолчанию 1; если у NPC больше, остаток остаётся у него. Вызывай только когда NPC по сюжету или сделке действительно отдаёт предмет (например, Марта отдаёт «Крысиный яд», Корин отдаёт «Пахучую подкормку»). Подтверждай передачу в речи только после ok: true.',
  parameters: {
    type: 'object',
    properties: {
      itemId: { type: 'string', description: 'ID предмета из инвентаря этого NPC' },
      quantity: { type: 'integer', description: 'Сколько штук передать, по умолчанию 1' },
    },
    required: ['itemId'],
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);
    if (!ctx.npcId) return refuse('Передавать предмет может только NPC в диалоге.');
    if (!ctx.playerId) return refuse('Игрок не определён.');

    const npcId = ctx.npcId;
    const playerId = ctx.playerId;

    return db.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { id: playerId }, select: { campaignId: true } });
      if (!player || player.campaignId !== ctx.campaignId) return refuse('Игрок не найден в этой кампании.');

      const item = await tx.item.findUnique({ where: { id: parsed.itemId } });
      if (!item || item.campaignId !== ctx.campaignId || item.npcId !== npcId)
        return refuse('Такого предмета нет в инвентаре этого NPC.');
      if (parsed.quantity > item.quantity)
        return refuse(`У NPC только ${item.quantity} шт. предмета «${item.name}», передать ${parsed.quantity} нельзя.`);

      let playerItemId: string;
      const stack = item.catalogKey
        ? await tx.item.findFirst({
            where: { playerId, catalogKey: item.catalogKey, equipSlot: null, id: { not: item.id } },
          })
        : null;

      if (parsed.quantity === item.quantity && !stack) {
        await tx.item.update({
          where: { id: item.id },
          data: { npcId: null, playerId, locationId: null, equipSlot: null },
        });
        playerItemId = item.id;
      } else {
        if (parsed.quantity === item.quantity) await tx.item.delete({ where: { id: item.id } });
        else await tx.item.update({ where: { id: item.id }, data: { quantity: item.quantity - parsed.quantity } });

        if (stack) {
          await tx.item.update({ where: { id: stack.id }, data: { quantity: stack.quantity + parsed.quantity } });
          playerItemId = stack.id;
        } else {
          const created = await tx.item.create({
            data: {
              campaignId: item.campaignId,
              name: item.name,
              kind: item.kind,
              rarity: item.rarity,
              description: item.description,
              weight: item.weight,
              valueCp: item.valueCp,
              quantity: parsed.quantity,
              catalogKey: item.catalogKey,
              isMagical: item.isMagical,
              properties: item.properties ?? undefined,
              playerId,
            },
          });
          playerItemId = created.id;
        }
      }

      return {
        ok: true as const,
        itemId: playerItemId,
        name: item.name,
        catalogKey: item.catalogKey,
        quantity: parsed.quantity,
        npcLeft: item.quantity - parsed.quantity,
      };
    });
  },
};
