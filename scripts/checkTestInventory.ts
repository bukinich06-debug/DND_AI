import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertEquipOnItem,
  getCatalogItemByKey,
  occupantsToUnequip,
  searchItemCatalog,
  type IItem,
} from '@/domain/item';
import { EquipSlot } from '@/domain/shared';
import { assertUniqueIds, countPresetItems, isCatalogItem, loadPresets, validatePreset } from '@/domain/test-inventory';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

const mustFail = (run: () => unknown, needle: string, message: string) => {
  try {
    run();
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    assert(text.includes(needle), `${message}: ожидалось «${needle}», получено «${text}»`);
    return;
  }
  throw new Error(message);
};

const mustPass = (run: () => unknown, message: string) => {
  try {
    run();
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}: ${text}`);
  }
};

const stubItem = (
  partial: Partial<IItem> & Pick<IItem, 'id' | 'name' | 'kind' | 'equipSlot' | 'properties'>
): IItem => ({
  campaignId: 'test',
  rarity: null,
  description: '',
  weight: null,
  valueCp: null,
  coinsCp: 0,
  quantity: 1,
  catalogKey: null,
  isMagical: false,
  playerId: 'player',
  npcId: null,
  locationId: null,
  ...partial,
});

const dir = join(process.cwd(), 'domain/test-inventory/data');
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .sort();

if (files.length === 0) throw new Error('domain/test-inventory/data: нет JSON-пресетов.');

const fromDisk = files.map((fileName) => {
  const rawText = readFileSync(join(dir, fileName), 'utf8');
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new Error(`${fileName}: некорректный JSON.`);
  }
  return validatePreset(raw, fileName);
});

assertUniqueIds(fromDisk);

const loaded = loadPresets();
const loadedIds = new Set(loaded.map((preset) => preset.id));

for (const preset of fromDisk) {
  if (!loadedIds.has(preset.id)) throw new Error(`${preset.id}.json не импортирован в loadPresets.`);
}

if (loaded.length !== fromDisk.length) throw new Error('Число пресетов в loader не совпадает с файлами в data/.');

const emptyBag = loaded.find((preset) => preset.id === 'emptyBag');
assert(emptyBag, 'есть emptyBag');
assert(emptyBag?.coinsCp === 0, 'emptyBag: 0 монет');
assert(emptyBag?.items.length === 0, 'emptyBag: 0 предметов');
assert(countPresetItems(emptyBag?.items ?? []) === 0, 'emptyBag: itemsCount 0');

const fullPack = loaded.find((preset) => preset.id === 'fullPack');
assert(fullPack, 'есть fullPack');
assert((fullPack?.coinsCp ?? 0) > 0, 'fullPack: есть монеты');
assert((fullPack?.items.length ?? 0) > 0, 'fullPack: есть предметы');
assert(
  fullPack?.items.some((item) => isCatalogItem(item) && item.equipSlot === 'mainHand'),
  'fullPack: надето оружие ближнего боя'
);
assert(
  fullPack?.items.some((item) => isCatalogItem(item) && item.equipSlot === 'ranged'),
  'fullPack: надето оружие дальнего боя'
);
assert(
  fullPack?.items.some((item) => isCatalogItem(item) && item.equipSlot === 'armor'),
  'fullPack: надета броня'
);
assert(
  fullPack?.items.some((item) => isCatalogItem(item) && item.equipSlot === 'offHand'),
  'fullPack: надет щит'
);
assert(
  fullPack?.items.some((item) => isCatalogItem(item) && !item.equipSlot),
  'fullPack: есть предметы в сумке'
);
assert(
  fullPack?.items.some((item) => !isCatalogItem(item) && item.kind === 'key'),
  'fullPack: есть квестовый предмет'
);

const overloaded = loaded.find((preset) => preset.id === 'overloaded');
assert(overloaded, 'есть overloaded');
assert((overloaded?.coinsCp ?? 0) > 0, 'overloaded: есть монеты');

let totalWeight = 0;
for (const item of overloaded?.items ?? []) {
  const weight = isCatalogItem(item) ? getCatalogItemByKey(item.key).weight : item.weight;
  if (weight != null) totalWeight += weight * item.quantity;
}
assert(totalWeight > 120, `overloaded: вес ${totalWeight} должен быть > 120`);

mustFail(
  () => validatePreset({ id: 'bad', name: 'Пак', coinsCp: 0, items: [{ key: 'noSuchItem' }] }, 'bad.json'),
  'неизвестный предмет',
  'неизвестный предмет должен падать'
);

mustFail(
  () => validatePreset({ id: 'otherId', name: 'Пак', coinsCp: 0, items: [] }, 'emptyBag.json'),
  'совпадать с именем файла',
  'id должен совпадать с именем файла'
);

mustFail(
  () => validatePreset({ id: 'bad', coinsCp: 0, items: [] }, 'bad.json'),
  'name обязателен',
  'без name должен падать'
);

mustFail(
  () =>
    validatePreset(
      {
        id: 'bad',
        name: 'Пак',
        coinsCp: 0,
        items: [
          { key: 'longsword', equipSlot: 'mainHand' },
          { key: 'dagger', equipSlot: 'mainHand' },
        ],
      },
      'bad.json'
    ),
  'уже занят',
  'конфликт слотов должен падать'
);

mustFail(
  () =>
    validatePreset(
      {
        id: 'bad',
        name: 'Пак',
        coinsCp: 0,
        items: [{ key: 'longsword', equipSlot: 'armor' }],
      },
      'bad.json'
    ),
  'доспех',
  'неверный слот для оружия должен падать'
);

const greataxe = getCatalogItemByKey('greataxe');
const shield = getCatalogItemByKey('shield');
const dagger = getCatalogItemByKey('dagger');

mustPass(
  () =>
    assertEquipOnItem({
      kind: greataxe.kind,
      quantity: 1,
      playerId: 'player',
      equipSlot: EquipSlot.mainHand,
      properties: greataxe.properties,
    }),
  'двуручное оружие можно надеть в mainHand'
);

mustFail(
  () =>
    assertEquipOnItem({
      kind: greataxe.kind,
      quantity: 1,
      playerId: 'player',
      equipSlot: EquipSlot.offHand,
      properties: greataxe.properties,
    }),
  'основной руке',
  'двуручное оружие нельзя надеть в offHand'
);

mustFail(
  () =>
    validatePreset(
      {
        id: 'bad',
        name: 'Пак',
        coinsCp: 0,
        items: [{ key: 'greataxe', equipSlot: 'offHand' }],
      },
      'bad.json'
    ),
  'основной руке',
  'пресет с двуручным в offHand должен падать'
);

const offHandShield = stubItem({
  id: 'shield-1',
  name: shield.name,
  kind: shield.kind,
  equipSlot: EquipSlot.offHand,
  properties: shield.properties,
});
const mainHandDagger = stubItem({
  id: 'dagger-1',
  name: dagger.name,
  kind: dagger.kind,
  equipSlot: EquipSlot.mainHand,
  properties: dagger.properties,
});
const mainHandGreataxe = stubItem({
  id: 'axe-1',
  name: greataxe.name,
  kind: greataxe.kind,
  equipSlot: EquipSlot.mainHand,
  properties: greataxe.properties,
});

const unequipForTwoHanded = occupantsToUnequip({ equipSlot: EquipSlot.mainHand, properties: greataxe.properties }, [
  offHandShield,
  mainHandDagger,
]);
assert(
  unequipForTwoHanded.some((item) => item.id === 'shield-1') &&
    unequipForTwoHanded.some((item) => item.id === 'dagger-1'),
  'надевание двуручного в mainHand снимает обе руки'
);

const unequipForOffHand = occupantsToUnequip({ equipSlot: EquipSlot.offHand, properties: shield.properties }, [
  mainHandGreataxe,
]);
assert(
  unequipForOffHand.some((item) => item.id === 'axe-1'),
  'надевание в offHand снимает двуручное из mainHand'
);

const { items: catalogItems } = searchItemCatalog();
assert(catalogItems.length > 0, 'каталог предметов не пуст');
assert(
  catalogItems.every(
    (item) => typeof item.key === 'string' && typeof item.name === 'string' && typeof item.kind === 'string'
  ),
  'каталог отдаёт key/name/kind'
);

console.log(
  `ok: ${loaded.length} test inventory presets (overloaded weight ≈ ${totalWeight} lb, catalog ${catalogItems.length})`
);
