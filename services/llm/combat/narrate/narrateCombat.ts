import { sendLlmChat } from '@/services/llm/providers/sendLlmChat';
import { buildNarratorPrompt } from './buildNarratorPrompt';
import { parseNarratorReply } from './parseNarratorReply';
import { shouldNarrateFacts } from './collectNarrationFacts';
import type { INarrateCombatInput } from './types';

export const narrateCombat = async (input: INarrateCombatInput): Promise<string | null> => {
  if (!shouldNarrateFacts(input.facts, { includeMoves: input.includeMoves })) return null;

  try {
    const system = buildNarratorPrompt({ recentLines: input.recentLines });
    const user = JSON.stringify(
      {
        facts: input.facts,
        instruction: 'Опиши сцену по фактам. Не противоречь исходу.',
      },
      null,
      2
    );

    const reply = await sendLlmChat({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.75,
    });

    const content = typeof reply.content === 'string' ? reply.content : null;
    return parseNarratorReply(content);
  } catch (error) {
    console.error('[combat-narrator] сбой описания', error instanceof Error ? error.message : error);
    return null;
  }
};
