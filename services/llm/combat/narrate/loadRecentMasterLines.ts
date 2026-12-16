import { encounterLogRepository } from '@/data/encounter';

const MAX_LINES = 8;

export const loadRecentMasterLines = async (encounterId: string): Promise<string[]> => {
  const logs = await encounterLogRepository.listByEncounterId(encounterId);
  const lines: string[] = [];

  for (let i = logs.length - 1; i >= 0 && lines.length < MAX_LINES; i -= 1) {
    const row = logs[i];
    const meta = row.meta;
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) continue;
    if ((meta as { kind?: unknown }).kind !== 'master_say') continue;
    const text = row.message?.trim();
    if (text) lines.push(text);
  }

  return lines.reverse();
};
