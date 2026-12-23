import type { IAttackNarrationFact } from '../types';

export type TSampleOutcome = 'промах' | 'попадание' | 'смерть';

export const SAMPLE_OUTCOMES = ['промах', 'попадание', 'смерть'] as const;

export const resolveSampleOutcome = (fact: IAttackNarrationFact): TSampleOutcome => {
  if (fact.outcome === 'miss' || fact.outcome === 'nat1') return 'промах';
  if (fact.targetFate === 'dead') return 'смерть';
  return 'попадание';
};
