'use server';

import { clearTestState, ensureTestFixture } from '@/data/test-npc-chat';
import { isDevToolsEnabled } from '@/domain/shared';
import {
  buildNpcFields,
  getPresetById,
  TEST_CAMPAIGN_ID,
  TEST_NPC_ID,
  TEST_PLAYER_ID,
  type INpcChatResetResult,
} from '@/domain/test-npc-chat';
import { waitForHooks } from '@/services/llm/hooks/store/hookLock';
import { chatHookKey } from '@/services/llm/hooks/types';
import { createNpcKnowledge } from '@/services/npc/crud/createNpcKnowledge';
import { updateNpc } from '@/services/npc/crud/updateNpc';
import { createNpcMemory } from '@/services/npc/memory/createNpcMemory';
import { setNpcRelation } from '@/services/npc/relation/setNpcRelation';
import { getState } from '@/services/test-npc-chat/getState';

export const resetPreset = async (presetId: string): Promise<INpcChatResetResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const preset = getPresetById(presetId);
  const ids = { campaignId: TEST_CAMPAIGN_ID, npcId: TEST_NPC_ID, playerId: TEST_PLAYER_ID };

  // Post-hooks of the previous chat would otherwise write into the freshly reset state.
  await waitForHooks(chatHookKey(ids.campaignId, ids.npcId, ids.playerId));
  await ensureTestFixture();
  await clearTestState();

  const npc = buildNpcFields(preset.npc);
  await updateNpc(ids.npcId, { ...npc, dmNotes: `Тестовый NPC: пресет «${preset.id}».` });
  await setNpcRelation({ npcId: ids.npcId, playerId: ids.playerId, score: preset.initialRelation, note: null });

  for (const knowledge of preset.knowledge) {
    await createNpcKnowledge({ ...knowledge, npcId: ids.npcId, questId: null });
  }

  for (const { aboutPlayer, ...memory } of preset.memories) {
    await createNpcMemory({
      ...memory,
      npcId: ids.npcId,
      playerId: aboutPlayer ? ids.playerId : null,
      aboutNpcId: null,
    });
  }

  return { presetId: preset.id, ...ids, state: await getState(ids) };
};
