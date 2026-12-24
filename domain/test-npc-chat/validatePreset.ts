import { RELATION_SCORE_MAX, RELATION_SCORE_MIN } from '@/domain/npc/constants/relationThresholds';
import { getSpecialtyByKey } from '@/domain/shop/specialty';
import { KnowledgeReveal, LocationKind, MemoryKind } from '@/domain/shared';
import type {
  ITestNpcChatExtraLocation,
  ITestNpcChatExtraNpc,
  ITestNpcChatKnowledge,
  ITestNpcChatMemory,
  ITestNpcChatPreset,
} from './types';

const ID_RE = /^[a-z][a-zA-Z0-9]*$/;

const ALLOWED_PRESET = new Set([
  'id',
  'title',
  'description',
  'npcName',
  'npcRole',
  'initialRelation',
  'suggestedPrompts',
  'appearance',
  'personality',
  'speech',
  'habits',
  'attitude',
  'shopSpecialtyKey',
  'playerCoinsCp',
  'knowledge',
  'memories',
  'extraLocations',
  'extraNpcs',
]);

const ALLOWED_KNOWLEDGE = new Set(['title', 'content', 'reveal', 'skillHint', 'dc']);
const ALLOWED_MEMORY = new Set(['summary', 'kind', 'importance']);
const ALLOWED_EXTRA_LOCATION = new Set([
  'id',
  'name',
  'kind',
  'summary',
  'description',
  'features',
  'tags',
]);
const ALLOWED_EXTRA_NPC = new Set([
  'id',
  'name',
  'title',
  'appearance',
  'personality',
  'speech',
  'habits',
  'attitude',
  'acquaintanceNote',
]);

const reveals = new Set<string>(Object.values(KnowledgeReveal));
const memoryKinds = new Set<string>(Object.values(MemoryKind));
const locationKinds = new Set<string>(Object.values(LocationKind));

const assertObject = (raw: unknown, where: string): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: должен быть объектом.`);
  return raw as Record<string, unknown>;
};

const assertAllowed = (row: Record<string, unknown>, allowed: Set<string>, where: string) => {
  for (const field of Object.keys(row)) {
    if (!allowed.has(field)) throw new Error(`${where}: запрещённое поле «${field}».`);
  }
};

const assertNonEmpty = (value: unknown, where: string, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where}: ${field} обязателен.`);
  return value.trim();
};

const assertIntInRange = (value: unknown, where: string, field: string, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new Error(`${where}: ${field} — целое от ${min} до ${max}.`);
  return value;
};

const assertNonNegInt = (value: unknown, where: string, field: string): number =>
  assertIntInRange(value, where, field, 0, Number.MAX_SAFE_INTEGER);

const assertNullableString = (value: unknown, where: string, field: string): string | null => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error(`${where}: ${field} — строка или null.`);
  const trimmed = value.trim();
  return trimmed || null;
};

const parseKnowledge = (raw: unknown, where: string): ITestNpcChatKnowledge => {
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_KNOWLEDGE, where);

  const title = assertNonEmpty(row.title, where, 'title');
  const content = assertNonEmpty(row.content, where, 'content');
  if (typeof row.reveal !== 'string' || !reveals.has(row.reveal))
    throw new Error(`${where}: reveal — open | check | hidden.`);

  const skillHint = assertNullableString(row.skillHint, where, 'skillHint');
  let dc: number | null = null;
  if (row.dc !== undefined && row.dc !== null) dc = assertNonNegInt(row.dc, where, 'dc');

  if (row.reveal === KnowledgeReveal.check && dc === null)
    throw new Error(`${where}: для reveal=check нужен dc.`);

  return { title, content, reveal: row.reveal as KnowledgeReveal, skillHint, dc };
};

const parseMemory = (raw: unknown, where: string): ITestNpcChatMemory => {
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_MEMORY, where);

  const summary = assertNonEmpty(row.summary, where, 'summary');
  if (typeof row.kind !== 'string' || !memoryKinds.has(row.kind))
    throw new Error(`${where}: kind — один из MemoryKind.`);
  const importance = assertIntInRange(row.importance, where, 'importance', 1, 5);

  return { summary, kind: row.kind as MemoryKind, importance };
};

const parseExtraLocation = (raw: unknown, where: string): ITestNpcChatExtraLocation => {
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_EXTRA_LOCATION, where);

  const id = assertNonEmpty(row.id, where, 'id');
  const name = assertNonEmpty(row.name, where, 'name');
  const kind = assertNonEmpty(row.kind, where, 'kind');
  if (!locationKinds.has(kind)) throw new Error(`${where}: kind — один из LocationKind.`);
  const summary = assertNonEmpty(row.summary, where, 'summary');
  const description = assertNonEmpty(row.description, where, 'description');
  const features = assertNonEmpty(row.features, where, 'features');
  if (!Array.isArray(row.tags) || row.tags.some((tag) => typeof tag !== 'string'))
    throw new Error(`${where}: tags — массив строк.`);

  return {
    id,
    name,
    kind,
    summary,
    description,
    features,
    tags: row.tags.map((tag) => String(tag).trim()).filter(Boolean),
  };
};

