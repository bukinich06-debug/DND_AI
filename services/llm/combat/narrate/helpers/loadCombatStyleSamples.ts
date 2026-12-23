import { DAMAGE_TYPE_LABEL, parseDamageType } from '@/domain/combat';
import rawCatalog from '../data/combatStyleSamples.json';
import { SAMPLE_OUTCOMES, type TSampleOutcome } from './resolveSampleOutcome';
import { DEFAULT_WEAPON_CLASS } from './mapWeaponClass';

export interface IWeaponStyleSamples {
  промах: string[];
  попадание: string[];
  смерть: string[];
}

export interface IDamageTypeStyleEntry {
  damageType: string;
  weapons: Record<string, IWeaponStyleSamples>;
}

const REQUIRED_DAMAGE_TYPES = Object.values(DAMAGE_TYPE_LABEL);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string' && item.trim().length > 0);

const parseWeaponSamples = (raw: unknown, where: string): IWeaponStyleSamples => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error(`${where}: ожидается объект с полями промах/попадание/смерть.`);

  const row = raw as Record<string, unknown>;
  const keys = Object.keys(row);
  for (const key of keys) {
    if (!SAMPLE_OUTCOMES.includes(key as TSampleOutcome))
      throw new Error(`${where}: лишнее поле «${key}».`);
  }

  const result = {} as IWeaponStyleSamples;
  for (const outcome of SAMPLE_OUTCOMES) {
    const pool = row[outcome];
    if (!isStringArray(pool) || pool.length < 1)
      throw new Error(`${where}.${outcome}: нужен непустой массив строк.`);
    result[outcome] = pool.map((line) => line.trim());
  }

  return result;
};

export const validateCombatStyleSamples = (raw: unknown): IDamageTypeStyleEntry[] => {
  if (!Array.isArray(raw) || raw.length < 1)
    throw new Error('combatStyleSamples.json: верхний уровень — непустой массив.');

  const seen = new Set<string>();
  const entries: IDamageTypeStyleEntry[] = [];

  for (let index = 0; index < raw.length; index += 1) {
    const where = `combatStyleSamples.json[${index}]`;
    const row = raw[index];
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw new Error(`${where}: запись должна быть объектом.`);

    const damageType = (row as { damageType?: unknown }).damageType;
    const weaponsRaw = (row as { weapons?: unknown }).weapons;

    if (typeof damageType !== 'string' || !damageType.trim())
      throw new Error(`${where}: damageType обязателен.`);
    if (!parseDamageType(damageType))
      throw new Error(`${where}: неизвестный тип урона «${damageType}».`);

    const label = damageType.trim();
    if (seen.has(label)) throw new Error(`${where}: дубликат типа урона «${label}».`);
    seen.add(label);

    if (!weaponsRaw || typeof weaponsRaw !== 'object' || Array.isArray(weaponsRaw))
      throw new Error(`${where}: weapons — объект классов оружия.`);

    const weapons: Record<string, IWeaponStyleSamples> = {};
    for (const [weaponClass, samples] of Object.entries(weaponsRaw)) {
      if (!weaponClass.trim()) throw new Error(`${where}: пустой класс оружия.`);
      weapons[weaponClass] = parseWeaponSamples(samples, `${where}.weapons.${weaponClass}`);
    }

    if (!weapons[DEFAULT_WEAPON_CLASS])
      throw new Error(`${where}: нужен класс оружия «${DEFAULT_WEAPON_CLASS}».`);

    entries.push({ damageType: label, weapons });
  }

  for (const required of REQUIRED_DAMAGE_TYPES) {
    if (!seen.has(required))
      throw new Error(`combatStyleSamples.json: нет записи для типа урона «${required}».`);
  }

  return entries;
};

let cached: IDamageTypeStyleEntry[] | null = null;

export const loadCombatStyleSamples = (): IDamageTypeStyleEntry[] => {
  if (cached) return cached;
  cached = validateCombatStyleSamples(rawCatalog);
  return cached;
};

/** Сброс кэша — только для тестов. */
export const resetCombatStyleSamplesCache = () => {
  cached = null;
};

export const findWeaponSamples = (params: {
  damageType: string;
  weaponClass: string;
  catalog?: IDamageTypeStyleEntry[];
}): IWeaponStyleSamples | null => {
  const catalog = params.catalog ?? loadCombatStyleSamples();
  const label = damageTypeLabelSafe(params.damageType);
  const entry =
    catalog.find((item) => item.damageType === label) ??
    catalog.find((item) => item.damageType === DEFAULT_DAMAGE_FALLBACK);

  if (!entry) return null;

  return entry.weapons[params.weaponClass] ?? entry.weapons[DEFAULT_WEAPON_CLASS] ?? null;
};

const DEFAULT_DAMAGE_FALLBACK = DAMAGE_TYPE_LABEL.bludgeoning;

const damageTypeLabelSafe = (raw: string): string => {
  const parsed = parseDamageType(raw);
  if (!parsed) return raw.trim();
  return DAMAGE_TYPE_LABEL[parsed];
};
