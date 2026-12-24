import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { getState } from '@/services/test-npc-chat/getState';

export const GET = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const params = new URL(req.url).searchParams;
    const campaignId = params.get('campaignId')?.trim() || '';
    const npcId = params.get('npcId')?.trim() || '';
    const playerId = params.get('playerId')?.trim() || '';

    if (!campaignId) throw new Error('campaignId обязателен.');
    if (!npcId) throw new Error('npcId обязателен.');
    if (!playerId) throw new Error('playerId обязателен.');

    return ok(await getState({ campaignId, npcId, playerId }));
  } catch (e) {
    return toErrorResponse(e);
  }
};
