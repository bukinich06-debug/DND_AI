import { ok, toErrorResponse } from '@/app/api/_shared/respond';
import { requireDevTools } from '@/app/api/test/_shared/requireDevTools';
import { listScenarios } from '@/services/test-inventory/listScenarios';

export const GET = async () => {
  const blocked = requireDevTools();
  if (blocked) return blocked;

  try {
    return ok(await listScenarios());
  } catch (e) {
    return toErrorResponse(e);
  }
};
