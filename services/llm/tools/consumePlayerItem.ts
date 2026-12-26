import type { Prisma } from '@/generated/client';

export interface IConsumeSpec {
  itemId: string | null;
  catalogKey: string | null;
}

type Tx = Prisma.TransactionClient;

/** Находит предмет в инвентаре игрока по id или ключу справочника. */
export const findPlayerItemToConsume = async (tx: Tx, campaignId: string, playerId: string, spec: IConsumeSpec) => {
  if (spec.itemId) {
    const item = await tx.item.findUnique({ where: { id: spec.itemId } });
    if (!item || item.campaignId !== campaignId || item.playerId !== playerId) return null;
    if (spec.catalogKey && item.catalogKey !== spec.catalogKey) return null;
    return item;
  }
  if (spec.catalogKey) {
    return tx.item.findFirst({
      where: { campaignId, playerId, catalogKey: spec.catalogKey },
      orderBy: { equipSlot: 'asc' },
    });
  }
  return null;
};

/** Тратит 1 шт. предмета: уменьшает quantity или удаляет предмет, если он был последним. */
export const consumeOneItem = async (tx: Tx, item: { id: string; quantity: number }) => {
  if (item.quantity > 1) {
    await tx.item.update({ where: { id: item.id }, data: { quantity: item.quantity - 1 } });
    return item.quantity - 1;
  }
  await tx.item.delete({ where: { id: item.id } });
  return 0;
};

export const parseOptionalId = (value: unknown, name: string): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} должен быть непустой строкой.`);
  return value.trim();
};
