import type { TDamageModifierKind, TRollMode } from '@/domain/combat';

export type TAttackOutcome = 'hit' | 'miss' | 'crit' | 'autocrit' | 'nat1';

export interface IAttackRollMeta {
  natural: number;
  modifier: number;
  total: number;
  rolls?: number[];
  rollMode?: TRollMode;
}

export interface IDamageBreakdown {
  rolls: number[];
  bonus: number;
}

export interface IAttackDamageMeta {
  total: number;
  raw: number;
  damageType: string;
  breakdown: IDamageBreakdown;
  modifiers?: TDamageModifierKind[];
}

export interface IMultiattackMeta {
  name: string;
  index: number;
  count: number;
}

export interface IAttackLogMeta {
  kind: 'attack';
  attacker: string;
  target: string;
  weapon?: string;
  attackName?: string;
  outcome: TAttackOutcome;
  d20: IAttackRollMeta;
  targetAc: number;
  damage?: IAttackDamageMeta;
  hpBefore?: number;
  hpAfter?: number;
  effects?: string[];
  isOpportunityAttack?: boolean;
  targetIsOut?: boolean;
  multiattack?: IMultiattackMeta;
}

export interface IMoveLogMeta {
  kind: 'move';
  actor: string;
  target?: string;
  action: 'approach' | 'retreat' | 'move_away';
  movedFeet: number;
  positionBefore: number;
  positionAfter: number;
  fled?: boolean;
  interruptedByOpportunity?: boolean;
  opportunityAttacks?: IAttackLogMeta[];
}

export interface IDeathSaveLogMeta {
  kind: 'death_save';
  actor: string;
  roll: number;
  success: boolean;
  isNat1: boolean;
  isNat20: boolean;
  deathSaveSuccess: number;
  deathSaveFail: number;
  isDead: boolean;
  isStable: boolean;
  isRevived: boolean;
}

export interface IOutLogMeta {
  kind: 'out';
  name: string;
  reason?: 'hp' | 'death' | 'fled' | 'left';
  catalogKey?: string;
}

export interface IBonusLogMeta {
  kind: 'bonus';
  actor: string;
  bonusKind: string;
  trait?: string;
  target?: string;
  movedFeet?: number;
  hidden?: boolean;
}

export interface IStableLogMeta {
  kind: 'stable';
  actor: string;
}

export interface IMasterSayLogMeta {
  kind: 'master_say';
}

export interface IPlayerInputLogMeta {
  kind: 'player_input';
}

export interface IMonsterTurnLogMeta {
  kind: 'monster_turn';
  say?: string;
  events: TMonsterTurnEvent[];
}

export type TMonsterTurnEvent = IAttackLogMeta | IMoveLogMeta | IOutLogMeta | IBonusLogMeta;

export type TCombatLogMeta =
  | IAttackLogMeta
  | IMoveLogMeta
  | IDeathSaveLogMeta
  | IOutLogMeta
  | IBonusLogMeta
  | IStableLogMeta
  | IMasterSayLogMeta
  | IPlayerInputLogMeta
  | IMonsterTurnLogMeta;
