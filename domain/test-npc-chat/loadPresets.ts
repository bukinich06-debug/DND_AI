import branArmorer from './data/branArmorer.json';
import friendlyInnkeeper from './data/friendlyInnkeeper.json';
import hostileBandit from './data/hostileBandit.json';
import martaInnkeeper from './data/martaInnkeeper.json';
import secretMerchant from './data/secretMerchant.json';
import suspiciousGuard from './data/suspiciousGuard.json';
import type { INpcChatPreset } from './types';
import { assertUniqueIds, validatePreset } from './validation/validatePreset';

const FILES: Array<{ fileName: string; raw: unknown }> = [
  { fileName: 'friendlyInnkeeper.json', raw: friendlyInnkeeper },
  { fileName: 'suspiciousGuard.json', raw: suspiciousGuard },
  { fileName: 'secretMerchant.json', raw: secretMerchant },
  { fileName: 'hostileBandit.json', raw: hostileBandit },
  { fileName: 'martaInnkeeper.json', raw: martaInnkeeper },
  { fileName: 'branArmorer.json', raw: branArmorer },
];

let cache: INpcChatPreset[] | null = null;

export const loadPresets = (): INpcChatPreset[] => {
  if (cache) return cache;

  const presets = FILES.map(({ fileName, raw }) => validatePreset(raw, fileName));
  assertUniqueIds(presets);
  cache = presets;
  return cache;
};

export const getPresetById = (id: string): INpcChatPreset => {
  const preset = loadPresets().find((entry) => entry.id === id);
  if (!preset) throw new Error('Сценарий не найден.');
  return preset;
};
