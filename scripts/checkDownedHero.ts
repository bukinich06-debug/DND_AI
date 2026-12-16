import {
  logsHaveEnemyLeft,
  parseEncounterOutcome,
  resolveEncounterEnd,
  type IEncounterEndMonster,
  type IEncounterLog,
} from '@/domain/encounter';
import { finishesDowned, loadCatalog } from '@/domain/monster';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

const catalog = loadCatalog();
const byKey = (key: string) => {
  const entry = catalog.find((m) => m.key === key);
  if (!entry) throw new Error(`Нет монстра ${key}`);
  return entry;
};

assert(finishesDowned(byKey('hobgoblin')) === true, 'хобгоблин добивает');
assert(finishesDowned(byKey('wolf')) === true, 'волк добивает');
assert(finishesDowned(byKey('goblin')) === false, 'гоблин уходит');
assert(finishesDowned(byKey('bandit')) === false, 'бандит уходит');
assert(finishesDowned(undefined) === false, 'нет поля: дефолт false (уходит)');
assert(finishesDowned({}) === false, 'пустой объект: дефолт false');
assert(finishesDowned({ finishesDowned: false }) === false, 'явный false');

const goblin: IEncounterEndMonster = { name: 'Гоблин', catalogKey: 'goblin', isOut: true, hpCurrent: 7 };
const wolfLeft: IEncounterEndMonster = { name: 'Волк', catalogKey: 'wolf', isOut: true, hpCurrent: 11 };
const wolfLive: IEncounterEndMonster = { name: 'Волк', catalogKey: 'wolf', isOut: false, hpCurrent: 11 };
const goblinDead: IEncounterEndMonster = { name: 'Гоблин', catalogKey: 'goblin', isOut: true, hpCurrent: 0 };

const dying = { name: 'Испытатель', dead: false, hpCurrent: 0, isStable: false };
const stable = { name: 'Испытатель', dead: false, hpCurrent: 0, isStable: true };
const revived = { name: 'Испытатель', dead: false, hpCurrent: 1, isStable: false };
const dead = { name: 'Испытатель', dead: true, hpCurrent: 0, isStable: false };

const allLeftDying = resolveEncounterEnd({
  player: dying,
  playerFled: false,
  monsters: [goblin],
  enemiesLeftDownedHero: true,
});
assert(!allLeftDying.ended, 'все ушли, герой без сознания — бой не заканчивается');

const allLeftDead = resolveEncounterEnd({
  player: dead,
  playerFled: false,
  monsters: [goblin],
  enemiesLeftDownedHero: true,
});
assert(allLeftDead.ended && allLeftDead.result?.outcome === 'abandoned', 'спасброски → смерть: abandoned');
assert(allLeftDead.result?.heroSurvived === false && allLeftDead.result.heroFate === 'dead', 'heroFate dead');
assert(allLeftDead.message === 'Враги одолели вас и ушли. Вы погибли.', `сообщение смерть: ${allLeftDead.message}`);
assert(allLeftDead.result?.leftEnemies[0]?.catalogKey === 'goblin', 'leftEnemies гоблин');

const allLeftStable = resolveEncounterEnd({
  player: stable,
  playerFled: false,
  monsters: [goblin],
  enemiesLeftDownedHero: true,
});
assert(allLeftStable.ended && allLeftStable.result?.outcome === 'abandoned', 'стабилен после ухода: abandoned');
assert(allLeftStable.result?.heroSurvived === true && allLeftStable.result.heroFate === 'stable', 'heroFate stable');
assert(allLeftStable.message === 'Враги одолели вас и ушли. Вы выжили.', `сообщение жив: ${allLeftStable.message}`);

const allLeftRevived = resolveEncounterEnd({
  player: revived,
  playerFled: false,
  monsters: [wolfLeft],
  enemiesLeftDownedHero: true,
});
assert(allLeftRevived.result?.heroFate === 'revived' && allLeftRevived.result.heroSurvived === true, 'nat20: revived');
assert(allLeftRevived.result?.outcome === 'abandoned', 'nat20 после ухода: abandoned, не victory');

const mixedKill = resolveEncounterEnd({
  player: dead,
  playerFled: false,
  monsters: [goblin, wolfLive],
  enemiesLeftDownedHero: true,
});
assert(mixedKill.result?.outcome === 'defeat', 'смешанный: добивающий убил — defeat');
assert(
  mixedKill.result?.leftEnemies.some((m) => m.catalogKey === 'goblin'),
  'смешанный: ушедший в leftEnemies'
);
assert(mixedKill.result?.survivors.includes('Волк'), 'смешанный: волк выжил');
assert(mixedKill.message === 'Поражение. Испытатель мёртв.', `смешанный сообщение: ${mixedKill.message}`);

const mixedStillDying = resolveEncounterEnd({
  player: dying,
  playerFled: false,
  monsters: [goblin, wolfLive],
  enemiesLeftDownedHero: true,
});
assert(!mixedStillDying.ended, 'смешанный: один ушёл, добивающий жив, герой без сознания — бой идёт');

const killedAll = resolveEncounterEnd({
  player: revived,
  playerFled: false,
  monsters: [goblinDead],
  enemiesLeftDownedHero: false,
});
assert(killedAll.result?.outcome === 'victory', 'все убиты, ухода не было — победа');

const oldLog: IEncounterLog = {
  id: '1',
  encounterId: 'e',
  actorName: null,
  message: 'Поражение',
  createdAt: new Date(),
  meta: {
    victory: false,
    outcome: 'defeat',
    defeated: ['Герой'],
    survivors: ['Волк'],
    defeatedMonsters: [],
    capturedBy: [],
  },
};
const parsedOld = parseEncounterOutcome([oldLog]);
assert(parsedOld?.outcome === 'defeat' && parsedOld.leftEnemies.length === 0, 'старый лог без leftEnemies');

const abandonedLog: IEncounterLog = {
  id: '2',
  encounterId: 'e',
  actorName: null,
  message: 'Враги одолели вас и ушли. Вы выжили.',
  createdAt: new Date(),
  meta: {
    victory: false,
    outcome: 'abandoned',
    defeated: [],
    survivors: ['Испытатель', 'Гоблин'],
    defeatedMonsters: [],
    capturedBy: [],
    leftEnemies: [{ name: 'Гоблин', catalogKey: 'goblin' }],
    heroSurvived: true,
    heroFate: 'stable',
  },
};
const parsedNew = parseEncounterOutcome([abandonedLog]);
assert(parsedNew?.outcome === 'abandoned' && parsedNew.heroFate === 'stable', 'парсинг abandoned');
assert(parsedNew?.leftEnemies[0]?.name === 'Гоблин', 'парсинг leftEnemies');

const turnLog: IEncounterLog = {
  id: '3',
  encounterId: 'e',
  actorName: 'Гоблин',
  message: 'Гоблин покидает бой',
  createdAt: new Date(),
  meta: { kind: 'monster_turn', events: [{ kind: 'out', name: 'Гоблин', reason: 'left', catalogKey: 'goblin' }] },
};
assert(logsHaveEnemyLeft([turnLog]), 'журнал: уход в monster_turn.events');
assert(!logsHaveEnemyLeft([oldLog]), 'журнал: нет ухода');

console.log('ok: downed hero');
