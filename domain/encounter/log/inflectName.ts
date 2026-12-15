import { findCatalogNameCases, splitNumberedName, type TNameCase } from '@/domain/monster';

const VELAR = 'гкх';
const HUSHING = 'жшщчц';
const SOFT_INS = 'кгхжшщч';

const capFirst = (value: string) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : value);

const lowerFirst = (value: string) => (value ? value.charAt(0).toLowerCase() + value.slice(1) : value);

const inflectHeuristic = (name: string, nameCase: TNameCase): string => {
  if (!name) return name;

  const last = name.slice(-1).toLowerCase();
  const last2 = name.slice(-2).toLowerCase();

  if ('оиуэю'.includes(last) && last !== 'я') return name;

  if (last === 'а') {
    const stem = name.slice(0, -1);
    const prev = stem.slice(-1).toLowerCase();
    const genEnd = VELAR.includes(prev) || HUSHING.includes(prev) ? 'и' : 'ы';
    const insEnd = HUSHING.includes(prev) ? 'ей' : 'ой';
    const forms: Record<TNameCase, string> = {
      nom: name,
      gen: stem + genEnd,
      dat: `${stem}е`,
      acc: `${stem}у`,
      ins: stem + insEnd,
      pre: `${stem}е`,
    };
    return forms[nameCase];
  }

  if (last === 'я') {
    const stem = name.slice(0, -1);
    const forms: Record<TNameCase, string> = {
      nom: name,
      gen: `${stem}и`,
      dat: `${stem}е`,
      acc: `${stem}ю`,
      ins: `${stem}ей`,
      pre: `${stem}е`,
    };
    return forms[nameCase];
  }

  if (last2 === 'ий') {
    const stem = name.slice(0, -2);
    const forms: Record<TNameCase, string> = {
      nom: name,
      gen: `${stem}ия`,
      dat: `${stem}ию`,
      acc: `${stem}ия`,
      ins: `${stem}ием`,
      pre: `${stem}ии`,
    };
    return forms[nameCase];
  }

  if (last === 'ь') {
    const stem = name.slice(0, -1);
    const forms: Record<TNameCase, string> = {
      nom: name,
      gen: `${stem}я`,
      dat: `${stem}ю`,
      acc: `${stem}я`,
      ins: `${stem}ем`,
      pre: `${stem}е`,
    };
    return forms[nameCase];
  }

  const insEnd = HUSHING.includes(last) ? 'ем' : 'ом';
  const forms: Record<TNameCase, string> = {
    nom: name,
    gen: `${name}а`,
    dat: `${name}у`,
    acc: `${name}а`,
    ins: name + insEnd,
    pre: `${name}е`,
  };
  return forms[nameCase];
};

export const inflectName = (displayName: string, nameCase: TNameCase): string => {
  const { suffix } = splitNumberedName(displayName);
  const cases = findCatalogNameCases(displayName);
  if (cases) return `${cases[nameCase]}${suffix}`;
  const { base } = splitNumberedName(displayName);
  return `${inflectHeuristic(base, nameCase)}${suffix}`;
};

export const formatName = (displayName: string, nameCase: TNameCase, place: 'start' | 'mid'): string => {
  const inflected = inflectName(displayName, nameCase);
  const fromCatalog = findCatalogNameCases(displayName) != null;
  if (!fromCatalog) return inflected;
  return place === 'start' ? capFirst(inflected) : lowerFirst(inflected);
};

export const capSentence = (value: string): string => capFirst(value.trim());

export const inflectAdj = (adj: string, nameCase: 'ins' | 'gen'): string => {
  const lower = adj.toLowerCase();
  if (lower.endsWith('ое')) {
    const stem = adj.slice(0, -2);
    return nameCase === 'ins' ? `${stem}ым` : `${stem}ого`;
  }
  if (lower.endsWith('ая')) {
    const stem = adj.slice(0, -2);
    return `${stem}ой`;
  }
  if (lower.endsWith('ий') || lower.endsWith('ый') || lower.endsWith('ой')) {
    const stem = adj.slice(0, -2);
    const prev = stem.slice(-1).toLowerCase();
    const insEnd = SOFT_INS.includes(prev) ? 'им' : 'ым';
    return nameCase === 'ins' ? stem + insEnd : `${stem}ого`;
  }
  return adj;
};

const NOUN_FORMS: Record<string, { ins: string; gen: string }> = {
  меч: { ins: 'мечом', gen: 'меча' },
  лук: { ins: 'луком', gen: 'лука' },
  арбалет: { ins: 'арбалетом', gen: 'арбалета' },
  секира: { ins: 'секирой', gen: 'секиры' },
  скимитар: { ins: 'скимитаром', gen: 'скимитара' },
  копьё: { ins: 'копьём', gen: 'копья' },
  копье: { ins: 'копьём', gen: 'копья' },
  атака: { ins: 'атакой', gen: 'атаки' },
};

const inflectNoun = (noun: string, nameCase: 'ins' | 'gen'): string => {
  const known = NOUN_FORMS[noun.toLowerCase()];
  if (known) return known[nameCase];
  return inflectName(noun, nameCase);
};

export const inflectWeapon = (weapon: string, nameCase: 'ins' | 'gen'): string => {
  const parts = weapon.trim().split(/\s+/);
  if (parts.length === 1) return inflectNoun(parts[0], nameCase);
  const noun = parts[parts.length - 1];
  const adjs = parts.slice(0, -1).map((adj) => inflectAdj(adj, nameCase));
  return `${adjs.join(' ')} ${inflectNoun(noun, nameCase)}`;
};

export const isRangedWeaponName = (name: string | undefined): boolean => Boolean(name && /лук|арбалет/i.test(name));
