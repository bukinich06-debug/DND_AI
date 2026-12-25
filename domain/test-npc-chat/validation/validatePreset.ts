import { RELATION_SCORE_MAX, RELATION_SCORE_MIN } from '@/domain/npc';
import { normalizeSkillKey } from '@/domain/player';
import { KnowledgeReveal, MemoryKind } from '@/domain/shared';
import { getSpecialtyByKey } from '@/domain/shop/specialty';
import type { INpcChatPreset } from '../types';

const ID_RE = /^[a-z][a-zA-Z0-9]*$/;

const PRESET_FIELDS = [
  'id',
  'title',
  'description',
  'initialRelation',
  'suggestedPrompts',
  'npc',
  'knowledge',
  'memories',
];
const NPC_FIELDS = [
  'name',
  'role',
  'appearance',
  'personality',
  'speech',
  'habits',
  'attitude',
  'shopSpecialtyKey',
  'voiceReference',
  'sampleReplies',
  'currentConcern',
  'biases',
];
const KNOWLEDGE_FIELDS = ['title', 'content', 'reveal', 'skillHint', 'dc'];
const MEMORY_FIELDS = ['summary', 'kind', 'importance', 'aboutPlayer'];

const assertObject = (raw: unknown, where: string, allowed: string[]): Record<string, unknown> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: должен быть объектом.`);
  for (const field of Object.keys(raw)) {
    if (!allowed.includes(field)) throw new Error(`${where}: запрещённое поле «${field}».`);
  }
  return raw as Record<string, unknown>;
};

const assertList = (value: unknown, where: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`${where}: должен быть массивом.`);
  return value;
};

const assertText = (value: unknown, where: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where}: непустая строка обязательна.`);
  return value.trim();
};

const assertOptionalText = (value: unknown, where: string): string | undefined => {
  if (value === undefined) return undefined;
  return assertText(value, where);
};

const assertSampleReplies = (value: unknown, where: string): string[] | undefined => {
  if (value === undefined) return undefined;
  const list = assertList(value, where);
  if (list.length < 2 || list.length > 3) throw new Error(`${where}: нужно 2–3 короткие реплики.`);
  return list.map((item, index) => assertText(item, `${where}[${index}]`));
};

const assertInt = (value: unknown, where: string, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new Error(`${where}: целое от ${min} до ${max}.`);
  return value;
};

const validateNpc = (raw: unknown, where: string): INpcChatPreset['npc'] => {
  const row = assertObject(raw, where, NPC_FIELDS);
  const shopSpecialtyKey =
    row.shopSpecialtyKey === null ? null : assertText(row.shopSpecialtyKey, `${where}.shopSpecialtyKey`);
  if (shopSpecialtyKey) getSpecialtyByKey(shopSpecialtyKey);

  const voiceReference = assertOptionalText(row.voiceReference, `${where}.voiceReference`);
  const sampleReplies = assertSampleReplies(row.sampleReplies, `${where}.sampleReplies`);
  const currentConcern = assertOptionalText(row.currentConcern, `${where}.currentConcern`);
  const biases = assertOptionalText(row.biases, `${where}.biases`);

  return {
    name: assertText(row.name, `${where}.name`),
    role: assertText(row.role, `${where}.role`),
    appearance: assertText(row.appearance, `${where}.appearance`),
    personality: assertText(row.personality, `${where}.personality`),
    speech: assertText(row.speech, `${where}.speech`),
    habits: assertText(row.habits, `${where}.habits`),
    attitude: assertText(row.attitude, `${where}.attitude`),
    shopSpecialtyKey,
    ...(voiceReference ? { voiceReference } : {}),
    ...(sampleReplies ? { sampleReplies } : {}),
    ...(currentConcern ? { currentConcern } : {}),
    ...(biases ? { biases } : {}),
  };
};

const validateKnowledge = (raw: unknown, where: string): INpcChatPreset['knowledge'][number] => {
  const row = assertObject(raw, where, KNOWLEDGE_FIELDS);
  const reveal = Object.values(KnowledgeReveal).find((value) => value === row.reveal);
  if (!reveal) throw new Error(`${where}.reveal: open, check или hidden.`);

  const isCheck = reveal === KnowledgeReveal.check;
  const skillHint = isCheck ? assertText(row.skillHint, `${where}.skillHint`) : null;
  if (skillHint && !normalizeSkillKey(skillHint)) throw new Error(`${where}.skillHint: неизвестный навык.`);

  return {
    title: assertText(row.title, `${where}.title`),
    content: assertText(row.content, `${where}.content`),
    reveal,
    skillHint,
    dc: isCheck ? assertInt(row.dc, `${where}.dc`, 5, 30) : null,
  };
};

const validateMemory = (raw: unknown, where: string): INpcChatPreset['memories'][number] => {
  const row = assertObject(raw, where, MEMORY_FIELDS);
  const kind = Object.values(MemoryKind).find((value) => value === row.kind);
  if (!kind) throw new Error(`${where}.kind: неизвестный тип воспоминания.`);
  if (typeof row.aboutPlayer !== 'boolean') throw new Error(`${where}.aboutPlayer: boolean.`);

  return {
    summary: assertText(row.summary, `${where}.summary`),
    kind,
    importance: assertInt(row.importance, `${where}.importance`, 1, 5),
    aboutPlayer: row.aboutPlayer,
  };
};

export const validatePreset = (raw: unknown, fileName: string): INpcChatPreset => {
  const expectedId = fileName.replace(/\.json$/i, '');
  const row = assertObject(raw, fileName, PRESET_FIELDS);

  if (typeof row.id !== 'string' || !ID_RE.test(row.id))
    throw new Error(`${fileName}: id — латиница, с буквы, без пробелов и дефисов.`);
  if (row.id !== expectedId) throw new Error(`${fileName}: id должен совпадать с именем файла (${expectedId}).`);

  return {
    id: row.id,
    title: assertText(row.title, `${fileName}.title`),
    description: assertText(row.description, `${fileName}.description`),
    initialRelation: assertInt(
      row.initialRelation,
      `${fileName}.initialRelation`,
      RELATION_SCORE_MIN,
      RELATION_SCORE_MAX
    ),
    suggestedPrompts: assertList(row.suggestedPrompts, `${fileName}.suggestedPrompts`).map((item, index) =>
      assertText(item, `${fileName}.suggestedPrompts[${index}]`)
    ),
    npc: validateNpc(row.npc, `${fileName}.npc`),
    knowledge: assertList(row.knowledge, `${fileName}.knowledge`).map((item, index) =>
      validateKnowledge(item, `${fileName}.knowledge[${index}]`)
    ),
    memories: assertList(row.memories, `${fileName}.memories`).map((item, index) =>
      validateMemory(item, `${fileName}.memories[${index}]`)
    ),
  };
};

export const assertUniqueIds = (presets: INpcChatPreset[]) => {
  const seen = new Set<string>();
  for (const preset of presets) {
    if (seen.has(preset.id)) throw new Error(`Дублирующийся id пресета: ${preset.id}.`);
    seen.add(preset.id);
  }
};
