import { loadCatalog } from '../loadCatalog';
import type { IMonsterCatalogEntry } from '../types';

export const splitNumberedName = (name: string): { base: string; suffix: string } => {
  const trimmed = name.trim();
  const match = trimmed.match(/^(.*?)(?:\s+(\d+))$/);
  if (!match) return { base: trimmed, suffix: '' };
  return { base: match[1].trim(), suffix: ` ${match[2]}` };
};

/** Ищет вид монстра по display-имени («Гоблин 3»), key или alias. */
export const findCatalogEntryByName = (displayName: string): IMonsterCatalogEntry | null => {
  const { base } = splitNumberedName(displayName);
  const needle = base.trim().toLowerCase();
  if (!needle) return null;

  const catalog = loadCatalog();
  return (
    catalog.find((m) => m.key.toLowerCase() === needle) ??
    catalog.find((m) => m.name.toLowerCase() === needle) ??
    catalog.find((m) => m.nameCases.nom.toLowerCase() === needle) ??
    catalog.find((m) => m.aliases.some((alias) => alias.toLowerCase() === needle)) ??
    null
  );
};
