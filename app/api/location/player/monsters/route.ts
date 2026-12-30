import { requireQuery } from '@/app/api/_shared/requireQuery';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { listMonstersAtPlayerLocation } from '@/services/monster/crud/listMonstersAtPlayerLocation';

export const GET = async (req: Request) => {
  try {
    const playerId = requireQuery(req.url, 'playerId');
    return ok(await listMonstersAtPlayerLocation(playerId));
  } catch (e) {
    return toErrorResponse(e);
  }
};
