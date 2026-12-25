import { loadCatalog as loadItemCatalog } from '@/domain/item/catalog/loadCatalog';
import { loadCatalog as loadMonsterCatalog } from '@/domain/monster/catalog/loadCatalog';
import { RELATION_SCORE_MAX, RELATION_SCORE_MIN } from '@/domain/npc';
import {
  EquipSlot,
  ItemKind,
  ItemRarity,
  KnowledgeReveal,
  LocationKind,
  MemoryKind,
  QuestNpcRole,
  QuestStatus,
  TimeOfDay,
} from '@/domain/shared';
import { loadSpecialtyCatalog } from '@/domain/shop/specialty';
import type {
  IScenario,
  IScenarioEncounter,
  IScenarioItem,
  IScenarioLocation,
  IScenarioLocationLink,
  IScenarioNpc,
  IScenarioPlayer,
  IScenarioQuest,
} from '../types';

const KEY_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

const ROOT_FIELDS = [
  'key',
  'name',
  'description',
  'allowWorldExpansion',
  'start',
  'locations',
  'locationLinks',
  'npcs',
  'quests',
  'items',
  'encounters',
  'player',
];
const START_FIELDS = ['dayIndex', 'timeOfDay', 'locationKey'];
const LOCATION_FIELDS = ['key', 'parentKey', 'kind', 'name', 'summary', 'description', 'features', 'isSecret', 'tags'];
const LINK_FIELDS = ['fromKey', 'toKey', 'days', 'label'];
const NPC_FIELDS = [
  'key',
  'name',
  'title',
  'appearance',
  'personality',
  'speech',
  'habits',
  'attitude',
  'dmNotes',
  'voiceReference',
  'sampleReplies',
  'currentConcern',
  'biases',
  'coinsCp',
  'shopSpecialtyKey',
  'initialRelation',
  'locations',
  'acquaintances',
  'knowledge',
  'memories',
];
const NPC_LOCATION_FIELDS = ['locationKey', 'role', 'isPrimary'];
const ACQUAINTANCE_FIELDS = ['npcKey', 'note'];
const KNOWLEDGE_FIELDS = ['title', 'content', 'reveal', 'skillHint', 'dc', 'questKey'];
const MEMORY_FIELDS = ['summary', 'kind', 'importance', 'aboutPlayer', 'aboutNpcKey'];
const QUEST_FIELDS = ['key', 'title', 'description', 'status', 'locationKey', 'npcs'];
const QUEST_NPC_FIELDS = ['npcKey', 'role'];
const ITEM_FIELDS = [
  'catalogKey',
  'locationKey',
  'npcKey',
  'player',
  'quantity',
  'equipSlot',
  'name',
  'kind',
  'description',
  'rarity',
  'weight',
  'valueCp',
  'isMagical',
];
const ENCOUNTER_FIELDS = ['key', 'locationKey', 'monsters'];
const ENCOUNTER_MONSTER_FIELDS = ['catalogKey', 'count'];
const PLAYER_TEXT_FIELDS = ['name', 'species', 'className', 'background', 'hitDie'];
const PLAYER_NULLABLE_TEXT_FIELDS = ['subclass', 'alignment', 'notes'];
const PLAYER_INT_FIELDS = [
  'level',
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
  'hpMax',
  'hpCurrent',
  'hitDiceLeft',
  'ac',
  'speed',
  'proficiencyBonus',
  'coinsCp',
];
const PLAYER_NULLABLE_INT_FIELDS = ['xp', 'initiativeBonus'];
const PLAYER_LIST_FIELDS = [
  'armorProf',
  'weaponProf',
  'toolProf',
  'languages',
  'skillProf',
  'skillExpertise',
  'saveProf',
];
const PLAYER_FIELDS = [
  ...PLAYER_TEXT_FIELDS,
  ...PLAYER_NULLABLE_TEXT_FIELDS,
  ...PLAYER_INT_FIELDS,
  ...PLAYER_NULLABLE_INT_FIELDS,
  ...PLAYER_LIST_FIELDS,
  'locationKey',
];

type Row = Record<string, unknown>;

const assertObject = (raw: unknown, where: string, allowed: string[]): Row => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: должен быть объектом.`);
  for (const field of Object.keys(raw)) {
    if (!allowed.includes(field)) throw new Error(`${where}: неизвестное поле «${field}».`);
  }
  return raw as Row;
};

const assertList = (value: unknown, where: string): unknown[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${where}: должен быть массивом.`);
  return value;
};

