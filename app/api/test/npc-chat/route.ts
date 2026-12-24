import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { normalizeSkillKey, normalizeToolKey } from '@/domain/player';
import type { ICheckOutcome } from '@/services/llm/check/formatCheckOutcome';
import { chatWithNpc } from '@/services/llm/npc/chatWithNpc';

interface IBody {
  campaignId: string;
  npcId: string;
  playerId: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  checkOutcome?: unknown;
}

const parseNumber = (value: unknown, field: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`checkOutcome.${field} — число.`);
  return value;
};

const parseCheckOutcome = (value: unknown): ICheckOutcome | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('checkOutcome должен быть объектом.');
  const raw = value as Record<string, unknown>;

  if (typeof raw.skill !== 'string') throw new Error('checkOutcome.skill обязателен.');
  const skill = normalizeSkillKey(raw.skill) ?? normalizeToolKey(raw.skill);
  if (!skill) throw new Error('checkOutcome.skill: неизвестный навык или инструмент.');
  if (typeof raw.passed !== 'boolean') throw new Error('checkOutcome.passed — boolean.');

  return {
    skill,
    dc: parseNumber(raw.dc, 'dc'),
    d20: parseNumber(raw.roll, 'roll'),
    bonus: parseNumber(raw.modifier, 'modifier'),
    total: parseNumber(raw.total, 'total'),
    passed: raw.passed,
    knowledgeId: typeof raw.knowledgeId === 'string' ? raw.knowledgeId.trim() || null : null,
  };
};

const parseBody = (body: IBody) => {
  if (!body || typeof body !== 'object') throw new Error('Тело запроса обязательно.');
  if (typeof body.campaignId !== 'string' || !body.campaignId.trim()) throw new Error('campaignId обязателен.');
  if (typeof body.npcId !== 'string' || !body.npcId.trim()) throw new Error('npcId обязателен.');
  if (typeof body.playerId !== 'string' || !body.playerId.trim()) throw new Error('playerId обязателен.');
  return {
    campaignId: body.campaignId.trim(),
    npcId: body.npcId.trim(),
    playerId: body.playerId.trim(),
    messages: body.messages,
    checkOutcome: parseCheckOutcome(body.checkOutcome),
  };
};

export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<IBody>(req);
    return ok(await chatWithNpc(parseBody(body)));
  } catch (e) {
    return toErrorResponse(e);
  }
};
