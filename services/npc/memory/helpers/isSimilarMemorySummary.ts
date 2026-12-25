const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** Очевидный дубль: тот же текст или один summary целиком входит в другой. */
export const isSimilarMemorySummary = (a: string, b: string) => {
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.includes(right) || right.includes(left);
};
