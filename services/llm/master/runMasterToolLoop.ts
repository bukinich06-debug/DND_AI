import { sendLlmChat, type ILlmMessage, type ILlmToolCall } from '@/services/llm/providers/sendLlmChat';
import { toOpenAiCompatibleTool } from '@/services/llm/tools/toOpenAiCompatibleTool';
import type { IToolContext } from '@/services/llm/tools/types';
import { masterToolByName, masterTools } from './masterTools';
import { normalizeMasterHistory } from './normalizeMasterHistory';
import { parseMasterReply, type IMasterReply } from './parseMasterReply';
import {
  buildResumeRetryInstruction,
  isRepeatedCheckReply,
  type ICheckOutcome,
} from '@/services/llm/check/formatCheckOutcome';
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
const TEMPERATURE = 0.3;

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
  /** ID хода для диагностического трейса (DEBUG_TURN_TRACE=true). */
  turnId?: string;
  /**
   * Итог броска, если это возврат после проверки (resume).
   * Тогда get_player_proficiencies мастеру не даётся, а повторный verdict check
   * приводит к одному корректирующему повтору с доступом к инструментам.
   */
  resumeOutcome?: ICheckOutcome;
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

type ILoopOutcome = { reply: IMasterReply; rawContent: string | null } | null;

export const runMasterToolLoop = async ({
  system,
  messages,
  ctx,
  forbiddenTools,
  turnId,
  resumeOutcome,
}: IRunMasterToolLoopParams): Promise<IRunMasterToolLoopResult> => {
  // На resume проверка уже брошена, владения и бонусы уже учтены в броске.
  const forbidden = new Set([...(forbiddenTools ?? []), ...(resumeOutcome ? ['get_player_proficiencies'] : [])]);
  const allowedTools = masterTools.filter((tool) => !forbidden.has(tool.name));
  const openAiTools = allowedTools.map(toOpenAiCompatibleTool);
  const history: ILlmMessage[] = [
    { role: 'system', content: system },
    ...normalizeMasterHistory(messages).map((m) => ({ role: m.role, content: m.content })),
  ];
  const toolCalls: IToolCallLog[] = [];
  const trace = isTurnTraceEnabled();
  const traceNames = trace ? traceToolNames(openAiTools) : [];
  if (trace)
    writeTurnTrace({
      event: 'master_system_prompt',
      turnId,
      isResume: Boolean(resumeOutcome),
      systemPrompt: system,
      toolNames: traceNames,
      temperature: TEMPERATURE,
    });

  const logParsed = (reply: IMasterReply, note?: string) => {
    if (!trace) return;
    writeTurnTrace({
      event: 'master_parsed',
      turnId,
      verdict: reply.verdict,
      say: clipTraceText(reply.say),
      check: reply.check ?? null,
      toolCalls: toolCalls.map((call) => ({ name: call.name, ok: call.ok })),
      ...(note ? { note } : {}),
    });
  };

  const runRounds = async (iterOffset: number): Promise<ILoopOutcome> => {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const iterStarted = trace ? Date.now() : 0;
      const messagesBefore = trace ? traceMessages(history, { compactSystem: true }) : [];
      const assistant = await sendLlmChat({ messages: history, temperature: TEMPERATURE, tools: openAiTools });
      const calls = assistant.tool_calls;

      if (!calls || calls.length === 0) {
        const content = typeof assistant.content === 'string' ? assistant.content.trim() : '';
        if (trace)
          writeTurnTrace({
            event: 'master_llm_iter',
            turnId,
            iter: iterOffset + round,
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
        const reply = parseMasterReply(content);
        logParsed(reply);
        return { reply, rawContent: content };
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
          event: 'master_llm_iter',
          turnId,
          iter: iterOffset + round,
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

    // Лимит раундов исчерпан, но tools уже что-то сделали (например, move_player записал переход в БД).
    // Не отдаём игроку ошибку: один финальный шаг без tools, чтобы мастер описал уже выполненные действия.
    if (toolCalls.some((call) => call.ok)) {
      history.push({
        role: 'user',
        content:
          'Лимит вызовов tools исчерпан, больше tools вызывать нельзя. По уже полученным результатам tools верни финальный JSON-ответ мастера: {"verdict":"...","say":"..."}. Опиши то, что уже произошло. Если бой ещё не начат через успешный start_combat, не используй verdict defer_combat.',
      });
      try {
        const finalStarted = trace ? Date.now() : 0;
        const finalMessages = trace ? traceMessages(history, { compactSystem: true }) : [];
        const final = await sendLlmChat({ messages: history, temperature: TEMPERATURE });
        const content = typeof final.content === 'string' ? final.content.trim() : '';
        if (trace)
          writeTurnTrace({
            event: 'master_llm_iter',
            turnId,
            iter: iterOffset + MAX_ROUNDS,
            finalWithoutTools: true,
            finishReason: final.finishReason ?? null,
            toolNames: [],
            messagesCount: finalMessages.length,
            messageRoles: traceRoles(finalMessages as Array<{ role: string }>),
            messages: finalMessages,
            rawContent: clipTraceText(typeof final.content === 'string' ? final.content : null),
            rawToolCalls: traceRawToolCalls(final.tool_calls),
            tools: [],
            durationMs: Date.now() - finalStarted,
          });
        if (content && (!final.tool_calls || final.tool_calls.length === 0)) {
          const reply = parseMasterReply(content);
          logParsed(reply, 'final_without_tools_after_limit');
          return { reply, rawContent: content };
        }
      } catch {
        // Ниже запасной ответ по уже выполненным действиям.
      }

      const moved = [...toolCalls].reverse().find((call) => call.name === 'move_player' && call.ok);
      const to =
        moved && moved.result && typeof moved.result === 'object' ? (moved.result as { to?: unknown }).to : null;
      const fallbackReply: IRunMasterToolLoopResult = {
        verdict: 'partial',
        say: typeof to === 'string' && to.trim() ? 'Ты переходишь: ' + to.trim() + '.' : 'Действие выполнено частично.',
        check: null,
        toolCalls,
      };
      logParsed(fallbackReply, 'server_fallback_after_tool_limit');
      return { reply: fallbackReply, rawContent: null };
    }

    return null;
  };

  const outcome = await runRounds(0);
  if (!outcome) throw new Error('Превышен лимит вызовов tools за один ответ мастера.');

  if (!resumeOutcome || !isRepeatedCheckReply(outcome.reply, outcome.rawContent))
    return { ...outcome.reply, toolCalls };

  // Мастер на resume снова запросил проверку. Один корректирующий повтор с доступом к инструментам.
  const original = outcome.reply;
  history.push({
    role: 'assistant',
    content: outcome.rawContent ?? JSON.stringify({ verdict: original.verdict, say: original.say }),
  });
  history.push({ role: 'user', content: buildResumeRetryInstruction(resumeOutcome) });
  const toolCallsBeforeRetry = toolCalls.length;

  let retried: ILoopOutcome = null;
  let retryError: string | null = null;
  try {
    retried = await runRounds(MAX_ROUNDS + 1);
  } catch (e) {
    retryError = e instanceof Error ? e.message : 'Ошибка повторного запроса.';
  }

  if (trace)
    writeTurnTrace({
      event: 'master_resume_retry',
      turnId,
      reason: 'На возврате после броска мастер снова запросил проверку.',
      originalVerdict: original.verdict,
      originalSay: clipTraceText(original.say),
      retryVerdict: retried?.reply.verdict ?? null,
      retrySay: retried ? clipTraceText(retried.reply.say) : null,
      retryToolCalls: toolCalls.slice(toolCallsBeforeRetry).map((call) => ({ name: call.name, ok: call.ok })),
      retryStillCheck: retried ? isRepeatedCheckReply(retried.reply, retried.rawContent) : null,
      ...(retryError ? { retryError } : {}),
    });

  // Если повтор не удался или снова вернул check, остаётся прежний безопасный фолбэк вызывающего кода.
  if (!retried || isRepeatedCheckReply(retried.reply, retried.rawContent)) return { ...original, toolCalls };
  return { ...retried.reply, toolCalls };
};
