import { buildNarratorPrompt, NARRATOR_SYSTEM_MARKER } from '@/services/llm/combat/narrate/buildNarratorPrompt';
import {
  attackMetaToFact,
  deathSaveToFact,
  factsFromMonsterEvents,
  factsFromPlayerToolCalls,
  shouldNarrateFacts,
} from '@/services/llm/combat/narrate/collectNarrationFacts';
import { buildDevNarratorStubSay } from '@/services/llm/combat/narrate/buildDevNarratorStub';
import { extractBannedPhrases } from '@/services/llm/combat/narrate/extractBannedPhrases';
import { parseNarratorReply } from '@/services/llm/combat/narrate/parseNarratorReply';
import { narrateCombat } from '@/services/llm/combat/narrate/narrateCombat';
import { NARRATOR_BANNED_PHRASES, NARRATOR_STYLE_SAMPLES } from '@/services/llm/combat/narrate/styleSamples';
import type { IAttackLogMeta, TMonsterTurnEvent } from '@/domain/encounter';
import type { IToolCallLog } from '@/services/llm/combat/runCombatToolLoop';
import { buildAgentStubReply } from '@/services/llm/providers/helpers/buildDevStubReply';
import { collectMonsterTurnEvents } from '@/services/encounter/helpers/collectMonsterTurnEvents';
import type { IStrikeResult } from '@/services/encounter/helpers/strikeTypes';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

const miss: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Хобгоблин',
  weapon: 'Длинный меч',
  outcome: 'miss',
  d20: { natural: 8, modifier: 5, total: 13, rolls: [8], rollMode: 'normal' },
  targetAc: 18,
};

const hit: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Испытатель',
  target: 'Гоблин',
  weapon: 'Короткий меч',
  outcome: 'hit',
  d20: { natural: 14, modifier: 5, total: 19, rolls: [14], rollMode: 'normal' },
  targetAc: 15,
  damage: {
    total: 9,
    raw: 9,
    damageType: 'рубящий',
    breakdown: { rolls: [7], bonus: 2 },
  },
  hpBefore: 7,
  hpAfter: 0,
  targetIsOut: true,
};

const enemyHit: IAttackLogMeta = {
  kind: 'attack',
  attacker: 'Хобгоблин',
  target: 'Испытатель',
  weapon: 'Длинный меч',
  outcome: 'hit',
  d20: { natural: 15, modifier: 3, total: 18, rolls: [15], rollMode: 'normal' },
  targetAc: 16,
  damage: {
    total: 8,
    raw: 8,
    damageType: 'рубящий',
    breakdown: { rolls: [6], bonus: 2 },
  },
  hpBefore: 12,
  hpAfter: 4,
};

const oa: IAttackLogMeta = {
  ...enemyHit,
  isOpportunityAttack: true,
  outcome: 'miss',
  damage: undefined,
  hpBefore: undefined,
  hpAfter: undefined,
  targetIsOut: undefined,
};

assert(NARRATOR_STYLE_SAMPLES.length >= 4, 'есть общие образцы стиля');
assert(buildNarratorPrompt().includes(NARRATOR_SYSTEM_MARKER), 'маркер рассказчика');
assert(buildNarratorPrompt().includes('беспомощность'), 'смысл беспомощности');
assert(buildNarratorPrompt().includes('рассекает воздух'), 'запрет штампа в промпте');
assert(buildNarratorPrompt().includes('ключиц'), 'запрет ключицы');
assert(buildNarratorPrompt().includes('кольчуга'), 'запрет выдуманной брони');
assert(buildNarratorPrompt().includes('Падение без сознания ≠ смерть') || buildNarratorPrompt().includes('без сознания ≠ смерть'), 'unconscious ≠ death');
assert(buildNarratorPrompt().includes('разные сценарии') || buildNarratorPrompt().includes('Варианты-фолбэк'), 'сценарии/фолбэк смерти');
assert(!NARRATOR_STYLE_SAMPLES.some((s) => /рассекает воздух|звона в ушах|вкуса железа|под ключицу|кольчуг/i.test(s.text)), 'образцы без штампов/брони');
assert(buildNarratorPrompt({ recentLines: ['Клинок свистит у плеча хобгоблина'] }).includes('Клинок свистит'), 'недавние строки');

