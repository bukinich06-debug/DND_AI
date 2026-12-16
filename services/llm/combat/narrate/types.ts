export type TNarrationOutcome = 'miss' | 'hit' | 'crit' | 'autocrit' | 'nat1';

export type TNarrationFate = 'alive' | 'unconscious' | 'dead';

export type TNarrationWound = 'none' | 'light' | 'heavy' | 'fatal';

export type THeroCombatState = 'conscious' | 'unconscious' | 'dead';

export interface IAttackNarrationFact {
  kind: 'attack';
  step: number;
  attacker: string;
  target: string;
  weapon?: string;
  attackName?: string;
  damageType?: string;
  outcome: TNarrationOutcome;
  damageTotal?: number;
  hpBefore?: number;
  hpAfter?: number;
  targetFate: TNarrationFate;
  wound: TNarrationWound;
  /** Цель уже лежала без сознания до этого удара. */
  targetAlreadyUnconscious?: boolean;
  isOpportunityAttack?: boolean;
  multiattackIndex?: number;
  multiattackCount?: number;
}

export interface IMoveNarrationFact {
  kind: 'move';
  step: number;
  actor: string;
  target?: string;
  action: 'approach' | 'retreat' | 'move_away';
  movedFeet: number;
  fled?: boolean;
  interruptedByOpportunity?: boolean;
}

export interface IOutNarrationFact {
  kind: 'out';
  step: number;
  name: string;
  reason?: 'hp' | 'death' | 'fled' | 'left';
  /** Состояние героя на момент ухода/исхода — обязательно при reason=left. */
  heroState?: THeroCombatState;
  heroName?: string;
}

export interface IDeathSaveNarrationFact {
  kind: 'death_save';
  step: number;
  actor: string;
  success: boolean;
  isDead: boolean;
  isStable: boolean;
  isRevived: boolean;
  deathSaveSuccess: number;
  deathSaveFail: number;
}

export type TNarrationFact =
  | IAttackNarrationFact
  | IMoveNarrationFact
  | IOutNarrationFact
  | IDeathSaveNarrationFact;

export interface INarrationScene {
  heroName?: string;
  heroState?: THeroCombatState;
}

export interface INarrateCombatInput {
  facts: TNarrationFact[];
  recentLines?: string[];
  scene?: INarrationScene;
  /** Ход монстра: описывать и простое передвижение. */
  includeMoves?: boolean;
}
