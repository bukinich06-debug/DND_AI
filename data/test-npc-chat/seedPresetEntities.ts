import { npcAcquaintanceRepository, npcLocationRepository } from '@/data/npc';
import { db } from '@/data/shared';
import type { ITestNpcChatPreset } from '@/domain/test-npc-chat';
import { TEST_CAMPAIGN_ID, TEST_LOCATION_ID, TEST_NPC_ID } from '@/domain/test-npc-chat';
import type { LocationKind } from '@/domain/shared';

export const seedPresetEntities = async (preset: ITestNpcChatPreset) => {
  for (const location of preset.extraLocations) {
    await db.location.upsert({
      where: { id: location.id },
      create: {
        id: location.id,
        campaignId: TEST_CAMPAIGN_ID,
        kind: location.kind as LocationKind,
        name: location.name,
        summary: location.summary,
        description: location.description,
        features: location.features,
        tags: location.tags,
      },
      update: {
        kind: location.kind as LocationKind,
        name: location.name,
        summary: location.summary,
        description: location.description,
        features: location.features,
        tags: location.tags,
      },
    });
  }

  for (const npc of preset.extraNpcs) {
    await db.npc.upsert({
      where: { id: npc.id },
      create: {
        id: npc.id,
        campaignId: TEST_CAMPAIGN_ID,
        name: npc.name,
        title: npc.title,
        appearance: npc.appearance,
        personality: npc.personality,
        speech: npc.speech,
        habits: npc.habits,
        attitude: npc.attitude,
        dmNotes: `Вспомогательный NPC пресета «${preset.id}».`,
        coinsCp: 0,
        shopSpecialtyKey: null,
      },
      update: {
        name: npc.name,
        title: npc.title,
        appearance: npc.appearance,
        personality: npc.personality,
        speech: npc.speech,
        habits: npc.habits,
        attitude: npc.attitude,
        dmNotes: `Вспомогательный NPC пресета «${preset.id}».`,
      },
    });

    await npcLocationRepository.set({
      npcId: npc.id,
      locationId: TEST_LOCATION_ID,
      role: npc.title ?? 'mentioned',
      isPrimary: true,
    });

    await npcAcquaintanceRepository.upsert({
      npcId: TEST_NPC_ID,
      otherNpcId: npc.id,
      note: npc.acquaintanceNote,
    });
    await npcAcquaintanceRepository.upsert({
      npcId: npc.id,
      otherNpcId: TEST_NPC_ID,
      note: 'Знает основного NPC тестового полигона.',
    });
  }
};
