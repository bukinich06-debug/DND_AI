'use server';

import { encounterRepository } from '@/data/encounter';
import { ensureTestFixture } from '@/data/test-encounters';
import { isDevToolsEnabled } from '@/domain/shared';
import { getScenarioById, TEST_CAMPAIGN_ID, TEST_PLAYER_ID } from '@/domain/test-encounters';
import { startCombat } from '@/services/encounter/startCombat';
import { restoreHero } from '@/services/test-combat/helpers/restoreHero';

interface IStartTestCombatInput {
  scenarioId: string;
}

export const startTestCombat = async (input: IStartTestCombatInput) => {
  if (!isDevToolsEnabled()) throw new Error('Не найдено.');

  const scenario = getScenarioById(input.scenarioId.trim());
  const { campaign, player } = await ensureTestFixture();

  await restoreHero(player.id, campaign.id, scenario.hero);

  const active = await encounterRepository.getActiveByCampaignId(TEST_CAMPAIGN_ID);
  if (active) await encounterRepository.update(active.id, { status: 'ended' });

  const combat = await startCombat({
    campaignId: TEST_CAMPAIGN_ID,
    playerId: TEST_PLAYER_ID,
    enemies: scenario.enemies.map((enemy) => ({
      catalogKey: enemy.monster,
      count: enemy.count,
      feetFromPlayer: enemy.distance,
    })),
  });

  return {
    campaignId: TEST_CAMPAIGN_ID,
    playerId: TEST_PLAYER_ID,
    encounterId: combat.encounterId,
  };
};
