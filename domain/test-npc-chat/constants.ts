/** Isolated from seed, combat, inventory and shop test fixtures. */
export const TEST_CAMPAIGN_ID = 'cmtestcampaignnpc0001';
export const TEST_PLAYER_ID = 'cmtestplayernpc000001';
export const TEST_LOCATION_ID = 'cmtestlocationnpc0001';
export const TEST_NPC_ID = 'cmtestnpcchat00000001';

export const DEFAULT_TEST_HERO = {
  name: 'Путник',
  species: 'Human',
  className: 'Fighter',
  subclass: null as string | null,
  background: 'Soldier',
  level: 1,
  xp: 0 as number | null,
  alignment: 'Neutral Good' as string | null,
  str: 15,
  dex: 14,
  con: 13,
  int: 10,
  wis: 12,
  cha: 8,
  hpMax: 12,
  hpCurrent: 12,
  hitDie: 'd10',
  hitDiceLeft: 1,
  ac: 14,
  speed: 30,
  proficiencyBonus: 2,
  armorProf: ['light', 'medium', 'heavy', 'shields'],
  weaponProf: ['simple', 'martial'],
  toolProf: [] as string[],
  languages: ['Common'],
  skillProf: ['Athletics', 'Intimidation'],
  skillExpertise: [] as string[],
  saveProf: ['str', 'con'],
  coinsCp: 5000,
  notes: 'Герой для тестового полигона NPC-чата.',
};

export const DEFAULT_TEST_LOCATION = {
  kind: 'room' as const,
  name: 'Тестовая комната',
  summary: 'Локация для проверки разговора с NPC.',
  description: 'Небольшая комната тестового полигона NPC-чата. Здесь стоит один собеседник.',
  features: 'Стол; две лавки; очаг.',
  tags: ['test', 'npc-chat'],
};

/** Required fields for the first create; every reset overwrites them with the preset. */
export const DEFAULT_TEST_NPC = {
  name: 'Тестовый собеседник',
  title: 'Собеседник' as string | null,
  appearance: 'Ничем не примечательный человек.',
  personality: 'Спокойный.',
  speech: 'Говорит коротко.',
  habits: 'Нет заметных привычек.',
  coinsCp: 1000,
};
