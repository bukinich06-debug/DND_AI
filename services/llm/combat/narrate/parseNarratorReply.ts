const extractJsonObject = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) return fence[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1);
  return null;
};

export const parseNarratorReply = (content: string | null | undefined): string | null => {
  if (!content?.trim()) return null;

  const jsonText = extractJsonObject(content);
  if (jsonText) {
    try {
      const parsed = JSON.parse(jsonText) as { say?: unknown };
      if (typeof parsed.say === 'string') {
        const say = parsed.say.trim();
        return say || null;
      }
    } catch {
      // fall through to plain text
    }
  }

  const plain = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^\s*\{[\s\S]*\}\s*$/m, '')
    .trim();
  if (!plain) return null;
  if (/^[\[{]/.test(plain)) return null;
  return plain;
};
