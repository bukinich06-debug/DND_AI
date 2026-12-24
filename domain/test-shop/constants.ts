/** Isolated from seed, combat and inventory test fixtures. */
export const TEST_CAMPAIGN_ID = 'cmtestcampaignshop0001';
export const TEST_PLAYER_ID = 'cmtestplayershop00001';
export const TEST_LOCATION_ID = 'cmtestlocationshop001';
export const TEST_NPC_ID = 'cmtestnpcshop00000001';

export const DEFAULT_TEST_HERO = {
  name: 'Покупатель',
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
  notes: 'Герой для тестового полигона магазина.',
};

export const DEFAULT_TEST_LOCATION = {
  kind: 'building' as const,
  name: 'Тестовая лавка',
  summary: 'Локация для проверки покупки у NPC.',
  description: 'Небольшое помещение тестового полигона магазина. Здесь стоит торговец с нужным ассортиментом.',
  features: 'Прилавок; полки; витрина.',
  tags: ['test', 'shop'],
};

export const DEFAULT_TEST_NPC = {
  name: 'Тестовый торговец',
  title: 'Торговец' as string | null,
  appearance: 'Обычный торговец с фартуком и связкой ключей на поясе.',
  personality: 'Деловитый, спокойный, без лишних разговоров.',
  speech: 'Говорит коротко и по делу.',
  habits: 'Пересчитывает монеты и поправляет товар на полке.',
  attitude: 'Нейтрален к покупателям.' as string | null,
  dmNotes: 'NPC для тестового полигона магазина.' as string | null,
  coinsCp: 10000,
  shopSpecialtyKey: 'weaponsmith' as string | null,
};
