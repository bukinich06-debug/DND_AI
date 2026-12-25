export interface INpcHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface IQuotedTail {
  /** Текст перед открывающей кавычкой речи. Пустой, если вся строка — речь в кавычках. */
  before: string;
  /** Речь внутри внешних кавычек. */
  speech: string;
}

const QUOTE_PAIRS: Array<{ open: string; close: string[] }> = [
  { open: '«', close: ['»'] },
  { open: '„', close: ['“', '”', '"'] },
  { open: '"', close: ['"'] },
  { open: '“', close: ['”'] },
];

const fold = (value: string) => value.toLocaleLowerCase('ru-RU');

/**
 * Снимает ведущий префикс «<Имя NPC>:» без регулярных выражений,
 * поэтому спецсимволы в имени безопасны. Сравнение без учёта регистра.
 */
export const stripLeadingNpcPrefix = (
  text: string,
  npcName: string | null | undefined
): { matched: boolean; rest: string } => {
  const name = npcName?.trim() ?? '';
  if (!name) return { matched: false, rest: text };
  const body = text.trimStart();
  if (fold(body.slice(0, name.length)) !== fold(name)) return { matched: false, rest: text };
  let i = name.length;
  while (i < body.length && /\s/.test(body[i])) i += 1;
  if (body[i] !== ':') return { matched: false, rest: text };
  return { matched: true, rest: body.slice(i + 1).trim() };
};

/**
 * Если строка заканчивается речью в кавычках «...» / „...“ / "...",
 * отделяет текст перед открывающей кавычкой от речи внутри.
 */
export const splitTrailingQuotedSpeech = (text: string): IQuotedTail | null => {
  const value = text.trim();
  if (value.length < 2) return null;
  const last = value[value.length - 1];

  for (const pair of QUOTE_PAIRS) {
    if (!pair.close.includes(last)) continue;

    if (value.startsWith(pair.open)) {
      return { before: '', speech: value.slice(pair.open.length, -1).trim() };
    }

    if (pair.open === '"') {
      // Прямые кавычки одинаковы с обеих сторон: открывающей считаем кавычку после пробела.
      const idx = Math.max(value.lastIndexOf(' "'), value.lastIndexOf('\n"'), value.lastIndexOf('\t"'));
      if (idx < 0) continue;
      return { before: value.slice(0, idx).trim(), speech: value.slice(idx + 2, -1).trim() };
    }

    const openIdx = value.lastIndexOf(pair.open);
    if (openIdx <= 0) continue;
    return { before: value.slice(0, openIdx).trim(), speech: value.slice(openIdx + pair.open.length, -1).trim() };
  }
  return null;
};

const normalizeLine = (line: string, npcName: string): string => {
  const stripped = stripLeadingNpcPrefix(line, npcName);
  if (!stripped.matched) return line;
  const rest = stripped.rest;
  if (!rest) return line;

  // Модель уже могла вернуть JSON — оставляем как есть.
  if (rest.startsWith('{')) return rest;

  const quoted = splitTrailingQuotedSpeech(rest);
  if (quoted && quoted.speech) {
    return JSON.stringify({ say: quoted.speech, do: quoted.before || null });
  }
  return JSON.stringify({ say: rest, do: null });
};

/**
 * История приключения из UI склеивает ответы NPC в строки вида
 * «Марта Хмельная: Кивает на люк. «Добро…»» и отправляет их агенту NPC с ролью assistant.
 * Чтобы модель не копировала этот формат от третьего лица, строки этого NPC
 * переводятся обратно в JSON {"say": ..., "do": ...}. Строки «Мастер: ...»,
 * других NPC и реплики игрока не меняются.
 */
export const normalizeNpcHistory = (
  messages: INpcHistoryMessage[],
  npcName: string | null | undefined
): INpcHistoryMessage[] => {
  const name = npcName?.trim() ?? '';
  if (!name) return messages;
  return messages.map((message) => {
    if (message.role !== 'assistant') return message;
    const lines = message.content.split('\n');
    const normalized = lines.map((line) => normalizeLine(line, name));
    if (normalized.every((line, index) => line === lines[index])) return message;
    return { ...message, content: normalized.join('\n') };
  });
};
