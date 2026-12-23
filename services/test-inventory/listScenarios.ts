'use server';

import { isDevToolsEnabled } from '@/domain/shared';
import { countPresetItems, loadPresets, type ITestInventoryListItem } from '@/domain/test-inventory';

export const listScenarios = async (): Promise<{ scenarios: ITestInventoryListItem[] }> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  return {
    scenarios: loadPresets().map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      coinsCp: preset.coinsCp,
      itemsCount: countPresetItems(preset.items),
    })),
  };
};
