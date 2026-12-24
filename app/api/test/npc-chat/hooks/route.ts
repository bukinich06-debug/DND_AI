import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { getTurn } from '@/services/llm/hooks/store/hookLogStore';

export const GET = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const turnId = new URL(req.url).searchParams.get('turnId')?.trim() || '';
    if (!turnId) throw new Error('turnId обязателен.');

    const turn = getTurn(turnId);
    if (!turn) throw new Error('Ход post-hooks не найден.');

    return ok({ turn });
  } catch (e) {
    return toErrorResponse(e);
  }
};
