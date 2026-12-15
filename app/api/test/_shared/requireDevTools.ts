import { NextResponse } from 'next/server';
import { isDevToolsEnabled } from '@/domain/shared';

export const requireDevTools = () => {
  if (isDevToolsEnabled()) return null;
  return NextResponse.json({ error: 'Не найдено.' }, { status: 404 });
};
