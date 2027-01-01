import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { db } from '@/data/shared';
import { isDevToolsEnabled } from '@/domain/shared';

export interface IGuestSession {
  id: string;
  campaignId: string;
  playerId: string;
  llmTurnCount: number;
  restartCount: number;
  expiresAt: Date;
}

const readPositiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const getPlaytestAccessCode = () => process.env.PLAYTEST_ACCESS_CODE?.trim() ?? '';

export const getMaxSessions = () => readPositiveInt(process.env.PLAYTEST_MAX_SESSIONS, 50);
export const getMaxTurnsPerSession = () => readPositiveInt(process.env.PLAYTEST_MAX_TURNS_PER_SESSION, 60);
export const getMaxRestarts = () => readPositiveInt(process.env.PLAYTEST_MAX_RESTARTS, 10);
export const getSessionTtlDays = () => readPositiveInt(process.env.PLAYTEST_SESSION_TTL_DAYS, 14);

/**
 * Строгий режим гостевой авторизации.
 * Локальная разработка (ENABLE_DEV_TOOLS=true без PLAYTEST_ACCESS_CODE) работает как раньше.
 */
export const isGuestAuthStrict = () => {
  const hasCode = getPlaytestAccessCode().length > 0;
  if (hasCode || process.env.GUEST_AUTH_REQUIRED === 'true') return true;
  if (isDevToolsEnabled()) return false;
  return process.env.NODE_ENV === 'production';
};

export const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

/** Сравнение кода доступа за постоянное время (через sha256, чтобы длины совпадали). */
export const isAccessCodeValid = (candidate: unknown) => {
  if (typeof candidate !== 'string') return false;
  const expected = Buffer.from(sha256Hex(getPlaytestAccessCode()), 'hex');
  const actual = Buffer.from(sha256Hex(candidate), 'hex');
  return timingSafeEqual(expected, actual);
};

export const readBearerToken = (request: Request) => {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
};

export const findActiveGuestSession = async (token: string | null): Promise<IGuestSession | null> => {
  if (!token) return null;
  const session = await db.guestSession.findUnique({ where: { tokenHash: sha256Hex(token) } });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;
  return session;
};

export const getClientIp = (request: Request) =>
  request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';

// Простая защита от перебора кода доступа: не больше 10 неудачных попыток с одного IP за 15 минут.
const FAILED_ATTEMPT_LIMIT = 10;
const FAILED_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

export const isStartBlocked = (ip: string) => {
  const entry = failedAttempts.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    failedAttempts.delete(ip);
    return false;
  }
  return entry.count >= FAILED_ATTEMPT_LIMIT;
};

export const registerFailedStart = (ip: string) => {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(ip, { count: 1, resetAt: now + FAILED_ATTEMPT_WINDOW_MS });
    return;
  }
  entry.count += 1;
};

export const clearFailedStarts = (ip: string) => {
  failedAttempts.delete(ip);
};

const corsHeaders = (request: Request) => {
  const configured = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origin = request.headers.get('origin');
  let allowOrigin = '*';
  if (configured.length > 0) allowOrigin = origin && configured.includes(origin) ? origin : configured[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
};

export const withCors = (request: Request, response: NextResponse) => {
  for (const [key, value] of Object.entries(corsHeaders(request))) response.headers.set(key, value);
  return response;
};

export const jsonError = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status });

const SESSION_MISMATCH = { error: 'Сессия устарела или нет доступа', code: 'SESSION_MISMATCH' };
const ITEM_FORBIDDEN = { error: 'Доступ запрещён', code: 'SESSION_MISMATCH' };

interface IRouteRule {
  method: string;
  pattern: RegExp;
  /** Имя path-параметра и его смысл. */
  pathParam?: 'campaignId' | 'playerId' | 'npcId';
  llm?: boolean;
}

// Белый список маршрутов основной игры DND_UI (23 пары метод+путь) и гостевых маршрутов сессии.
const GAME_ROUTES: IRouteRule[] = [
  { method: 'GET', pattern: /^\/api\/guest\/session$/ },
  { method: 'POST', pattern: /^\/api\/guest\/restart$/ },
  { method: 'GET', pattern: /^\/api\/location\/player$/ },
  { method: 'PATCH', pattern: /^\/api\/location\/player$/ },
  { method: 'GET', pattern: /^\/api\/location$/ },
  { method: 'GET', pattern: /^\/api\/location\/links$/ },
  { method: 'GET', pattern: /^\/api\/location\/player\/npcs$/ },
  { method: 'GET', pattern: /^\/api\/location\/player\/monsters$/ },
  { method: 'GET', pattern: /^\/api\/items$/ },
  { method: 'POST', pattern: /^\/api\/items\/equip$/ },
  { method: 'POST', pattern: /^\/api\/items\/unequip$/ },
  { method: 'POST', pattern: /^\/api\/items\/drop$/ },
  { method: 'POST', pattern: /^\/api\/dice-rolls$/ },
  { method: 'POST', pattern: /^\/api\/master$/, llm: true },
  { method: 'POST', pattern: /^\/api\/turn$/, llm: true },
  { method: 'GET', pattern: /^\/api\/players\/([^/]+)$/, pathParam: 'playerId' },
  { method: 'GET', pattern: /^\/api\/campaigns\/([^/]+)$/, pathParam: 'campaignId' },
  { method: 'GET', pattern: /^\/api\/quests$/ },
  { method: 'GET', pattern: /^\/api\/coins$/ },
  { method: 'GET', pattern: /^\/api\/shop\/([^/]+)$/, pathParam: 'npcId' },
  { method: 'POST', pattern: /^\/api\/shop\/([^/]+)\/buy$/, pathParam: 'npcId' },
  { method: 'GET', pattern: /^\/api\/encounter\/active$/ },
  { method: 'POST', pattern: /^\/api\/encounter\/advance$/, llm: true },
  { method: 'POST', pattern: /^\/api\/encounter\/end-turn$/, llm: true },
  { method: 'POST', pattern: /^\/api\/encounter\/player-turn$/, llm: true },
];

