'use server';

import { createCampaignFromScenario } from '@/data/scenario';
import { validateCreatePlayer } from '@/domain/player';
import {
  buildScenarioPlayer,
  getScenarioByKey,
  validateScenario,
  type IImportScenarioResult,
  type IScenario,
} from '@/domain/scenario';

interface IImportScenarioInput {
  /** Ключ встроенного сценария из domain/scenario/data. */
  scenarioKey?: unknown;
  /** Либо сам JSON сценария. */
  scenario?: unknown;
}

/**
 * Создаёт новую кампанию из сценария.
 * Тело: { scenarioKey } — встроенный сценарий, { scenario } — JSON сценария, либо сам JSON сценария целиком.
 */
export const importScenario = async (body: unknown): Promise<IImportScenarioResult> => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Тело запроса должно быть объектом.');
  const input = body as IImportScenarioInput & Record<string, unknown>;

  if (input.scenarioKey !== undefined && input.scenario !== undefined)
    throw new Error('Укажите либо scenarioKey, либо scenario, но не оба.');

  return create(resolveScenario(input, body));
};

const resolveScenario = (input: IImportScenarioInput, body: unknown): IScenario => {
  if (input.scenarioKey !== undefined) {
    if (typeof input.scenarioKey !== 'string' || !input.scenarioKey.trim())
      throw new Error('scenarioKey должен быть непустой строкой.');
    // Встроенный сценарий уже проверен валидатором при загрузке.
    return getScenarioByKey(input.scenarioKey.trim());
  }
  return validateScenario(input.scenario !== undefined ? input.scenario : body);
};

const create = async (scenario: IScenario) => {
  const sheet = buildScenarioPlayer(scenario.player);
  validateCreatePlayer({
    ...sheet,
    campaignId: 'scenario',
    initiativeBonus: sheet.initiativeBonus ?? null,
    features: null,
    spells: null,
    portraitUrl: null,
  });
  return createCampaignFromScenario(scenario);
};
