'use server';

import { getNpcChatState } from '@/data/test-npc-chat';
import { isDevToolsEnabled } from '@/domain/shared';
import type { ITestNpcChatState } from '@/domain/test-npc-chat';

interface IGetStateParams {
  campaignId: string;
  npcId: string;
  playerId: string;
}

export const getState = async (params: IGetStateParams): Promise<ITestNpcChatState> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');
  return getNpcChatState(params);
};
