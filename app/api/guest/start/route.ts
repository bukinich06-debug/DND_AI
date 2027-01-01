import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db } from '@/data/shared';
import { deleteCampaign } from '@/services/campaign/crud/deleteCampaign';
import { importScenario } from '@/services/scenario/importScenario';
import {
  clearFailedStarts,
  getClientIp,
  getMaxSessions,
  getPlaytestAccessCode,
  getSessionTtlDays,
  isAccessCodeValid,
  isStartBlocked,
  registerFailedStart,
  sha256Hex,
} from '@/app/api/_shared/guestAuth';

export const POST = async (req: Request) => {
  if (!getPlaytestAccessCode()) return NextResponse.json({ error: 'Гостевой доступ отключён' }, { status: 503 });

  const ip = getClientIp(req);
  if (isStartBlocked(ip)) return NextResponse.json({ error: 'Слишком много неудачных попыток' }, { status: 429 });

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const accessCode = body && typeof body === 'object' ? (body as { accessCode?: unknown }).accessCode : undefined;

  if (!isAccessCodeValid(accessCode)) {
    registerFailedStart(ip);
    return NextResponse.json({ error: 'Неверный код доступа' }, { status: 401 });
  }
  clearFailedStarts(ip);

  const activeSessions = await db.guestSession.count({ where: { expiresAt: { gt: new Date() } } });
  if (activeSessions >= getMaxSessions())
    return NextResponse.json({ error: 'Достигнут лимит гостевых сессий' }, { status: 429 });

  const imported = await importScenario({ scenarioKey: 'dusty-road' });
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + getSessionTtlDays() * 24 * 60 * 60 * 1000);

  try {
    await db.guestSession.create({
      data: {
        tokenHash: sha256Hex(token),
        campaignId: imported.campaignId,
        playerId: imported.playerId,
        expiresAt,
      },
    });
  } catch (e) {
    await deleteCampaign(imported.campaignId).catch(() => undefined);
    throw e;
  }

  return NextResponse.json(
    {
      token,
      campaignId: imported.campaignId,
      playerId: imported.playerId,
      expiresAt: expiresAt.toISOString(),
    },
    { status: 201 }
  );
};
