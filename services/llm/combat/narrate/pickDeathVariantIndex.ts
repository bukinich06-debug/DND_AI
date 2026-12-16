import type { TNarrationFact } from './types';

const DEATHISH = /насмерть|умира|мерт|гасн|мама|мольб|хрип|кров/i;

/** Чередует сценарии смерти по числу уже сказанных мрачных реплик. */
export const pickDeathVariantIndex = (recentLines: string[] | undefined, facts: TNarrationFact[]): number => {
  const recentDeathish = (recentLines ?? []).filter((line) => DEATHISH.test(line)).length;
  const hasDeathFact = facts.some(
    (fact) =>
      (fact.kind === 'attack' && fact.targetFate === 'dead') ||
      (fact.kind === 'death_save' && fact.isDead) ||
      (fact.kind === 'out' && (fact.reason === 'death' || fact.reason === 'hp'))
  );
  return hasDeathFact ? recentDeathish : recentDeathish + facts.length;
};
