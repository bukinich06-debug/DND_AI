/** Isolated from seed campaign `cmseedcampaigndustyroad01` / player `cmseedplayerelarawind01`. */
export const TEST_CAMPAIGN_ID = 'cmtestcampaigncombat01';
export const TEST_PLAYER_ID = 'cmtestplayercombat01';

export const DEFAULT_ENEMY_DISTANCE = 30;

export const DEFAULT_HERO_ITEMS = ['longsword', 'leatherArmor', 'potionOfHealing'] as const;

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
  coinsCp: 1500,
  notes: 'Герой для тестового полигона боёв.',
};
