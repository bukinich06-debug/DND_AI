'use server';

import { isDevToolsEnabled } from '@/domain/shared';
import { loadPresets, type INpcChatPresetsResult } from '@/domain/test-npc-chat';

export const listPresets = async (): Promise<INpcChatPresetsResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  return {
    presets: loadPresets().map((preset) => ({
      id: preset.id,
      title: preset.title,
      description: preset.description,
      npcName: preset.npc.name,
      npcRole: preset.npc.role,
      initialRelation: preset.initialRelation,
      suggestedPrompts: preset.suggestedPrompts,
    })),
  };
};
