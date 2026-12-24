import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { buyFromShop } from '@/services/shop/buyFromShop';

interface IBuyLineBody {
  itemId: string;
  quantity: number;
}

interface IBody {
  playerId: string;
  itemId?: string;
  quantity?: number;
  items?: IBuyLineBody[];
}

const parseLine = (line: IBuyLineBody) => {
  if (!line || typeof line !== 'object') throw new Error('Каждый элемент items обязателен.');
  if (typeof line.itemId !== 'string' || !line.itemId.trim()) throw new Error('itemId обязателен.');
  if (typeof line.quantity !== 'number' || !Number.isInteger(line.quantity) || line.quantity < 1)
    throw new Error('quantity должно быть положительным целым числом.');

  return { itemId: line.itemId.trim(), quantity: line.quantity };
};

const parseBody = (body: IBody, npcId: string) => {
  if (!body || typeof body !== 'object') throw new Error('Тело запроса обязательно.');
  if (typeof body.playerId !== 'string' || !body.playerId.trim()) throw new Error('playerId обязателен.');

  let items: Array<{ itemId: string; quantity: number }>;

  if (Array.isArray(body.items)) {
    if (body.items.length < 1) throw new Error('items должен содержать хотя бы один товар.');
    items = body.items.map(parseLine);
  } else if (typeof body.itemId === 'string' && body.itemId.trim()) {
    items = [parseLine({ itemId: body.itemId, quantity: body.quantity as number })];
  } else {
    throw new Error('Укажите items или itemId.');
  }

  return {
    playerId: body.playerId.trim(),
    npcId,
    items,
  };
};

export const POST = async (req: Request, { params }: { params: Promise<{ npcId: string }> }) => {
  try {
    const { npcId } = await params;
    const body = await parseJson<IBody>(req);
    const input = parseBody(body, npcId);
    return ok(await buyFromShop(input));
  } catch (e) {
    return toErrorResponse(e);
  }
};
