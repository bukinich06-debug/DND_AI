import { sendLlmChat, type ILlmMessage, type ILlmToolCall } from '@/services/llm/providers/sendLlmChat';
import { toOpenAiCompatibleTool } from '@/services/llm/tools/toOpenAiCompatibleTool';
import type { IToolContext } from '@/services/llm/tools/types';
import { masterToolByName, masterTools } from './masterTools';
import { normalizeMasterHistory } from './normalizeMasterHistory';
import { parseMasterReply, type IMasterReply } from './parseMasterReply';

const MAX_ROUNDS = 5;

export interface IToolCallLog {
  name: string;
  args: unknown;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface IRunMasterToolLoopParams {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  ctx: IToolContext;
  forbiddenTools?: string[];
}

interface IRunMasterToolLoopResult extends IMasterReply {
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

const runOneTool = async (call: ILlmToolCall, ctx: IToolContext): Promise<IToolCallLog> => {
  const name = call.function?.name?.trim() || '';
  let args: unknown = {};
  try {
    args = parseToolArgs(call.function?.arguments ?? '');
    const tool = masterToolByName.get(name);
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

export const runMasterToolLoop = async ({
  system,
  messages,
  ctx,
  forbiddenTools,
}: IRunMasterToolLoopParams): Promise<IRunMasterToolLoopResult> => {
  const forbidden = new Set(forbiddenTools ?? []);
  const allowedTools = masterTools.filter((tool) => !forbidden.has(tool.name));
  const openAiTools = allowedTools.map(toOpenAiCompatibleTool);
  const history: ILlmMessage[] = [
    { role: 'system', content: system },
    ...normalizeMasterHistory(messages).map((m) => ({ role: m.role, content: m.content })),
  ];
  const toolCalls: IToolCallLog[] = [];

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const assistant = await sendLlmChat({ messages: history, temperature: 0.3, tools: openAiTools });
    const calls = assistant.tool_calls;

    if (!calls || calls.length === 0) {
      const content = typeof assistant.content === 'string' ? assistant.content.trim() : '';
      if (!content) throw new Error('Пустой ответ LLM.');
      const reply = parseMasterReply(content);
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
      history.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(log.ok ? { ok: true, result: log.result } : { ok: false, error: log.error }),
      });
    }
  }

  // Лимит раундов исчерпан, но tools уже что-то сделали (например, move_player записал переход в БД).
  // Не отдаём игроку ошибку: один финальный шаг без tools, чтобы мастер описал уже выполненные действия.
  if (toolCalls.some((call) => call.ok)) {
    history.push({
      role: 'user',
      content:
        'Лимит вызовов tools исчерпан, больше tools вызывать нельзя. По уже полученным результатам tools верни финальный JSON-ответ мастера: {"verdict":"...","say":"..."}. Опиши то, что уже произошло. Если бой ещё не начат через успешный start_combat, не используй verdict defer_combat.',
    });
    try {
      const final = await sendLlmChat({ messages: history, temperature: 0.3 });
      const content = typeof final.content === 'string' ? final.content.trim() : '';
      if (content && (!final.tool_calls || final.tool_calls.length === 0)) {
        const reply = parseMasterReply(content);
        return { ...reply, toolCalls };
      }
    } catch {
      // Ниже запасной ответ по уже выполненным действиям.
    }

    const moved = [...toolCalls].reverse().find((call) => call.name === 'move_player' && call.ok);
    const to = moved && moved.result && typeof moved.result === 'object' ? (moved.result as { to?: unknown }).to : null;
    return {
      verdict: 'partial',
      say: typeof to === 'string' && to.trim() ? 'Ты переходишь: ' + to.trim() + '.' : 'Действие выполнено частично.',
      check: null,
      toolCalls,
    };
  }

  throw new Error('Превышен лимит вызовов tools за один ответ мастера.');
};
