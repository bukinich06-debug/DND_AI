import { itemRepository } from '@/data/item';
import { catalogToCreateItem, getCatalogItemByKey, type IItem } from '@/domain/item';
import { EquipSlot, ItemKind } from '@/domain/shared';
import { DEFAULT_HERO_ITEMS, DEFAULT_TEST_HERO, type ITestHero } from '@/domain/test-encounters';
import { createItem } from '@/services/item/crud/createItem';
import { equipItem } from '@/services/item/equip/equipItem';
import { updatePlayer } from '@/services/player/crud/updatePlayer';

const slotForItem = (item: IItem) => {
  if (item.kind === ItemKind.armor) return EquipSlot.armor;
  if (item.kind === ItemKind.shield) return EquipSlot.offHand;
  if (item.kind === ItemKind.weapon) {
    if (item.properties?.some((prop) => prop.type === 'ranged')) return EquipSlot.ranged;
    return EquipSlot.mainHand;
  }
  return null;
};

const grantAndEquip = async (campaignId: string, playerId: string, keys: string[]) => {
  const existing = await itemRepository.listByPlayerId(playerId);
  for (const item of existing) await itemRepository.delete(item.id);

  for (const key of keys) {
    const entry = getCatalogItemByKey(key);
    const created = await createItem(
      catalogToCreateItem({
        entry,
        campaignId,
        playerId,
        quantity: 1,
      })
    );
    const slot = slotForItem(created);
    if (slot) await equipItem({ itemId: created.id, slot });
  }
};

export const restoreHero = async (playerId: string, campaignId: string, hero?: ITestHero) => {
  const hpMax = hero?.hp ?? DEFAULT_TEST_HERO.hpMax;
  const level = hero?.level ?? DEFAULT_TEST_HERO.level;
  const items = hero?.items ?? [...DEFAULT_HERO_ITEMS];

  await updatePlayer(playerId, {
    level,
    hpMax,
    hpCurrent: hpMax,
    hpTemp: 0,
    dead: false,
    isStable: false,
    conditions: [],
    exhaustionLevel: 0,
    deathSaveSuccess: 0,
    deathSaveFail: 0,
    hitDiceLeft: level,
  });

  await grantAndEquip(campaignId, playerId, items);
};
