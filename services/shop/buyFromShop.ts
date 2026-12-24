'use server';

import { itemRepository } from '@/data/item';
import { coinRepository } from '@/data/coins';
import { findStackItem, type IItem } from '@/domain/item';
import {
  mergeBuyLines,
  validateBuyFromShop,
  type IBuyFromShopInput,
  type IBuyFromShopResult,
  type IShopItem,
} from '@/domain/shop';
import { getNpc } from '@/services/npc/crud/getNpc';
import { getPlayer } from '@/services/player/crud/getPlayer';

const toShopItem = (item: IItem): IShopItem => ({
  id: item.id,
  catalogKey: item.catalogKey,
  name: item.name,
  kind: item.kind,
  description: item.description,
  quantity: item.quantity,
  priceCp: item.valueCp ?? 0,
  rarity: item.rarity,
  isMagical: item.isMagical,
  properties: item.properties,
  weight: item.weight,
});

export const buyFromShop = async (input: IBuyFromShopInput): Promise<IBuyFromShopResult> => {
  validateBuyFromShop(input);

  const [npc, player] = await Promise.all([getNpc(input.npcId), getPlayer(input.playerId)]);

  if (player.campaignId !== npc.campaignId) throw new Error('Игрок и NPC принадлежат разным кампаниям.');
  if (input.campaignId && input.campaignId !== npc.campaignId)
    throw new Error('campaignId не соответствует кампании NPC.');
  if (!npc.shopSpecialtyKey) throw new Error('NPC не является торговцем.');

  const lines = mergeBuyLines(input.items);
  const shopItems = await Promise.all(lines.map((line) => itemRepository.getById(line.itemId)));

  let totalCostCp = 0;
  const ready: Array<{ shopItem: IItem; quantity: number }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const shopItem = shopItems[i];

    if (!shopItem) throw new Error('Предмет не найден.');
    if (shopItem.npcId !== npc.id) throw new Error('Предмет не принадлежит этому торговцу.');
    if (!shopItem.valueCp || shopItem.valueCp <= 0) throw new Error('Предмет не имеет цены.');
    if (shopItem.quantity < line.quantity) throw new Error('Недостаточно предметов в наличии.');

    totalCostCp += shopItem.valueCp * line.quantity;
    ready.push({ shopItem, quantity: line.quantity });
  }

  if (player.coinsCp < totalCostCp) throw new Error('Недостаточно монет для покупки.');

  const coinResult = await coinRepository.transfer({
    from: { kind: 'player', id: player.id },
    to: { kind: 'npc', id: npc.id },
    amountCp: totalCostCp,
  });

  let playerInventory = await itemRepository.listByPlayerId(player.id);
  const bought: IShopItem[] = [];

  for (const { shopItem, quantity } of ready) {
    const stackTarget = shopItem.catalogKey ? findStackItem(playerInventory, shopItem.catalogKey) : null;

    let updatedPlayerItem: IItem;
    if (stackTarget) {
      updatedPlayerItem = await itemRepository.update(stackTarget.id, {
        quantity: stackTarget.quantity + quantity,
      });
      playerInventory = playerInventory.map((item) => (item.id === updatedPlayerItem.id ? updatedPlayerItem : item));
    } else {
      updatedPlayerItem = await itemRepository.create({
        campaignId: player.campaignId,
        name: shopItem.name,
        kind: shopItem.kind,
        rarity: shopItem.rarity,
        description: shopItem.description,
        weight: shopItem.weight,
        valueCp: shopItem.valueCp,
        quantity,
        catalogKey: shopItem.catalogKey,
        isMagical: shopItem.isMagical,
        properties: shopItem.properties,
        equipSlot: shopItem.equipSlot,
        playerId: player.id,
        locationId: null,
        npcId: null,
        coinsCp: 0,
      });
      playerInventory = [...playerInventory, updatedPlayerItem];
    }

    if (shopItem.quantity === quantity) await itemRepository.delete(shopItem.id);
    else await itemRepository.update(shopItem.id, { quantity: shopItem.quantity - quantity });

    bought.push(toShopItem(updatedPlayerItem));
  }

  return {
    ok: true,
    items: bought,
    item: bought[0],
    totalCostCp,
    playerCoinsCp: coinResult.fromCoinsCp,
    npcCoinsCp: coinResult.toCoinsCp,
  };
};
