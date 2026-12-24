import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { resetNpcChatPreset } from '@/services/test-npc-chat/resetNpcChatPreset';

interface IBody {
  presetId: string;
}

const parseBody = (body: IBody) => {
  if (!body || typeof body !== 'object') throw new Error('Тело запроса обязательно.');
  if (typeof body.presetId !== 'string' || !body.presetId.trim()) throw new Error('presetId обязателен.');
  return { presetId: body.presetId.trim() };
};

export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<IBody>(req);
    return ok(await resetNpcChatPreset(parseBody(body)));
  } catch (e) {
    return toErrorResponse(e);
  }
};
