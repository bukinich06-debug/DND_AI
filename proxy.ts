import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { authorizeGuestRequest, isGuestAuthStrict, withCors } from '@/app/api/_shared/guestAuth';

export const proxy = async (request: NextRequest) => {
  if (request.method === 'OPTIONS') return withCors(request, new NextResponse(null, { status: 204 }));

  if (isGuestAuthStrict()) {
    const denied = await authorizeGuestRequest(request);
    if (denied) return withCors(request, denied);
  }

  return withCors(request, NextResponse.next());
};

export const config = {
  matcher: '/api/:path*',
};
