'use server';

import { searchItemCatalog } from '@/domain/item';
import { isDevToolsEnabled } from '@/domain/shared';
import { countPresetItems, loadPresets, type ITestInventoryScenariosResult } from '@/domain/test-inventory';

export const listScenarios = async (): Promise<ITestInventoryScenariosResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const { items } = searchItemCatalog();

  return {
    scenarios: loadPresets().map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      coinsCp: preset.coinsCp,
      itemsCount: countPresetItems(preset.items),
    })),
    catalog: items.map(({ key, name, kind }) => ({ key, name, kind })),
  };
};