const MAX_ACTION_LENGTH = 1000;
const MAX_TOTAL_MESSAGES_LENGTH = 60000;

const readJsonBody = async (request: NextRequest): Promise<Record<string, unknown> | null> => {
  if (request.method === 'GET' || request.method === 'HEAD') return null;
  try {
    const text = await request.clone().text();
    if (!text.trim()) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const asId = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const checkActionLength = (pathname: string, body: Record<string, unknown> | null) => {
  if (!body) return null;
  if (pathname === '/api/encounter/player-turn') {
    if (typeof body.playerAction === 'string' && body.playerAction.length > MAX_ACTION_LENGTH)
      return jsonError(400, { error: 'Слишком длинный текст действия' });
    return null;
  }
  if (pathname !== '/api/turn' && pathname !== '/api/master') return null;
  if (!Array.isArray(body.messages)) return null;
  let total = 0;
  for (const message of body.messages) {
    if (!message || typeof message !== 'object') continue;
    const { role, content } = message as { role?: unknown; content?: unknown };
    if (typeof content !== 'string') continue;
    total += content.length;
    if (role === 'user' && content.length > MAX_ACTION_LENGTH)
      return jsonError(400, { error: 'Слишком длинный текст действия' });
  }
  if (total > MAX_TOTAL_MESSAGES_LENGTH) return jsonError(400, { error: 'Слишком длинный текст действия' });
  return null;
};

const checkOwnership = async (
  rule: IRouteRule,
  pathname: string,
  request: NextRequest,
  body: Record<string, unknown> | null,
  session: IGuestSession
) => {
  const mismatch = () => jsonError(403, SESSION_MISMATCH);
  const params = request.nextUrl.searchParams;

  const campaignIds = [params.get('campaignId'), body ? asId(body.campaignId) : null];
  const playerIds = [params.get('playerId'), body ? asId(body.playerId) : null];

  if (rule.pathParam) {
    const raw = rule.pattern.exec(pathname)?.[1];
    const value = raw ? decodeURIComponent(raw) : null;
    if (rule.pathParam === 'campaignId') campaignIds.push(value);
    if (rule.pathParam === 'playerId') playerIds.push(value);
    if (rule.pathParam === 'npcId' && value) {
      const npc = await db.npc.findUnique({ where: { id: value }, select: { campaignId: true } });
      if (!npc || npc.campaignId !== session.campaignId) return mismatch();
    }
  }

  if (campaignIds.some((id) => id && id !== session.campaignId)) return mismatch();
  if (playerIds.some((id) => id && id !== session.playerId)) return mismatch();

  const locationIds = [params.get('locationId'), body ? asId(body.locationId) : null].filter((id): id is string =>
    Boolean(id)
  );
  for (const locationId of locationIds) {
    const location = await db.location.findUnique({ where: { id: locationId }, select: { campaignId: true } });
    if (!location || location.campaignId !== session.campaignId) return mismatch();
  }

  const encounterId = body ? asId(body.encounterId) : null;
  if (encounterId) {
    const encounter = await db.encounter.findUnique({ where: { id: encounterId }, select: { campaignId: true } });
    if (!encounter || encounter.campaignId !== session.campaignId) return mismatch();
  }

  const itemId = body ? asId(body.itemId) : null;
  if (itemId && pathname.startsWith('/api/items/')) {
    const item = await db.item.findUnique({ where: { id: itemId }, select: { campaignId: true, playerId: true } });
    if (!item || (item.playerId !== session.playerId && item.campaignId !== session.campaignId))
      return jsonError(403, ITEM_FORBIDDEN);
    if (item.campaignId !== session.campaignId) return jsonError(403, ITEM_FORBIDDEN);
  }

  return null;
};

const consumeLlmTurn = async (session: IGuestSession) => {
  const updated = await db.guestSession.updateMany({
    where: { id: session.id, llmTurnCount: { lt: getMaxTurnsPerSession() } },
    data: { llmTurnCount: { increment: 1 } },
  });
  return updated.count > 0;
};

/** Проверка запроса в строгом режиме. Возвращает ответ с ошибкой или null, если запрос можно пропустить. */
export const authorizeGuestRequest = async (request: NextRequest): Promise<NextResponse | null> => {
  const { pathname } = request.nextUrl;
  const method = request.method.toUpperCase();

  if (method === 'POST' && pathname === '/api/guest/start') return null;

  const rule = GAME_ROUTES.find((candidate) => candidate.method === method && candidate.pattern.test(pathname));
  if (!rule) return jsonError(403, { error: 'Доступ запрещён' });

  const session = await findActiveGuestSession(readBearerToken(request));
  if (!session) return jsonError(401, { error: 'Сессия не найдена или истекла' });

  const body = await readJsonBody(request);

  const tooLong = checkActionLength(pathname, body);
  if (tooLong) return tooLong;

  const ownershipError = await checkOwnership(rule, pathname, request, body, session);
  if (ownershipError) return ownershipError;

  if (rule.llm && !(await consumeLlmTurn(session)))
    return jsonError(429, { error: 'Достигнут лимит ходов для этой сессии' });

  return null;
};
