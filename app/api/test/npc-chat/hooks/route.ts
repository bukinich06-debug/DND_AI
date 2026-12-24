import { requireQuery } from '@/app/api/_shared/requireQuery';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { getHooks } from '@/services/test-npc-chat/getHooks';

export const GET = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    return ok(await getHooks(requireQuery(req.url, 'turnId').trim()));
  } catch (e) {
    return toErrorResponse(e);
  }
};
