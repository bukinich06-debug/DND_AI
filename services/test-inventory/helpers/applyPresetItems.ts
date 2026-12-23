import { itemRepository } from '@/data/item';
import { catalogToCreateItem, getCatalogItemByKey, type ICreateItem } from '@/domain/item';
import { isCatalogItem, type ITestInventoryItem } from '@/domain/test-inventory';
import { createItem } from '@/services/item/crud/createItem';
import { equipItem } from '@/services/item/equip/equipItem';

const toCreate = (item: ITestInventoryItem, campaignId: string, playerId: string): ICreateItem => {
  if (isCatalogItem(item)) {
    const entry = getCatalogItemByKey(item.key);
    return catalogToCreateItem({
      entry,
      campaignId,
      playerId,
      quantity: item.quantity,
    });
  }

  return {
    campaignId,
    playerId,
    name: item.name,
    kind: item.kind,
    description: item.description,
    weight: item.weight,
    valueCp: item.valueCp,
    rarity: item.rarity,
    isMagical: item.isMagical,
    properties: item.properties,
    quantity: item.quantity,
    catalogKey: null,
    equipSlot: null,
    npcId: null,
    locationId: null,
  };
};

export const applyPresetItems = async (campaignId: string, playerId: string, items: ITestInventoryItem[]) => {
  const existing = await itemRepository.listByPlayerId(playerId);
  for (const item of existing) await itemRepository.delete(item.id);

  for (const entry of items) {
    const created = await createItem(toCreate(entry, campaignId, playerId));
    if (entry.equipSlot) await equipItem({ itemId: created.id, slot: entry.equipSlot });
  }
};
