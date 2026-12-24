import { campaignRepository } from '@/data/campaign';
import { playerRepository } from '@/data/player';
import { db } from '@/data/shared';
import type { ICampaign } from '@/domain/campaign';
import type { IPlayer } from '@/domain/player';
import {
  DEFAULT_TEST_HERO,
  DEFAULT_TEST_LOCATION,
  TEST_CAMPAIGN_ID,
  TEST_LOCATION_ID,
  TEST_PLAYER_ID,
} from '@/domain/test-inventory';

const TEST_CAMPAIGN_NAME = 'Тестовый полигон инвентаря';
const TEST_CAMPAIGN_DESCRIPTION =
  'Отдельная кампания для тестовых пресетов инвентаря. Не связана с основной сид-кампанией и боевым полигоном.';

export const ensureTestFixture = async (): Promise<{ campaign: ICampaign; player: IPlayer }> => {
  await db.campaign.upsert({
    where: { id: TEST_CAMPAIGN_ID },
    create: {
      id: TEST_CAMPAIGN_ID,
      name: TEST_CAMPAIGN_NAME,
      description: TEST_CAMPAIGN_DESCRIPTION,
    },
    update: {},
  });

  await db.location.upsert({
    where: { id: TEST_LOCATION_ID },
    create: {
      id: TEST_LOCATION_ID,
      campaignId: TEST_CAMPAIGN_ID,
      ...DEFAULT_TEST_LOCATION,
    },
    update: {},
  });

  await db.player.upsert({
    where: { id: TEST_PLAYER_ID },
    create: {
      id: TEST_PLAYER_ID,
      campaignId: TEST_CAMPAIGN_ID,
      ...DEFAULT_TEST_HERO,
      locationId: TEST_LOCATION_ID,
    },
    update: {
      locationId: TEST_LOCATION_ID,
    },
  });

  const campaign = await campaignRepository.getById(TEST_CAMPAIGN_ID);
  const player = await playerRepository.getById(TEST_PLAYER_ID);
  if (!campaign || !player) throw new Error('Не удалось создать тестовую кампанию или героя.');
  if (player.campaignId !== TEST_CAMPAIGN_ID) throw new Error('Тестовый герой принадлежит другой кампании.');
  if (player.locationId !== TEST_LOCATION_ID) throw new Error('У тестового героя нет локации полигона.');

  return { campaign, player };
};