const deathPrompt = buildNarratorPrompt({
  facts: [attackMetaToFact(hit)],
  random: () => 0.1,
});
assert(deathPrompt.includes('Ориентиры тона из справочника'), 'справочник в промпте смерти');
assert(deathPrompt.includes('Предсмертное поведение вида'), 'видовые deaths в промпте смерти');
assert(deathPrompt.includes('Гоблин'), 'вид гоблина в промпте');
assert(/мама/i.test(deathPrompt) || deathPrompt.includes('мольб') || deathPrompt.includes('хрип'), 'тон гоблинской смерти');
assert(deathPrompt.includes('кинжал') || deathPrompt.includes('меч') || deathPrompt.includes('рубящий') || deathPrompt.includes('колющий'), 'класс/тип из фактов в промпте');

const banned = extractBannedPhrases([
  'Гоблин смотрит на твоё неподвижное тело и уходит в тень.',
  'Гоблин 2 смотрит на твоё неподвижное тело и уходит в тень.',
  'Стрела проходит сквозь твоё плечо, не сводя с тебя глаз.',
]);
assert(banned.some((p) => p.includes('неподвижное')), 'бан из повторов ухода');
assert(banned.includes('не сводя с тебя глаз'), 'бан повторяющегося оборота');
assert(banned.includes('ключицу') || banned.includes('ключица'), 'бан ключицы в списке');
assert(NARRATOR_BANNED_PHRASES.every((p) => banned.includes(p.toLowerCase()) || banned.includes(p)), 'базовые штампы в бане');

const missFact = attackMetaToFact(miss);
assert(missFact.wound === 'none' && missFact.targetFate === 'alive', 'промах: без раны');

const deathFact = attackMetaToFact(hit);
assert(deathFact.targetFate === 'dead' && deathFact.wound === 'fatal', 'смерть монстра');
assert(deathFact.weapon === 'Короткий меч', 'оружие из факта');

const downFact = attackMetaToFact(enemyHit, { targetIsHero: true });
assert(downFact.targetFate === 'alive' && downFact.wound === 'heavy', 'тяжёлый удар по герою');

const heroDown: IAttackLogMeta = {
  ...enemyHit,
  hpBefore: 5,
  hpAfter: 0,
  targetIsOut: true,
};
assert(attackMetaToFact(heroDown, { targetIsHero: true }).targetFate === 'unconscious', 'герой без сознания');
assert(!attackMetaToFact(heroDown, { targetIsHero: true }).targetAlreadyUnconscious, 'первое падение');

const alreadyDownHit: IAttackLogMeta = {
  ...enemyHit,
  attacker: 'Волк',
  attackName: 'Укус',
  weapon: undefined,
  outcome: 'autocrit',
  hpBefore: 0,
  hpAfter: 0,
  targetIsOut: false,
  damage: { total: 6, raw: 6, damageType: 'колющий', breakdown: { rolls: [4], bonus: 2 } },
};
const alreadyFact = attackMetaToFact(alreadyDownHit, { targetIsHero: true });
assert(alreadyFact.targetAlreadyUnconscious, 'уже без сознания');
assert(alreadyFact.targetFate === 'unconscious', 'добивание без смерти — всё ещё unconscious');

const finishDown: IAttackLogMeta = { ...alreadyDownHit, targetIsOut: true };
assert(attackMetaToFact(finishDown, { targetIsHero: true }).targetFate === 'dead', 'добивание до смерти');

const leaveFacts = factsFromMonsterEvents(
  [{ kind: 'out', name: 'Гоблин 3', reason: 'left', catalogKey: 'goblin' }],
  { heroName: 'Испытатель', heroState: 'unconscious' }
);
assert(leaveFacts[0]?.kind === 'out' && leaveFacts[0].heroState === 'unconscious', 'уход: heroState');

const deathSaveFact = deathSaveToFact({
  kind: 'death_save',
  actor: 'Испытатель',
  roll: 3,
  success: false,
  isNat1: false,
  isNat20: false,
  deathSaveSuccess: 0,
  deathSaveFail: 3,
  isDead: true,
  isStable: false,
  isRevived: false,
});
assert(shouldNarrateFacts([deathSaveFact]), 'смерть от спасброска описывается');

