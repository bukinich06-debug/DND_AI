import type { IEncounterLog } from '../types';

const isLeftOut = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false;
  const row = value as { kind?: unknown; reason?: unknown };
  return row.kind === 'out' && row.reason === 'left';
};

export const logsHaveEnemyLeft = (logs: IEncounterLog[]): boolean => {
  for (const log of logs) {
    const meta = log.meta;
    if (!meta || typeof meta !== 'object') continue;
    const row = meta as { kind?: unknown; reason?: unknown; events?: unknown };
    if (isLeftOut(row)) return true;
    if (row.kind !== 'monster_turn' || !Array.isArray(row.events)) continue;
    if (row.events.some(isLeftOut)) return true;
  }
  return false;
};
