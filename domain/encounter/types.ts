export interface IEncounter {
  id: string;
  campaignId: string;
  status: 'active' | 'ended';
  round: number;
  currentTurnIndex: number;
  locationId: string | null;
}

export type TEncounterOutcome = 'victory' | 'captured' | 'defeat' | 'fled' | 'abandoned';

export type THeroFate = 'dead' | 'stable' | 'revived';

export interface IEncounterMonsterRef {
  name: string;
  catalogKey: string;
}

export interface IEncounterResult {
  victory: boolean;
  outcome: TEncounterOutcome;
  defeated: string[];
  survivors: string[];
  defeatedMonsters: IEncounterMonsterRef[];
  capturedBy: string[];
  leftEnemies: IEncounterMonsterRef[];
  heroSurvived?: boolean;
  heroFate?: THeroFate;
}

export type ICreateEncounter = Omit<IEncounter, 'id' | 'round' | 'currentTurnIndex' | 'status'> & {
  status?: 'active' | 'ended';
  round?: number;
  currentTurnIndex?: number;
};

export type IUpdateEncounter = Partial<Omit<ICreateEncounter, 'campaignId'>>;

export interface IEncounterRepository {
  create: (input: ICreateEncounter) => Promise<IEncounter>;
  getById: (id: string) => Promise<IEncounter | null>;
  getActiveByCampaignId: (campaignId: string) => Promise<IEncounter | null>;
  getLatestEndedByCampaignId: (campaignId: string) => Promise<IEncounter | null>;
  listByCampaignId: (campaignId: string) => Promise<IEncounter[]>;
  update: (id: string, input: IUpdateEncounter) => Promise<IEncounter>;
  updateConditional: (
    id: string,
    expectedTurnIndex: number,
    expectedRound: number,
    input: IUpdateEncounter
  ) => Promise<{ success: boolean; encounter?: IEncounter }>;
  delete: (id: string) => Promise<void>;
}

export interface IEncounterParticipant {
  id: string;
  encounterId: string;
  initiative: number;
  order: number;
  isOut: boolean;
  feetFromPlayer: number;
  positionFeet: number;
  playerId: string | null;
  npcId: string | null;
  monsterInstanceId: string | null;
  actionUsed: boolean;
  bonusActionUsed: boolean;
  reactionUsed: boolean;
  movementUsedFeet: number;
}

export type ICreateEncounterParticipant = Omit<
  IEncounterParticipant,
  | 'id'
  | 'isOut'
  | 'feetFromPlayer'
  | 'positionFeet'
  | 'actionUsed'
  | 'bonusActionUsed'
  | 'reactionUsed'
  | 'movementUsedFeet'
> & {
  isOut?: boolean;
  feetFromPlayer?: number;
  positionFeet?: number;
  actionUsed?: boolean;
  bonusActionUsed?: boolean;
  reactionUsed?: boolean;
  movementUsedFeet?: number;
};

export type IUpdateEncounterParticipant = Partial<Omit<ICreateEncounterParticipant, 'encounterId'>>;

export interface IEncounterParticipantRepository {
  create: (input: ICreateEncounterParticipant) => Promise<IEncounterParticipant>;
  getById: (id: string) => Promise<IEncounterParticipant | null>;
  listByEncounterId: (encounterId: string) => Promise<IEncounterParticipant[]>;
  update: (id: string, input: IUpdateEncounterParticipant) => Promise<IEncounterParticipant>;
  delete: (id: string) => Promise<void>;
}

export interface IEncounterLog {
  id: string;
  encounterId: string;
  actorName: string | null;
  message: string;
  meta: unknown;
  createdAt: Date;
}

export type ICreateEncounterLog = Omit<IEncounterLog, 'id' | 'createdAt' | 'meta'> & {
  meta?: unknown;
  createdAt?: Date;
};

export interface IEncounterLogRepository {
  create: (input: ICreateEncounterLog) => Promise<IEncounterLog>;
  listByEncounterId: (encounterId: string) => Promise<IEncounterLog[]>;
}