const parseExtraNpc = (raw: unknown, where: string): ITestNpcChatExtraNpc => {
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_EXTRA_NPC, where);

  return {
    id: assertNonEmpty(row.id, where, 'id'),
    name: assertNonEmpty(row.name, where, 'name'),
    title: assertNullableString(row.title, where, 'title'),
    appearance: assertNonEmpty(row.appearance, where, 'appearance'),
    personality: assertNonEmpty(row.personality, where, 'personality'),
    speech: assertNonEmpty(row.speech, where, 'speech'),
    habits: assertNonEmpty(row.habits, where, 'habits'),
    attitude: assertNullableString(row.attitude, where, 'attitude'),
    acquaintanceNote: assertNullableString(row.acquaintanceNote, where, 'acquaintanceNote'),
  };
};

export const validatePreset = (raw: unknown, fileName: string): ITestNpcChatPreset => {
  const where = fileName;
  const expectedId = fileName.replace(/\.json$/i, '');
  const row = assertObject(raw, where);
  assertAllowed(row, ALLOWED_PRESET, where);

  if (typeof row.id !== 'string' || !ID_RE.test(row.id))
    throw new Error(`${where}: id — латиница, с буквы, без пробелов и дефисов (например innkeeper).`);
  if (row.id !== expectedId) throw new Error(`${where}: id должен совпадать с именем файла (${expectedId}).`);

  const title = assertNonEmpty(row.title, where, 'title');
  const description = assertNonEmpty(row.description, where, 'description');
  const npcName = assertNonEmpty(row.npcName, where, 'npcName');
  const npcRole = assertNonEmpty(row.npcRole, where, 'npcRole');
  const initialRelation = assertIntInRange(row.initialRelation, where, 'initialRelation', RELATION_SCORE_MIN, RELATION_SCORE_MAX);

  if (!Array.isArray(row.suggestedPrompts) || row.suggestedPrompts.length === 0)
    throw new Error(`${where}: suggestedPrompts — непустой массив строк.`);
  const suggestedPrompts = row.suggestedPrompts.map((prompt, index) => {
    if (typeof prompt !== 'string' || !prompt.trim())
      throw new Error(`${where}: suggestedPrompts[${index}] — непустая строка.`);
    return prompt.trim();
  });

  const appearance = assertNonEmpty(row.appearance, where, 'appearance');
  const personality = assertNonEmpty(row.personality, where, 'personality');
  const speech = assertNonEmpty(row.speech, where, 'speech');
  const habits = assertNonEmpty(row.habits, where, 'habits');
  const attitude = assertNullableString(row.attitude, where, 'attitude');

  let shopSpecialtyKey: string | null = null;
  if (row.shopSpecialtyKey !== undefined && row.shopSpecialtyKey !== null) {
    if (typeof row.shopSpecialtyKey !== 'string' || !row.shopSpecialtyKey.trim())
      throw new Error(`${where}: shopSpecialtyKey — непустая строка или null.`);
    shopSpecialtyKey = row.shopSpecialtyKey.trim();
    getSpecialtyByKey(shopSpecialtyKey);
  }

  const playerCoinsCp = assertNonNegInt(row.playerCoinsCp, where, 'playerCoinsCp');

  if (!Array.isArray(row.knowledge)) throw new Error(`${where}: knowledge — массив.`);
  const knowledge = row.knowledge.map((item, index) => parseKnowledge(item, `${where}.knowledge[${index}]`));

  if (!Array.isArray(row.memories)) throw new Error(`${where}: memories — массив.`);
  const memories = row.memories.map((item, index) => parseMemory(item, `${where}.memories[${index}]`));

  const extraLocations = Array.isArray(row.extraLocations)
    ? row.extraLocations.map((item, index) => parseExtraLocation(item, `${where}.extraLocations[${index}]`))
    : [];
  const extraNpcs = Array.isArray(row.extraNpcs)
    ? row.extraNpcs.map((item, index) => parseExtraNpc(item, `${where}.extraNpcs[${index}]`))
    : [];

  return {
    id: row.id,
    title,
    description,
    npcName,
    npcRole,
    initialRelation,
    suggestedPrompts,
    appearance,
    personality,
    speech,
    habits,
    attitude,
    shopSpecialtyKey,
    playerCoinsCp,
    knowledge,
    memories,
    extraLocations,
    extraNpcs,
  };
};

export const assertUniqueIds = (presets: ITestNpcChatPreset[]) => {
  const seen = new Set<string>();
  for (const preset of presets) {
    if (seen.has(preset.id)) throw new Error(`Дублирующийся id пресета: ${preset.id}.`);
    seen.add(preset.id);
  }
};
