import {
  assertEquipConflicts,
  assertEquipOnItem,
  getCatalogItemByKey,
  validateItemProperties,
  type IItem,
  type IItemProp,
} from '@/domain/item';
import { loadCatalog as loadItemCatalog } from '@/domain/item/catalog/loadCatalog';
import { EquipSlot, ItemKind, ItemRarity } from '@/domain/shared';
import type {
  ITestInventoryCatalogItem,
  ITestInventoryCustomItem,
  ITestInventoryItem,
  ITestInventoryPreset,
} from './types';

const ID_RE = /^[a-z][a-zA-Z0-9]*$/;

const ALLOWED_PRESET = new Set(['id', 'name', 'description', 'coinsCp', 'items']);
const ALLOWED_CATALOG = new Set(['key', 'quantity', 'equipSlot']);
const ALLOWED_CUSTOM = new Set([
  'name',
  'kind',
  'description',
  'weight',
  'valueCp',
  'rarity',
  'isMagical',
  'properties',
  'quantity',
  'equipSlot',
]);

const kinds = new Set<string>(Object.values(ItemKind));
const rarities = new Set<string>(Object.values(ItemRarity));
const slots = new Set<string>(Object.values(EquipSlot));

const assertObject = (raw: unknown, where: string): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: должен быть объектом.`);
  return raw as Record<string, unknown>;
};

const assertAllowed = (row: Record<string, unknown>, allowed: Set<string>, where: string) => {
  for (const field of Object.keys(row)) {
    if (!allowed.has(field)) throw new Error(`${where}: запрещённое поле «${field}».`);
  }
};

const assertNonNegInt = (value: unknown, where: string, field: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    throw new Error(`${where}: ${field} — целое ≥ 0.`);
  return value;
};

const assertPositiveInt = (value: unknown, where: string, field: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1)
    throw new Error(`${where}: ${field} — целое ≥ 1.`);
  return value;
};

const itemKeys = () => new Set(loadItemCatalog().map((entry) => entry.key));

const parseEquipSlot = (value: unknown, where: string): EquipSlot | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !slots.has(value)) throw new Error(`${where}: неизвестный слот экипировки.`);
  return value as EquipSlot;
};

const parseQuantity = (value: unknown, where: string): number => {
  if (value === undefined) return 1;
  return assertPositiveInt(value, where, 'quantity');
};

const parseCatalogItem = (row: Record<string, unknown>, where: string): ITestInventoryCatalogItem => {
  assertAllowed(row, ALLOWED_CATALOG, where);

  if (typeof row.key !== 'string' || !row.key.trim()) throw new Error(`${where}: key обязателен.`);
  const key = row.key.trim();
  if (!itemKeys().has(key)) throw new Error(`${where}: неизвестный предмет «${key}».`);

  const quantity = parseQuantity(row.quantity, where);
  const equipSlot = parseEquipSlot(row.equipSlot, where);

  const entry = getCatalogItemByKey(key);
  assertEquipOnItem({
    kind: entry.kind,
    quantity,
    playerId: 'preset',
    equipSlot,
    properties: entry.properties,
  });

  return { key, quantity, equipSlot };
};

const parseCustomItem = (row: Record<string, unknown>, where: string): ITestInventoryCustomItem => {
  assertAllowed(row, ALLOWED_CUSTOM, where);

  if (typeof row.name !== 'string' || !row.name.trim()) throw new Error(`${where}: name обязателен.`);
  if (typeof row.kind !== 'string' || !kinds.has(row.kind)) throw new Error(`${where}: неизвестная категория.`);
  if (typeof row.description !== 'string' || !row.description.trim())
    throw new Error(`${where}: description обязателен.`);

  let weight: number | null = null;
  if (row.weight !== undefined) {
    if (row.weight !== null && (typeof row.weight !== 'number' || row.weight < 0))
      throw new Error(`${where}: weight — число ≥ 0 или null.`);
    weight = row.weight as number | null;
  }

  let valueCp: number | null = null;
  if (row.valueCp !== undefined) {
    if (row.valueCp !== null && (typeof row.valueCp !== 'number' || !Number.isInteger(row.valueCp) || row.valueCp < 0))
      throw new Error(`${where}: valueCp — целое ≥ 0 или null.`);
    valueCp = row.valueCp as number | null;
  }

  let rarity: ItemRarity | null = null;
  if (row.rarity !== undefined) {
    if (row.rarity !== null && (typeof row.rarity !== 'string' || !rarities.has(row.rarity)))
      throw new Error(`${where}: неизвестная редкость.`);
    rarity = row.rarity as ItemRarity | null;
  }

  if (row.isMagical !== undefined && typeof row.isMagical !== 'boolean')
    throw new Error(`${where}: isMagical — boolean.`);
  const isMagical = row.isMagical === undefined ? false : row.isMagical;

  let properties: IItemProp[] | null = null;
  if (row.properties !== undefined) {
    if (row.properties === null) {
      properties = null;
    } else {
      validateItemProperties(row.properties);
      properties = row.properties as IItemProp[];
    }
  }

  const quantity = parseQuantity(row.quantity, where);
  const equipSlot = parseEquipSlot(row.equipSlot, where);
  const kind = row.kind as ItemKind;

  assertEquipOnItem({
    kind,
    quantity,
    playerId: 'preset',
    equipSlot,
    properties,
  });

  return {
    name: row.name.trim(),
    kind,
    description: row.description.trim(),
    weight,
    valueCp,
    rarity,
    isMagical,
    properties,
    quantity,
    equipSlot,
  };
};

const parseItem = (raw: unknown, where: string, index: number): ITestInventoryItem => {
  const path = `${where}.items[${index}]`;
  const row = assertObject(raw, path);

  if ('key' in row) return parseCatalogItem(row, path);
  return parseCustomItem(row, path);
};

const assertNoEquipConflicts = (items: ITestInventoryItem[], where: string) => {
  const equipped: IItem[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.equipSlot) continue;

    const isCatalog = 'key' in item;
    const properties = isCatalog ? getCatalogItemByKey(item.key).properties : item.properties;
    const kind = isCatalog ? getCatalogItemByKey(item.key).kind : item.kind;
    const name = isCatalog ? item.key : item.name;

    try {
      assertEquipConflicts({ equipSlot: item.equipSlot, properties }, equipped);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      throw new Error(`${where}.items[${i}] («${name}»): ${text}`);
    }

    equipped.push({
      id: `preset-${i}`,
      campaignId: 'preset',
      name,
      kind,
      rarity: null,
      description: '',
      weight: null,
      valueCp: null,
      coinsCp: 0,
      quantity: item.quantity,
      catalogKey: isCatalog ? item.key : null,
      isMagical: false,
      properties,
      equipSlot: item.equipSlot,
      playerId: 'preset',
      npcId: null,
      locationId: null,
    });
  }
};

export const countPresetItems = (items: ITestInventoryItem[]): number =>
  items.reduce((sum, item) => sum + item.quantity, 0);

export const validatePreset = (raw: unknown, fileName: string): ITestInventoryPreset => {
  const where = fileName;
  const expectedId = fileName.replace(/\.json$/i, '');
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_PRESET, where);

  if (typeof row.id !== 'string' || !ID_RE.test(row.id))
    throw new Error(`${where}: id — латиница, с буквы, без пробелов и дефисов (например fullPack).`);
  if (row.id !== expectedId) throw new Error(`${where}: id должен совпадать с именем файла (${expectedId}).`);

  if (typeof row.name !== 'string' || !row.name.trim()) throw new Error(`${where}: name обязателен.`);

  let description: string | null = null;
  if (row.description !== undefined) {
    if (typeof row.description !== 'string' || !row.description.trim())
      throw new Error(`${where}: description — непустая строка, если указан.`);
    description = row.description.trim();
  }

  const coinsCp = assertNonNegInt(row.coinsCp, where, 'coinsCp');

  if (!Array.isArray(row.items)) throw new Error(`${where}: items — массив.`);
  const items = row.items.map((item, index) => parseItem(item, where, index));
  assertNoEquipConflicts(items, where);

  return {
    id: row.id,
    name: row.name.trim(),
    description,
    coinsCp,
    items,
  };
};

export const assertUniqueIds = (presets: ITestInventoryPreset[]) => {
  const seen = new Set<string>();
  for (const preset of presets) {
    if (seen.has(preset.id)) throw new Error(`Дублирующийся id пресета: ${preset.id}.`);
    seen.add(preset.id);
  }
};
