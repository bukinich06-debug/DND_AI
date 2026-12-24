import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { listPresets } from '@/services/test-npc-chat/listPresets';

export const GET = async () => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    return ok(await listPresets());
  } catch (e) {
    return toErrorResponse(e);
  }
};