const monsterEvents: TMonsterTurnEvent[] = [
  {
    kind: 'move',
    actor: 'Хобгоблин',
    target: 'Испытатель',
    action: 'approach',
    movedFeet: 20,
    positionBefore: 30,
    positionAfter: 10,
  },
  enemyHit,
  {
    kind: 'move',
    actor: 'Испытатель',
    action: 'retreat',
    movedFeet: 0,
    positionBefore: 0,
    positionAfter: 0,
    interruptedByOpportunity: true,
    opportunityAttacks: [oa],
  },
];

const monsterFacts = factsFromMonsterEvents(monsterEvents, { heroName: 'Испытатель' });
assert(monsterFacts.some((f) => f.kind === 'move'), 'есть движение');
assert(monsterFacts.filter((f) => f.kind === 'attack').length === 2, 'атака + провокация');
assert(monsterFacts[0]?.kind === 'move' && monsterFacts[0].step === 1, 'step порядка');
assert(shouldNarrateFacts(monsterFacts), 'ход монстра требует описания');

const playerTools: IToolCallLog[] = [
  {
    name: 'resolve_player_attack',
    args: {},
    ok: true,
    result: {
      hit: false,
      isCritical: false,
      isNatural20: false,
      isNatural1: false,
      attackRoll: 4,
      attackBonus: 5,
      attackTotal: 9,
      targetAc: 18,
      targetName: 'Хобгоблин',
      weaponName: 'Длинный меч',
    },
  },
];
const playerMissFacts = factsFromPlayerToolCalls(playerTools, 'Испытатель');
assert(playerMissFacts.length === 1 && playerMissFacts[0].kind === 'attack', 'факт промаха героя');
assert(playerMissFacts[0].kind === 'attack' && playerMissFacts[0].outcome === 'miss', 'outcome miss');

const playerKillTools: IToolCallLog[] = [
  {
    name: 'resolve_player_attack',
    args: {},
    ok: true,
    result: {
      hit: true,
      isCritical: true,
      isNatural20: true,
      isNatural1: false,
      attackRoll: 20,
      attackBonus: 5,
      attackTotal: 25,
      targetAc: 15,
      targetName: 'Гоблин',
      weaponName: 'Короткий меч',
      damageTotal: 14,
      damageRaw: 14,
      damageType: 'рубящий',
      damageRolls: [6, 6],
      damageBonus: 2,
      targetPreviousHp: 7,
      targetNewHp: 0,
      targetIsOut: true,
    },
  },
];
const killFacts = factsFromPlayerToolCalls(playerKillTools, 'Испытатель');
assert(killFacts[0].kind === 'attack' && killFacts[0].targetFate === 'dead', 'смерть из tool');
assert(killFacts[0].kind === 'attack' && killFacts[0].outcome === 'crit', 'крит из tool');

assert(
  !shouldNarrateFacts([{ kind: 'move', step: 1, actor: 'A', action: 'approach', movedFeet: 10 }]),
  'чистое движение героя без атаки'
);
assert(
  shouldNarrateFacts([{ kind: 'move', step: 1, actor: 'A', action: 'approach', movedFeet: 10 }], {
    includeMoves: true,
  }),
  'движение монстра описывается'
);

assert(parseNarratorReply('{"say":"Клинок рвёт кольчугу."}') === 'Клинок рвёт кольчугу.', 'parse json');
assert(parseNarratorReply('{"say":""}') === null, 'пустой say');
assert(parseNarratorReply('просто текст без json') === 'просто текст без json', 'plain text');

