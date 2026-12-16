import {
  formatAttackMessage,
  formatDeathSaveMessage,
  formatMonsterTurnMessage,
  formatMoveMessage,
  inflectName,
  type IAttackLogMeta,
} from '@/domain/encounter';
import { loadCatalog } from '@/domain/monster';
import { collectMonsterTurnEvents } from '@/services/encounter/helpers/collectMonsterTurnEvents';
import { attackOutcome, toAttackLogMeta } from '@/services/encounter/helpers/toAttackLogMeta';
import type { IStrikeResult } from '@/services/encounter/helpers/strikeTypes';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

const catalog = loadCatalog();
for (const entry of catalog) {
  assert(entry.nameCases.nom === entry.name, `${entry.key}: nom`);
  assert(inflectName(entry.name, 'acc') === entry.nameCases.acc, `${entry.key}: acc`);
  assert(inflectName(`${entry.name} 2`, 'dat') === `${entry.nameCases.dat} 2`, `${entry.key}: номер`);
}

assert(inflectName('Испытатель', 'acc') === 'Испытателя', 'эвристика: Испытателя');
assert(inflectName('Испытатель', 'dat') === 'Испытателю', 'эвристика: Испытателю');
assert(inflectName('Элара', 'acc') === 'Элару', 'эвристика: Элару');
assert(inflectName('Элара', 'ins') === 'Эларой', 'эвристика: Эларой');

const wolfCrit: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Волк',
  target: 'Испытатель',
  attackName: 'Укус',
  outcome: 'crit',
  d20: { natural: 20, modifier: 4, total: 24, rolls: [20], rollMode: 'normal' },
  targetAc: 14,
  damage: {
    total: 17,
    raw: 17,
    damageType: 'колющий',
    breakdown: { rolls: [4, 3, 4, 4], bonus: 2 },
  },
  hpBefore: 18,
  hpAfter: 1,
  effects: ['Тактика стаи'],
};
assert(
  formatAttackMessage(wolfCrit) === 'Волк кусает Испытателя: критическое попадание, 17 колющего',
  `волк крит: ${formatAttackMessage(wolfCrit)}`
);

const playerMiss: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Хобгоблин',
  weapon: 'Длинный меч',
  outcome: 'miss',
  d20: { natural: 8, modifier: 5, total: 13, rolls: [8], rollMode: 'normal' },
  targetAc: 18,
};
assert(
  formatAttackMessage(playerMiss) === 'Испытатель бьёт хобгоблина длинным мечом: промах',
  `игрок промах: ${formatAttackMessage(playerMiss)}`
);

const nat1: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Хобгоблин',
  weapon: 'Длинный меч',
  outcome: 'nat1',
  d20: { natural: 1, modifier: 4, total: 5, rolls: [1], rollMode: 'normal' },
  targetAc: 18,
};
const nat1Text = formatAttackMessage(nat1);
assert(nat1Text === 'Испытатель бьёт хобгоблина длинным мечом: промах', `nat1 текст: ${nat1Text}`);
assert(!nat1Text.includes('5'), 'nat1: в message нет total');
assert(nat1.d20.natural === 1 && nat1.d20.total === 5, 'nat1: natural и total раздельно');
assert(
  attackOutcome({ hit: false, isNatural1: true, isNatural20: false, isCritical: false }) === 'nat1',
  'outcome nat1'
);

const autocrit: IAttackLogMeta = {
  ...wolfCrit,
  outcome: 'autocrit',
  d20: { natural: 12, modifier: 4, total: 16 },
};
assert(formatAttackMessage(autocrit).includes('критическое попадание по лежачему'), 'автокрит');

const zeroMove = formatMoveMessage({
  kind: 'move',
  actor: 'Испытатель',
  target: 'Хобгоблин',
  action: 'approach',
  movedFeet: 0,
  positionBefore: 5,
  positionAfter: 5,
});
assert(zeroMove === null, 'движение 0 фт не пишется');

const approach = formatMoveMessage({
  kind: 'move',
  actor: 'Испытатель',
  target: 'Хобгоблин',
  action: 'approach',
  movedFeet: 10,
  positionBefore: 15,
  positionAfter: 5,
});
assert(approach === 'Испытатель подходит к хобгоблину', `подход: ${approach}`);

const retreat = formatMoveMessage({
  kind: 'move',
  actor: 'Испытатель',
  action: 'retreat',
  movedFeet: 5,
  positionBefore: 5,
  positionAfter: 10,
});
assert(retreat === 'Испытатель отступает', `отход: ${retreat}`);

