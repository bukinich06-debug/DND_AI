import { parseJson } from '@/app/api/_shared/parseJson';
import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { importScenario } from '@/services/scenario/importScenario';

/** Создаёт новую кампанию из JSON-сценария: { scenarioKey }, { scenario } или сам JSON сценария. */
export const POST = async (req: Request) => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    const body = await parseJson<unknown>(req);
    return ok(await importScenario(body), 201);
  } catch (e) {
    return toErrorResponse(e);
  }
};
