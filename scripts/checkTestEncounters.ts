import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertUniqueIds, loadScenarios, validateScenario } from '@/domain/test-encounters';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

const mustFail = (run: () => unknown, needle: string, message: string) => {
  try {
    run();
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    assert(text.includes(needle), `${message}: ожидалось «${needle}», получено «${text}»`);
    return;
  }
  throw new Error(message);
};

const dir = join(process.cwd(), 'domain/test-encounters/data');
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .sort();

if (files.length === 0) throw new Error('domain/test-encounters/data: нет JSON-сценариев.');

const fromDisk = files.map((fileName) => {
  const rawText = readFileSync(join(dir, fileName), 'utf8');
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new Error(`${fileName}: некорректный JSON.`);
  }
  return validateScenario(raw, fileName);
});

assertUniqueIds(fromDisk);

const loaded = loadScenarios();
const loadedIds = new Set(loaded.map((scenario) => scenario.id));

for (const scenario of fromDisk) {
  if (!loadedIds.has(scenario.id)) throw new Error(`${scenario.id}.json не импортирован в loadScenarios.`);
}

if (loaded.length !== fromDisk.length) throw new Error('Число сценариев в loader не совпадает с файлами в data/.');

const oneGoblin = loaded.find((scenario) => scenario.id === 'oneGoblin');
assert(oneGoblin, 'есть oneGoblin');
assert(oneGoblin?.enemies[0]?.monster === 'goblin', 'oneGoblin: goblin');
assert(oneGoblin?.enemies[0]?.count === 1, 'oneGoblin: count по умолчанию 1');
assert(oneGoblin?.enemies[0]?.distance === 30, 'oneGoblin: distance по умолчанию 30');

mustFail(
  () => validateScenario({ id: 'bad', name: 'Бой', enemies: [{ monster: 'noSuchMonster' }] }, 'bad.json'),
  'неизвестный монстр',
  'неизвестный монстр должен падать'
);

mustFail(
  () =>
    validateScenario(
      { id: 'bad', name: 'Бой', enemies: [{ monster: 'goblin' }], hero: { items: ['noSuchItem'] } },
      'bad.json'
    ),
  'неизвестный предмет',
  'неизвестный предмет должен падать'
);

mustFail(
  () => validateScenario({ id: 'otherId', name: 'Бой', enemies: [{ monster: 'goblin' }] }, 'oneGoblin.json'),
  'совпадать с именем файла',
  'id должен совпадать с именем файла'
);

mustFail(
  () => validateScenario({ id: 'bad', enemies: [{ monster: 'goblin' }] }, 'bad.json'),
  'name обязателен',
  'без name должен падать'
);

console.log(`ok: ${loaded.length} test encounters`);
