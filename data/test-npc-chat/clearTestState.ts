import { db } from '@/data/shared';
import { TEST_CAMPAIGN_ID, TEST_LOCATION_ID, TEST_NPC_ID } from '@/domain/test-npc-chat';

/** Removes everything a chat could leave in the test campaign, including NPCs and places added by post-hooks. */
export const clearTestState = async () => {
  const inCampaign = { campaignId: TEST_CAMPAIGN_ID };
  const extraNpc = { campaignId: TEST_CAMPAIGN_ID, id: { not: TEST_NPC_ID } };

  await db.$transaction([
    db.worldEvent.deleteMany({ where: inCampaign }),
    db.item.deleteMany({ where: inCampaign }),
    db.npcKnowledge.deleteMany({ where: { npc: inCampaign } }),
    db.npcMemory.deleteMany({ where: { npc: inCampaign } }),
    db.npcAcquaintance.deleteMany({ where: { npc: inCampaign } }),
    db.npcRelation.deleteMany({ where: { npc: inCampaign } }),
    db.npcLocation.deleteMany({ where: { npc: extraNpc } }),
    db.npc.deleteMany({ where: extraNpc }),
    db.locationLink.deleteMany({ where: inCampaign }),
    db.location.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID, id: { not: TEST_LOCATION_ID } } }),
  ]);
};
