'use server';

import { ensureTestFixture } from '@/data/test-inventory';
import { isDevToolsEnabled } from '@/domain/shared';
import { getPresetById, TEST_CAMPAIGN_ID, TEST_PLAYER_ID } from '@/domain/test-inventory';
import { updatePlayer } from '@/services/player/crud/updatePlayer';
import { applyPresetItems } from '@/services/test-inventory/helpers/applyPresetItems';

interface IApplyInventoryPresetInput {
  scenarioId: string;
}

export const applyInventoryPreset = async (input: IApplyInventoryPresetInput) => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const scenarioId = input.scenarioId.trim();
  const preset = getPresetById(scenarioId);
  const { campaign, player } = await ensureTestFixture();

  await updatePlayer(player.id, { coinsCp: preset.coinsCp });
  await applyPresetItems(campaign.id, player.id, preset.items);

  return {
    scenarioId: preset.id,
    campaignId: TEST_CAMPAIGN_ID,
    playerId: TEST_PLAYER_ID,
  };
};
