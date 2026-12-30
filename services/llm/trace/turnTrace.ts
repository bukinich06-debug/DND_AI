import fs from 'node:fs';
import path from 'node:path';

/**
 * Диагностический трейс ходов. Выключен по умолчанию: включается только при DEBUG_TURN_TRACE=true.
 * Пишет по одной JSON-строке на событие в logs/turn-trace.jsonl (или в DEBUG_TURN_TRACE_FILE).
 * Ошибки записи никогда не роняют ход.
 */

export type TurnTraceEventName =
  | 'turn_start'
  | 'turn_end'
  | 'turn_error'
  | 'plan_system_prompt'
  | 'master_system_prompt'
  | 'npc_system_prompt'
  | 'plan_result'
  | 'master_resume_input'
  | 'master_llm_iter'
  | 'master_parsed'
  | 'master_resume_retry'
  | 'npc_resume_input'
  | 'npc_llm_iter'
  | 'npc_parsed'
  | 'fallback_triggered'
  | 'history_compacted'
  | 'history_compaction_error';

export interface ITurnTraceEvent {
  event: TurnTraceEventName;
  turnId?: string;
  [key: string]: unknown;
}

const MESSAGE_LIMIT = 2000;
const SYSTEM_TAIL = 600;
const VALUE_LIMIT = 4000;
const SECRET_WORDS = new Set([
  'secret',
  'secrets',
  'token',
  'tokens',
  'password',
  'passwd',
  'authorization',
  'cookie',
  'cookies',
  'credential',
  'credentials',
]);
const KEY_QUALIFIERS = new Set(['api', 'secret', 'private', 'access', 'client', 'public']);

/** Разбивает имя поля на слова: camelCase, snake_case, kebab-case. */
const keyWords = (key: string): string[] =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());

/**
 * Поле похоже на секрет: secret, token, password, authorization, cookie, credential как отдельное слово,
 * а также apiKey, secretKey, clientSecret, privateKey, accessKey и т.п.
 * Булевы флаги (например, игровое isSecret) секретами не считаются.
 */
const isSecretKey = (key: string, value: unknown): boolean => {
  if (typeof value === 'boolean') return false;
  const words = keyWords(key);
  if (words.some((word) => SECRET_WORDS.has(word))) return true;
  const joined = words.join('');
  if (joined.includes('apikey') || joined.includes('apisecret')) return true;
  return words.some((word, index) => word === 'key' && index > 0 && KEY_QUALIFIERS.has(words[index - 1]));
};

export const isTurnTraceEnabled = (): boolean => process.env.DEBUG_TURN_TRACE === 'true';

export const createTurnId = (): string => crypto.randomUUID();

const traceFilePath = (): string =>
  process.env.DEBUG_TURN_TRACE_FILE?.trim() || path.join(process.cwd(), 'logs', 'turn-trace.jsonl');

/** Убирает из события поля, похожие на секреты (ключи, токены, заголовки авторизации). */
const redact = (value: unknown, depth = 0): unknown => {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value instanceof Date) return value.toISOString();
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isSecretKey(key, item) ? '[redacted]' : redact(item, depth + 1);
  }
  return out;
};

export const writeTurnTrace = (event: ITurnTraceEvent): void => {
  if (!isTurnTraceEnabled()) return;
  try {
    const file = traceFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const safe = redact(event) as Record<string, unknown>;
    fs.appendFileSync(file, JSON.stringify({ ...safe, ts: new Date().toISOString() }) + '\n');
  } catch {
    // Диагностика не должна ломать ход.
  }
};

/** Обрезает длинный текст, сохраняя исходную длину в пометке. */
export const clipTraceText = (text: string | null | undefined, limit = MESSAGE_LIMIT): string | null => {
  if (text === null || text === undefined) return null;
  if (text.length <= limit) return text;
  return text.slice(0, limit) + '…[+' + (text.length - limit) + ' симв.]';
};

/** Компактное представление произвольного значения (результат tool и т.п.). */
export const compactTraceValue = (value: unknown, limit = VALUE_LIMIT): unknown => {
  if (value === undefined) return undefined;
  try {
    const json = JSON.stringify(value);
    if (json === undefined) return String(value);
    if (json.length <= limit) return JSON.parse(json) as unknown;
    return { truncated: true, length: json.length, preview: json.slice(0, limit) };
  } catch {
    return String(value);
  }
};

export interface ITraceMessageLike {
  role: string;
  content?: string | null;
  tool_calls?: unknown;
  tool_call_id?: string;
}

/**
 * Сообщения для трейса: роль и текст (до 2000 символов), tool_calls как есть.
 * Системный промпт при compactSystem пишется коротко: длина и хвост.
 */
export const traceMessages = (
  messages: ReadonlyArray<ITraceMessageLike>,
  options?: { compactSystem?: boolean }
): Array<Record<string, unknown>> =>
  messages.map((message) => {
    const content = typeof message.content === 'string' ? message.content : (message.content ?? null);
    if (message.role === 'system' && options?.compactSystem) {
      return {
        role: 'system',
        length: content?.length ?? 0,
        tail: content ? content.slice(-SYSTEM_TAIL) : null,
      };
    }
    const out: Record<string, unknown> = { role: message.role, content: clipTraceText(content) };
    if (message.tool_calls) out.tool_calls = compactTraceValue(message.tool_calls);
    if (message.tool_call_id) out.tool_call_id = message.tool_call_id;
    return out;
  });

export const traceRoles = (messages: ReadonlyArray<{ role: string }>): string[] => messages.map((m) => m.role);

/** Имена tools, которые реально передаются в LLM. */
export const traceToolNames = (tools: ReadonlyArray<{ function: { name: string } }>): string[] =>
  tools.map((tool) => tool.function.name);

/** Компактный лог выполненного tool. */
export const traceToolLog = (log: {
  name: string;
  args: unknown;
  ok: boolean;
  result?: unknown;
  error?: string;
}): Record<string, unknown> => ({
  name: log.name,
  args: compactTraceValue(log.args),
  ok: log.ok,
  ...(log.error !== undefined ? { error: log.error } : {}),
  ...(log.result !== undefined ? { result: compactTraceValue(log.result) } : {}),
});

/** Сырые tool_calls от LLM до парсинга аргументов. */
export const traceRawToolCalls = (
  calls: ReadonlyArray<{ id: string; function?: { name?: string; arguments?: string } }> | undefined | null
): Array<Record<string, unknown>> =>
  (calls ?? []).map((call) => ({
    id: call.id,
    name: call.function?.name ?? null,
    arguments: clipTraceText(call.function?.arguments ?? null),
  }));
