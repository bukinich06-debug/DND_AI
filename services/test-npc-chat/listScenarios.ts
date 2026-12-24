'use server';

import { isDevToolsEnabled } from '@/domain/shared';
import { loadPresets, type ITestNpcChatScenariosResult } from '@/domain/test-npc-chat';

export const listScenarios = async (): Promise<ITestNpcChatScenariosResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  return {
    presets: loadPresets().map((preset) => ({
      id: preset.id,
      title: preset.title,
      description: preset.description,
      npcName: preset.npcName,
      npcRole: preset.npcRole,
      initialRelation: preset.initialRelation,
      suggestedPrompts: [...preset.suggestedPrompts],
    })),
  };
};
