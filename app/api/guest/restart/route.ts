import { NextResponse } from 'next/server';
import { db } from '@/data/shared';
import { deleteCampaign } from '@/services/campaign/crud/deleteCampaign';
import { importScenario } from '@/services/scenario/importScenario';
import { findActiveGuestSession, getMaxRestarts, readBearerToken } from '@/app/api/_shared/guestAuth';

const conflict = (session: { campaignId: string; playerId: string }) =>
  NextResponse.json(
    { error: 'Сессия уже была перезапущена', campaignId: session.campaignId, playerId: session.playerId },
    { status: 409 }
  );

export const POST = async (req: Request) => {
  const session = await findActiveGuestSession(readBearerToken(req));
  if (!session) return NextResponse.json({ error: 'Сессия не найдена или истекла' }, { status: 401 });

  let body: unknown = null;
  try {
    const text = await req.text();
    body = text.trim() ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  const expected =
    body && typeof body === 'object' ? (body as { expectedCampaignId?: unknown }).expectedCampaignId : undefined;
  if (typeof expected === 'string' && expected && expected !== session.campaignId) return conflict(session);

  if (session.restartCount >= getMaxRestarts())
    return NextResponse.json({ error: 'Достигнут лимит перезапусков для этой сессии' }, { status: 429 });

  const imported = await importScenario({ scenarioKey: 'dusty-road' });

  let updatedCount = 0;
  try {
    const updated = await db.guestSession.updateMany({
      where: { id: session.id, campaignId: session.campaignId, restartCount: { lt: getMaxRestarts() } },
      data: { campaignId: imported.campaignId, playerId: imported.playerId, restartCount: { increment: 1 } },
    });
    updatedCount = updated.count;
  } catch (e) {
    await deleteCampaign(imported.campaignId).catch(() => undefined);
    throw e;
  }

  if (updatedCount === 0) {
    await deleteCampaign(imported.campaignId).catch(() => undefined);
    const current = await db.guestSession.findUnique({ where: { id: session.id } });
    if (!current || current.expiresAt.getTime() <= Date.now())
      return NextResponse.json({ error: 'Сессия не найдена или истекла' }, { status: 401 });
    if (current.campaignId !== session.campaignId) return conflict(current);
    return NextResponse.json({ error: 'Достигнут лимит перезапусков для этой сессии' }, { status: 429 });
  }

  return NextResponse.json({
    campaignId: imported.campaignId,
    playerId: imported.playerId,
    expiresAt: session.expiresAt.toISOString(),
  });
};
