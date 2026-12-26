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

/**
 * История приключения из UI склеивает ответы мастера в строки вида «Мастер: ...»
 * и отправляет их обратно мастеру с ролью assistant. Чтобы модель не копировала
 * этот префикс внутрь say, он снимается с assistant-сообщений.
 * Если после префикса идёт JSON-ответ мастера, остаётся сам JSON.
 */
export const normalizeMasterHistory = <T extends { role: 'user' | 'assistant'; content: string }>(messages: T[]): T[] =>
  messages.map((message) => {
    if (message.role !== 'assistant') return message;
    const lines = message.content.split('\n');
    const normalized = lines.map((line) => {
      const stripped = stripMasterPrefix(line);
      return stripped === line.trimStart() && line === line.trimStart() ? line : stripped;
    });
    if (normalized.every((line, index) => line === lines[index])) return message;
    return { ...message, content: normalized.join('\n') };
  });
