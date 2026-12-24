import apothecary from './data/apothecary.json';
import armorer from './data/armorer.json';
import emptyShop from './data/emptyShop.json';
import generalGoods from './data/generalGoods.json';
import poorPlayer from './data/poorPlayer.json';
import weaponsmith from './data/weaponsmith.json';
import type { ITestShopPreset } from './types';
import { assertUniqueIds, validatePreset } from './validatePreset';

const FILES: Array<{ fileName: string; raw: unknown }> = [
  { fileName: 'weaponsmith.json', raw: weaponsmith },
  { fileName: 'armorer.json', raw: armorer },
  { fileName: 'apothecary.json', raw: apothecary },
  { fileName: 'generalGoods.json', raw: generalGoods },
  { fileName: 'poorPlayer.json', raw: poorPlayer },
  { fileName: 'emptyShop.json', raw: emptyShop },
];

let cache: ITestShopPreset[] | null = null;

export const loadPresets = (): ITestShopPreset[] => {
  if (cache) return cache;

  const presets = FILES.map(({ fileName, raw }) => validatePreset(raw, fileName));
  assertUniqueIds(presets);
  cache = presets;
  return cache;
};

export const getPresetById = (id: string): ITestShopPreset => {
  const preset = loadPresets().find((entry) => entry.id === id);
  if (!preset) throw new Error('Сценарий не найден.');
  return preset;
};
