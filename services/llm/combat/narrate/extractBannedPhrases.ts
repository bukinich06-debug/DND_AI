import { NARRATOR_BANNED_PHRASES } from './styleSamples';

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[«»""„]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokens = (text: string): string[] => normalize(text).split(' ').filter((t) => t.length > 2);

/** Короткие цепочки слов из недавних реплик — чтобы модель не копировала их. */
export const extractBannedPhrases = (recentLines: string[] | undefined, limit = 24): string[] => {
  const banned = new Set<string>(NARRATOR_BANNED_PHRASES.map((p) => p.toLowerCase()));

  for (const line of recentLines ?? []) {
    const words = tokens(line);
    if (words.length === 0) continue;

    const opening = words.slice(0, Math.min(6, words.length)).join(' ');
    if (opening) banned.add(opening);

    for (let i = 0; i < words.length - 2; i += 1) {
      banned.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    }
    for (let i = 0; i < words.length - 3; i += 1) {
      banned.add(`${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}`);
    }
  }

  return [...banned].slice(0, limit);
};
