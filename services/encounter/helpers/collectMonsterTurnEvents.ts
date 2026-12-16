import type { IBonusLogMeta, IMoveLogMeta, TMonsterTurnEvent } from '@/domain/encounter';
import { toAttackLogMeta } from './toAttackLogMeta';
import type { IStrikeResult } from './strikeTypes';

export interface IToolCallLike {
  name: string;
  args: unknown;
  ok?: boolean;
  result?: unknown;
  error?: string;
}

export const hasErrorCode = (result: unknown): boolean =>
  typeof result === 'object' &&
  result !== null &&
  'errorCode' in result &&
  Boolean((result as { errorCode?: unknown }).errorCode);

const pushMoveEvent = (actorName: string, tc: IToolCallLike, events: TMonsterTurnEvent[]) => {
  if (typeof tc.result !== 'object' || tc.result === null) return;
  if (hasErrorCode(tc.result)) return;

  const res = tc.result as {
    movedFeet?: number;
    positionBefore?: number;
    positionAfter?: number;
    monsterName?: string;
    targetName?: string;
    fled?: boolean;
    interruptedByOpportunity?: boolean;
    opportunityAttacks?: IStrikeResult[];
  };

  const actionArg =
    tc.args && typeof tc.args === 'object' && 'action' in tc.args
      ? (tc.args as { action?: string }).action
      : undefined;
  const action: IMoveLogMeta['action'] =
    actionArg === 'approach' || actionArg === 'retreat' || actionArg === 'move_away' ? actionArg : 'approach';

  const interrupted = Boolean(res.interruptedByOpportunity);
  const movedFeet = res.movedFeet ?? 0;
  if (!interrupted && movedFeet <= 0 && !res.fled) return;

  const moveEvent: IMoveLogMeta = {
    kind: 'move',
    actor: res.monsterName || actorName,
    target: res.targetName,
    action,
    movedFeet,
    positionBefore: res.positionBefore ?? 0,
    positionAfter: res.positionAfter ?? res.positionBefore ?? 0,
    fled: res.fled,
    interruptedByOpportunity: interrupted || undefined,
    opportunityAttacks: res.opportunityAttacks?.map(toAttackLogMeta),
  };
  events.push(moveEvent);
};

const pushBonusEvent = (actorName: string, tc: IToolCallLike, events: TMonsterTurnEvent[]) => {
  if (typeof tc.result !== 'object' || tc.result === null) return;
  if (hasErrorCode(tc.result)) return;

  const res = tc.result as {
    kind?: string;
    trait?: string;
    targetName?: string;
    movedFeet?: number;
    hidden?: boolean;
    already?: boolean;
  };

  if (!res.kind || res.already) return;

  const bonusEvent: IBonusLogMeta = {
    kind: 'bonus',
    actor: actorName,
    bonusKind: res.kind,
    trait: res.trait,
    target: res.targetName,
    movedFeet: res.movedFeet,
    hidden: res.hidden,
  };
  events.push(bonusEvent);
};

const pushAttackEvents = (tc: IToolCallLike, events: TMonsterTurnEvent[]) => {
  if (typeof tc.result !== 'object' || tc.result === null) return;
  if (hasErrorCode(tc.result)) return;

  const res = tc.result as {
    strikes?: IStrikeResult[];
    hit?: boolean;
    attackRoll?: number;
  };

  const strikes =
    res.strikes && res.strikes.length > 0 ? res.strikes : res.attackRoll !== undefined ? [res as IStrikeResult] : [];

  const landed: IStrikeResult[] = [];
  for (const strike of strikes) {
    if (strike.hit === undefined && strike.attackRoll === undefined) continue;
    landed.push(strike);
    events.push(toAttackLogMeta(strike));
  }
  const outNames = new Set<string>();
  for (const strike of landed) {
    if (!strike.targetIsOut || outNames.has(strike.targetName)) continue;
    outNames.add(strike.targetName);
    events.push({ kind: 'out', name: strike.targetName, reason: 'hp' });
  }
};

/** Сохраняет порядок tool-вызовов хода монстра (атака → отход ≠ отход → атака). */
export const collectMonsterTurnEvents = (actorName: string, toolCalls: IToolCallLike[]): TMonsterTurnEvent[] => {
  const events: TMonsterTurnEvent[] = [];

  for (const tc of toolCalls) {
    if (!tc.result) continue;
    if (tc.name === 'move_in_combat') pushMoveEvent(actorName, tc, events);
    else if (tc.name === 'use_monster_bonus') pushBonusEvent(actorName, tc, events);
    else if (tc.name === 'resolve_monster_attack') pushAttackEvents(tc, events);
  }

  return events;
};

export const toolCallsHaveAttackRoll = (toolCalls: IToolCallLike[]): boolean => {
  for (const attack of toolCalls) {
    if (attack.name !== 'resolve_monster_attack' || hasErrorCode(attack.result)) continue;
    if (typeof attack.result !== 'object' || attack.result === null) continue;
    const res = attack.result as { strikes?: IStrikeResult[]; attackRoll?: number };
    const strikes =
      res.strikes && res.strikes.length > 0 ? res.strikes : res.attackRoll !== undefined ? [res as IStrikeResult] : [];
    if (strikes.some((strike) => strike.attackRoll !== undefined)) return true;
  }
  return false;
};
