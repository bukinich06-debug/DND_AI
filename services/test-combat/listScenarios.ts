'use server';

import { isDevToolsEnabled } from '@/domain/shared';
import { loadScenarios, type ITestEncounterListItem } from '@/domain/test-encounters';

export const listScenarios = async (): Promise<ITestEncounterListItem[]> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  return loadScenarios().map((scenario) => ({
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    enemies: scenario.enemies,
  }));
};