const assertText = (value: unknown, where: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where}: непустая строка обязательна.`);
  return value.trim();
};

const optionalText = (value: unknown, where: string): string | null => {
  if (value === undefined || value === null) return null;
  return assertText(value, where);
};

const optionalString = (value: unknown, where: string): string | undefined => {
  if (value === undefined) return undefined;
  return assertText(value, where);
};

const assertKey = (value: unknown, where: string): string => {
  const key = assertText(value, where);
  if (!KEY_RE.test(key)) throw new Error(`${where}: ключ — латиница и цифры, можно «-» и «_».`);
  return key;
};

const optionalKey = (value: unknown, where: string): string | null => {
  if (value === undefined || value === null) return null;
  return assertKey(value, where);
};

const optionalBool = (value: unknown, where: string, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${where}: должно быть true или false.`);
  return value;
};

const optionalInt = (value: unknown, where: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER) => {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new Error(`${where}: целое число от ${min}${max === Number.MAX_SAFE_INTEGER ? '' : ` до ${max}`}.`);
  return value;
};

const optionalNumber = (value: unknown, where: string): number | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error(`${where}: неотрицательное число.`);
  return value;
};

const optionalEnum = <T extends string>(value: unknown, where: string, values: Record<string, T>, fallback: T): T => {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || !Object.values(values).includes(value as T))
    throw new Error(`${where}: допустимо ${Object.values(values).join(', ')}.`);
  return value as T;
};

const stringList = (value: unknown, where: string): string[] =>
  assertList(value, where).map((item, index) => assertText(item, `${where}[${index}]`));

const uniqueKeys = (keys: string[], where: string) => {
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) throw new Error(`${where}: повторяющийся key «${key}».`);
    seen.add(key);
  }
};

const validateLocation = (raw: unknown, where: string): IScenarioLocation => {
  const row = assertObject(raw, where, LOCATION_FIELDS);
  return {
    key: assertKey(row.key, `${where}.key`),
    parentKey: optionalKey(row.parentKey, `${where}.parentKey`),
    kind: optionalEnum(row.kind, `${where}.kind`, LocationKind, LocationKind.other),
    name: assertText(row.name, `${where}.name`),
    summary: assertText(row.summary, `${where}.summary`),
    description: assertText(row.description, `${where}.description`),
    features: assertText(row.features, `${where}.features`),
    isSecret: optionalBool(row.isSecret, `${where}.isSecret`, false),
    tags: stringList(row.tags, `${where}.tags`),
  };
};

const validateLink = (raw: unknown, where: string): IScenarioLocationLink => {
  const row = assertObject(raw, where, LINK_FIELDS);
  return {
    fromKey: assertKey(row.fromKey, `${where}.fromKey`),
    toKey: assertKey(row.toKey, `${where}.toKey`),
    days: optionalInt(row.days, `${where}.days`, 1, 1),
    label: optionalText(row.label, `${where}.label`),
  };
};

const validateBiases = (value: unknown, where: string): string | undefined => {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value.map((item, index) => assertText(item, `${where}[${index}]`)).join(' ');
  return assertText(value, where);
};

