'use server';

import { clearTestCampaign, ensureTestFixture, getNpcChatState, seedPresetEntities } from '@/data/test-npc-chat';
import { isDevToolsEnabled } from '@/domain/shared';
import {
  getPresetById,
  TEST_CAMPAIGN_ID,
  TEST_NPC_ID,
  TEST_PLAYER_ID,
  type ITestNpcChatState,
} from '@/domain/test-npc-chat';
import { createNpcKnowledge } from '@/services/npc/crud/createNpcKnowledge';
import { updateNpc } from '@/services/npc/crud/updateNpc';
import { createNpcMemory } from '@/services/npc/memory/createNpcMemory';
import { setNpcRelation } from '@/services/npc/relation/setNpcRelation';
import { updatePlayer } from '@/services/player/crud/updatePlayer';
import { ensureShopStock } from '@/services/shop/ensureShopStock';
import { clearOwnerItems } from '@/services/test-shop/helpers/clearOwnerItems';

interface IResetNpcChatPresetInput {
  presetId: string;
}

interface IResetNpcChatPresetResult {
  presetId: string;
  campaignId: string;
  playerId: string;
  npcId: string;
  state: ITestNpcChatState;
}

export const resetNpcChatPreset = async (
  input: IResetNpcChatPresetInput
): Promise<IResetNpcChatPresetResult> => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const presetId = input.presetId.trim();
  if (!presetId) throw new Error('presetId обязателен.');

  const preset = getPresetById(presetId);

  await clearTestCampaign();
  const { player, npc } = await ensureTestFixture();

  await updatePlayer(player.id, { coinsCp: preset.playerCoinsCp });
  await clearOwnerItems({ kind: 'player', id: player.id });

  const updatedNpc = await updateNpc(npc.id, {
    name: preset.npcName,
    title: preset.npcRole,
    appearance: preset.appearance,
    personality: preset.personality,
    speech: preset.speech,
    habits: preset.habits,
    attitude: preset.attitude,
    shopSpecialtyKey: preset.shopSpecialtyKey,
    dmNotes: `Тестовый NPC диалога: пресет «${preset.id}».`,
  });

  await clearOwnerItems({ kind: 'npc', id: updatedNpc.id });

  await setNpcRelation({
    npcId: updatedNpc.id,
    playerId: player.id,
    score: preset.initialRelation,
    note: preset.initialRelation === 0 ? null : `Стартовое отношение пресета «${preset.id}».`,
  });

  for (const memory of preset.memories) {
    await createNpcMemory({
      npcId: updatedNpc.id,
      playerId: player.id,
      aboutNpcId: null,
      summary: memory.summary,
      kind: memory.kind,
      importance: memory.importance,
    });
  }

  for (const knowledge of preset.knowledge) {
    await createNpcKnowledge({
      npcId: updatedNpc.id,
      title: knowledge.title,
      content: knowledge.content,
      reveal: knowledge.reveal,
      skillHint: knowledge.skillHint,
      dc: knowledge.dc,
      questId: null,
    });
  }

  await seedPresetEntities(preset);

  if (preset.shopSpecialtyKey) await ensureShopStock(updatedNpc.id);

  const state = await getNpcChatState({
    campaignId: TEST_CAMPAIGN_ID,
    npcId: TEST_NPC_ID,
    playerId: TEST_PLAYER_ID,
  });

  return {
    presetId: preset.id,
    campaignId: TEST_CAMPAIGN_ID,
    playerId: TEST_PLAYER_ID,
    npcId: TEST_NPC_ID,
    state,
  };
};
