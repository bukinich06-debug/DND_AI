/** Isolated from seed and combat test fixtures. */
export const TEST_CAMPAIGN_ID = 'cmtestcampaigninvent01';
export const TEST_PLAYER_ID = 'cmtestplayerinvent01';
export const TEST_LOCATION_ID = 'cmtestlocationinvent01';

export const DEFAULT_TEST_HERO = {
  name: 'Испытатель',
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
  coinsCp: 0,
  notes: 'Герой для тестового полигона инвентаря.',
};

export const DEFAULT_TEST_LOCATION = {
  kind: 'room' as const,
  name: 'Полигон инвентаря',
  summary: 'Тестовая локация для drop и take.',
  description: 'Небольшая комната тестового полигона инвентаря. Здесь можно класть и подбирать предметы.',
  features: 'Стол; полка; сундук.',
  tags: ['test', 'inventory'],
};
