import goblinPack from './data/goblinPack.json';
import hobgoblinAndWolf from './data/hobgoblinAndWolf.json';
import oneGoblin from './data/oneGoblin.json';
import type { ITestEncounter } from './types';
import { assertUniqueIds, validateScenario } from './validateScenario';

const FILES: Array<{ fileName: string; raw: unknown }> = [
  { fileName: 'goblinPack.json', raw: goblinPack },
  { fileName: 'hobgoblinAndWolf.json', raw: hobgoblinAndWolf },
  { fileName: 'oneGoblin.json', raw: oneGoblin },
];

let cache: ITestEncounter[] | null = null;

export const loadScenarios = (): ITestEncounter[] => {
  if (cache) return cache;

  const scenarios = FILES.map(({ fileName, raw }) => validateScenario(raw, fileName));
  assertUniqueIds(scenarios);
  cache = scenarios;
  return cache;
};

export const getScenarioById = (id: string): ITestEncounter => {
  const scenario = loadScenarios().find((entry) => entry.id === id);
  if (!scenario) throw new Error('Сценарий не найден.');
  return scenario;
};
