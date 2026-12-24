export interface ITestShopPreset {
  id: string;
  name: string;
  description: string | null;
  specialtyKey: string;
  playerCoinsCp: number;
  emptyStock: boolean;
}

export interface ITestShopListItem {
  id: string;
  name: string;
  description: string | null;
  specialtyKey: string;
  specialtyName: string;
  playerCoinsCp: number;
  coinsCp: number;
  itemsCount: number;
  emptyStock: boolean;
}

export interface ITestShopScenariosResult {
  scenarios: ITestShopListItem[];
}
