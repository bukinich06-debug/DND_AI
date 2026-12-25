import { splitTrailingQuotedSpeech, stripLeadingNpcPrefix } from './normalizeNpcHistory';
import { parseRequestedCheck, type IRequestedCheck } from '@/services/llm/check/parseRequestedCheck';

export interface INpcReply {
  say: string;
  do: string | null;
  check?: IRequestedCheck | null;
  openShop?: { specialtyKey: string };
}

const tryParseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const extractJsonObject = (raw: string) => {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  return tryParseJson(raw.slice(start, end + 1));
};

const asReply = (value: unknown): INpcReply | null => {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;

  let check: IRequestedCheck | null = null;
  if (obj.check !== undefined && obj.check !== null) {
    check = parseRequestedCheck(obj.check);
    if (!check) check = null;
  }

  if (obj.say !== undefined && obj.say !== null && typeof obj.say !== 'string') return null;
  const speech = typeof obj.say === 'string' ? obj.say.trim() : '';
  if (!check && !speech) return null;

  let action: string | null = null;
  if (obj.do === null || obj.do === undefined) action = null;
  else if (typeof obj.do === 'string') action = obj.do.trim() || null;
  else return null;

  let openShop: { specialtyKey: string } | undefined;
  if (obj.openShop !== undefined && obj.openShop !== null) {
    if (typeof obj.openShop === 'object' && obj.openShop !== null) {
      const shop = obj.openShop as Record<string, unknown>;
      if (typeof shop.specialtyKey === 'string' && shop.specialtyKey.trim()) {
        openShop = { specialtyKey: shop.specialtyKey.trim() };
      }
    }
  }

  return { say: speech, do: action, check, openShop };
};

const FIRST_PERSON = new Set([
  'я',
  'мы',
  'мне',
  'меня',
  'мной',
  'мною',
  'нам',
  'нас',
  'нами',
  'мой',
  'моя',
  'моё',
  'мои',
  'наш',
  'наша',
  'наше',
  'наши',
]);

const words = (text: string) =>
  text
    .toLocaleLowerCase('ru-RU')
    .split(/[^\p{L}\p{N}-]+/u)
    .filter(Boolean);

/** Короткая ремарка-действие в 3-м лице: одно предложение, без местоимений первого лица. */
const isShortThirdPersonRemark = (remark: string, npcName?: string | null): boolean => {
  const value = remark.trim();
  if (!value || value.length > 120) return false;
  if (!/[.!?…]$/.test(value)) return false;
  // Внутри ремарки не должно быть других предложений и кавычек.
  if (/[.!?…]\s+\S/.test(value.slice(0, -1))) return false;
  if (/[«»„“”"]/.test(value)) return false;

  const tokens = words(value);
  if (tokens.length === 0 || tokens.length > 14) return false;
  if (tokens.some((token) => FIRST_PERSON.has(token))) return false;

  const name = npcName?.trim().toLocaleLowerCase('ru-RU');
  if (name && value.toLocaleLowerCase('ru-RU').startsWith(name)) return true;

  // Настоящее время 3-го лица: «кладёт», «кивает», «улыбается», «протягивают».
  return tokens.some((token) => /(?:ет|ёт|ит|ут|ют|ат|ят)(?:ся|сь)?$/.test(token) && token.length >= 4);
};

const unwrapQuotes = (text: string) => {
  const quoted = splitTrailingQuotedSpeech(text);
  return quoted && !quoted.before ? quoted.speech : text;
};

/**
 * Модель иногда копирует формат истории из UI («Марта Хмельная: Кладёт монеты. «Держи.»»)
 * внутрь say. Снимаем префикс имени и, если do пуст, переносим ремарку-действие в do.
 */
const sanitizeNpcReply = (reply: INpcReply, npcName?: string | null): INpcReply => {
  let say = reply.say.trim();
  let action = reply.do;
  let hadPrefix = false;

  // Префикс может повторяться, снимаем все ведущие.
  for (let i = 0; i < 3; i += 1) {
    const stripped = stripLeadingNpcPrefix(say, npcName);
    if (!stripped.matched) break;
    hadPrefix = true;
    say = stripped.rest;
  }

  if (!action) {
    const tail = splitTrailingQuotedSpeech(say);
    if (tail && tail.before && tail.speech && (hadPrefix || isShortThirdPersonRemark(tail.before, npcName))) {
      action = tail.before;
      say = unwrapQuotes(tail.speech);
    } else if (hadPrefix) {
      say = unwrapQuotes(say);
    }
  } else if (hadPrefix) {
    say = unwrapQuotes(say);
  }

  return { ...reply, say, do: action };
};

export const parseNpcReply = (raw: string, npcName?: string | null): INpcReply => {
  const trimmed = raw.trim();
  const parsed = asReply(tryParseJson(trimmed)) ?? asReply(extractJsonObject(trimmed));
  if (parsed) return sanitizeNpcReply(parsed, npcName);

  // Ответ без JSON: возможно, это строка в формате «Имя: Действие. «Речь»».
  const fallback = stripLeadingNpcPrefix(trimmed, npcName);
  if (fallback.matched && fallback.rest) {
    return sanitizeNpcReply({ say: trimmed, do: null, check: null }, npcName);
  }
  return { say: trimmed, do: null, check: null };
};
