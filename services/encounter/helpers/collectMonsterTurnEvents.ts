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

export const collectMonsterTurnEvents = (actorName: string, toolCalls: IToolCallLike[]): TMonsterTurnEvent[] => {
  const events: TMonsterTurnEvent[] = [];

  const moveResults = toolCalls.filter((tc) => tc.name === 'move_in_combat' && tc.result);
  const bonusResults = toolCalls.filter((tc) => tc.name === 'use_monster_bonus' && tc.result);
  const attackResults = toolCalls.filter(
    (tc) =>
      tc.name === 'resolve_monster_attack' &&
      tc.result &&
      typeof tc.result === 'object' &&
      tc.result !== null &&
      !hasErrorCode(tc.result)
  );

  for (const move of moveResults) {
    if (typeof move.result !== 'object' || move.result === null) continue;
    const res = move.result as {
      movedFeet?: number;
      positionBefore?: number;
      positionAfter?: number;
      monsterName?: string;
      targetName?: string;
      fled?: boolean;
      interruptedByOpportunity?: boolean;
      opportunityAttacks?: IStrikeResult[];
    };

    if (hasErrorCode(move.result)) continue;

    const actionArg =
      move.args && typeof move.args === 'object' && 'action' in move.args
        ? (move.args as { action?: string }).action
        : undefined;
    const action: IMoveLogMeta['action'] =
      actionArg === 'approach' || actionArg === 'retreat' || actionArg === 'move_away' ? actionArg : 'approach';

    const interrupted = Boolean(res.interruptedByOpportunity);
    const movedFeet = res.movedFeet ?? 0;
    if (!interrupted && movedFeet <= 0 && !res.fled) continue;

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
  }

  for (const bonus of bonusResults) {
    if (typeof bonus.result !== 'object' || bonus.result === null) continue;
    const res = bonus.result as {
      kind?: string;
      trait?: string;
      targetName?: string;
      movedFeet?: number;
      hidden?: boolean;
      already?: boolean;
    };

    if (hasErrorCode(bonus.result) || !res.kind || res.already) continue;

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
  }

  for (const attack of attackResults) {
    if (typeof attack.result !== 'object' || attack.result === null) continue;
    const res = attack.result as {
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
