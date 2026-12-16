import { parseEncounterOutcome, playerDeclaredMove } from '@/domain/encounter';
import { analyzeCombatRejection } from '@/services/llm/combat/helpers/analyzeCombatRejection';
import { needsAttackToolRetry } from '@/services/llm/combat/helpers/needsAttackToolRetry';
import type { IToolCallLog } from '@/services/llm/combat/runCombatToolLoop';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

assert(playerDeclaredMove('Подхожу к волку и бью'), 'подхожу — движение');
assert(playerDeclaredMove('Приближаюсь и атакую'), 'приближаюсь — движение');
assert(playerDeclaredMove('Отойти на 10 футов'), 'отойти — движение');
assert(playerDeclaredMove('Отхожу от врага назад'), 'отхожу — движение');
assert(playerDeclaredMove('Отбегаю от врага'), 'отбегаю — движение');
assert(playerDeclaredMove('Убегаю назад'), 'убегаю — движение');
assert(playerDeclaredMove('Бегу от врага'), 'бегу от — движение');
assert(playerDeclaredMove('Отбежать'), 'отбежать — движение');
assert(playerDeclaredMove('Убежать от хобгоблина'), 'убежать — движение');
assert(!playerDeclaredMove('Атакую волка'), 'атакую — не движение');
assert(!playerDeclaredMove('Бью мечом'), 'бью — не движение');
assert(!playerDeclaredMove('Стреляю в волка из лука'), 'стрельба — не движение');
assert(!playerDeclaredMove('Пью зелье'), 'зелье — не движение');

const outOfReach: IToolCallLog = {
  name: 'resolve_player_attack',
  args: {},
  ok: true,
  result: {
    errorCode: 'OUT_OF_REACH',
    message: 'Нельзя ударить волка (меч): до него 20 фт.',
  },
};

const rejectedReach = analyzeCombatRejection({
  toolCalls: [outOfReach],
  declaredMove: false,
});
assert(rejectedReach.rejected, 'OUT_OF_REACH отклоняет ход');
assert(rejectedReach.reason?.includes('20 фт'), `причина дистанции: ${rejectedReach.reason}`);

const noWeapon: IToolCallLog = {
  name: 'resolve_player_attack',
  args: {},
  ok: true,
  result: { errorCode: 'UNKNOWN_WEAPON', message: 'У вас нет такого оружия.' },
};
const rejectedWeapon = analyzeCombatRejection({ toolCalls: [noWeapon], declaredMove: false });
assert(rejectedWeapon.rejected && rejectedWeapon.reason === 'У вас нет такого оружия.', 'нет оружия');

const llmReject = analyzeCombatRejection({
  toolCalls: [],
  llmRejection: { rejected: true, reason: 'Заклинания пока не реализованы' },
  declaredMove: false,
});
assert(llmReject.rejected && llmReject.reason === 'Заклинания пока не реализованы', 'отказ LLM без tools');

const hit: IToolCallLog = {
  name: 'resolve_player_attack',
  args: {},
  ok: true,
  result: { hit: true },
};
assert(!analyzeCombatRejection({ toolCalls: [hit], declaredMove: false }).rejected, 'успешная атака не отказ');

const sneakMove: IToolCallLog = {
  name: 'move_player_in_combat',
  args: {},
  ok: true,
  result: { movedFeet: 15 },
};
const sneak = analyzeCombatRejection({
  toolCalls: [sneakMove, hit],
  declaredMove: false,
});
assert(sneak.rejected, 'скрытое движение откатывает даже успешную атаку');

const askedMove = analyzeCombatRejection({
  toolCalls: [sneakMove, hit],
  declaredMove: true,
});
assert(!askedMove.rejected, 'заявленное движение + удар — валидно');

const retreatBlocked: IToolCallLog = {
  name: 'move_player_in_combat',
  args: { action: 'retreat' },
  ok: true,
  result: {
    errorCode: 'MOVE_NOT_DECLARED',
    message: 'Игрок не заявлял движение. Если хотите отойти — сначала напишите, что отходите.',
  },
};
const retreatReject = analyzeCombatRejection({
  toolCalls: [retreatBlocked],
  declaredMove: false,
});
assert(retreatReject.rejected, 'незаявленный отход отклоняется');
assert(retreatReject.reason?.includes('отходите'), `отказ отхода не советует подойти: ${retreatReject.reason}`);
assert(!retreatReject.reason?.includes('подходите'), 'в отказе отхода нет совета подойти');

const moveFallback: IToolCallLog = {
  name: 'move_player_in_combat',
  args: {},
  ok: true,
  result: { errorCode: 'MOVE_NOT_DECLARED' },
};
const moveFallbackReject = analyzeCombatRejection({
  toolCalls: [moveFallback],
  declaredMove: false,
});
assert(moveFallbackReject.rejected, 'MOVE_NOT_DECLARED без message — отказ');
assert(
  moveFallbackReject.reason?.includes('подходите или отходите'),
  `общий отказ движения: ${moveFallbackReject.reason}`
);

assert(
  !needsAttackToolRetry({
    playerAction: 'Отбегаю от врага',
    replyText: 'Испытатель отбегает. Провокационная атака: хобгоблин бьёт героя.',
    rejected: false,
    attackCalled: false,
  }),
  'отход с рассказом про провокацию — не «атака без броска»'
);
assert(
  !needsAttackToolRetry({
    playerAction: 'Убегаю назад',
    replyText: 'Без действия Отход отступить нельзя, основное действие уже потрачено.',
    rejected: true,
    attackCalled: false,
  }),
  'отказ LLM про Отход не превращается в атаку без броска'
);
assert(
  needsAttackToolRetry({
    playerAction: 'Атакую волка',
    replyText: 'Испытатель атакует волка мечом.',
    rejected: false,
    attackCalled: false,
  }),
  'заявленная атака без tool — повтор'
);
assert(
  !needsAttackToolRetry({
    playerAction: 'Атакую волка',
    replyText: 'Основное действие уже использовано. Атака невозможна.',
    rejected: true,
    attackCalled: false,
  }),
  'явный отказ в атаке не требует tool'
);

const outcome = parseEncounterOutcome([
  {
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
      leftEnemies: [],
    },
  },
]);
assert(outcome?.outcome === 'defeat' && outcome.defeated[0] === 'Герой', 'исход из лога');
assert(outcome?.leftEnemies.length === 0, 'старый исход: leftEnemies пустой');

console.log('ok: combat rejection helpers');
