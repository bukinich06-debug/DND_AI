import { sendLlmChat, type ILlmMessage, type ILlmToolCall } from '@/services/llm/providers/sendLlmChat';
import { toOpenAiCompatibleTool } from '@/services/llm/tools/toOpenAiCompatibleTool';
import type { IToolContext } from '@/services/llm/tools/types';
import { combatToolByName, combatTools } from './combatTools';
import { parseCombatReply, type ICombatReply } from './parseCombatReply';

const MAX_ROUNDS = 8;
const LOG_PREFIX = '[combat-loop]';
const GAME_TOOLS = ['resolve_player_attack', 'move_player_in_combat', 'use_player_consumable', 'use_player_disengage'];

export interface IToolCallLog {
  name: string;
  args: unknown;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface IRunCombatToolLoopParams {
  system: string;
  ctx: IToolContext;
}

interface IRunCombatToolLoopResult extends ICombatReply {
  toolCalls: IToolCallLog[];
}

const parseToolArgs = (raw: string): unknown => {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Некорректный JSON аргументов tool.');
  }
};

const clip = (text: string, max = 300): string => (text.length <= max ? text : `${text.slice(0, max)}…`);

const resultErrorCode = (result: unknown): unknown => {
  if (typeof result !== 'object' || result === null || !('errorCode' in result)) return undefined;
  return (result as { errorCode?: unknown }).errorCode;
};

const resultError = (result: unknown): string | undefined => {
  if (typeof result !== 'object' || result === null) return undefined;
  const row = result as { error?: unknown; message?: unknown };
  if (typeof row.error === 'string') return row.error;
  if (typeof row.message === 'string') return row.message;
  return undefined;
};

const summarizeTool = (log: IToolCallLog) => ({
  name: log.name,
  args: log.args,
  ok: log.ok,
  errorCode: resultErrorCode(log.result),
  error: log.error ?? resultError(log.result),
});

const isGameToolSuccess = (log: IToolCallLog): boolean => {
  if (!GAME_TOOLS.includes(log.name) || !log.ok) return false;
  if (resultErrorCode(log.result) !== undefined) return false;
  return true;
};

const logToolHistory = (toolCalls: IToolCallLog[]) => {
  console.log(`${LOG_PREFIX} достигнут лимит раундов, история tools:`, JSON.stringify(toolCalls.map(summarizeTool)));
};

const runOneTool = async (call: ILlmToolCall, ctx: IToolContext): Promise<IToolCallLog> => {
  const name = call.function?.name?.trim() || '';
  let args: unknown = {};
  try {
    args = parseToolArgs(call.function?.arguments ?? '');

    const tool = combatToolByName.get(name);
    if (!tool) throw new Error(`Неизвестный tool: ${name || '(пусто)'}.`);
    const result = await tool.execute(args, ctx);

    return { name, args, ok: true, result };
  } catch (e) {
    return {
      name: name || 'unknown',
      args,
      ok: false,
      error: e instanceof Error ? e.message : 'Ошибка tool.',
    };
  }
};

const looksLikeAttack = (text: string): boolean => {
  const lower = text.toLowerCase();
  const attackKeywords = [
    'атак',
    'бью',
    'удар',
    'стреля',
    'выстрел',
    'рубл',
    'наношу',
    'нанесу',
    'удари',
    'бить',
    'пораж',
  ];
  return attackKeywords.some((kw) => lower.includes(kw));
};

export const runCombatToolLoop = async ({
  system,
  ctx,
}: IRunCombatToolLoopParams): Promise<IRunCombatToolLoopResult> => {
  const openAiTools = combatTools.map(toOpenAiCompatibleTool);
  const history: ILlmMessage[] = [{ role: 'system', content: system }];
  const toolCalls: IToolCallLog[] = [];
  let attackWithoutToolAttempts = 0;

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const assistant = await sendLlmChat({ messages: history, temperature: 0.3, tools: openAiTools });
    const calls = assistant.tool_calls;
    const content = typeof assistant.content === 'string' ? assistant.content : '';

    console.log(`${LOG_PREFIX} раунд ${round + 1} из ${MAX_ROUNDS}`);
    console.log(`${LOG_PREFIX} ответ ассистента: ${clip(content.trim() || '(нет текста)')}`);

    if (!calls || calls.length === 0) {
      if (!content.trim()) throw new Error('Пустой ответ LLM.');

      const reply = parseCombatReply(content);

      const replyText = `${reply.say || ''} ${reply.do || ''}`;
      const attackCalled = toolCalls.some(
        (tc) =>
          tc.name === 'resolve_player_attack' &&
          tc.ok &&
          !(typeof tc.result === 'object' && tc.result !== null && 'errorCode' in tc.result && tc.result.errorCode)
      );

      if (looksLikeAttack(replyText) && !attackCalled) {
        attackWithoutToolAttempts++;
        console.log(`${LOG_PREFIX} повторный запрос атаки, попытка ${attackWithoutToolAttempts}`);

        if (attackWithoutToolAttempts >= 2) {
          return {
            say: '',
            do: null,
            rejection: { rejected: true, reason: 'Атака заявлена без броска — попробуй ещё раз' },
            toolCalls,
          };
        }

        history.push({
          role: 'assistant',
          content: assistant.content ?? null,
        });

        history.push({
          role: 'system',
          content:
            'Ты заявил атаку в say/do, но не вызвал resolve_player_attack успешно. Вызови resolve_player_attack с нужными аргументами (weaponItemId из списка оружия или null для безоружной атаки) или откажи от атаки (say с объяснением, do: null).',
        });

        continue;
      }

      return { ...reply, toolCalls };
    }

    history.push({
      role: 'assistant',
      content: assistant.content ?? null,
      tool_calls: calls,
    });

    for (const call of calls) {
      const log = await runOneTool(call, ctx);
      toolCalls.push(log);
      const summary = summarizeTool(log);
      console.log(
        `${LOG_PREFIX} tool ${summary.name} ok=${summary.ok}` +
          `${summary.errorCode !== undefined ? ` errorCode=${String(summary.errorCode)}` : ''}` +
          `${summary.error ? ` error=${summary.error}` : ''} args=${JSON.stringify(summary.args)}`
      );
      history.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(log.ok ? { ok: true, result: log.result } : { ok: false, error: log.error }),
      });
    }
  }

  logToolHistory(toolCalls);

  if (toolCalls.some(isGameToolSuccess)) {
    console.log(`${LOG_PREFIX} есть успешный игровой tool — возвращаю результат без ошибки`);
    return { say: '', do: null, toolCalls };
  }

  throw new Error('Превышен лимит вызовов tools за один ход игрока.');
};
