import rawMonsters from '@/domain/monster/catalog/data/monsters.json';
import {
  findCatalogEntryByName,
  loadCatalog,
  validateCatalogFile,
} from '@/domain/monster';
import { buildNarratorPrompt } from '@/services/llm/combat/narrate/buildNarratorPrompt';
import { attackMetaToFact } from '@/services/llm/combat/narrate/collectNarrationFacts';
import {
  collectMonsterDeathSamples,
  formatMonsterDeathSamplesForPrompt,
} from '@/services/llm/combat/narrate/helpers/collectMonsterDeathSamples';
import { pickStyleSamples } from '@/services/llm/combat/narrate/helpers/pickStyleSamples';
import { NARRATOR_BANNED_PHRASES } from '@/services/llm/combat/narrate/styleSamples';
import type { IAttackLogMeta } from '@/domain/encounter';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

const catalog = loadCatalog();
assert(catalog.length >= 6, 'в каталоге есть монстры');

const validated = validateCatalogFile(rawMonsters);
assert(validated.length === catalog.length, 'validateCatalogFile совпадает с load');

const REQUIRED_KEYS = ['goblin', 'wolf', 'bandit', 'orc', 'skeleton', 'hobgoblin'] as const;
for (const key of REQUIRED_KEYS) {
  const entry = catalog.find((m) => m.key === key);
  assert(entry, `есть ${key}`);
  assert(entry!.deaths.length >= 6, `${key}: ≥6 deaths`);
  assert(entry!.deaths.every((line) => line.trim().length > 0), `${key}: deaths без пустых`);
}

const bannedLower = NARRATOR_BANNED_PHRASES.map((p) => p.toLowerCase());
for (const entry of catalog) {
  for (const line of entry.deaths) {
    const low = line.toLowerCase();
    for (const phrase of bannedLower) {
      assert(!low.includes(phrase), `${entry.key}: штамп «${phrase}» в deaths`);
    }
  }
}

const wolf = catalog.find((m) => m.key === 'wolf')!;
assert(
  wolf.deaths.every((line) => !/мама|сме[её]т|шепч|говори|сказ|«/i.test(line)),
  'волк: без человеческой речи и смеха'
);
const skeleton = catalog.find((m) => m.key === 'skeleton')!;
assert(
  skeleton.deaths.every((line) => !/кровью|кровь|кишк|вдох|выдох|дышит/i.test(line)),
  'скелет: без крови, кишок и живого дыхания'
);
assert(
  skeleton.deaths.every((line) => /кост|челюст|глазниц|рёбер|ребер|позвон|прах/i.test(line)),
  'скелет: костяные образы'
);
const goblin = catalog.find((m) => m.key === 'goblin')!;
assert(
  goblin.deaths.some((line) => /мама/i.test(line)),
  'гоблин: есть вариант с «мама»'
);

assert(findCatalogEntryByName('Гоблин')?.key === 'goblin', 'резолв по имени');
assert(findCatalogEntryByName('Гоблин 3')?.key === 'goblin', 'резолв нумерованного имени');
assert(findCatalogEntryByName('goblin')?.key === 'goblin', 'резолв по key');
assert(findCatalogEntryByName('разбойник')?.key === 'bandit', 'резолв по alias');
assert(findCatalogEntryByName('хобгоблин')?.key === 'hobgoblin', 'резолв хобгоблина');
assert(findCatalogEntryByName('Неизвестный зверь') === null, 'неизвестный → null');

const small = pickStyleSamples(['a', 'b']);
assert(small.length === 2, '≤3 deaths — все');
const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const picked = pickStyleSamples(pool, { random: () => 0.9 });
assert(picked.length === 2 || picked.length === 3, '2–3 из большого deaths');
assert(picked.every((line) => pool.includes(line)), 'выбор из deaths');
assert(new Set(picked).size === picked.length, 'без дублей');

const killMeta: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Гоблин 2',
  weapon: 'Короткий меч',
  outcome: 'hit',
  d20: { natural: 18, modifier: 5, total: 23, rolls: [18], rollMode: 'normal' },
  targetAc: 15,
  damage: {
    total: 9,
    raw: 9,
    damageType: 'колющий',
    breakdown: { rolls: [7], bonus: 2 },
  },
  hpBefore: 7,
  hpAfter: 0,
  targetIsOut: true,
};
const killFact = attackMetaToFact(killMeta);

let seq = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];
let i = 0;
const random = () => {
  const value = seq[i % seq.length] ?? 0.5;
  i += 1;
  return value;
};

const deathBlock = collectMonsterDeathSamples([killFact], { random });
assert(deathBlock, 'блок видовой смерти');
assert(deathBlock!.monsterKey === 'goblin', 'вид goblin');
assert(deathBlock!.monsterName === 'Гоблин', 'имя Гоблин');
assert(deathBlock!.samples.length >= 2 && deathBlock!.samples.length <= 3, '2–3 видовых примера');
assert(
  deathBlock!.samples.every((sample) => goblin.deaths.includes(sample)),
  'примеры из deaths гоблина'
);

const formatted = formatMonsterDeathSamplesForPrompt(deathBlock);
assert(formatted.includes('Гоблин / смерть'), 'формат метки вида');
assert(deathBlock!.samples.every((sample) => formatted.includes(sample)), 'примеры в тексте');

const prompt = buildNarratorPrompt({
  facts: [killFact],
  monsterDeathBlock: deathBlock,
  attackStyleBlocks: [],
});
assert(prompt.includes('Предсмертное поведение вида'), 'блок вида в промпте');
assert(prompt.includes('видовое поведение важнее'), 'секция видовой смерти');
assert(prompt.includes('Сочетай характер раны'), 'инструкция сочетать рану и вид');
assert(
  deathBlock!.samples.every((sample) => prompt.includes(sample)),
  'выбранные deaths попали в промпт'
);
assert(!prompt.includes('предпочти сценарий:'), 'без навязанного общего сценария при известном виде');

const wolfKill: IAttackLogMeta = {
  ...killMeta,
  target: 'Волк',
};
const wolfPrompt = buildNarratorPrompt({
  facts: [attackMetaToFact(wolfKill)],
  random: () => 0.2,
});
assert(wolfPrompt.includes('Волк'), 'волк в промпте');
assert(wolfPrompt.includes('зверь без речи') || wolfPrompt.includes('волк не говорит'), 'оговорка про зверя');

const unknownKill: IAttackLogMeta = {
  ...killMeta,
  target: 'Дракончик',
};
const fallbackPrompt = buildNarratorPrompt({
  facts: [attackMetaToFact(unknownKill)],
  deathVariantIndex: 0,
  attackStyleBlocks: [],
  monsterDeathBlock: null,
});
assert(fallbackPrompt.includes('Варианты-фолбэк') || fallbackPrompt.includes('предпочти сценарий'), 'фолбэк для неизвестного');
assert(!fallbackPrompt.includes('Предсмертное поведение вида'), 'нет видового блока для неизвестного');

const empty = collectMonsterDeathSamples([
  attackMetaToFact({
    ...killMeta,
    target: 'Испытатель',
    targetIsOut: true,
  }, { targetIsHero: true }),
]);
assert(empty === null, 'смерть героя не даёт видовых deaths');

console.log('ok: monster deaths');
