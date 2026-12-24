'use server';

import { isDevToolsEnabled } from '@/domain/shared';
import type { INpcChatHooksResult } from '@/domain/test-npc-chat';
import { getTurn } from '@/services/llm/hooks/store/hookLogStore';
import type { IHookRunLog } from '@/services/llm/hooks/types';

const getTurnStatus = (hooks: IHookRunLog[]) => {
  if (hooks.some((h) => h.status === 'running')) return 'running';
  if (hooks.some((h) => h.status === 'failed')) return 'failed';
  return 'done';
};

export const getHooks = async (turnId: string): Promise<INpcChatHooksResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const hooks = getTurn(turnId);
  if (!hooks) return { turn: null };

  return {
    turn: {
      turnId,
      status: getTurnStatus(hooks),
      entries: hooks.map((h) => ({ hook: h.name, status: h.status, result: h.toolCalls, error: h.error })),
    },
  };
};
