import { loadCatalog as loadItemCatalog } from '@/domain/item/catalog/loadCatalog';
import { loadCatalog } from '@/domain/monster';
import { DEFAULT_ENEMY_DISTANCE } from './constants';
import type { ITestEncounter, ITestEnemy, ITestHero } from './types';

const ID_RE = /^[a-z][a-zA-Z0-9]*$/;

const ALLOWED_SCENARIO = new Set(['id', 'name', 'description', 'enemies', 'hero']);
const ALLOWED_ENEMY = new Set(['monster', 'count', 'distance']);
const ALLOWED_HERO = new Set(['hp', 'level', 'items']);

const assertObject = (raw: unknown, where: string): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: должен быть объектом.`);
  return raw as Record<string, unknown>;
};

const assertAllowed = (row: Record<string, unknown>, allowed: Set<string>, where: string) => {
  for (const field of Object.keys(row)) {
    if (!allowed.has(field)) throw new Error(`${where}: запрещённое поле «${field}».`);
  }
};

const assertPositiveInt = (value: unknown, where: string, field: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1)
    throw new Error(`${where}: ${field} — целое ≥ 1.`);
  return value;
};

const monsterKeys = () => new Set(loadCatalog().map((entry) => entry.key));
const itemKeys = () => new Set(loadItemCatalog().map((entry) => entry.key));

const parseEnemy = (raw: unknown, where: string, index: number): ITestEnemy => {
  const path = `${where}.enemies[${index}]`;
  const row = assertObject(raw, path);
  assertAllowed(row, ALLOWED_ENEMY, path);

  if (typeof row.monster !== 'string' || !row.monster.trim()) throw new Error(`${path}: monster обязателен.`);
  const monster = row.monster.trim();
  if (!monsterKeys().has(monster)) throw new Error(`${path}: неизвестный монстр «${monster}».`);

  const count = row.count === undefined ? 1 : assertPositiveInt(row.count, path, 'count');

  let distance = DEFAULT_ENEMY_DISTANCE;
  if (row.distance !== undefined) {
    if (typeof row.distance !== 'number' || !Number.isInteger(row.distance) || row.distance < 0)
      throw new Error(`${path}: distance — целое ≥ 0.`);
    distance = row.distance;
  }

  return { monster, count, distance };
};

const parseHero = (raw: unknown, where: string): ITestHero => {
  const path = `${where}.hero`;
  const row = assertObject(raw, path);
  assertAllowed(row, ALLOWED_HERO, path);

  const hero: ITestHero = {};

  if (row.hp !== undefined) hero.hp = assertPositiveInt(row.hp, path, 'hp');

  if (row.level !== undefined) {
    if (typeof row.level !== 'number' || !Number.isInteger(row.level) || row.level < 1 || row.level > 20)
      throw new Error(`${path}: level — целое от 1 до 20.`);
    hero.level = row.level;
  }

  if (row.items !== undefined) {
    if (!Array.isArray(row.items)) throw new Error(`${path}: items — массив строк.`);
    const keys: string[] = [];
    const knownItems = itemKeys();
    for (let i = 0; i < row.items.length; i++) {
      const key = row.items[i];
      if (typeof key !== 'string' || !key.trim()) throw new Error(`${path}.items[${i}]: ключ предмета обязателен.`);
      const trimmed = key.trim();
      if (!knownItems.has(trimmed)) throw new Error(`${path}.items[${i}]: неизвестный предмет «${trimmed}».`);
      keys.push(trimmed);
    }
    hero.items = keys;
  }

  return hero;
};

export const validateScenario = (raw: unknown, fileName: string): ITestEncounter => {
  const where = fileName;
  const expectedId = fileName.replace(/\.json$/i, '');
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_SCENARIO, where);

  if (typeof row.id !== 'string' || !ID_RE.test(row.id))
    throw new Error(`${where}: id — латиница, с буквы, без пробелов и дефисов (например oneGoblin).`);
  if (row.id !== expectedId) throw new Error(`${where}: id должен совпадать с именем файла (${expectedId}).`);

  if (typeof row.name !== 'string' || !row.name.trim()) throw new Error(`${where}: name обязателен.`);

  let description: string | null = null;
  if (row.description !== undefined) {
    if (typeof row.description !== 'string' || !row.description.trim())
      throw new Error(`${where}: description — непустая строка, если указан.`);
    description = row.description.trim();
  }

  if (!Array.isArray(row.enemies) || row.enemies.length < 1) throw new Error(`${where}: enemies — непустой массив.`);
  const enemies = row.enemies.map((enemy, index) => parseEnemy(enemy, where, index));

  const hero = row.hero === undefined ? undefined : parseHero(row.hero, where);

  return {
    id: row.id,
    name: row.name.trim(),
    description,
    enemies,
    ...(hero ? { hero } : {}),
  };
};

export const assertUniqueIds = (scenarios: ITestEncounter[]) => {
  const seen = new Set<string>();
  for (const scenario of scenarios) {
    if (seen.has(scenario.id)) throw new Error(`Дублирующийся id сценария: ${scenario.id}.`);
    seen.add(scenario.id);
  }
};
