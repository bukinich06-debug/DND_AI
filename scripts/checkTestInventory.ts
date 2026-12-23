import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCatalogItemByKey } from '@/domain/item';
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

console.log(`ok: ${loaded.length} test inventory presets (overloaded weight ≈ ${totalWeight} lb)`);
