import { NextResponse } from 'next/server';
import { findActiveGuestSession, readBearerToken } from '@/app/api/_shared/guestAuth';

export const GET = async (req: Request) => {
  const session = await findActiveGuestSession(readBearerToken(req));
  if (!session) return NextResponse.json({ error: 'Сессия не найдена или истекла' }, { status: 401 });

  return NextResponse.json({
    campaignId: session.campaignId,
    playerId: session.playerId,
    expiresAt: session.expiresAt.toISOString(),
  });
};
