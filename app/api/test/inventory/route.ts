import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { applyInventoryPreset } from '@/services/test-inventory/applyInventoryPreset';

interface IBody {
  scenarioId: string;
}

const parseBody = (body: IBody) => {
  if (!body || typeof body !== 'object') throw new Error('Тело запроса обязательно.');
  if (typeof body.scenarioId !== 'string' || !body.scenarioId.trim()) throw new Error('scenarioId обязателен.');
  return { scenarioId: body.scenarioId.trim() };
};

export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<IBody>(req);
    return ok(await applyInventoryPreset(parseBody(body)));
  } catch (e) {
    return toErrorResponse(e);
  }
};