const goblinOa: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Гоблин',
  target: 'Испытатель',
  weapon: 'Скимитар',
  outcome: 'hit',
  d20: { natural: 14, modifier: 4, total: 18, rolls: [14], rollMode: 'normal' },
  targetAc: 14,
  damage: {
    total: 5,
    raw: 5,
    damageType: 'рубящий',
    breakdown: { rolls: [4], bonus: 1 },
  },
  isOpportunityAttack: true,
};
const retreatOa = formatMoveMessage({
  kind: 'move',
  actor: 'Испытатель',
  action: 'retreat',
  movedFeet: 5,
  positionBefore: 5,
  positionAfter: 10,
  opportunityAttacks: [goblinOa],
});
assert(retreatOa === 'Испытатель отступает', `отход с провокацией в meta: ${retreatOa}`);
assert(!retreatOa?.includes('провокационная'), 'провокация не дублируется в тексте отхода');

const approachOa = formatMoveMessage({
  kind: 'move',
  actor: 'Испытатель',
  target: 'Волк',
  action: 'approach',
  movedFeet: 10,
  positionBefore: 20,
  positionAfter: 10,
  opportunityAttacks: [goblinOa],
});
assert(approachOa === 'Испытатель подходит к волку', `подход с провокацией в meta: ${approachOa}`);
assert(!approachOa?.includes('провокационная'), 'провокация не дублируется в тексте подхода');

const interrupted = formatMoveMessage({
  kind: 'move',
  actor: 'Испытатель',
  action: 'retreat',
  movedFeet: 0,
  positionBefore: 5,
  positionAfter: 5,
  interruptedByOpportunity: true,
  opportunityAttacks: [goblinOa],
});
assert(interrupted === 'Испытатель не успевает отойти', `прерванный отход: ${interrupted}`);
assert(!interrupted?.includes('провокационная'), 'провокация не дублируется в тексте прерванного отхода');

const death = formatDeathSaveMessage({
  kind: 'death_save',
  actor: 'Испытатель',
  roll: 20,
  success: true,
  isNat1: false,
  isNat20: true,
  deathSaveSuccess: 0,
  deathSaveFail: 0,
  isDead: false,
  isStable: false,
  isRevived: true,
});
assert(death === 'Испытатель приходит в себя', `спасбросок: ${death}`);

const monsterTurn = formatMonsterTurnMessage('Гррр!', [wolfCrit, { kind: 'out', name: 'Испытатель', reason: 'hp' }]);
assert(monsterTurn.startsWith('«Гррр!» — '), `ход монстра say: ${monsterTurn}`);
assert(monsterTurn.includes('Волк кусает Испытателя'), 'ход монстра: атака');
assert(monsterTurn.includes('Испытатель выбывает из боя'), 'ход монстра: выбывание');
assert(!monsterTurn.includes('nat20'), 'ход монстра: без nat20');
assert(!monsterTurn.includes('vs AC'), 'ход монстра: без vs AC');

const strike: IStrikeResult = {
  hit: false,
  isCritical: false,
  isNatural20: false,
  isNatural1: true,
  isAutocrit: false,
  attackRoll: 1,
  attackRolls: [1],
  rollMode: 'normal',
  advantageReasons: [],
  packTactics: false,
  revealedFromHide: false,
  attackBonus: 4,
  attackTotal: 5,
  targetAc: 18,
  attackerName: 'Испытатель',
  targetName: 'Хобгоблин',
  attackName: null,
  weaponName: 'Длинный меч',
  isOpportunityAttack: false,
};
const strikeMeta = toAttackLogMeta(strike);
assert(strikeMeta.outcome === 'nat1', 'toAttackLogMeta nat1');
assert(strikeMeta.d20.natural === 1 && strikeMeta.d20.total === 5, 'toAttackLogMeta natural/total');

const leftOut = formatMonsterTurnMessage(undefined, [
  { kind: 'out', name: 'Волк', reason: 'left', catalogKey: 'wolf' },
]);
assert(leftOut === 'Волк покидает бой', `уход: ${leftOut}`);

const hobMiss: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Хобгоблин',
  target: 'Испытатель',
  attackName: 'Длинный меч',
  outcome: 'miss',
  d20: { natural: 4, modifier: 3, total: 7, rolls: [4], rollMode: 'normal' },
  targetAc: 16,
  multiattack: { name: 'Мультиатака', index: 1, count: 2 },
};
const hobHit: IAttackLogMeta = {
  ...hobMiss,
  outcome: 'hit',
  d20: { natural: 14, modifier: 3, total: 17, rolls: [14], rollMode: 'normal' },
  damage: {
    total: 4,
    raw: 4,
    damageType: 'рубящий',
    breakdown: { rolls: [3], bonus: 1 },
  },
  multiattack: { name: 'Мультиатака', index: 2, count: 2 },
};
const multiSame = formatMonsterTurnMessage(undefined, [hobMiss, hobHit]);
assert(
  multiSame ===
    'Хобгоблин применяет мультиатаку: два удара длинным мечом. 1-й удар: промах. 2-й удар: попадание, 4 рубящего',
  `мультиатака меч: ${multiSame}`
);

