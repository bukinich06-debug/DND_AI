import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { applyShopPreset } from '@/services/test-shop/applyShopPreset';

interface IBody {
  scenario: string;
  playerCoinsCp?: number;
}

const parseBody = (body: IBody) => {
  if (!body || typeof body !== 'object') throw new Error('Тело запроса обязательно.');
  if (typeof body.scenario !== 'string' || !body.scenario.trim()) throw new Error('scenario обязателен.');

  if (body.playerCoinsCp !== undefined) {
    if (typeof body.playerCoinsCp !== 'number' || !Number.isInteger(body.playerCoinsCp) || body.playerCoinsCp < 0)
      throw new Error('playerCoinsCp — целое ≥ 0.');
  }

  return {
    scenario: body.scenario.trim(),
    playerCoinsCp: body.playerCoinsCp,
  };
};

export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<IBody>(req);
    return ok(await applyShopPreset(parseBody(body)));
  } catch (e) {
    return toErrorResponse(e);
  }
};
