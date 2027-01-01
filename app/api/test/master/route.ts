import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { adjudicatePlayerAction } from '@/services/llm/master/adjudicatePlayerAction';
import { runWithStandaloneTrace } from '@/services/llm/trace/standaloneTrace';
import { clipTraceText } from '@/services/llm/trace/turnTrace';

interface IBody {
  campaignId: string;
  playerId: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}

const parseBody = (body: IBody) => {
  if (!body || typeof body !== 'object') throw new Error('Тело запроса обязательно.');
  if (typeof body.campaignId !== 'string' || !body.campaignId.trim()) throw new Error('campaignId обязателен.');
  if (typeof body.playerId !== 'string' || !body.playerId.trim()) throw new Error('playerId обязателен.');
  return {
    campaignId: body.campaignId.trim(),
    playerId: body.playerId.trim(),
    messages: body.messages,
  };
};

export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<IBody>(req);
    const input = parseBody(body);
    return ok(
      await runWithStandaloneTrace(
        { source: 'api/test/master', campaignId: input.campaignId, playerId: input.playerId, messages: input.messages },
        (turnId) => adjudicatePlayerAction({ ...input, turnId, traceSource: 'api/test/master' }),
        (result) => ({
          stepsCount: 1,
          hasPendingCheck: Boolean(result.check),
          reply: {
            verdict: result.verdict,
            say: clipTraceText(result.say),
            toolCalls: result.toolCalls.map((call) => ({ name: call.name, ok: call.ok })),
          },
        })
      )
    );
  } catch (e) {
    return toErrorResponse(e);
  }
};
