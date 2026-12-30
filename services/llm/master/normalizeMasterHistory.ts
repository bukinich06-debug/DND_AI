/** Снимает ведущие префиксы «Мастер:» (в том числе повторные «Мастер: Мастер:») с начала текста. */
export const stripMasterPrefix = (text: string): string => {
  let body = text.trimStart();
  for (;;) {
    const lower = body.toLocaleLowerCase('ru-RU');
    if (!lower.startsWith('мастер')) return body;
    let i = 'мастер'.length;
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (body[i] !== ':') return body;
    const rest = body.slice(i + 1).trimStart();
    if (!rest) return body;
    body = rest;
  }
};

type HistoryReply = Record<string, unknown> & { say: string };

/** Разобранный JSON-ответ с текстовым полем say или null. */
const parseHistoryReply = (text: string): HistoryReply | null => {
  const body = text.trim();
  if (!body.startsWith('{') || !body.endsWith('}')) return null;
  try {
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (typeof (value as Record<string, unknown>).say !== 'string') return null;
    return value as HistoryReply;
  } catch {
    return null;
  }
};

const hasVerdict = (reply: HistoryReply): boolean =>
  typeof reply.verdict === 'string' && reply.verdict.trim().length > 0;

/** Снимает ведущие «Мастер:» с каждой строки текста. */
const stripLinePrefixes = (text: string): string =>
  text
    .split('\n')
    .map((line) => {
      const stripped = stripMasterPrefix(line);
      return stripped === line.trimStart() ? line : stripped;
    })
    .join('\n');

const masterJson = (say: string): string => JSON.stringify({ verdict: 'allowed', say });

/** Приводит одну прошлую реплику assistant к JSON мастера {"verdict":...,"say":...}. */
const toMasterJson = (content: string): string => {
  const body = stripMasterPrefix(content).trim();
  const parsed = parseHistoryReply(body);
  if (parsed) {
    const say = stripLinePrefixes(parsed.say);
    if (hasVerdict(parsed)) {
      return say === parsed.say ? body : JSON.stringify({ ...parsed, say });
    }
    // JSON другого формата (например, ответ NPC без verdict) тоже приводим к формату мастера.
    const action = typeof parsed.do === 'string' ? parsed.do.trim() : '';
    return masterJson([action, say].filter((part) => part.length > 0).join(' '));
  }

  // UI склеивает несколько ответов одного хода (мастер и NPC) в одно сообщение через перенос строки.
  const say = body
    .split('\n')
    .map((line) => {
      const stripped = stripMasterPrefix(line);
      const lineReply = parseHistoryReply(stripped);
      if (lineReply) return stripLinePrefixes(lineReply.say);
      return stripped === line.trimStart() ? line : stripped;
    })
    .join('\n')
    .trim();
  // Реплики NPC остаются внутри say вместе с именем («Марта Хмельная: ...»).
  return masterJson(say);
};

/**
 * История приключения из UI приходит мастеру обычным текстом:
 * «Мастер: ...» и «<Имя NPC>: ...». Перед отправкой в LLM все assistant-сообщения
 * приводятся к единому JSON мастера, чтобы модель видела одинаковый формат ответа.
 * Идущие подряд assistant-сообщения (например, до и после броска) склеиваются в одно.
 * Сообщения игрока не меняются.
 */
export const normalizeMasterHistory = <T extends { role: 'user' | 'assistant'; content: string }>(
  messages: T[]
): T[] => {
  const result: T[] = [];
  for (const message of messages) {
    if (message.role !== 'assistant') {
      result.push(message);
      continue;
    }
    const content = toMasterJson(message.content);
    const previous = result[result.length - 1];
    if (previous && previous.role === 'assistant') {
      const previousSay = parseHistoryReply(previous.content)?.say ?? '';
      const currentSay = parseHistoryReply(content)?.say ?? '';
      const say = [previousSay, currentSay].filter((part) => part.trim().length > 0).join('\n');
      result[result.length - 1] = { ...previous, content: masterJson(say) };
      continue;
    }
    result.push(content === message.content ? message : { ...message, content });
  }
  return result;
};
