export const finishesDowned = (entry: { finishesDowned?: boolean } | null | undefined): boolean =>
  entry?.finishesDowned === true;
