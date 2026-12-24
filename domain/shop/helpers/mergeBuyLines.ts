import type { IBuyShopLine } from '../types';

/** Суммирует quantity по одинаковым itemId. */
export const mergeBuyLines = (items: IBuyShopLine[]): IBuyShopLine[] => {
  const byId = new Map<string, number>();

  for (const line of items) {
    const itemId = line.itemId.trim();
    byId.set(itemId, (byId.get(itemId) ?? 0) + line.quantity);
  }

  return [...byId.entries()].map(([itemId, quantity]) => ({ itemId, quantity }));
};
