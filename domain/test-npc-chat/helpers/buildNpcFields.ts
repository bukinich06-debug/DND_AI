import type { INpcChatPreset } from '../types';

const joinBlocks = (parts: Array<string | undefined>) =>
  parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join('\n');

/** Сливает liveliness-поля пресета в speech / personality / habits для записи в NPC без смены схемы. */
export const buildNpcFields = (npc: INpcChatPreset['npc']) => {
  const sampleReplies =
    npc.sampleReplies && npc.sampleReplies.length > 0
      ? `Примеры живых реплик: ${npc.sampleReplies.map((line) => `«${line.trim()}»`).join('; ')}`
      : undefined;

  const voiceReference = npc.voiceReference?.trim()
    ? `Ориентир по тону и ритму (только интонация, без цитат и отсылок): ${npc.voiceReference.trim()}`
    : undefined;

  const biases = npc.biases?.trim() ? `Симпатии и предвзятости: ${npc.biases.trim()}` : undefined;

  const currentConcern = npc.currentConcern?.trim() ? `Сейчас на уме: ${npc.currentConcern.trim()}` : undefined;

  return {
    name: npc.name,
    title: npc.role,
    appearance: npc.appearance,
    personality: joinBlocks([npc.personality, biases]),
    speech: joinBlocks([npc.speech, voiceReference, sampleReplies]),
    habits: joinBlocks([npc.habits, currentConcern]),
    attitude: npc.attitude,
    shopSpecialtyKey: npc.shopSpecialtyKey,
  };
};
