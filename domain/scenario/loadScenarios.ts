import dustyRoad from './data/dustyRoad.json';
import type { IScenario } from './types';
import { validateScenario } from './validation/validateScenario';

const FILES: unknown[] = [dustyRoad];

let cache: IScenario[] | null = null;

export const loadScenarios = (): IScenario[] => {
  if (cache) return cache;
  cache = FILES.map((raw) => validateScenario(raw));
  return cache;
};

export const getScenarioByKey = (key: string): IScenario => {
  const scenario = loadScenarios().find((entry) => entry.key === key);
  if (!scenario) throw new Error(`Сценарий «${key}» не найден.`);
  return scenario;
};
