import { requireQuery } from '@/app/api/_shared/requireQuery';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { getState } from '@/services/test-npc-chat/getState';

export const GET = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    return ok(
      await getState({
        campaignId: requireQuery(req.url, 'campaignId'),
        npcId: requireQuery(req.url, 'npcId'),
        playerId: requireQuery(req.url, 'playerId'),
      })
    );
  } catch (e) {
    return toErrorResponse(e);
  }
};
