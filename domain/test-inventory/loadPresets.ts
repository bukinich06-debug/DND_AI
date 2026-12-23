import emptyBag from './data/emptyBag.json';
import fullPack from './data/fullPack.json';
import overloaded from './data/overloaded.json';
import type { ITestInventoryPreset } from './types';
import { assertUniqueIds, validatePreset } from './validatePreset';

const FILES: Array<{ fileName: string; raw: unknown }> = [
  { fileName: 'emptyBag.json', raw: emptyBag },
  { fileName: 'fullPack.json', raw: fullPack },
  { fileName: 'overloaded.json', raw: overloaded },
];

let cache: ITestInventoryPreset[] | null = null;

export const loadPresets = (): ITestInventoryPreset[] => {
  if (cache) return cache;

  const presets = FILES.map(({ fileName, raw }) => validatePreset(raw, fileName));
  assertUniqueIds(presets);
  cache = presets;
  return cache;
};

export const getPresetById = (id: string): ITestInventoryPreset => {
  const preset = loadPresets().find((entry) => entry.id === id);
  if (!preset) throw new Error('Сценарий не найден.');
  return preset;
};
