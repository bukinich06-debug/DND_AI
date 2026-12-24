import type { IBuyFromShopInput } from '../types';

export const validateBuyFromShop = (input: IBuyFromShopInput) => {
  if (!input.playerId?.trim()) throw new Error('playerId обязателен.');
  if (!input.npcId?.trim()) throw new Error('npcId обязателен.');
  if (!Array.isArray(input.items) || input.items.length < 1)
    throw new Error('items должен содержать хотя бы один товар.');

  for (const line of input.items) {
    if (typeof line?.itemId !== 'string' || !line.itemId.trim()) throw new Error('itemId обязателен.');
    if (!Number.isInteger(line.quantity) || line.quantity < 1)
      throw new Error('quantity должно быть положительным целым числом.');
  }
};