const validateNpc = (raw: unknown, where: string): IScenarioNpc => {
  const row = assertObject(raw, where, NPC_FIELDS);
  const sampleReplies =
    row.sampleReplies === undefined
      ? undefined
      : assertList(row.sampleReplies, `${where}.sampleReplies`).map((item, index) =>
          assertText(item, `${where}.sampleReplies[${index}]`)
        );

  return {
    key: assertKey(row.key, `${where}.key`),
    name: assertText(row.name, `${where}.name`),
    title: optionalText(row.title, `${where}.title`),
    appearance: assertText(row.appearance, `${where}.appearance`),
    personality: assertText(row.personality, `${where}.personality`),
    speech: assertText(row.speech, `${where}.speech`),
    habits: assertText(row.habits, `${where}.habits`),
    attitude: optionalText(row.attitude, `${where}.attitude`),
    dmNotes: optionalText(row.dmNotes, `${where}.dmNotes`),
    voiceReference: optionalString(row.voiceReference, `${where}.voiceReference`),
    sampleReplies,
    currentConcern: optionalString(row.currentConcern, `${where}.currentConcern`),
    biases: validateBiases(row.biases, `${where}.biases`),
    coinsCp: optionalInt(row.coinsCp, `${where}.coinsCp`, 0, 0),
    shopSpecialtyKey: optionalText(row.shopSpecialtyKey, `${where}.shopSpecialtyKey`),
    initialRelation:
      row.initialRelation === undefined || row.initialRelation === null
        ? null
        : optionalInt(row.initialRelation, `${where}.initialRelation`, 0, RELATION_SCORE_MIN, RELATION_SCORE_MAX),
    locations: assertList(row.locations, `${where}.locations`).map((item, index) => {
      const at = `${where}.locations[${index}]`;
      const loc = assertObject(item, at, NPC_LOCATION_FIELDS);
      return {
        locationKey: assertKey(loc.locationKey, `${at}.locationKey`),
        role: optionalText(loc.role, `${at}.role`),
        isPrimary: optionalBool(loc.isPrimary, `${at}.isPrimary`, false),
      };
    }),
    acquaintances: assertList(row.acquaintances, `${where}.acquaintances`).map((item, index) => {
      const at = `${where}.acquaintances[${index}]`;
      const acq = assertObject(item, at, ACQUAINTANCE_FIELDS);
      return { npcKey: assertKey(acq.npcKey, `${at}.npcKey`), note: optionalText(acq.note, `${at}.note`) };
    }),
    knowledge: assertList(row.knowledge, `${where}.knowledge`).map((item, index) => {
      const at = `${where}.knowledge[${index}]`;
      const k = assertObject(item, at, KNOWLEDGE_FIELDS);
      return {
        title: assertText(k.title, `${at}.title`),
        content: assertText(k.content, `${at}.content`),
        reveal: optionalEnum(k.reveal, `${at}.reveal`, KnowledgeReveal, KnowledgeReveal.open),
        skillHint: optionalText(k.skillHint, `${at}.skillHint`),
        dc: k.dc === undefined || k.dc === null ? null : optionalInt(k.dc, `${at}.dc`, 0, 1, 30),
        questKey: optionalKey(k.questKey, `${at}.questKey`),
      };
    }),
    memories: assertList(row.memories, `${where}.memories`).map((item, index) => {
      const at = `${where}.memories[${index}]`;
      const m = assertObject(item, at, MEMORY_FIELDS);
      return {
        summary: assertText(m.summary, `${at}.summary`),
        kind: optionalEnum(m.kind, `${at}.kind`, MemoryKind, MemoryKind.episode),
        importance: optionalInt(m.importance, `${at}.importance`, 3, 1, 5),
        aboutPlayer: optionalBool(m.aboutPlayer, `${at}.aboutPlayer`, false),
        aboutNpcKey: optionalKey(m.aboutNpcKey, `${at}.aboutNpcKey`),
      };
    }),
  };
};

const validateQuest = (raw: unknown, where: string): IScenarioQuest => {
  const row = assertObject(raw, where, QUEST_FIELDS);
  return {
    key: assertKey(row.key, `${where}.key`),
    title: assertText(row.title, `${where}.title`),
    description: assertText(row.description, `${where}.description`),
    status: optionalEnum(row.status, `${where}.status`, QuestStatus, QuestStatus.available),
    locationKey: optionalKey(row.locationKey, `${where}.locationKey`),
    npcs: assertList(row.npcs, `${where}.npcs`).map((item, index) => {
      const at = `${where}.npcs[${index}]`;
      const qn = assertObject(item, at, QUEST_NPC_FIELDS);
      return {
        npcKey: assertKey(qn.npcKey, `${at}.npcKey`),
        role: optionalEnum(qn.role, `${at}.role`, QuestNpcRole, QuestNpcRole.participant),
      };
    }),
  };
};

const validateItem = (raw: unknown, where: string): IScenarioItem => {
  const row = assertObject(raw, where, ITEM_FIELDS);
  const item: IScenarioItem = {
    catalogKey: optionalText(row.catalogKey, `${where}.catalogKey`),
    locationKey: optionalKey(row.locationKey, `${where}.locationKey`),
    npcKey: optionalKey(row.npcKey, `${where}.npcKey`),
    player: optionalBool(row.player, `${where}.player`, false),
    quantity: optionalInt(row.quantity, `${where}.quantity`, 1, 1),
    equipSlot:
      row.equipSlot === undefined || row.equipSlot === null
        ? null
        : optionalEnum(row.equipSlot, `${where}.equipSlot`, EquipSlot, EquipSlot.mainHand),
    name: optionalText(row.name, `${where}.name`),
    kind:
      row.kind === undefined || row.kind === null
        ? null
        : optionalEnum(row.kind, `${where}.kind`, ItemKind, ItemKind.other),
    description: optionalText(row.description, `${where}.description`),
    rarity:
      row.rarity === undefined || row.rarity === null
        ? null
        : optionalEnum(row.rarity, `${where}.rarity`, ItemRarity, ItemRarity.common),
    weight: optionalNumber(row.weight, `${where}.weight`),
    valueCp:
      row.valueCp === undefined || row.valueCp === null ? null : optionalInt(row.valueCp, `${where}.valueCp`, 0, 0),
    isMagical: optionalBool(row.isMagical, `${where}.isMagical`, false),
  };

  const owners = [item.locationKey !== null, item.npcKey !== null, item.player].filter(Boolean).length;
  if (owners !== 1) throw new Error(`${where}: укажи ровно одного владельца — locationKey, npcKey или player: true.`);
  if (item.equipSlot && !item.player) throw new Error(`${where}: equipSlot допустим только для предмета игрока.`);
  if (!item.catalogKey && (!item.name || !item.kind || !item.description))
    throw new Error(`${where}: без catalogKey нужны name, kind и description.`);
  return item;
};

