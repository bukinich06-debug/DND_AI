import { sendLlmChat, type ILlmMessage, type ILlmToolCall } from '@/services/llm/providers/sendLlmChat';
import { toOpenAiCompatibleTool } from '@/services/llm/tools/toOpenAiCompatibleTool';
import type { IToolContext } from '@/services/llm/tools/types';
import { npcToolByName, npcTools } from './npcTools';
import { sliceNpcHistory } from '@/services/llm/history/compactTurnHistory';
import { normalizeNpcHistory } from './normalizeNpcHistory';
import { parseNpcReply, type INpcReply } from './parseNpcReply';
import {
  clipTraceText,
  isTurnTraceEnabled,
  traceMessages,
  traceRawToolCalls,
  traceRoles,
  traceToolLog,
  traceToolNames,
  writeTurnTrace,
} from '@/services/llm/trace/turnTrace';

const MAX_ROUNDS = 5;
const TEMPERATURE = 0.55;

export interface IToolCallLog {
  name: string;
  args: unknown;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface IRunNpcToolLoopParams {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  ctx: IToolContext;
  forbiddenTools?: string[];
  /** Имя NPC: нужно, чтобы вернуть его прошлые реплики из формата UI в JSON. */
  npcName?: string | null;
  /** ID хода для диагностического трейса (DEBUG_TURN_TRACE=true). */
  turnId?: string;
  /** Локации NPC и игрока для трейса: пишутся только при включённом флаге. */
  traceLocations?: { npcLocationIds: string[]; playerLocationId: string | null };
}

interface IRunNpcToolLoopResult extends INpcReply {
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
    const tool = npcToolByName.get(name);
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

export const runNpcToolLoop = async ({
  system,
  messages,
  ctx,
  forbiddenTools,
  npcName,
  turnId,
  traceLocations,
}: IRunNpcToolLoopParams): Promise<IRunNpcToolLoopResult> => {
  const forbidden = new Set(forbiddenTools ?? []);
  const allowedTools = npcTools.filter((tool) => !forbidden.has(tool.name));
  const openAiTools = allowedTools.map(toOpenAiCompatibleTool);
  const history: ILlmMessage[] = [
    { role: 'system', content: system },
    ...normalizeNpcHistory(sliceNpcHistory(messages), npcName).map((m) => ({ role: m.role, content: m.content })),
  ];
  const toolCalls: IToolCallLog[] = [];
  const trace = isTurnTraceEnabled();
  const traceBase = () => ({
    turnId,
    npcId: ctx.npcId ?? null,
    npcName: npcName ?? null,
    npcLocationIds: traceLocations?.npcLocationIds ?? null,
    playerLocationId: traceLocations?.playerLocationId ?? null,
  });

  const traceNames = trace ? traceToolNames(openAiTools) : [];
  if (trace)
    writeTurnTrace({
      event: 'npc_system_prompt',
      ...traceBase(),
      systemPrompt: system,
      toolNames: traceNames,
      temperature: TEMPERATURE,
    });

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const iterStarted = trace ? Date.now() : 0;
    const messagesBefore = trace ? traceMessages(history, { compactSystem: true }) : [];
    const assistant = await sendLlmChat({ messages: history, temperature: TEMPERATURE, tools: openAiTools });
    const calls = assistant.tool_calls;

    if (!calls || calls.length === 0) {
      const content = typeof assistant.content === 'string' ? assistant.content.trim() : '';
      if (trace)
        writeTurnTrace({
          event: 'npc_llm_iter',
          ...traceBase(),
          iter: round,
          finishReason: assistant.finishReason ?? null,
          toolNames: traceNames,
          messagesCount: messagesBefore.length,
          messageRoles: traceRoles(messagesBefore as Array<{ role: string }>),
          messages: messagesBefore,
          rawContent: clipTraceText(typeof assistant.content === 'string' ? assistant.content : null),
          rawToolCalls: [],
          tools: [],
          durationMs: Date.now() - iterStarted,
        });
      if (!content) throw new Error('Пустой ответ LLM.');
      const reply = parseNpcReply(content, npcName);
      if (trace)
        writeTurnTrace({
          event: 'npc_parsed',
          ...traceBase(),
          say: clipTraceText(reply.say),
          do: reply.do ?? null,
          check: reply.check ?? null,
          openShop: reply.openShop ?? null,
          toolCalls: toolCalls.map((call) => ({ name: call.name, ok: call.ok })),
        });
      return { ...reply, toolCalls };
    }

    history.push({
      role: 'assistant',
      content: assistant.content ?? null,
      tool_calls: calls,
    });

    const executed: IToolCallLog[] = [];
    for (const call of calls) {
      const log = await runOneTool(call, ctx);
      toolCalls.push(log);
      executed.push(log);
      history.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(log.ok ? { ok: true, result: log.result } : { ok: false, error: log.error }),
      });
    }
    if (trace)
      writeTurnTrace({
        event: 'npc_llm_iter',
        ...traceBase(),
        iter: round,
        finishReason: assistant.finishReason ?? null,
        toolNames: traceNames,
        messagesCount: messagesBefore.length,
        messageRoles: traceRoles(messagesBefore as Array<{ role: string }>),
        messages: messagesBefore,
        rawContent: clipTraceText(typeof assistant.content === 'string' ? assistant.content : null),
        rawToolCalls: traceRawToolCalls(calls),
        tools: executed.map(traceToolLog),
        durationMs: Date.now() - iterStarted,
      });
  }

  throw new Error('Превышен лимит вызовов tools за один ответ NPC.');
};
