/**
 * Smoke test для агента Комбат
 * Проверяет, что основные экспорты доступны и типы корректны
 */

import { playerDeclaredMove } from '@/domain/encounter';
import type { IRunPlayerCombatTurnResult } from './runPlayerCombatTurn';
import { runPlayerCombatTurn } from './runPlayerCombatTurn';
import { combatTools, combatToolByName } from './combatTools';
import { analyzeCombatRejection } from './helpers/analyzeCombatRejection';

// Проверка экспортов
const _checkExports = () => {
  const _fn: typeof runPlayerCombatTurn = runPlayerCombatTurn;
  const _tools: typeof combatTools = combatTools;
  const _toolMap: typeof combatToolByName = combatToolByName;

  type _Result = IRunPlayerCombatTurnResult;

  return { _fn, _tools, _toolMap };
};

// Проверка наличия всех необходимых tools
const expectedToolNames = [
  'list_combat_targets',
  'get_player_combat_stats',
  'roll_dice',
  'move_player_in_combat',
  'resolve_player_attack',
  'use_player_disengage',
];

const checkTools = () => {
  const missingTools = expectedToolNames.filter((name) => !combatToolByName.has(name));

  if (missingTools.length > 0) {
    throw new Error(`Отсутствуют tools: ${missingTools.join(', ')}`);
  }

  console.log('✅ Все необходимые tools присутствуют');
  console.log('Tools:', Array.from(combatToolByName.keys()).join(', '));
};

const checkRejectionHelpers = () => {
  if (playerDeclaredMove('Атакую волка')) throw new Error('атака не должна считаться движением');
  if (!playerDeclaredMove('Подхожу и бью')) throw new Error('подхожу должно считаться движением');
  if (!playerDeclaredMove('Отбегаю от врага')) throw new Error('отбегаю должно считаться движением');
  if (!playerDeclaredMove('Убегаю назад')) throw new Error('убегаю должно считаться движением');
  if (!playerDeclaredMove('Бегу от врага')) throw new Error('бегу от должно считаться движением');

  const rejection = analyzeCombatRejection({
    toolCalls: [
      {
        name: 'resolve_player_attack',
        args: {},
        ok: true,
        result: { errorCode: 'OUT_OF_REACH', message: 'Нельзя ударить волка: до него 20 фт.' },
      },
    ],
    declaredMove: false,
  });
  if (!rejection.rejected) throw new Error('OUT_OF_REACH должен отклонять ход');

  console.log('✅ Хелперы отказа хода работают');
};

if (require.main === module) {
  checkTools();
  checkRejectionHelpers();
}

export { checkTools, checkRejectionHelpers };