const validateEncounter = (raw: unknown, where: string): IScenarioEncounter => {
  const row = assertObject(raw, where, ENCOUNTER_FIELDS);
  return {
    key: assertKey(row.key, `${where}.key`),
    locationKey: optionalKey(row.locationKey, `${where}.locationKey`),
    monsters: assertList(row.monsters, `${where}.monsters`).map((item, index) => {
      const at = `${where}.monsters[${index}]`;
      const m = assertObject(item, at, ENCOUNTER_MONSTER_FIELDS);
      return {
        catalogKey: assertText(m.catalogKey, `${at}.catalogKey`),
        count: optionalInt(m.count, `${at}.count`, 1, 1),
      };
    }),
  };
};

const validatePlayer = (raw: unknown, where: string): IScenarioPlayer | null => {
  if (raw === undefined || raw === null) return null;
  const row = assertObject(raw, where, PLAYER_FIELDS);
  const player: Row = {};

  for (const field of PLAYER_TEXT_FIELDS)
    if (row[field] !== undefined) player[field] = assertText(row[field], `${where}.${field}`);
  for (const field of PLAYER_NULLABLE_TEXT_FIELDS)
    if (row[field] !== undefined) player[field] = optionalText(row[field], `${where}.${field}`);
  for (const field of PLAYER_INT_FIELDS)
    if (row[field] !== undefined) player[field] = optionalInt(row[field], `${where}.${field}`, 0, 0);
  for (const field of PLAYER_NULLABLE_INT_FIELDS)
    if (row[field] !== undefined)
      player[field] = row[field] === null ? null : optionalInt(row[field], `${where}.${field}`, 0, -100);
  for (const field of PLAYER_LIST_FIELDS)
    if (row[field] !== undefined) player[field] = stringList(row[field], `${where}.${field}`);
  if (row.locationKey !== undefined) player.locationKey = optionalKey(row.locationKey, `${where}.locationKey`);

  return player as IScenarioPlayer;
};

