import { db } from '@/data/shared';
import { consumeOneItem, findPlayerItemToConsume, parseOptionalId, type IConsumeSpec } from './consumePlayerItem';
import type { ILlmTool, IToolContext } from './types';

interface IArgs {
  questId: string;
  progress: string;
  consume: IConsumeSpec | null;
}

const PROGRESS_MAX_LENGTH = 64;

const parseArgs = (args: unknown): IArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы продвижения квеста обязательны.');
  const raw = args as Record<string, unknown>;
  if (typeof raw.questId !== 'string' || !raw.questId.trim()) throw new Error('questId обязателен.');
  if (typeof raw.progress !== 'string' || !raw.progress.trim()) throw new Error('progress обязателен.');
  const progress = raw.progress.trim();
  if (progress.length > PROGRESS_MAX_LENGTH) throw new Error('progress должен быть коротким ключом этапа.');
  const itemId = parseOptionalId(raw.consumeItemId, 'consumeItemId');
  const catalogKey = parseOptionalId(raw.consumeItemCatalogKey, 'consumeItemCatalogKey');
  return {
    questId: raw.questId.trim(),
    progress,
    consume: itemId || catalogKey ? { itemId, catalogKey } : null,
  };
};

const refuse = (questId: string, error: string) => ({ ok: false as const, questId, error });

export const advanceQuestProgressTool: ILlmTool = {
  name: 'advance_quest_progress',
  description:
    'Записывает этап прохождения квеста (progress), например poisoned, когда игрок незаметно подсыпал «Крысиный яд» в еду крыс, или bait_placed, когда игрок подложил крысам «Пахучую подкормку». questId бери из списка quests в снимке. Если передан consumeItemId или consumeItemCatalogKey (например ratPoison или ratBait), тратит 1 шт. этого предмета из инвентаря игрока; если предмета нет, этап не записывается. Если квест был available, он становится active. HP монстров не меняется: крысы не умирают сразу после яда. Отказ, если идёт бой, проверка игрока провалена или квест уже выполнен или провален. Вызывай только после успешной проверки или если действие удалось без проверки.',
  parameters: {
    type: 'object',
    properties: {
      questId: { type: 'string', description: 'ID квеста из списка quests в снимке' },
      progress: { type: 'string', description: 'Короткий ключ этапа, например poisoned или bait_placed' },
      consumeItemId: { type: 'string', description: 'ID расходуемого предмета игрока из playerInventory' },
      consumeItemCatalogKey: {
        type: 'string',
        description: 'Ключ расходуемого предмета в справочнике, например ratPoison или ratBait',
      },
    },
    required: ['questId', 'progress'],
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);
    if (!ctx.playerId) return refuse(parsed.questId, 'Игрок не определён.');
    const playerId = ctx.playerId;

    if (ctx.passedCheck && !ctx.passedCheck.passed)
      return refuse(parsed.questId, 'Проверка игрока провалена: этап квеста не записан, предмет не потрачен.');

    return db.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { id: playerId }, select: { campaignId: true } });
      if (!player || player.campaignId !== ctx.campaignId)
        return refuse(parsed.questId, 'Игрок не найден в этой кампании.');

      const activeCombat = await tx.encounter.findFirst({
        where: { campaignId: ctx.campaignId, status: 'active' },
        select: { id: true },
      });
      if (activeCombat) return refuse(parsed.questId, 'Сейчас идёт бой: этап квеста вне боя записать нельзя.');

      const quest = await tx.quest.findUnique({ where: { id: parsed.questId } });
      if (!quest || quest.campaignId !== ctx.campaignId)
        return refuse(parsed.questId, 'Квест не найден в этой кампании.');
      if (quest.status === 'done' || quest.status === 'failed')
        return refuse(parsed.questId, 'Квест уже выполнен или провален: этап менять нельзя.');

      if (quest.progress === parsed.progress) {
        return {
          ok: true as const,
          questId: quest.id,
          title: quest.title,
          status: quest.status,
          previousProgress: quest.progress,
          progress: quest.progress,
          consumed: null,
          note: 'Этот этап у квеста уже записан, предмет повторно не потрачен.',
        };
      }

      let consumed: { itemId: string; name: string; catalogKey: string | null; left: number } | null = null;
      if (parsed.consume) {
        const item = await findPlayerItemToConsume(tx, ctx.campaignId, playerId, parsed.consume);
        if (!item) return refuse(parsed.questId, 'У игрока нет нужного расходуемого предмета, этап квеста не записан.');
        const left = await consumeOneItem(tx, item);
        consumed = { itemId: item.id, name: item.name, catalogKey: item.catalogKey, left };
      }

      const nextStatus = quest.status === 'available' ? 'active' : quest.status;
      const updated = await tx.quest.updateMany({
        where: { id: quest.id, campaignId: ctx.campaignId, status: quest.status },
        data: { progress: parsed.progress, status: nextStatus },
      });
      if (updated.count !== 1) throw new Error('Статус квеста изменился во время записи этапа, повтори попытку.');

      return {
        ok: true as const,
        questId: quest.id,
        title: quest.title,
        previousStatus: quest.status,
        status: nextStatus,
        previousProgress: quest.progress,
        progress: parsed.progress,
        consumed,
      };
    });
  },
};
