import { getSpecialtyByKey } from '@/domain/shop/specialty';
import type { ITestShopPreset } from './types';

const ID_RE = /^[a-z][a-zA-Z0-9]*$/;

const ALLOWED_PRESET = new Set([
  'id',
  'name',
  'description',
  'specialtyKey',
  'playerCoinsCp',
  'emptyStock',
]);

const assertObject = (raw: unknown, where: string): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: должен быть объектом.`);
  return raw as Record<string, unknown>;
};

const assertAllowed = (row: Record<string, unknown>, allowed: Set<string>, where: string) => {
  for (const field of Object.keys(row)) {
    if (!allowed.has(field)) throw new Error(`${where}: запрещённое поле «${field}».`);
  }
};

const assertNonNegInt = (value: unknown, where: string, field: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    throw new Error(`${where}: ${field} — целое ≥ 0.`);
  return value;
};

export const validatePreset = (raw: unknown, fileName: string): ITestShopPreset => {
  const where = fileName;
  const expectedId = fileName.replace(/\.json$/i, '');
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_PRESET, where);

  if (typeof row.id !== 'string' || !ID_RE.test(row.id))
    throw new Error(`${where}: id — латиница, с буквы, без пробелов и дефисов (например weaponsmith).`);
  if (row.id !== expectedId) throw new Error(`${where}: id должен совпадать с именем файла (${expectedId}).`);

  if (typeof row.name !== 'string' || !row.name.trim()) throw new Error(`${where}: name обязателен.`);

  let description: string | null = null;
  if (row.description !== undefined) {
    if (typeof row.description !== 'string' || !row.description.trim())
      throw new Error(`${where}: description — непустая строка, если указан.`);
    description = row.description.trim();
  }

  if (typeof row.specialtyKey !== 'string' || !row.specialtyKey.trim())
    throw new Error(`${where}: specialtyKey обязателен.`);
  const specialtyKey = row.specialtyKey.trim();
  getSpecialtyByKey(specialtyKey);

  const playerCoinsCp = assertNonNegInt(row.playerCoinsCp, where, 'playerCoinsCp');

  if (typeof row.emptyStock !== 'boolean') throw new Error(`${where}: emptyStock — boolean.`);

  return {
    id: row.id,
    name: row.name.trim(),
    description,
    specialtyKey,
    playerCoinsCp,
    emptyStock: row.emptyStock,
  };
};

export const assertUniqueIds = (presets: ITestShopPreset[]) => {
  const seen = new Set<string>();
  for (const preset of presets) {
    if (seen.has(preset.id)) throw new Error(`Дублирующийся id пресета: ${preset.id}.`);
    seen.add(preset.id);
  }
};
