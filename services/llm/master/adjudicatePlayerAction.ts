'use server';

import {
  buildResumeHistoryContext,
  formatCheckOutcome,
  type ICheckOutcome,
} from '@/services/llm/check/formatCheckOutcome';
import { sliceMasterHistory } from '@/services/llm/history/compactTurnHistory';
import { buildMasterPrompt } from './buildMasterPrompt';
import { loadMasterContext } from './loadMasterContext';
import { runMasterToolLoop, type IToolCallLog } from './runMasterToolLoop';
import type { IRequestedCheck } from '@/services/llm/check/parseRequestedCheck';
import { normalizeSkillKey } from '@/domain/player';
import { db } from '@/data/shared';
import { monsterInstanceRepository } from '@/data/monster';
import { startCombat } from '@/services/encounter/startCombat';
import type { MasterVerdict } from './parseMasterReply';
import { forceExplicitMove } from './forceExplicitMove';
import { clipTraceText, isTurnTraceEnabled, traceMessages, writeTurnTrace } from '@/services/llm/trace/turnTrace';

interface IChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface IAdjudicatePlayerActionParams {
  campaignId: string;
  playerId: string;
  messages: IChatMessage[];
  checkOutcome?: ICheckOutcome;
  /** ID хода для диагностического трейса (DEBUG_TURN_TRACE=true). */
  turnId?: string;
  /** Откуда пришёл вызов: api/turn, api/master и т.п. Только для трейса. */
  traceSource?: string;
}

export interface IAdjudicatePlayerActionResult {
  verdict: MasterVerdict;
  say: string;
  check: IRequestedCheck | null;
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

/**
 * Запускает бой с живыми монстрами текущей локации игрока после провала Скрытности.
 * Возвращает null, если бой уже идёт, у игрока нет локации или живых монстров там нет.
 */
const forceCombatAfterFailedStealth = async (input: { campaignId: string; playerId: string }) => {
  const [player, activeCombat] = await Promise.all([
    db.player.findUnique({ where: { id: input.playerId }, select: { campaignId: true, locationId: true } }),
    db.encounter.findFirst({ where: { campaignId: input.campaignId, status: 'active' }, select: { id: true } }),
  ]);
  if (!player || player.campaignId !== input.campaignId || !player.locationId || activeCombat) return null;

  const alive = (await monsterInstanceRepository.listByLocationId(player.locationId)).filter(
    (m) => m.campaignId === input.campaignId && m.hpCurrent > 0
  );
  if (alive.length === 0) return null;

  const counts = new Map<string, number>();
  for (const m of alive) counts.set(m.catalogKey, (counts.get(m.catalogKey) ?? 0) + 1);
  const enemies = [...counts.entries()].map(([catalogKey, count]) => ({ catalogKey, count }));

  try {
    const result = await startCombat({
      campaignId: input.campaignId,
      playerId: input.playerId,
      enemies,
      locationId: player.locationId,
    });
    return { enemies, result, names: alive.map((m) => m.name) };
  } catch {
    return null;
  }
};

const adjudicatePlayerActionCore = async (
  input: IAdjudicatePlayerActionParams
): Promise<IAdjudicatePlayerActionResult> => {
  const campaignId = input.campaignId.trim();
  const playerId = input.playerId.trim();
  if (!campaignId) throw new Error('campaignId обязателен.');
  if (!playerId) throw new Error('playerId обязателен.');

  const messages = parseMessages(input.messages);
  const ctx = await loadMasterContext({ campaignId, playerId });
  const outcome = input.checkOutcome;
  const system = outcome
    ? `${buildMasterPrompt(ctx)}\n\n## Результат проверки игрока\n${formatCheckOutcome(outcome)}`
    : buildMasterPrompt(ctx);
  if (outcome && isTurnTraceEnabled()) {
    writeTurnTrace({
      event: 'master_resume_input',
      turnId: input.turnId,
      source: input.traceSource ?? null,
      checkOutcome: outcome,
      check: { skill: outcome.skill, dc: outcome.dc, knowledgeId: outcome.knowledgeId },
      system: { length: system.length, tail: clipTraceText(formatCheckOutcome(outcome), 600) },
      messagesCount: messages.length,
      messages: traceMessages(messages),
    });
  }

  // На resume в конец истории добавляется явный контекст: проверка уже запрошена и брошена.
  const resumeContext = outcome ? buildResumeHistoryContext(outcome) : [];
  const historyMessages = [...sliceMasterHistory(messages), ...resumeContext];

  const reply = await runMasterToolLoop({
    system,
    messages: historyMessages,
    ctx: {
      campaignId,
      playerId,
      passedCheck: outcome
        ? { skill: outcome.skill, knowledgeId: outcome.knowledgeId, passed: outcome.passed }
        : undefined,
    },
    turnId: input.turnId,
    resumeOutcome: outcome,
  });

  // Страховка: провал Скрытности рядом с живыми врагами ведёт к бою, даже если модель не вызвала start_combat.
  if (outcome && !outcome.passed && normalizeSkillKey(outcome.skill) === 'stealth') {
    const startedByModel = reply.toolCalls.some((call) => call.name === 'start_combat' && call.ok);
    if (!startedByModel) {
      const forced = await forceCombatAfterFailedStealth({ campaignId, playerId });
      if (forced) {
        if (isTurnTraceEnabled())
          writeTurnTrace({
            event: 'fallback_triggered',
            turnId: input.turnId,
            kind: 'auto_start_combat',
            reason: 'Провал Скрытности рядом с живыми врагами, а мастер не вызвал start_combat.',
            checkOutcome: outcome,
            masterVerdict: reply.verdict,
            masterSay: clipTraceText(reply.say),
            masterToolCalls: reply.toolCalls.map((call) => ({ name: call.name, ok: call.ok })),
            enemies: forced.enemies,
            enemyNames: forced.names,
          });
        // Не оставляем текст мастера: он часто повторяет абзац до броска. Пишем короткий итог провала.
        const names = [...new Set(forced.names.map((name) => name.trim()).filter(Boolean))];
        const attackers =
          names.length === 0
            ? 'враги бросаются в атаку'
            : forced.names.length === 1
              ? `${names[0]} бросается в атаку`
              : `враги бросаются в атаку (${names.join(', ')})`;
        return {
          verdict: 'defer_combat',
          say: `Тебя заметили: ${attackers}, начинается бой.`,
          check: null,
          toolCalls: [
            ...reply.toolCalls,
            { name: 'start_combat', args: { enemies: forced.enemies, auto: true }, ok: true, result: forced.result },
          ],
        };
      }
    }
  }

  if (reply.verdict === 'defer_combat') {
    const hasSuccessfulStartCombat = reply.toolCalls.some((call) => call.name === 'start_combat' && call.ok);
    if (!hasSuccessfulStartCombat)
      return {
        verdict: 'partial',
        say: 'Начало боя требует вызова start_combat с указанием врагов из справочника монстров.',
        check: null,
        toolCalls: reply.toolCalls,
      };
  }

  if (outcome && reply.check)
    return {
      verdict: reply.verdict === 'check' ? 'partial' : reply.verdict,
      say: reply.say,
      check: null,
      toolCalls: reply.toolCalls,
    };

  return { verdict: reply.verdict, say: reply.say, check: reply.check, toolCalls: reply.toolCalls };
};

const lastUserMessage = (messages: IChatMessage[]) => {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') return messages[i].content;
  }
  return '';
};

