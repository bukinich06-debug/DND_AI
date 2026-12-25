import type {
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

/** JSON-сценарий ваншота. Связи внутри файла задаются короткими ключами `key`. */
export interface IScenario {
  key: string;
  name: string;
  description: string | null;
  allowWorldExpansion: boolean;
  start: {
    dayIndex: number;
    timeOfDay: TimeOfDay;
    locationKey: string | null;
  };
  locations: IScenarioLocation[];
  locationLinks: IScenarioLocationLink[];
  npcs: IScenarioNpc[];
  quests: IScenarioQuest[];
  items: IScenarioItem[];
  encounters: IScenarioEncounter[];
  /** Необязательный лист игрока; без него создаётся стартовый герой «Элара Ветрогон». */
  player: IScenarioPlayer | null;
}

export interface IScenarioLocation {
  key: string;
  parentKey: string | null;
  kind: LocationKind;
  name: string;
  summary: string;
  description: string;
  features: string;
  isSecret: boolean;
  tags: string[];
}

export interface IScenarioLocationLink {
  fromKey: string;
  toKey: string;
  days: number;
  label: string | null;
}

export interface IScenarioNpc {
  key: string;
  name: string;
  title: string | null;
  appearance: string;
  personality: string;
  speech: string;
  habits: string;
  attitude: string | null;
  dmNotes: string | null;
  voiceReference?: string;
  sampleReplies?: string[];
  currentConcern?: string;
  /** Строка или список строк. */
  biases?: string;
  coinsCp: number;
  shopSpecialtyKey: string | null;
  /** Стартовое отношение к игроку (−100…100). */
  initialRelation: number | null;
  locations: Array<{ locationKey: string; role: string | null; isPrimary: boolean }>;
  acquaintances: Array<{ npcKey: string; note: string | null }>;
  knowledge: Array<{
    title: string;
    content: string;
    reveal: KnowledgeReveal;
    skillHint: string | null;
    dc: number | null;
    questKey: string | null;
  }>;
  memories: Array<{
    summary: string;
    kind: MemoryKind;
    importance: number;
    aboutPlayer: boolean;
    aboutNpcKey: string | null;
  }>;
}

export interface IScenarioQuest {
  key: string;
  title: string;
  description: string;
  status: QuestStatus;
  locationKey: string | null;
  npcs: Array<{ npcKey: string; role: QuestNpcRole }>;
}

export interface IScenarioItem {
  catalogKey: string | null;
  /** Владелец: ровно один из locationKey / npcKey / player=true. */
  locationKey: string | null;
  npcKey: string | null;
  player: boolean;
  quantity: number;
  equipSlot: EquipSlot | null;
  /** Для предметов вне справочника (catalogKey не задан). */
  name: string | null;
  kind: ItemKind | null;
  description: string | null;
  rarity: ItemRarity | null;
  weight: number | null;
  valueCp: number | null;
  isMagical: boolean;
}

export interface IScenarioEncounter {
  key: string;
  locationKey: string | null;
  monsters: Array<{ catalogKey: string; count: number }>;
}

export interface IScenarioPlayer {
  name?: string;
  species?: string;
  className?: string;
  subclass?: string | null;
  background?: string;
  level?: number;
  xp?: number | null;
  alignment?: string | null;
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  cha?: number;
  hpMax?: number;
  hpCurrent?: number;
  hitDie?: string;
  hitDiceLeft?: number;
  ac?: number;
  speed?: number;
  initiativeBonus?: number | null;
  proficiencyBonus?: number;
  armorProf?: string[];
  weaponProf?: string[];
  toolProf?: string[];
  languages?: string[];
  skillProf?: string[];
  skillExpertise?: string[];
  saveProf?: string[];
  coinsCp?: number;
  notes?: string | null;
  /** Где появляется игрок; по умолчанию start.locationKey. */
  locationKey?: string | null;
}

export interface IImportScenarioResult {
  scenarioKey: string;
  campaignId: string;
  playerId: string;
  allowWorldExpansion: boolean;
  startLocationId: string | null;
  locations: Record<string, string>;
  npcs: Record<string, string>;
  quests: Record<string, string>;
  warnings: string[];
}
