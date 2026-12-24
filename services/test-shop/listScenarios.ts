'use server';

import { getSpecialtyByKey } from '@/domain/shop/specialty';
import { isDevToolsEnabled } from '@/domain/shared';
import { loadPresets, type ITestShopScenariosResult } from '@/domain/test-shop';

export const listScenarios = async (): Promise<ITestShopScenariosResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  return {
    scenarios: loadPresets().map((preset) => {
      const specialty = getSpecialtyByKey(preset.specialtyKey);
      return {
        id: preset.id,
        name: preset.name,
        description: preset.description,
        specialtyKey: specialty.key,
        specialtyName: specialty.name,
        playerCoinsCp: preset.playerCoinsCp,
        coinsCp: preset.playerCoinsCp,
        itemsCount: preset.emptyStock ? 0 : specialty.catalogKeys.length,
        emptyStock: preset.emptyStock,
      };
    }),
  };
};
