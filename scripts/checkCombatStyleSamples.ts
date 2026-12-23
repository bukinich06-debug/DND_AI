import { DAMAGE_TYPE_LABEL } from '@/domain/combat';
import { ItemKind } from '@/domain/shared';
import { loadCatalog as loadItemCatalog } from '@/domain/item/catalog/loadCatalog';
import { loadCatalog as loadMonsterCatalog } from '@/domain/monster';
import { buildNarratorPrompt } from '@/services/llm/combat/narrate/buildNarratorPrompt';
import { attackMetaToFact } from '@/services/llm/combat/narrate/collectNarrationFacts';
import {
  collectAttackStyleSamples,
  formatAttackStyleSamplesForPrompt,
} from '@/services/llm/combat/narrate/helpers/collectAttackStyleSamples';
import {
  loadCombatStyleSamples,
  validateCombatStyleSamples,
  findWeaponSamples,
  resetCombatStyleSamplesCache,
} from '@/services/llm/combat/narrate/helpers/loadCombatStyleSamples';
import { DEFAULT_WEAPON_CLASS, mapWeaponClass } from '@/services/llm/combat/narrate/helpers/mapWeaponClass';
import { pickStyleSamples } from '@/services/llm/combat/narrate/helpers/pickStyleSamples';
import { resolveSampleDamageType } from '@/services/llm/combat/narrate/helpers/resolveSampleDamageType';
import { resolveSampleOutcome } from '@/services/llm/combat/narrate/helpers/resolveSampleOutcome';
import { NARRATOR_BANNED_PHRASES } from '@/services/llm/combat/narrate/styleSamples';
import rawCatalog from '@/services/llm/combat/narrate/data/combatStyleSamples.json';
import type { IAttackLogMeta } from '@/domain/encounter';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

resetCombatStyleSamplesCache();
const catalog = loadCombatStyleSamples();
assert(catalog.length === Object.keys(DAMAGE_TYPE_LABEL).length, 'все типы урона в справочнике');
assert(
  validateCombatStyleSamples(rawCatalog).length === catalog.length,
  'validateCombatStyleSamples совпадает с load'
);

const RICH_CLASSES = ['меч', 'кинжал', 'лук', 'арбалет', 'топор', 'копьё', 'булава', 'молот', 'укус'] as const;
for (const damageType of ['колющий', 'рубящий', 'дробящий'] as const) {
  const entry = catalog.find((item) => item.damageType === damageType);
  assert(entry, `есть ${damageType}`);
  assert(entry!.weapons[DEFAULT_WEAPON_CLASS], `${damageType}: по умолчанию`);
}

for (const weaponClass of RICH_CLASSES) {
  const found = catalog.some((entry) => {
    const samples = entry.weapons[weaponClass];
    if (!samples) return false;
    return samples.промах.length >= 6 && samples.попадание.length >= 6 && samples.смерть.length >= 6;
  });
  assert(found, `богатый набор для «${weaponClass}»`);
}

const bannedLower = NARRATOR_BANNED_PHRASES.map((p) => p.toLowerCase());
const scanBanned = (text: string, where: string) => {
  const low = text.toLowerCase();
  for (const phrase of bannedLower) {
    assert(!low.includes(phrase), `${where}: штамп «${phrase}»`);
  }
};

for (const entry of catalog) {
  for (const [weaponClass, samples] of Object.entries(entry.weapons)) {
    for (const outcome of ['промах', 'попадание', 'смерть'] as const) {
      for (const line of samples[outcome]) {
        scanBanned(line, `${entry.damageType}/${weaponClass}/${outcome}`);
      }
    }
  }
}

assert(mapWeaponClass('Длинный меч') === 'меч', 'длинный меч → меч');
assert(mapWeaponClass('Короткий меч') === 'меч', 'короткий меч → меч');
assert(mapWeaponClass('Кинжал') === 'кинжал', 'кинжал');
assert(mapWeaponClass('Длинный лук') === 'лук', 'лук');
assert(mapWeaponClass('Лёгкий арбалет') === 'арбалет', 'арбалет');
assert(mapWeaponClass('Секира') === 'топор', 'секира → топор');
assert(mapWeaponClass('Метательное копьё') === 'копьё', 'копьё');
assert(mapWeaponClass('Булава') === 'булава', 'булава');
assert(mapWeaponClass('Боевой молот') === 'молот', 'молот');
assert(mapWeaponClass('Боевой посох') === 'посох', 'посох');
assert(mapWeaponClass('Кнут') === 'кнут', 'кнут');
assert(mapWeaponClass('Укус') === 'укус', 'укус');
assert(mapWeaponClass('Безоружная атака') === 'безоружный', 'безоружный');
assert(mapWeaponClass('Скимитар') === 'меч', 'скимитар → меч');
assert(mapWeaponClass('Ятаган') === 'меч', 'ятаган → меч');
assert(mapWeaponClass('Алебарда') === 'алебарда', 'алебарда');
assert(mapWeaponClass('Глефа') === 'алебарда', 'глефа → алебарда');
assert(mapWeaponClass('неизвестная штуковина') === DEFAULT_WEAPON_CLASS, 'фолбэк класса');

const items = loadItemCatalog().filter((item) => item.kind === ItemKind.weapon);
for (const item of items) {
  const weaponClass = mapWeaponClass(item.name);
  assert(weaponClass, `класс для ${item.name}`);
  if (item.name === 'Сеть') {
    assert(weaponClass === 'сеть', 'сеть');
    continue;
  }
  assert(weaponClass !== DEFAULT_WEAPON_CLASS || item.name === 'Сеть', `известен класс: ${item.name}`);
}

