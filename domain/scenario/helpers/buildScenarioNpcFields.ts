import { buildNpcFields } from '@/domain/test-npc-chat';
import type { IScenarioNpc } from '../types';

/** Поля NPC для записи: liveliness-поля вклеиваются в speech / personality / habits, как в пресетах тестового чата. */
export const buildScenarioNpcFields = (npc: IScenarioNpc) => {
  const merged = buildNpcFields({
    name: npc.name,
    role: npc.title ?? '',
    appearance: npc.appearance,
    personality: npc.personality,
    speech: npc.speech,
    habits: npc.habits,
    attitude: npc.attitude ?? '',
    shopSpecialtyKey: npc.shopSpecialtyKey,
    voiceReference: npc.voiceReference,
    sampleReplies: npc.sampleReplies,
    currentConcern: npc.currentConcern,
    biases: npc.biases,
  });

  return {
    ...merged,
    title: npc.title,
    attitude: npc.attitude,
    dmNotes: npc.dmNotes,
    coinsCp: npc.coinsCp,
  };
};
