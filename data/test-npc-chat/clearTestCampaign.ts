import { db } from '@/data/shared';
import { TEST_CAMPAIGN_ID } from '@/domain/test-npc-chat';

/** Wipe every row created inside the isolated npc-chat test campaign. */
export const clearTestCampaign = async () => {
  const campaign = await db.campaign.findUnique({ where: { id: TEST_CAMPAIGN_ID }, select: { id: true } });
  if (!campaign) return;

  await db.$transaction(async (tx) => {
    const npcs = await tx.npc.findMany({ where: { campaignId: TEST_CAMPAIGN_ID }, select: { id: true } });
    const npcIds = npcs.map((n) => n.id);

    const quests = await tx.quest.findMany({ where: { campaignId: TEST_CAMPAIGN_ID }, select: { id: true } });
    const questIds = quests.map((q) => q.id);

    const encounters = await tx.encounter.findMany({
      where: { campaignId: TEST_CAMPAIGN_ID },
      select: { id: true },
    });
    const encounterIds = encounters.map((e) => e.id);

    if (encounterIds.length) {
      await tx.encounterLog.deleteMany({ where: { encounterId: { in: encounterIds } } });
      await tx.encounterParticipant.deleteMany({ where: { encounterId: { in: encounterIds } } });
      await tx.encounter.deleteMany({ where: { id: { in: encounterIds } } });
    }

    await tx.diceRoll.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.worldEvent.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });

    if (questIds.length) {
      await tx.questNpc.deleteMany({ where: { questId: { in: questIds } } });
      await tx.npcKnowledge.deleteMany({ where: { questId: { in: questIds } } });
    }

    if (npcIds.length) {
      await tx.questNpc.deleteMany({ where: { npcId: { in: npcIds } } });
      await tx.npcKnowledge.deleteMany({ where: { npcId: { in: npcIds } } });
      await tx.npcLocation.deleteMany({ where: { npcId: { in: npcIds } } });
      await tx.npcStatBlock.deleteMany({ where: { npcId: { in: npcIds } } });
      await tx.npcAcquaintance.deleteMany({
        where: { OR: [{ npcId: { in: npcIds } }, { otherNpcId: { in: npcIds } }] },
      });
      await tx.npcRelation.deleteMany({ where: { npcId: { in: npcIds } } });
      await tx.npcMemory.deleteMany({
        where: { OR: [{ npcId: { in: npcIds } }, { aboutNpcId: { in: npcIds } }] },
      });
    }

    await tx.item.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.quest.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.monsterInstance.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.npc.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.player.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.locationLink.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.location.updateMany({ where: { campaignId: TEST_CAMPAIGN_ID }, data: { parentId: null } });
    await tx.location.deleteMany({ where: { campaignId: TEST_CAMPAIGN_ID } });
    await tx.campaign.delete({ where: { id: TEST_CAMPAIGN_ID } });
  });
};
