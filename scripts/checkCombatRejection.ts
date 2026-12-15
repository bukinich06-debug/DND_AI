import { parseEncounterOutcome, playerDeclaredMove } from '@/domain/encounter';
import { analyzeCombatRejection } from '@/services/llm/combat/helpers/analyzeCombatRejection';
import type { IToolCallLog } from '@/services/llm/combat/runCombatToolLoop';

const assert = (cond: unknown, message: string) => {
  if (!cond) throw new Error(message);
};

assert(playerDeclaredMove('Подхожу к волку и бью'), 'подхожу — движение');
assert(playerDeclaredMove('Приближаюсь и атакую'), 'приближаюсь — движение');
assert(playerDeclaredMove('Отойти на 10 футов'), 'отойти — движение');
assert(!playerDeclaredMove('Атакую волка'), 'атакую — не движение');
assert(!playerDeclaredMove('Бью мечом'), 'бью — не движение');
assert(!playerDeclaredMove('Стреляю в волка из лука'), 'стрельба — не движение');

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