export const adjudicatePlayerAction = async (
  input: IAdjudicatePlayerActionParams
): Promise<IAdjudicatePlayerActionResult> => {
  const locationBefore =
    (await db.player.findUnique({ where: { id: input.playerId.trim() }, select: { locationId: true } }))?.locationId ??
    null;
  const result = await adjudicatePlayerActionCore(input);

  // Страховка: игрок явно переходит в соседнюю локацию, мастер разрешил, но не вызвал move_player.
  if (result.verdict !== 'allowed' && result.verdict !== 'partial') return result;
  if (result.check) return result;
  if (result.toolCalls.some((call) => call.name === 'move_player' && call.ok)) return result;

  const messages = parseMessages(input.messages);
  const moved = await forceExplicitMove({
    campaignId: input.campaignId.trim(),
    playerId: input.playerId.trim(),
    locationBefore,
    message: lastUserMessage(messages),
  });
  if (!moved || !moved.ok) {
    if (moved && isTurnTraceEnabled())
      writeTurnTrace({
        event: 'fallback_triggered',
        turnId: input.turnId,
        kind: 'auto_move_player_failed',
        reason:
          'Игрок явно переходит в соседнюю локацию, мастер разрешил без move_player, но серверный move_player завершился ошибкой.',
        verdict: result.verdict,
        message: lastUserMessage(messages),
        locationBefore,
        move: moved,
      });
    return result;
  }

  if (isTurnTraceEnabled())
    writeTurnTrace({
      event: 'fallback_triggered',
      turnId: input.turnId,
      kind: 'auto_move_player',
      reason: 'Игрок явно переходит в соседнюю локацию, мастер разрешил, но не вызвал move_player.',
      verdict: result.verdict,
      message: lastUserMessage(messages),
      locationBefore,
      move: moved,
    });

  return { ...result, toolCalls: [...result.toolCalls, moved] };
};
