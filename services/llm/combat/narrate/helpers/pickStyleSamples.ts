/** Случайный отбор 2–3 строк из пула (если строк ≤ 3 — берём все). */

export interface IPickStyleSamplesOptions {
  /** Возвращает число [0, 1). По умолчанию Math.random. */
  random?: () => number;
}

const shuffle = <T>(items: T[], random: () => number): T[] => {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = next[i];
    next[i] = next[j]!;
    next[j] = tmp!;
  }
  return next;
};

export const pickStyleSamples = (pool: readonly string[], options: IPickStyleSamplesOptions = {}): string[] => {
  const random = options.random ?? Math.random;
  if (pool.length === 0) return [];
  if (pool.length <= 3) return [...pool];

  const count = random() < 0.5 ? 2 : 3;
  return shuffle([...pool], random).slice(0, count);
};
