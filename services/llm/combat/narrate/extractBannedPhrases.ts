import { NARRATOR_BANNED_PHRASES } from './styleSamples';

const normalize = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[«»""„]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokens = (text: string): string[] => normalize(text).split(' ').filter((t) => t.length > 2);

const addNgrams = (target: Set<string>, words: string[], size: number) => {
  for (let i = 0; i <= words.length - size; i += 1) {
    target.add(words.slice(i, i + size).join(' '));
  }
};

/** Часто повторяющиеся биграммы между репликами — в бан целиком. */
const addRepeatedBigrams = (target: Set<string>, lines: string[]) => {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const words = tokens(line);
    const seenInLine = new Set<string>();
    for (let i = 0; i < words.length - 1; i += 1) {
      const bigram = `${words[i]} ${words[i + 1]}`;
      if (seenInLine.has(bigram)) continue;
      seenInLine.add(bigram);
      counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
    }
  }
  for (const [bigram, count] of counts) {
    if (count >= 2) target.add(bigram);
  }
};

/**
 * Базовые штампы всегда + куски из недавних реплик.
 * Базу не обрезаем: иначе анти-повтор вытесняет запрет «ключица»/«воздух».
 */
export const extractBannedPhrases = (recentLines: string[] | undefined, recentLimit = 40): string[] => {
  const base = NARRATOR_BANNED_PHRASES.map((p) => p.toLowerCase());
  const fromRecent = new Set<string>();
  const lines = recentLines ?? [];

  addRepeatedBigrams(fromRecent, lines);

  for (const line of lines) {
    const words = tokens(line);
    if (words.length === 0) continue;

    const opening = words.slice(0, Math.min(8, words.length)).join(' ');
    if (opening) fromRecent.add(opening);
    const closing = words.slice(Math.max(0, words.length - 6)).join(' ');
    if (closing && closing !== opening) fromRecent.add(closing);

    addNgrams(fromRecent, words, 3);
    addNgrams(fromRecent, words, 4);
  }

  const recent = [...fromRecent].filter((p) => !base.includes(p)).slice(0, recentLimit);
  return [...base, ...recent];
};
