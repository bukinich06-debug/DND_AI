import { buildNarratorPrompt, NARRATOR_SYSTEM_MARKER } from '@/services/llm/combat/narrate/buildNarratorPrompt';
import {
  attackMetaToFact,
  factsFromMonsterEvents,
  factsFromPlayerToolCalls,
  shouldNarrateFacts,
} from '@/services/llm/combat/narrate/collectNarrationFacts';
import { buildDevNarratorStubSay } from '@/services/llm/combat/narrate/buildDevNarratorStub';
import { parseNarratorReply } from '@/services/llm/combat/narrate/parseNarratorReply';
import { narrateCombat } from '@/services/llm/combat/narrate/narrateCombat';
import { NARRATOR_STYLE_SAMPLES } from '@/services/llm/combat/narrate/styleSamples';
import type { IAttackLogMeta, TMonsterTurnEvent } from '@/domain/encounter';
import type { IToolCallLog } from '@/services/llm/combat/runCombatToolLoop';
import { buildAgentStubReply } from '@/services/llm/providers/helpers/buildDevStubReply';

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
  weapon: 'Длинный меч',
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

assert(NARRATOR_STYLE_SAMPLES.length >= 6, 'есть образцы стиля');
assert(buildNarratorPrompt().includes(NARRATOR_SYSTEM_MARKER), 'маркер рассказчика');
assert(buildNarratorPrompt().includes('фонтан крови'), 'пример смерти Павла');
assert(buildNarratorPrompt({ recentLines: ['Клинок свистит'] }).includes('Клинок свистит'), 'недавние строки');

const missFact = attackMetaToFact(miss);
assert(missFact.wound === 'none' && missFact.targetFate === 'alive', 'промах: без раны');

const deathFact = attackMetaToFact(hit);
assert(deathFact.targetFate === 'dead' && deathFact.wound === 'fatal', 'смерть монстра');

const downFact = attackMetaToFact(enemyHit, { targetIsHero: true });
assert(downFact.targetFate === 'alive' && downFact.wound === 'heavy', 'тяжёлый удар по герою');

const heroDown: IAttackLogMeta = {
  ...enemyHit,
  hpBefore: 5,
  hpAfter: 0,
  targetIsOut: true,
};
assert(attackMetaToFact(heroDown, { targetIsHero: true }).targetFate === 'unconscious', 'герой без сознания');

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
      weaponName: 'Длинный меч',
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

assert(!shouldNarrateFacts([{ kind: 'move', actor: 'A', action: 'approach', movedFeet: 10 }]), 'чистое движение героя без атаки');
assert(
  shouldNarrateFacts([{ kind: 'move', actor: 'A', action: 'approach', movedFeet: 10 }], { includeMoves: true }),
  'движение монстра описывается'
);

assert(parseNarratorReply('{"say":"Клинок рвёт кольчугу."}') === 'Клинок рвёт кольчугу.', 'parse json');
assert(parseNarratorReply('{"say":""}') === null, 'пустой say');
assert(parseNarratorReply('просто текст без json') === 'просто текст без json', 'plain text');

const stubMiss = buildDevNarratorStubSay([missFact]);
assert(stubMiss.includes('рассекает воздух') || stubMiss.includes('не задев'), `stub miss: ${stubMiss}`);
const stubDeath = buildDevNarratorStubSay([deathFact]);
assert(stubDeath.includes('Кровь') || stubDeath.includes('жизнь'), `stub death: ${stubDeath}`);

const stubReply = buildAgentStubReply(null, [
  { role: 'system', content: buildNarratorPrompt() },
  { role: 'user', content: JSON.stringify({ facts: [missFact] }) },
], buildNarratorPrompt());
assert(typeof stubReply.content === 'string' && stubReply.content.includes('say'), 'dev stub narrator');

const main = async () => {
  process.env.APP_ENV = 'development';
  const liveStub = await narrateCombat({
    facts: [missFact, deathFact, attackMetaToFact(enemyHit, { targetIsHero: true })],
  });
  assert(typeof liveStub === 'string' && liveStub.length > 10, `живой stub рассказчика: ${liveStub}`);
  assert(!/\b(HP|AC|d20|crit|miss)\b/i.test(liveStub as string), 'без английских штампов');
  console.log('narration sample (miss+death+enemy):', liveStub);

  console.log('ok: combat narration');
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
