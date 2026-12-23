import { sendLlmChat } from '@/services/llm/providers/sendLlmChat';
import { buildNarratorPrompt } from './buildNarratorPrompt';
import { extractBannedPhrases } from './extractBannedPhrases';
import { parseNarratorReply } from './parseNarratorReply';
import { pickDeathVariantIndex } from './pickDeathVariantIndex';
import { shouldNarrateFacts } from './collectNarrationFacts';
import type { INarrateCombatInput } from './types';

export const narrateCombat = async (input: INarrateCombatInput): Promise<string | null> => {
  if (!shouldNarrateFacts(input.facts, { includeMoves: input.includeMoves })) return null;

  try {
    const bannedPhrases = extractBannedPhrases(input.recentLines);
    const deathVariantIndex = pickDeathVariantIndex(input.recentLines, input.facts);
    const system = buildNarratorPrompt({
      facts: input.facts,
      recentLines: input.recentLines,
      bannedPhrases,
      deathVariantIndex,
    });
    const user = JSON.stringify(
      {
        scene: input.scene ?? {},
        facts: input.facts,
        deathVariantIndex,
        instruction:
          'Опиши сцену строго по facts в порядке step. Не противоречь scene.heroState и targetFate. Не копируй недавние реплики и запрещённые куски. Ориентируйся на тон примеров из оружейного справочника и на видовые deaths в system — сочетай рану с предсмертным поведением вида, адаптируй под местность, не копируй дословно. Если видовых примеров нет — используй фолбэк-сценарий смерти врага из system.',
      },
      null,
      2
    );

    const reply = await sendLlmChat({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.9,
    });

    const content = typeof reply.content === 'string' ? reply.content : null;
    return parseNarratorReply(content);
  } catch (error) {
    console.error('[combat-narrator] сбой описания', error instanceof Error ? error.message : error);
    return null;
  }
};
