import type { IToolCallLog } from '../runCombatToolLoop';

const GAME_TOOLS = ['resolve_player_attack', 'move_player_in_combat', 'use_player_consumable', 'use_player_disengage'];

const ERROR_REASON: Record<string, string> = {
  ACTION_ALREADY_USED: 'Основное действие уже использовано в этом ходу',
  BONUS_ACTION_ALREADY_USED: 'Бонусное действие уже использовано в этом ходу',
  MOVEMENT_EXCEEDED: 'Движение превышает остаток',
  OUT_OF_REACH: 'Цель вне досягаемости',
  UNKNOWN_WEAPON: 'У вас нет такого оружия.',
  WEAPON_NOT_EQUIPPED: 'Оружие не экипировано',
  ALLIED_TARGET: 'Нельзя атаковать союзника',
  ITEM_DEPLETED: 'Предмет закончился',
  UNKNOWN_CONSUMABLE_EFFECT: 'Неизвестный эффект предмета',
  TARGET_DOWN: 'Нельзя атаковать цель с 0 HP',
  MOVE_NOT_DECLARED: 'В заявке не было движения. Сначала напишите, что подходите или отходите.',
};

const REASON_PRIORITY = [
  'UNKNOWN_WEAPON',
  'WEAPON_NOT_EQUIPPED',
  'OUT_OF_REACH',
  'ACTION_ALREADY_USED',
  'BONUS_ACTION_ALREADY_USED',
  'MOVE_NOT_DECLARED',
  'MOVEMENT_EXCEEDED',
  'ALLIED_TARGET',
  'ITEM_DEPLETED',
  'UNKNOWN_CONSUMABLE_EFFECT',
  'TARGET_DOWN',
];

interface IAnalyzeCombatRejectionParams {
  toolCalls: IToolCallLog[];
  llmRejection?: { rejected: boolean; reason: string | null };
  declaredMove: boolean;
}

const resultErrorCode = (result: unknown): string | null => {
  if (typeof result !== 'object' || result === null || !('errorCode' in result)) return null;
  const code = (result as { errorCode?: unknown }).errorCode;
  return typeof code === 'string' ? code : null;
};

const resultMessage = (result: unknown): string | null => {
  if (typeof result !== 'object' || result === null) return null;
  const message = (result as { message?: unknown }).message;
  return typeof message === 'string' && message.trim() ? message.trim() : null;
};

const isGameSuccess = (log: IToolCallLog): boolean => {
  if (!GAME_TOOLS.includes(log.name) || !log.ok) return false;
  return resultErrorCode(log.result) === null;
};

const toolReason = (log: IToolCallLog): { code: string | null; reason: string } => {
  if (!log.ok && log.error) return { code: resultErrorCode(log.result), reason: log.error };

  const code = resultErrorCode(log.result);
  const message = resultMessage(log.result);
  if (message) return { code, reason: message };
  if (code && ERROR_REASON[code]) return { code, reason: ERROR_REASON[code] };
  return { code, reason: 'Действие не выполнено' };
};

const pickFailedReason = (gameCalls: IToolCallLog[]): string => {
  const failed = gameCalls.filter((log) => !isGameSuccess(log)).map(toolReason);

  for (const code of REASON_PRIORITY) {
    const match = failed.find((row) => row.code === code);
    if (match) return match.reason;
  }

  return failed[0]?.reason ?? 'Действие не выполнено';
};

export const analyzeCombatRejection = ({
  toolCalls,
  llmRejection,
  declaredMove,
}: IAnalyzeCombatRejectionParams): { rejected: boolean; reason: string | null } => {
  const gameCalls = toolCalls.filter((log) => GAME_TOOLS.includes(log.name));
  const movedWithoutAsk =
    gameCalls.some((log) => log.name === 'move_player_in_combat' && isGameSuccess(log)) && !declaredMove;

  if (movedWithoutAsk) {
    const failed = gameCalls.filter((log) => !isGameSuccess(log));
    if (failed.length > 0) return { rejected: true, reason: pickFailedReason(failed) };
    return { rejected: true, reason: 'До цели слишком далеко. Сначала подойдите.' };
  }

  if (gameCalls.length === 0) {
    if (llmRejection?.rejected) return { rejected: true, reason: llmRejection.reason ?? 'Действие отклонено' };
    return { rejected: false, reason: null };
  }

  if (gameCalls.some(isGameSuccess)) return { rejected: false, reason: null };

  if (llmRejection?.rejected) return { rejected: true, reason: llmRejection.reason ?? pickFailedReason(gameCalls) };

  return { rejected: true, reason: pickFailedReason(gameCalls) };
};
