import { itemRepository } from '@/data/item';

export const clearOwnerItems = async (owner: { kind: 'player' | 'npc'; id: string }) => {
  const existing = await itemRepository.listByOwnerId(owner);
  for (const item of existing) await itemRepository.delete(item.id);
};