const stubMiss = buildDevNarratorStubSay([missFact]);
assert(!/рассекает воздух|воздух|ключиц/i.test(stubMiss), `stub miss без штампа: ${stubMiss}`);
assert(/мимо|уходит/i.test(stubMiss), `stub miss: ${stubMiss}`);
const stubDeath = buildDevNarratorStubSay([deathFact]);
assert(/мама|мольб|отполз|запясть|смех|вдохнуть/i.test(stubDeath), `stub death вариант: ${stubDeath}`);
const stubLeave = buildDevNarratorStubSay(leaveFacts);
assert(/неподвижн|погасло|пуст/i.test(stubLeave), `stub leave unconscious: ${stubLeave}`);
assert(!/ты не видишь/i.test(stubLeave), 'stub leave без штампа не видишь');
const stubAlready = buildDevNarratorStubSay([alreadyFact]);
assert(!/валит|падает|опору/i.test(stubAlready), `stub already down: ${stubAlready}`);
const stubFall = buildDevNarratorStubSay([attackMetaToFact(heroDown, { targetIsHero: true })]);
assert(/не смерть|ещё не смерть/i.test(stubFall), `stub fall не как смерть: ${stubFall}`);
assert(!/последняя мысль|не возвращаешь/i.test(stubFall), 'stub fall без финала смерти');

const strike: IStrikeResult = {
  hit: true,
  isCritical: false,
  isNatural20: false,
  isNatural1: false,
  isAutocrit: false,
  attackRoll: 14,
  attackRolls: [14],
  rollMode: 'normal',
  advantageReasons: [],
  packTactics: false,
  revealedFromHide: false,
  attackBonus: 3,
  attackTotal: 17,
  targetAc: 14,
  damageTotal: 5,
  damageRaw: 5,
  damageType: 'рубящий',
  damageRolls: [3],
  damageBonus: 2,
  attackerName: 'Хобгоблин',
  targetName: 'Испытатель',
  targetPreviousHp: 10,
  targetNewHp: 5,
  attackName: 'Длинный меч',
  weaponName: 'Длинный меч',
  isOpportunityAttack: false,
};
const ordered = collectMonsterTurnEvents('Хобгоблин', [
  { name: 'resolve_monster_attack', args: {}, ok: true, result: { strikes: [strike] } },
  {
    name: 'move_in_combat',
    args: { action: 'retreat' },
    ok: true,
    result: {
      movedFeet: 15,
      positionBefore: 5,
      positionAfter: 20,
      monsterName: 'Хобгоблин',
      targetName: 'Испытатель',
    },
  },
]);
assert(ordered[0]?.kind === 'attack' && ordered[1]?.kind === 'move', 'порядок tools: атака затем отход');
assert(
  factsFromMonsterEvents(ordered)[0]?.kind === 'attack' && factsFromMonsterEvents(ordered)[1]?.kind === 'move',
  'факты в том же порядке'
);

const stubReply = buildAgentStubReply(
  null,
  [
    { role: 'system', content: buildNarratorPrompt() },
    { role: 'user', content: JSON.stringify({ facts: [missFact] }) },
  ],
  buildNarratorPrompt()
);
assert(typeof stubReply.content === 'string' && stubReply.content.includes('say'), 'dev stub narrator');

const main = async () => {
  process.env.APP_ENV = 'development';
  const liveStub = await narrateCombat({
    facts: [
      { ...missFact, step: 1 },
      { ...deathFact, step: 2 },
      attackMetaToFact(enemyHit, { targetIsHero: true, step: 3 }),
    ],
    scene: { heroName: 'Испытатель', heroState: 'conscious' },
  });
  assert(typeof liveStub === 'string' && liveStub.length > 10, `живой stub рассказчика: ${liveStub}`);
  assert(!/\b(HP|AC|d20|crit|miss)\b/i.test(liveStub as string), 'без английских штампов');
  assert(!/рассекает воздух/i.test(liveStub as string), 'stub без рассекает воздух');
  console.log('narration sample (miss+death+enemy):', liveStub);

  const deathOnly = await narrateCombat({
    facts: [deathFact],
    scene: { heroName: 'Испытатель', heroState: 'conscious' },
  });
  console.log('narration sample (enemy death):', deathOnly);

  const heroFall = await narrateCombat({
    facts: [attackMetaToFact(heroDown, { targetIsHero: true })],
    scene: { heroName: 'Испытатель', heroState: 'unconscious' },
  });
  console.log('narration sample (hero fall):', heroFall);

  const heroDeath = await narrateCombat({
    facts: [deathSaveFact],
    scene: { heroName: 'Испытатель', heroState: 'dead' },
  });
  console.log('narration sample (hero death save):', heroDeath);

  console.log('ok: combat narration');
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
