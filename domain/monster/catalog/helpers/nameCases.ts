import { loadCatalog } from '../loadCatalog';
import type { INameCases, TNameCase } from '../types';

export const splitNumberedName = (name: string): { base: string; suffix: string } => {
  const trimmed = name.trim();
  const match = trimmed.match(/^(.*?)(?:\s+(\d+))$/);
  if (!match) return { base: trimmed, suffix: '' };
  return { base: match[1].trim(), suffix: ` ${match[2]}` };
};

export const findCatalogNameCases = (displayName: string): INameCases | null => {
  const { base } = splitNumberedName(displayName);
  const catalog = loadCatalog();
  const needle = base.toLowerCase();
  const entry =
    catalog.find((m) => m.name.toLowerCase() === needle) ??
    catalog.find((m) => m.nameCases.nom.toLowerCase() === needle) ??
    null;
  return entry?.nameCases ?? null;
};

export const inflectCatalogName = (displayName: string, nameCase: TNameCase): string | null => {
  const cases = findCatalogNameCases(displayName);
  if (!cases) return null;
  const { suffix } = splitNumberedName(displayName);
  return `${cases[nameCase]}${suffix}`;
};
