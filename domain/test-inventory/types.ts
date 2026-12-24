import type { EquipSlot, ItemKind, ItemRarity } from '@/domain/shared';
import type { IItemProp } from '@/domain/item';

export interface ITestInventoryCatalogItem {
  key: string;
  quantity: number;
  equipSlot: EquipSlot | null;
}

export interface ITestInventoryCustomItem {
  name: string;
  kind: ItemKind;
  description: string;
  weight: number | null;
  valueCp: number | null;
  rarity: ItemRarity | null;
  isMagical: boolean;
  properties: IItemProp[] | null;
  quantity: number;
  equipSlot: EquipSlot | null;
}

export type ITestInventoryItem = ITestInventoryCatalogItem | ITestInventoryCustomItem;

export interface ITestInventoryPreset {
  id: string;
  name: string;
  description: string | null;
  coinsCp: number;
  items: ITestInventoryItem[];
}

export interface ITestInventoryListItem {
  id: string;
  name: string;
  description: string | null;
  coinsCp: number;
  itemsCount: number;
}

export interface ITestInventoryCatalogOption {
  key: string;
  name: string;
  kind: ItemKind;
}

export interface ITestInventoryScenariosResult {
  scenarios: ITestInventoryListItem[];
  catalog: ITestInventoryCatalogOption[];
}

export const isCatalogItem = (item: ITestInventoryItem): item is ITestInventoryCatalogItem => 'key' in item;
