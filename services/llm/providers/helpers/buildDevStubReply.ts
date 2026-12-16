import { NARRATOR_SYSTEM_MARKER } from '@/services/llm/combat/narrate/buildNarratorPrompt';
import { buildDevNarratorStubSay } from '@/services/llm/combat/narrate/buildDevNarratorStub';
import type { TNarrationFact } from '@/services/llm/combat/narrate/types';
import type { ILlmMessage } from '../types';
import type { DevCommand } from './parseDevCommand';

const PREFIX = '[dev]';

const textMessage = (content: string): ILlmMessage => ({ role: 'assistant', content });

const hasCheckOutcome = (system: string) => system.includes('Результат проверки игрока');

const isCombatNarrator = (system: string) => system.includes(NARRATOR_SYSTEM_MARKER);

const factsFromUserMessage = (messages: ILlmMessage[]): TNarrationFact[] => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.role !== 'user' || typeof msg.content !== 'string') continue;
    try {
      const parsed = JSON.parse(msg.content) as { facts?: unknown };
      if (!Array.isArray(parsed.facts)) return [];
      return parsed.facts as TNarrationFact[];
    } catch {
      return [];
    }
  }
  return [];
};

export const buildPlanStubContent = (_command: DevCommand): string => JSON.stringify([{ agent: 'master' }]);

export const buildAgentStubReply = (command: DevCommand, messages: ILlmMessage[], system: string): ILlmMessage => {
  if (isCombatNarrator(system)) {
    const say = buildDevNarratorStubSay(factsFromUserMessage(messages));
    return textMessage(JSON.stringify({ say }));
  }

  if (hasCheckOutcome(system))
    return textMessage(JSON.stringify({ verdict: 'allowed', say: `${PREFIX} проверка учтена.`, do: null }));

  if (command === 'check')
    return textMessage(
      JSON.stringify({
        verdict: 'check',
        say: `${PREFIX} нужна проверка восприятия.`,
        check: { skill: 'perception', dc: 12 },
      })
    );

  return textMessage(JSON.stringify({ verdict: 'allowed', say: `${PREFIX} LLM stub: ключ API не задан.`, do: null }));
};
