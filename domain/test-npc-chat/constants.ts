/** Isolated from seed, shop, combat and inventory test fixtures. */
export const TEST_CAMPAIGN_ID = 'cmtestcampaignnpcchat1';
export const TEST_PLAYER_ID = 'cmtestplayernpcchat001';
export const TEST_LOCATION_ID = 'cmtestlocationnpcchat1';
export const TEST_NPC_ID = 'cmtestnpcnpcchat000001';

/** Secondary entities for questGiver post-hooks checks. */
export const TEST_ALT_LOCATION_ID = 'cmtestlocnpcchatalt001';
export const TEST_ALT_NPC_ID = 'cmtestnpcnpcchatalt0001';

export const DEFAULT_TEST_HERO = {
  name: 'Странник',
  species: 'Human',
  className: 'Fighter',
  subclass: null as string | null,
  background: 'Folk Hero',
  level: 2,
  xp: 300 as number | null,
  alignment: 'Neutral Good' as string | null,
  str: 14,
  dex: 12,
  con: 14,
  int: 10,
  wis: 12,
  cha: 13,
  hpMax: 18,
  hpCurrent: 18,
  hitDie: 'd10',
  hitDiceLeft: 2,
  ac: 14,
  speed: 30,
  proficiencyBonus: 2,
  armorProf: ['light', 'medium', 'heavy', 'shields'],
  weaponProf: ['simple', 'martial'],
  toolProf: [] as string[],
  languages: ['Common'],
  skillProf: ['Athletics', 'Persuasion', 'Insight'],
  skillExpertise: [] as string[],
  saveProf: ['str', 'con'],
  coinsCp: 500,
  notes: 'Герой для тестового полигона диалогов с NPC.',
};

export const DEFAULT_TEST_LOCATION = {
  kind: 'building' as const,
  name: 'Тестовый трактир «У костра»',
  summary: 'Локация для проверки диалогов с NPC.',
  description:
    'Небольшой трактир тестового полигона. Здесь удобно говорить с NPC и проверять знания, отношение и post-hooks.',
  features: 'Камин; стойка; пара столов; дверь на улицу.',
  tags: ['test', 'npc-chat'],
};

export const DEFAULT_TEST_NPC = {
  name: 'Тестовый NPC',
  title: 'Собеседник' as string | null,
  appearance: 'Обычный человек в простой одежде.',
  personality: 'Нейтральный, отвечает по делу.',
  speech: 'Говорит спокойно и коротко.',
  habits: 'Кивает, когда слушает.',
  attitude: 'Нейтрален к незнакомцам.' as string | null,
  dmNotes: 'NPC для тестового полигона диалогов.' as string | null,
  coinsCp: 2000,
  shopSpecialtyKey: null as string | null,
};