const checkRefs = (scenario: IScenario) => {
  const locationKeys = new Set(scenario.locations.map((l) => l.key));
  const npcKeys = new Set(scenario.npcs.map((n) => n.key));
  const questKeys = new Set(scenario.quests.map((q) => q.key));

  const needLocation = (key: string | null, where: string) => {
    if (key !== null && !locationKeys.has(key)) throw new Error(`${where}: локация «${key}» не описана в locations.`);
  };
  const needNpc = (key: string | null, where: string) => {
    if (key !== null && !npcKeys.has(key)) throw new Error(`${where}: NPC «${key}» не описан в npcs.`);
  };

  needLocation(scenario.start.locationKey, 'start.locationKey');
  if (scenario.player) needLocation(scenario.player.locationKey ?? null, 'player.locationKey');

  const parentByKey = new Map(scenario.locations.map((l) => [l.key, l.parentKey]));
  scenario.locations.forEach((location, index) => {
    needLocation(location.parentKey, `locations[${index}].parentKey`);
    const seen = new Set<string>([location.key]);
    let parent = location.parentKey;
    while (parent !== null) {
      if (seen.has(parent)) throw new Error(`locations[${index}]: цикл в parentKey у «${location.key}».`);
      seen.add(parent);
      parent = parentByKey.get(parent) ?? null;
    }
  });

  scenario.locationLinks.forEach((link, index) => {
    needLocation(link.fromKey, `locationLinks[${index}].fromKey`);
    needLocation(link.toKey, `locationLinks[${index}].toKey`);
    if (link.fromKey === link.toKey) throw new Error(`locationLinks[${index}]: начало и конец пути совпадают.`);
  });

  const specialties = new Set(loadSpecialtyCatalog().map((s) => s.key));
  scenario.npcs.forEach((npc, index) => {
    const where = `npcs[${index}]`;
    if (npc.shopSpecialtyKey && !specialties.has(npc.shopSpecialtyKey))
      throw new Error(`${where}.shopSpecialtyKey: специальность «${npc.shopSpecialtyKey}» не найдена в справочнике.`);
    npc.locations.forEach((loc, i) => needLocation(loc.locationKey, `${where}.locations[${i}].locationKey`));
    npc.acquaintances.forEach((acq, i) => {
      needNpc(acq.npcKey, `${where}.acquaintances[${i}].npcKey`);
      if (acq.npcKey === npc.key)
        throw new Error(`${where}.acquaintances[${i}]: NPC не может быть знаком сам с собой.`);
    });
    npc.knowledge.forEach((k, i) => {
      if (k.questKey !== null && !questKeys.has(k.questKey))
        throw new Error(`${where}.knowledge[${i}].questKey: квест «${k.questKey}» не описан в quests.`);
    });
    npc.memories.forEach((m, i) => needNpc(m.aboutNpcKey, `${where}.memories[${i}].aboutNpcKey`));
  });

  scenario.quests.forEach((quest, index) => {
    needLocation(quest.locationKey, `quests[${index}].locationKey`);
    quest.npcs.forEach((qn, i) => needNpc(qn.npcKey, `quests[${index}].npcs[${i}].npcKey`));
  });

  const itemKeys = new Set(loadItemCatalog().map((entry) => entry.key));
  scenario.items.forEach((item, index) => {
    needLocation(item.locationKey, `items[${index}].locationKey`);
    needNpc(item.npcKey, `items[${index}].npcKey`);
    if (item.catalogKey && !itemKeys.has(item.catalogKey))
      throw new Error(`items[${index}].catalogKey: предмет «${item.catalogKey}» не найден в справочнике.`);
  });

  const monsterKeys = new Set(loadMonsterCatalog().map((entry) => entry.key));
  scenario.encounters.forEach((encounter, index) => {
    needLocation(encounter.locationKey, `encounters[${index}].locationKey`);
    encounter.monsters.forEach((monster, i) => {
      if (!monsterKeys.has(monster.catalogKey))
        throw new Error(
          `encounters[${index}].monsters[${i}].catalogKey: монстр «${monster.catalogKey}» не найден в справочнике.`
        );
    });
  });
};

export const validateScenario = (raw: unknown): IScenario => {
  const row = assertObject(raw, 'scenario', ROOT_FIELDS);
  const start = row.start === undefined ? {} : assertObject(row.start, 'start', START_FIELDS);

  const scenario: IScenario = {
    key: assertKey(row.key, 'key'),
    name: assertText(row.name, 'name'),
    description: optionalText(row.description, 'description'),
    allowWorldExpansion: optionalBool(row.allowWorldExpansion, 'allowWorldExpansion', true),
    start: {
      dayIndex: optionalInt(start.dayIndex, 'start.dayIndex', 1, 1),
      timeOfDay: optionalEnum(start.timeOfDay, 'start.timeOfDay', TimeOfDay, TimeOfDay.morning),
      locationKey: optionalKey(start.locationKey, 'start.locationKey'),
    },
    locations: assertList(row.locations, 'locations').map((item, index) =>
      validateLocation(item, `locations[${index}]`)
    ),
    locationLinks: assertList(row.locationLinks, 'locationLinks').map((item, index) =>
      validateLink(item, `locationLinks[${index}]`)
    ),
    npcs: assertList(row.npcs, 'npcs').map((item, index) => validateNpc(item, `npcs[${index}]`)),
    quests: assertList(row.quests, 'quests').map((item, index) => validateQuest(item, `quests[${index}]`)),
    items: assertList(row.items, 'items').map((item, index) => validateItem(item, `items[${index}]`)),
    encounters: assertList(row.encounters, 'encounters').map((item, index) =>
      validateEncounter(item, `encounters[${index}]`)
    ),
    player: validatePlayer(row.player, 'player'),
  };

  uniqueKeys(
    scenario.locations.map((l) => l.key),
    'locations'
  );
  uniqueKeys(
    scenario.npcs.map((n) => n.key),
    'npcs'
  );
  uniqueKeys(
    scenario.quests.map((q) => q.key),
    'quests'
  );
  uniqueKeys(
    scenario.encounters.map((e) => e.key),
    'encounters'
  );
  checkRefs(scenario);

  return scenario;
};
