'use server';

import { loadLocationContext } from '@/services/location/loadLocationContext';
import { fillPlanStepNames } from './fillPlanStepNames';
import { buildPlanPrompt } from './buildPlanPrompt';
import type { IPlanStep } from './parsePlanReply';
import { runPlanToolLoop, type IToolCallLog } from './runPlanToolLoop';
import { isTurnTraceEnabled, traceToolLog, writeTurnTrace } from '@/services/llm/trace/turnTrace';

interface IChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface IPlanPlayerInputParams {
  campaignId: string;
  playerId: string;
  messages: IChatMessage[];
  /** ID хода для диагностического трейса (DEBUG_TURN_TRACE=true). */
  turnId?: string;
}

export interface IPlanPlayerInputResult {
  steps: IPlanStep[];
  toolCalls: IToolCallLog[];
}

const parseMessages = (messages: unknown): IChatMessage[] => {
  if (!Array.isArray(messages)) throw new Error('messages должен быть массивом.');
  if (messages.length === 0) throw new Error('messages не должен быть пустым.');

  return messages.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`messages[${index}] некорректен.`);
    const raw = item as Record<string, unknown>;
    if (raw.role !== 'user' && raw.role !== 'assistant')
      throw new Error(`messages[${index}].role должен быть user или assistant.`);
    if (typeof raw.content !== 'string' || !raw.content.trim())
      throw new Error(`messages[${index}].content обязателен.`);
    return { role: raw.role, content: raw.content.trim() };
  });
};

export const planPlayerInput = async (input: IPlanPlayerInputParams): Promise<IPlanPlayerInputResult> => {
  const campaignId = input.campaignId.trim();
  const playerId = input.playerId.trim();
  if (!campaignId) throw new Error('campaignId обязателен.');
  if (!playerId) throw new Error('playerId обязателен.');

  const messages = parseMessages(input.messages);
  const ctx = await loadLocationContext({ campaignId, playerId });
  const trace = isTurnTraceEnabled();
  const started = trace ? Date.now() : 0;
  const iterations: Array<Record<string, unknown>> | undefined = trace ? [] : undefined;

  let steps: IPlanStep[];
  let toolCalls: IToolCallLog[];
  let rawSteps: Awaited<ReturnType<typeof runPlanToolLoop>>['steps'];
  try {
    ({ steps: rawSteps, toolCalls } = await runPlanToolLoop({
      system: buildPlanPrompt(ctx),
      messages,
      ctx: { campaignId, playerId },
      traceIterations: iterations,
      ...(trace ? { traceTurnId: input.turnId } : {}),
    }));
    steps = await fillPlanStepNames({ campaignId, steps: rawSteps });
  } catch (e) {
    if (trace)
      writeTurnTrace({
        event: 'plan_result',
        turnId: input.turnId,
        locationId: ctx.location.id,
        locationName: ctx.location.name,
        npcsHere: ctx.npcsHere.map((npc) => ({ id: npc.id, name: npc.name })),
        iterations,
        error: e instanceof Error ? e.message : String(e),
        durationMs: Date.now() - started,
      });
    throw e;
  }

  if (trace) {
    const lastFinal = [...(iterations ?? [])]
      .reverse()
      .find((it) => Array.isArray(it.rawToolCalls) && (it.rawToolCalls as unknown[]).length === 0);
    writeTurnTrace({
      event: 'plan_result',
      turnId: input.turnId,
      locationId: ctx.location.id,
      locationName: ctx.location.name,
      npcsHere: ctx.npcsHere.map((npc) => ({ id: npc.id, name: npc.name })),
      rawToolCalls: toolCalls.map(traceToolLog),
      rawResponse: lastFinal?.rawContent ?? null,
      iterations,
      steps,
      durationMs: Date.now() - started,
    });
  }

  return {
    steps,
    toolCalls,
  };
};
