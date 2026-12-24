import { npcLocationRepository } from '@/data/npc';
import { db } from '@/data/shared';
import {
  DEFAULT_TEST_HERO,
  DEFAULT_TEST_LOCATION,
  DEFAULT_TEST_NPC,
  TEST_CAMPAIGN_ID,
  TEST_LOCATION_ID,
  TEST_NPC_ID,
  TEST_PLAYER_ID,
} from '@/domain/test-npc-chat';
import { Prisma } from '@/generated/client';

const TEST_CAMPAIGN_NAME = 'Тестовый полигон NPC-чата';
const TEST_CAMPAIGN_DESCRIPTION =
  'Отдельная кампания для тестовых пресетов NPC-чата. Не связана с основной сид-кампанией и другими полигонами.';

/** Chat tools can move the hero, spend time and change conditions, so every call restores them. */
export const ensureTestFixture = async () => {
  await db.campaign.upsert({
    where: { id: TEST_CAMPAIGN_ID },
    create: {
      id: TEST_CAMPAIGN_ID,
      name: TEST_CAMPAIGN_NAME,
      description: TEST_CAMPAIGN_DESCRIPTION,
    },
    update: { dayIndex: 1, timeOfDay: 'morning' },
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
      ...DEFAULT_TEST_HERO,
      locationId: TEST_LOCATION_ID,
      travelDestinationId: null,
      travelRoute: Prisma.DbNull,
      travelLegIndex: null,
      travelDaysLeft: null,
      conditions: [],
      exhaustionLevel: 0,
      dead: false,
      hpTemp: 0,
      shortRestsToday: 0,
      shortRestDayIndex: 1,
    },
  });

  await db.npc.upsert({
    where: { id: TEST_NPC_ID },
    create: {
      id: TEST_NPC_ID,
      campaignId: TEST_CAMPAIGN_ID,
      ...DEFAULT_TEST_NPC,
    },
    update: { coinsCp: DEFAULT_TEST_NPC.coinsCp },
  });

  await npcLocationRepository.set({
    npcId: TEST_NPC_ID,
    locationId: TEST_LOCATION_ID,
    role: 'resident',
    isPrimary: true,
  });
};
