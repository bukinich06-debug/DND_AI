import { MemoryKind, STUB_UNKNOWN } from '@/domain/shared';
import { ensureNpcAcquaintance } from '@/services/npc/acquaintance/ensureNpcAcquaintance';
import { createNpc } from '@/services/npc/crud/createNpc';
import { getNpc } from '@/services/npc/crud/getNpc';
import { setNpcLocation } from '@/services/npc/crud/setNpcLocation';
import { createNpcMemoryForAgent } from '@/services/npc/memory/createNpcMemoryForAgent';
import { assertWorldExpansionAllowed } from '@/services/llm/hooks/helpers/assertWorldExpansionAllowed';
import type { ILlmTool, IToolContext } from './types';

interface IArgs {
  name: string;
  appearance: string;
  personality: string;
  speech: string;
  habits: string;
  title?: string | null;
  memory?: string | null;
  note?: string | null;
}

const parseStubField = (raw: unknown, field: string): string => {
  if (raw === undefined || raw === null) return STUB_UNKNOWN;
  if (typeof raw !== 'string') throw new Error(`${field} должен быть строкой.`);
  return raw.trim() || STUB_UNKNOWN;
};

const parseArgs = (args: unknown): IArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы создания NPC обязательны.');
  const raw = args as Record<string, unknown>;
  if (typeof raw.name !== 'string' || !raw.name.trim()) throw new Error('name обязателен.');

  let title: string | null | undefined;
  if (raw.title === undefined) title = undefined;
  else if (raw.title === null) title = null;
  else if (typeof raw.title === 'string') title = raw.title.trim() || null;
  else throw new Error('title должен быть строкой.');

  let memory: string | null | undefined;
  if (raw.memory === undefined) memory = undefined;
  else if (raw.memory === null) memory = null;
  else if (typeof raw.memory === 'string') memory = raw.memory.trim() || null;
  else throw new Error('memory должен быть строкой.');

  let note: string | null | undefined;
  if (raw.note === undefined) note = undefined;
  else if (raw.note === null) note = null;
  else if (typeof raw.note === 'string') note = raw.note.trim() || null;
  else throw new Error('note должен быть строкой.');

  return {
    name: raw.name.trim(),
    appearance: parseStubField(raw.appearance, 'appearance'),
    personality: parseStubField(raw.personality, 'personality'),
    speech: parseStubField(raw.speech, 'speech'),
    habits: parseStubField(raw.habits, 'habits'),
    title,
    memory,
    note,
  };
};

const stubNotes = (ctx: IToolContext) => {
  const speakerId = ctx.npcId?.trim();
  if (speakerId) return `auto:mentioned-by:${speakerId}`;
  const locationId = ctx.locationId?.trim();
  if (locationId) return `auto:described-at:${locationId}`;
  return 'auto:mentioned';
};

export const createMentionedNpcTool: ILlmTool = {
  name: 'create_mentioned_npc',
  description:
    'Создаёт stub NPC из упоминания. Если есть speaker (ctx.npcId) — связывает двусторонним acquaintance. Если есть ctx.locationId — сажает NPC в эту локацию. Только для нового человека с личным именем или явной родственной связью: сначала search_npc; уточнение известного — update_mentioned_npc. Безымянные фоновые роли (мельник, купец, стражник), упомянутые вскользь — не создавай. Без личного имени при родстве: title=роль, name=только роль (не «Роль Speaker»). appearance/personality/speech/habits можно опустить — подставится «неизвестно». dmNotes проставляется автоматически. memory не пиши, если тот же факт уже есть у speaker.',
  parameters: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description: 'Личное имя или только роль при родстве без имени (например «Муж»). Не склеивай с именем speaker',
      },
      appearance: { type: 'string', description: 'Внешность; если неизвестно — опусти' },
      personality: { type: 'string', description: 'Характер; если неизвестно — опусти' },
      speech: { type: 'string', description: 'Манера речи; если неизвестно — опусти' },
      habits: { type: 'string', description: 'Привычки; если неизвестно — опусти' },
      title: { type: 'string', description: 'Титул / роль (муж, сестра, хозяин…)' },
      memory: {
        type: 'string',
        description:
          'Новый факт о нём для памяти speaker: с именем/ролью в тексте (не «он»). Только если есть speaker и факт ещё не записан в memories/knowledge.',
      },
      note: { type: 'string', description: 'Как speaker его знает (роль + якорь). Только если есть speaker.' },
    },
    required: ['name'],
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);
    await assertWorldExpansionAllowed(ctx.campaignId, 'npc');
    const speakerId = ctx.npcId?.trim() || '';
    const locationId = ctx.locationId?.trim() || '';

    const created = await createNpc({
      campaignId: ctx.campaignId,
      name: parsed.name,
      title: parsed.title ?? null,
      appearance: parsed.appearance,
      personality: parsed.personality,
      speech: parsed.speech,
      habits: parsed.habits,
      attitude: null,
      dmNotes: stubNotes(ctx),
    });

    let acquaintance = null;
    let memory = null;
    if (speakerId) {
      const speaker = await getNpc(speakerId);
      acquaintance = await ensureNpcAcquaintance({
        npcId: speakerId,
        otherNpcId: created.id,
        note: parsed.note ?? `Упомянут в разговоре: ${parsed.name}`,
      });
      await ensureNpcAcquaintance({
        npcId: created.id,
        otherNpcId: speakerId,
        note: `Знакомый: ${speaker.name}`,
      });
      if (parsed.memory) {
        memory = await createNpcMemoryForAgent(
          {
            npcId: speakerId,
            summary: parsed.memory,
            kind: MemoryKind.fact,
            playerId: null,
            aboutNpcId: created.id,
            importance: 2,
          },
          ctx.campaignId
        );
      }
    }

    let location = null;
    if (locationId)
      location = await setNpcLocation({ npcId: created.id, locationId, role: parsed.title ?? null, isPrimary: true });

    return { npc: created, acquaintance, memory, location };
  },
};
