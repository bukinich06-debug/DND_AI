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

const parseCheckOutcome = (raw: unknown): ICheckOutcome | undefined => {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('checkOutcome должен быть объектом.');

  const row = raw as Record<string, unknown>;
  if (typeof row.skill !== 'string' || !row.skill.trim()) throw new Error('checkOutcome.skill обязателен.');

  const skill = normalizeSkillKey(row.skill) ?? normalizeToolKey(row.skill);
  if (!skill) throw new Error('checkOutcome.skill — неизвестный навык или инструмент.');

  for (const field of ['dc', 'd20', 'bonus', 'total'] as const) {
    if (typeof row[field] !== 'number' || !Number.isFinite(row[field]))
      throw new Error(`checkOutcome.${field} — число.`);
  }

  if (typeof row.passed !== 'boolean') throw new Error('checkOutcome.passed — boolean.');

  let knowledgeId: string | null = null;
  if (row.knowledgeId !== undefined && row.knowledgeId !== null) {
    if (typeof row.knowledgeId !== 'string' || !row.knowledgeId.trim())
      throw new Error('checkOutcome.knowledgeId — строка или null.');
    knowledgeId = row.knowledgeId.trim();
  }

  return {
    skill,
    dc: row.dc as number,
    d20: row.d20 as number,
    bonus: row.bonus as number,
    total: row.total as number,
    passed: row.passed,
    knowledgeId,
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
