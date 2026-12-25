import type { IScenarioPlayer } from '../types';

/** Стартовый герой, как в prisma/seed.ts («Элара Ветрогон»). */
export const DEFAULT_SCENARIO_PLAYER = {
  name: 'Элара Ветрогон',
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
  initiativeBonus: null as number | null,
  proficiencyBonus: 2,
  armorProf: ['light', 'medium', 'heavy', 'shields'],
  weaponProf: ['simple', 'martial'],
  toolProf: [] as string[],
  languages: ['Common'],
  skillProf: ['Athletics', 'Intimidation'],
  skillExpertise: [] as string[],
  saveProf: ['str', 'con'],
  coinsCp: 1500,
  notes: 'Стартовый персонаж сценария.' as string | null,
};

/** Лист игрока: стартовый герой + переопределения из блока player сценария. */
export const buildScenarioPlayer = (player: IScenarioPlayer | null) => {
  const overrides: Partial<IScenarioPlayer> = { ...(player ?? {}) };
  delete overrides.locationKey;
  const defined = Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined));
  return { ...DEFAULT_SCENARIO_PLAYER, ...defined } as typeof DEFAULT_SCENARIO_PLAYER;
};