for (const monster of loadMonsterCatalog()) {
  for (const action of monster.actions ?? []) {
    if (!action.damageType) continue;
    const weaponClass = mapWeaponClass(action.name);
    assert(weaponClass !== DEFAULT_WEAPON_CLASS || action.name === 'Мультиатака', `атака ${monster.key}.${action.name}`);
    const damageType = resolveSampleDamageType({
      damageType: action.damageType,
      attackName: action.name,
    });
    assert(findWeaponSamples({ damageType, weaponClass }), `примеры для ${monster.key}.${action.name}`);
  }
}

assert(resolveSampleDamageType({ damageType: 'piercing' }) === 'колющий', 'piercing → колющий');
assert(resolveSampleDamageType({ weapon: 'Короткий меч' }) === 'колющий', 'короткий меч → колющий');
assert(resolveSampleDamageType({ weapon: 'Длинный меч' }) === 'рубящий', 'длинный меч → рубящий');
assert(resolveSampleDamageType({ attackName: 'Скимитар' }) === 'рубящий', 'скимитар → рубящий');
assert(resolveSampleDamageType({ attackName: 'Укус' }) === 'колющий', 'укус → колющий');
assert(resolveSampleDamageType({}) === 'дробящий', 'пустой → дробящий');

const missMeta: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Хобгоблин',
  weapon: 'Длинный меч',
  outcome: 'miss',
  d20: { natural: 8, modifier: 5, total: 13, rolls: [8], rollMode: 'normal' },
  targetAc: 18,
};
const missFact = attackMetaToFact(missMeta);
assert(resolveSampleOutcome(missFact) === 'промах', 'miss → промах');

const killMeta: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Гоблин',
  weapon: 'Кинжал',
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
assert(resolveSampleOutcome(killFact) === 'смерть', 'kill → смерть');

const hitMeta: IAttackLogMeta = {
  ...killMeta,
  weapon: 'Длинный лук',
  targetIsOut: false,
  hpAfter: 3,
  damage: {
    total: 4,
    raw: 4,
    damageType: 'колющий',
    breakdown: { rolls: [4], bonus: 0 },
  },
};
assert(resolveSampleOutcome(attackMetaToFact(hitMeta)) === 'попадание', 'hit → попадание');

const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
const pickedSmall = pickStyleSamples(['x', 'y']);
assert(pickedSmall.length === 2 && pickedSmall.includes('x') && pickedSmall.includes('y'), '≤3 — все');
const picked = pickStyleSamples(pool, { random: () => 0.9 });
assert(picked.length === 2 || picked.length === 3, '2–3 из большого пула');
assert(picked.every((line) => pool.includes(line)), 'выбор из пула');
assert(new Set(picked).size === picked.length, 'без дублей в выборке');

let seq = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
let i = 0;
const random = () => {
  const value = seq[i % seq.length] ?? 0.5;
  i += 1;
  return value;
};

const blocks = collectAttackStyleSamples([killFact], { random });
assert(blocks.length === 1, 'один блок для одной атаки');
assert(blocks[0]?.outcome === 'смерть', 'блок смерти');
assert(blocks[0]?.weaponClass === 'кинжал', 'класс кинжал');
assert(blocks[0]?.damageType === 'колющий', 'тип колющий');
assert(blocks[0]!.samples.length >= 2 && blocks[0]!.samples.length <= 3, '2–3 примера в блоке');

const formatted = formatAttackStyleSamplesForPrompt(blocks);
assert(formatted.includes('кинжал'), 'формат содержит класс');
assert(blocks[0]!.samples.every((sample) => formatted.includes(sample)), 'примеры в тексте');

const daggerDeathPool = findWeaponSamples({ damageType: 'колющий', weaponClass: 'кинжал' })!.смерть;
assert(
  daggerDeathPool.some((line) => line.includes('кишечник')),
  'эталон кинжала/смерть в справочнике'
);
const bowDeathPool = findWeaponSamples({ damageType: 'колющий', weaponClass: 'лук' })!.смерть;
assert(
  bowDeathPool.some((line) => line.includes('захлёбывается собственной кровью')),
  'эталон лука/смерть в справочнике'
);

const prompt = buildNarratorPrompt({ facts: [killFact], attackStyleBlocks: blocks });
assert(prompt.includes('Ориентиры тона из справочника'), 'блок справочника в промпте');
assert(prompt.includes('волк не говорит'), 'адаптация под противника');
assert(prompt.includes('НЕ копируй формулировки дословно'), 'запрет дословного копирования');
assert(
  blocks[0]!.samples.every((sample) => prompt.includes(sample)),
  'выбранные примеры попали в промпт'
);

const missPrompt = buildNarratorPrompt({
  facts: [missFact],
  random: () => 0.2,
});
assert(missPrompt.includes('промах') || missPrompt.includes('меч'), 'промах длинного меча в промпте');

const biteMeta: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Волк',
  target: 'Испытатель',
  attackName: 'Укус',
  outcome: 'hit',
  d20: { natural: 15, modifier: 4, total: 19, rolls: [15], rollMode: 'normal' },
  targetAc: 14,
  damage: {
    total: 6,
    raw: 6,
    damageType: 'колющий',
    breakdown: { rolls: [4], bonus: 2 },
  },
  hpBefore: 12,
  hpAfter: 6,
};
const biteBlocks = collectAttackStyleSamples([attackMetaToFact(biteMeta, { targetIsHero: true })], {
  random: () => 0.4,
});
assert(biteBlocks[0]?.weaponClass === 'укус', 'укус из attackName');

console.log('ok: combat style samples');
