export type TNarrationOutcome = 'miss' | 'hit' | 'crit' | 'autocrit' | 'nat1';

export type TNarrationFate = 'alive' | 'unconscious' | 'dead';

export type TNarrationWound = 'none' | 'light' | 'heavy' | 'fatal';

export interface IAttackNarrationFact {
  kind: 'attack';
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
  isOpportunityAttack?: boolean;
  multiattackIndex?: number;
  multiattackCount?: number;
}

export interface IMoveNarrationFact {
  kind: 'move';
  actor: string;
  target?: string;
  action: 'approach' | 'retreat' | 'move_away';
  movedFeet: number;
  fled?: boolean;
  interruptedByOpportunity?: boolean;
}

export interface IOutNarrationFact {
  kind: 'out';
  name: string;
  reason?: 'hp' | 'death' | 'fled' | 'left';
}

export type TNarrationFact = IAttackNarrationFact | IMoveNarrationFact | IOutNarrationFact;

export interface INarrateCombatInput {
  facts: TNarrationFact[];
  recentLines?: string[];
  /** Ход монстра: описывать и простое передвижение. */
  includeMoves?: boolean;
}
