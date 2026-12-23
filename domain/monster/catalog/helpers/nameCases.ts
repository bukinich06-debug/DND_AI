import type { INameCases, TNameCase } from '../types';
import { findCatalogEntryByName, splitNumberedName } from './findEntryByName';

export { splitNumberedName } from './findEntryByName';

export const findCatalogNameCases = (displayName: string): INameCases | null =>
  findCatalogEntryByName(displayName)?.nameCases ?? null;

export const inflectCatalogName = (displayName: string, nameCase: TNameCase): string | null => {
  const cases = findCatalogNameCases(displayName);
  if (!cases) return null;
  const { suffix } = splitNumberedName(displayName);
  return `${cases[nameCase]}${suffix}`;
};
