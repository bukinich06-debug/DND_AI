import hostileGuard from './data/hostileGuard.json';
import innkeeper from './data/innkeeper.json';
import merchant from './data/merchant.json';
import questGiver from './data/questGiver.json';
import stranger from './data/stranger.json';
import type { ITestNpcChatPreset } from './types';
import { assertUniqueIds, validatePreset } from './validatePreset';

const FILES: Array<{ fileName: string; raw: unknown }> = [
  { fileName: 'innkeeper.json', raw: innkeeper },
  { fileName: 'hostileGuard.json', raw: hostileGuard },
  { fileName: 'merchant.json', raw: merchant },
  { fileName: 'questGiver.json', raw: questGiver },
  { fileName: 'stranger.json', raw: stranger },
];

let cache: ITestNpcChatPreset[] | null = null;

export const loadPresets = (): ITestNpcChatPreset[] => {
  if (cache) return cache;

  const presets = FILES.map(({ fileName, raw }) => validatePreset(raw, fileName));
  assertUniqueIds(presets);
  cache = presets;
  return cache;
};

export const getPresetById = (id: string): ITestNpcChatPreset => {
  const preset = loadPresets().find((entry) => entry.id === id);
  if (!preset) throw new Error('Пресет не найден.');
  return preset;
};
