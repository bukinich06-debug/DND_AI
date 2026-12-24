import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { resetPreset } from '@/services/test-npc-chat/resetPreset';

interface IBody {
  presetId?: string;
}

export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<IBody>(req);
    const presetId = typeof body?.presetId === 'string' ? body.presetId.trim() : '';
    if (!presetId) throw new Error('presetId обязателен.');

    return ok(await resetPreset(presetId));
  } catch (e) {
    return toErrorResponse(e);
  }
};