const hobDrop: IAttackLogMeta = {
  ...hobMiss,
  outcome: 'crit',
  d20: { natural: 20, modifier: 3, total: 23, rolls: [20], rollMode: 'normal' },
  damage: {
    total: 11,
    raw: 11,
    damageType: 'рубящий',
    breakdown: { rolls: [5, 5], bonus: 1 },
  },
  multiattack: { name: 'Мультиатака', index: 1, count: 2 },
};
const hobSecond: IAttackLogMeta = {
  ...hobHit,
  damage: {
    total: 16,
    raw: 16,
    damageType: 'рубящий',
    breakdown: { rolls: [8, 7], bonus: 1 },
  },
  multiattack: { name: 'Мультиатака', index: 2, count: 2 },
};
const splitByOut = formatMonsterTurnMessage(undefined, [
  hobDrop,
  { kind: 'out', name: 'Испытатель', reason: 'hp' },
  hobSecond,
]);
assert(
  splitByOut ===
    'Хобгоблин применяет мультиатаку: два удара длинным мечом. 1-й удар: критическое попадание, 11 рубящего. 2-й удар: попадание, 16 рубящего. Испытатель выбывает из боя',
  `мультиатака не рвётся out: ${splitByOut}`
);

const oneOfTwo = formatMonsterTurnMessage(undefined, [hobDrop]);
assert(
  oneOfTwo === 'Хобгоблин применяет мультиатаку: два удара длинным мечом. 1-й удар: критическое попадание, 11 рубящего',
  `мультиатака count плановый: ${oneOfTwo}`
);
assert(oneOfTwo.includes('1-й удар'), 'номер из multiattack.index');
assert(!oneOfTwo.includes('один удар'), 'не «один удар» при count=2');

const bite: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Волк',
  target: 'Испытатель',
  attackName: 'Укус',
  outcome: 'hit',
  d20: { natural: 12, modifier: 4, total: 16, rolls: [12], rollMode: 'normal' },
  targetAc: 14,
  damage: { total: 5, raw: 5, damageType: 'колющий', breakdown: { rolls: [3], bonus: 2 } },
  multiattack: { name: 'Мультиатака', index: 1, count: 2 },
};
const claw: IAttackLogMeta = {
  ...bite,
  attackName: 'Когти',
  outcome: 'miss',
  damage: undefined,
  multiattack: { name: 'Мультиатака', index: 2, count: 2 },
};
const multiMixed = formatMonsterTurnMessage(undefined, [bite, claw]);
assert(multiMixed.includes('Волк применяет мультиатаку: укус и когти'), `мультиатака разные intro: ${multiMixed}`);
assert(multiMixed.includes('1-й удар (укус): попадание, 5 колющего'), `мультиатака 1: ${multiMixed}`);
assert(multiMixed.includes('2-й удар (когти): промах'), `мультиатака 2: ${multiMixed}`);

const withMulti = toAttackLogMeta({
  ...strike,
  attackName: 'Длинный меч',
  multiattack: { name: 'Мультиатака', index: 1, count: 2 },
});
assert(withMulti.multiattack?.name === 'Мультиатака', 'toAttackLogMeta multiattack.name');
assert(
  withMulti.multiattack?.index === 1 && withMulti.multiattack?.count === 2,
  'toAttackLogMeta multiattack index/count'
);

const baseStrike: IStrikeResult = {
  ...strike,
  attackerName: 'Хобгоблин',
  targetName: 'Испытатель',
  attackName: 'Длинный меч',
  hit: true,
  isNatural1: false,
  attackRoll: 14,
  attackRolls: [14],
  attackTotal: 17,
};
const collected = collectMonsterTurnEvents('Хобгоблин', [
  {
    name: 'resolve_monster_attack',
    args: {},
    ok: true,
    result: {
      strikes: [
        {
          ...baseStrike,
          targetIsOut: true,
          multiattack: { name: 'Мультиатака', index: 1, count: 2 },
        },
        {
          ...baseStrike,
          targetIsOut: true,
          multiattack: { name: 'Мультиатака', index: 2, count: 2 },
        },
      ],
    },
  },
]);
assert(collected[0]?.kind === 'attack' && collected[1]?.kind === 'attack', 'collect: оба удара подряд');
assert(collected[2]?.kind === 'out' && collected[2].reason === 'hp', 'collect: out после группы');
assert(collected.filter((e) => e.kind === 'out').length === 1, 'collect: один out на цель');

const attackThenRetreat = collectMonsterTurnEvents('Хобгоблин', [
  {
    name: 'resolve_monster_attack',
    args: {},
    ok: true,
    result: { strikes: [baseStrike] },
  },
  {
    name: 'move_in_combat',
    args: { action: 'retreat' },
    ok: true,
    result: {
      movedFeet: 10,
      positionBefore: 5,
      positionAfter: 15,
      monsterName: 'Хобгоблин',
      targetName: 'Испытатель',
    },
  },
]);
assert(
  attackThenRetreat[0]?.kind === 'attack' && attackThenRetreat[1]?.kind === 'move',
  'collect: порядок tools атака→отход'
);

console.log('ok: combat log');
