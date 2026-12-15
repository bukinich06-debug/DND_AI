import type { IEncounterLog, IEncounterResult, TEncounterOutcome, THeroFate } from '../types';

const OUTCOMES: TEncounterOutcome[] = ['victory', 'captured', 'defeat', 'fled', 'abandoned'];
const HERO_FATES: THeroFate[] = ['dead', 'stable', 'revived'];

const asOutcome = (value: unknown): TEncounterOutcome | null => {
  if (typeof value !== 'string') return null;
  return OUTCOMES.includes(value as TEncounterOutcome) ? (value as TEncounterOutcome) : null;
};

const asStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
};

const asHeroFate = (value: unknown): THeroFate | undefined => {
  if (typeof value !== 'string') return undefined;
  return HERO_FATES.includes(value as THeroFate) ? (value as THeroFate) : undefined;
};

const asMonsterRefs = (value: unknown): IEncounterResult['defeatedMonsters'] => {
  if (!Array.isArray(value)) return [];
  const rows: IEncounterResult['defeatedMonsters'] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { name?: unknown; catalogKey?: unknown };
    if (typeof row.name !== 'string') continue;
    rows.push({
      name: row.name,
      catalogKey: typeof row.catalogKey === 'string' ? row.catalogKey : 'unknown',
    });
  }
  return rows;
};

export const parseEncounterOutcome = (logs: IEncounterLog[]): IEncounterResult | null => {
  for (let i = logs.length - 1; i >= 0; i -= 1) {
    const meta = logs[i].meta;
    if (!meta || typeof meta !== 'object') continue;
    const row = meta as Record<string, unknown>;
    const outcome = asOutcome(row.outcome);
    if (!outcome) continue;

    const heroFate = asHeroFate(row.heroFate);
    return {
      victory: Boolean(row.victory),
      outcome,
      defeated: asStringArray(row.defeated),
      survivors: asStringArray(row.survivors),
      defeatedMonsters: asMonsterRefs(row.defeatedMonsters),
      capturedBy: asStringArray(row.capturedBy),
      leftEnemies: asMonsterRefs(row.leftEnemies),
      ...(typeof row.heroSurvived === 'boolean' ? { heroSurvived: row.heroSurvived } : {}),
      ...(heroFate ? { heroFate } : {}),
    };
  }
  return null;
};
