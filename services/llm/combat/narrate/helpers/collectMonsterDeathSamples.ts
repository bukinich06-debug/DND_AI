import { findCatalogEntryByName } from '@/domain/monster';
import type { TNarrationFact } from '../types';
import { pickStyleSamples, type IPickStyleSamplesOptions } from './pickStyleSamples';

export interface IMonsterDeathSampleBlock {
  monsterKey: string;
  monsterName: string;
  samples: string[];
}

const deadMonsterNames = (facts: readonly TNarrationFact[]): string[] => {
  const names: string[] = [];
  for (const fact of facts) {
    if (fact.kind === 'attack' && fact.targetFate === 'dead') names.push(fact.target);
    if (fact.kind === 'out' && (fact.reason === 'death' || fact.reason === 'hp')) names.push(fact.name);
  }
  return names;
};

/** Берёт 2–3 видовых примера смерти для первого опознанного погибшего монстра. */
export const collectMonsterDeathSamples = (
  facts: readonly TNarrationFact[],
  options: IPickStyleSamplesOptions = {}
): IMonsterDeathSampleBlock | null => {
  for (const name of deadMonsterNames(facts)) {
    const entry = findCatalogEntryByName(name);
    if (!entry || entry.deaths.length === 0) continue;
    const samples = pickStyleSamples(entry.deaths, options);
    if (samples.length === 0) continue;
    return {
      monsterKey: entry.key,
      monsterName: entry.name,
      samples,
    };
  }
  return null;
};

export const formatMonsterDeathSamplesForPrompt = (block: IMonsterDeathSampleBlock | null): string => {
  if (!block || block.samples.length === 0) return '';
  return block.samples
    .map((sample, index) => `${index + 1}. (${block.monsterName} / смерть) ${sample}`)
    .join('\n');
};
