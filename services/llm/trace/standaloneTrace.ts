import {
  clipTraceText,
  createTurnId,
  isTurnTraceEnabled,
  traceMessages,
  traceRoles,
  writeTurnTrace,
} from './turnTrace';
import { diffTurnState, snapshotTurnState } from './snapshotTurnState';

/**
 * Оборачивает прямой вызов мастера или NPC (вне /api/turn) в трейс с собственным turnId.
 * При выключенном DEBUG_TURN_TRACE вызывает run без turnId и без дополнительных запросов.
 */
export const runWithStandaloneTrace = async <T>(
  meta: {
    source: string;
    campaignId: string;
    playerId: string;
    messages: unknown;
    extra?: Record<string, unknown>;
  },
  run: (turnId?: string) => Promise<T>,
  summarize?: (result: T) => Record<string, unknown>
): Promise<T> => {
  if (!isTurnTraceEnabled()) return run(undefined);

  const turnId = createTurnId();
  const started = Date.now();
  const campaignId = typeof meta.campaignId === 'string' ? meta.campaignId.trim() : '';
  const playerId = typeof meta.playerId === 'string' ? meta.playerId.trim() : '';
  const messageList = Array.isArray(meta.messages)
    ? (meta.messages.filter((m) => m && typeof m === 'object') as Array<{ role: string; content?: string | null }>)
    : [];
  let playerInput: string | null = null;
  for (let i = messageList.length - 1; i >= 0; i--) {
    if (messageList[i].role === 'user' && typeof messageList[i].content === 'string') {
      playerInput = messageList[i].content ?? null;
      break;
    }
  }

  const before = campaignId && playerId ? await snapshotTurnState(campaignId, playerId) : null;
  writeTurnTrace({
    event: 'turn_start',
    turnId,
    source: meta.source,
    campaignId,
    playerId,
    isResume: false,
    playerInput: clipTraceText(playerInput),
    ...(meta.extra ?? {}),
    messagesCount: messageList.length,
    messageRoles: traceRoles(messageList),
    messages: traceMessages(messageList),
  });

  let result: T;
  try {
    result = await run(turnId);
  } catch (e) {
    const after = campaignId && playerId ? await snapshotTurnState(campaignId, playerId) : null;
    writeTurnTrace({
      event: 'turn_error',
      turnId,
      source: meta.source,
      durationMs: Date.now() - started,
      error: e instanceof Error ? e.message : String(e),
      before,
      after,
      changes: diffTurnState(before, after),
    });
    throw e;
  }

  const after = campaignId && playerId ? await snapshotTurnState(campaignId, playerId) : null;
  writeTurnTrace({
    event: 'turn_end',
    turnId,
    source: meta.source,
    durationMs: Date.now() - started,
    ...(summarize ? summarize(result) : {}),
    before,
    after,
    changes: diffTurnState(before, after),
  });
  return result;
};
