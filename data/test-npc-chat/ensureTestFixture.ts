import { campaignRepository } from '@/data/campaign';
import { npcLocationRepository, npcRepository } from '@/data/npc';
import { playerRepository } from '@/data/player';
import { db } from '@/data/shared';
import type { ICampaign } from '@/domain/campaign';
import type { INpc } from '@/domain/npc';
import type { IPlayer } from '@/domain/player';
import {
  DEFAULT_TEST_HERO,
  DEFAULT_TEST_LOCATION,
  DEFAULT_TEST_NPC,
  TEST_CAMPAIGN_ID,
  TEST_LOCATION_ID,
  TEST_NPC_ID,
  TEST_PLAYER_ID,
} from '@/domain/test-npc-chat';

const TEST_CAMPAIGN_NAME = 'Тестовый полигон диалогов NPC';
const TEST_CAMPAIGN_DESCRIPTION =
  'Отдельная кампания для тестовых пресетов диалогов с NPC. Не связана с основной сид-кампанией и другими тестовыми полигонами.';

export const ensureTestFixture = async (): Promise<{ campaign: ICampaign; player: IPlayer; npc: INpc }> => {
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

  await db.npc.upsert({
    where: { id: TEST_NPC_ID },
    create: {
      id: TEST_NPC_ID,
      campaignId: TEST_CAMPAIGN_ID,
      ...DEFAULT_TEST_NPC,
    },
    update: {},
  });

  await npcLocationRepository.set({
    npcId: TEST_NPC_ID,
    locationId: TEST_LOCATION_ID,
    role: 'speaker',
    isPrimary: true,
  });

  const campaign = await campaignRepository.getById(TEST_CAMPAIGN_ID);
  const player = await playerRepository.getById(TEST_PLAYER_ID);
  const npc = await npcRepository.getById(TEST_NPC_ID);
  if (!campaign || !player || !npc) throw new Error('Не удалось создать тестовую кампанию, героя или NPC.');
  if (player.campaignId !== TEST_CAMPAIGN_ID) throw new Error('Тестовый герой принадлежит другой кампании.');
  if (npc.campaignId !== TEST_CAMPAIGN_ID) throw new Error('Тестовый NPC принадлежит другой кампании.');
  if (player.locationId !== TEST_LOCATION_ID) throw new Error('У тестового героя нет локации полигона.');

  return { campaign, player, npc };
};
