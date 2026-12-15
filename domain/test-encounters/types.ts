export interface ITestEnemy {
  monster: string;
  count: number;
  distance: number;
}

export interface ITestHero {
  hp?: number;
  level?: number;
  items?: string[];
}

export interface ITestEncounter {
  id: string;
  name: string;
  description: string | null;
  enemies: ITestEnemy[];
  hero?: ITestHero;
}

export interface ITestEncounterListItem {
  id: string;
  name: string;
  description: string | null;
  enemies: ITestEnemy[];
}
