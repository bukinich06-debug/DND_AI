'use server';

import { ensureTestFixture } from '@/data/test-shop';
import { getSpecialtyByKey } from '@/domain/shop/specialty';
import { isDevToolsEnabled } from '@/domain/shared';
import {
  getPresetById,
  TEST_CAMPAIGN_ID,
  TEST_NPC_ID,
  TEST_PLAYER_ID,
} from '@/domain/test-shop';
import { updateNpc } from '@/services/npc/crud/updateNpc';
import { updatePlayer } from '@/services/player/crud/updatePlayer';
import { ensureShopStock } from '@/services/shop/ensureShopStock';
import { clearOwnerItems } from '@/services/test-shop/helpers/clearOwnerItems';

interface IApplyShopPresetInput {
  scenario: string;
  playerCoinsCp?: number;
}

export const applyShopPreset = async (input: IApplyShopPresetInput) => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const scenario = input.scenario.trim();
  const preset = getPresetById(scenario);
  const specialty = getSpecialtyByKey(preset.specialtyKey);

  if (input.playerCoinsCp !== undefined) {
    if (typeof input.playerCoinsCp !== 'number' || !Number.isInteger(input.playerCoinsCp) || input.playerCoinsCp < 0)
      throw new Error('playerCoinsCp — целое ≥ 0.');
  }

  const playerCoinsCp = input.playerCoinsCp ?? preset.playerCoinsCp;
  const { player, npc } = await ensureTestFixture();

  await updatePlayer(player.id, { coinsCp: playerCoinsCp });
  await clearOwnerItems({ kind: 'player', id: player.id });

  const updatedNpc = await updateNpc(npc.id, {
    name: specialty.name,
    title: specialty.name,
    shopSpecialtyKey: specialty.key,
    dmNotes: `Тестовый торговец: сценарий «${preset.id}».`,
  });

  await clearOwnerItems({ kind: 'npc', id: updatedNpc.id });
  if (!preset.emptyStock) await ensureShopStock(updatedNpc.id);

  return {
    campaignId: TEST_CAMPAIGN_ID,
    playerId: TEST_PLAYER_ID,
    npcId: TEST_NPC_ID,
    npcName: updatedNpc.name,
    specialtyKey: specialty.key,
    scenario: preset.id,
    playerCoinsCp,
  };
};
