import type { IAttackLogMeta, IDeathSaveLogMeta, TMonsterTurnEvent } from '@/domain/encounter';
import { attackOutcome, toAttackLogMeta } from '@/services/encounter/helpers/toAttackLogMeta';
import type { IStrikeResult } from '@/services/encounter/helpers/strikeTypes';
import type { IToolCallLog } from '@/services/llm/combat/runCombatToolLoop';
import type {
  IAttackNarrationFact,
  IDeathSaveNarrationFact,
  THeroCombatState,
  TNarrationFact,
  TNarrationFate,
  TNarrationWound,
} from './types';

const hasErrorCode = (result: unknown): boolean =>
  typeof result === 'object' &&
  result !== null &&
  'errorCode' in result &&
  Boolean((result as { errorCode?: unknown }).errorCode);

const woundFromAttack = (input: {
  outcome: IAttackLogMeta['outcome'];
  damageTotal?: number;
  hpBefore?: number;
  hpAfter?: number;
  targetFate: TNarrationFate;
  alreadyUnconscious?: boolean;
}): TNarrationWound => {
  if (input.outcome === 'miss' || input.outcome === 'nat1') return 'none';
  if (input.targetFate === 'dead') return 'fatal';
  if (input.targetFate === 'unconscious' && !input.alreadyUnconscious) return 'fatal';
  if (input.outcome === 'crit' || input.outcome === 'autocrit') return 'heavy';
  if (input.damageTotal == null || input.hpBefore == null || input.hpBefore <= 0) return 'light';
  const ratio = input.damageTotal / input.hpBefore;
  if (ratio >= 0.45 || (input.hpAfter != null && input.hpAfter <= Math.max(3, input.hpBefore * 0.25)))
    return 'heavy';
  return 'light';
};

const fateForTarget = (input: {
  targetIsOut?: boolean;
  hpBefore?: number;
  hpAfter?: number;
  targetIsHero: boolean;
}): { fate: TNarrationFate; alreadyUnconscious: boolean } => {
  if (input.targetIsHero) {
    const alreadyUnconscious = input.hpBefore != null && input.hpBefore <= 0;
    if (alreadyUnconscious) {
      // Добивание лежачего: targetIsOut означает смерть от провалов спасброска.
      if (input.targetIsOut) return { fate: 'dead', alreadyUnconscious: true };
      return { fate: 'unconscious', alreadyUnconscious: true };
    }
    if (input.hpAfter != null && input.hpAfter <= 0) return { fate: 'unconscious', alreadyUnconscious: false };
    return { fate: 'alive', alreadyUnconscious: false };
  }
  if (input.targetIsOut) return { fate: 'dead', alreadyUnconscious: false };
  return { fate: 'alive', alreadyUnconscious: false };
};

export const resolveHeroCombatState = (input: {
  hpCurrent?: number | null;
  dead?: boolean | null;
}): THeroCombatState => {
  if (input.dead) return 'dead';
  if (input.hpCurrent != null && input.hpCurrent <= 0) return 'unconscious';
  return 'conscious';
};

export const attackMetaToFact = (
  meta: IAttackLogMeta,
  opts?: { targetIsHero?: boolean; step?: number }
): IAttackNarrationFact => {
  const targetIsHero = Boolean(opts?.targetIsHero);
  const { fate: targetFate, alreadyUnconscious } = fateForTarget({
    targetIsOut: meta.targetIsOut,
    hpBefore: meta.hpBefore,
    hpAfter: meta.hpAfter,
    targetIsHero,
  });
  const fact: IAttackNarrationFact = {
    kind: 'attack',
    step: opts?.step ?? 1,
    attacker: meta.attacker,
    target: meta.target,
    outcome: meta.outcome,
    targetFate,
    wound: woundFromAttack({
      outcome: meta.outcome,
      damageTotal: meta.damage?.total,
      hpBefore: meta.hpBefore,
      hpAfter: meta.hpAfter,
      targetFate,
      alreadyUnconscious,
    }),
  };
  if (alreadyUnconscious) fact.targetAlreadyUnconscious = true;
  if (meta.weapon) fact.weapon = meta.weapon;
  if (meta.attackName) fact.attackName = meta.attackName;
  if (meta.damage?.damageType) fact.damageType = meta.damage.damageType;
  if (meta.damage?.total != null) fact.damageTotal = meta.damage.total;
  if (meta.hpBefore != null) fact.hpBefore = meta.hpBefore;
  if (meta.hpAfter != null) fact.hpAfter = meta.hpAfter;
  if (meta.isOpportunityAttack) fact.isOpportunityAttack = true;
  if (meta.multiattack) {
    fact.multiattackIndex = meta.multiattack.index;
    fact.multiattackCount = meta.multiattack.count;
  }
  return fact;
};

const heroNamesFromFacts = (heroName?: string): Set<string> => {
  const names = new Set<string>();
  if (heroName?.trim()) names.add(heroName.trim().toLowerCase());
  return names;
};

const isHeroName = (name: string, heroNames: Set<string>): boolean => heroNames.has(name.trim().toLowerCase());

export interface IFactsFromMonsterOpts {
  heroName?: string;
  heroState?: THeroCombatState;
}

export const factsFromMonsterEvents = (
  events: TMonsterTurnEvent[],
  opts?: IFactsFromMonsterOpts
): TNarrationFact[] => {
  const heroNames = heroNamesFromFacts(opts?.heroName);
  const facts: TNarrationFact[] = [];
  let step = 1;

  for (const event of events) {
    if (event.kind === 'attack') {
      facts.push(
        attackMetaToFact(event, {
          targetIsHero: isHeroName(event.target, heroNames),
          step: step++,
        })
      );
      continue;
    }
    if (event.kind === 'move') {
      facts.push({
        kind: 'move',
        step: step++,
        actor: event.actor,
        target: event.target,
        action: event.action,
        movedFeet: event.movedFeet,
        fled: event.fled,
        interruptedByOpportunity: event.interruptedByOpportunity,
      });
      for (const oa of event.opportunityAttacks ?? []) {
        facts.push(
          attackMetaToFact(oa, {
            targetIsHero: isHeroName(oa.target, heroNames),
            step: step++,
          })
        );
      }
      continue;
    }
    if (event.kind === 'out') {
      if (event.reason === 'hp' || event.reason === 'death' || event.reason === 'fled' || event.reason === 'left') {
        facts.push({
          kind: 'out',
          step: step++,
          name: event.name,
          reason: event.reason,
          heroState: opts?.heroState,
          heroName: opts?.heroName,
        });
      }
    }
  }

  return facts;
};

export const deathSaveToFact = (meta: IDeathSaveLogMeta, step = 1): IDeathSaveNarrationFact => ({
  kind: 'death_save',
  step,
  actor: meta.actor,
  success: meta.success,
  isDead: meta.isDead,
  isStable: meta.isStable,
  isRevived: meta.isRevived,
  deathSaveSuccess: meta.deathSaveSuccess,
  deathSaveFail: meta.deathSaveFail,
});

const playerAttackResultToMeta = (
  result: Record<string, unknown>,
  playerName: string
): IAttackLogMeta | null => {
  if (typeof result.hit !== 'boolean') return null;
  if (typeof result.targetName !== 'string') return null;

  const hit = result.hit;
  const isNatural1 = Boolean(result.isNatural1);
  const isNatural20 = Boolean(result.isNatural20);
  const isCritical = Boolean(result.isCritical);
  const attackRoll = typeof result.attackRoll === 'number' ? result.attackRoll : 0;
  const attackBonus = typeof result.attackBonus === 'number' ? result.attackBonus : 0;
  const attackTotal = typeof result.attackTotal === 'number' ? result.attackTotal : attackRoll + attackBonus;
  const targetAc = typeof result.targetAc === 'number' ? result.targetAc : 0;

  const meta: IAttackLogMeta = {
    kind: 'attack',
    attacker: playerName,
    target: result.targetName,
    outcome: attackOutcome({
      hit,
      isNatural1,
      isNatural20,
      isCritical,
    }),
    d20: {
      natural: attackRoll,
      modifier: attackBonus,
      total: attackTotal,
      rolls: Array.isArray(result.attackRolls) ? (result.attackRolls as number[]) : [attackRoll],
      rollMode: result.rollMode === 'advantage' || result.rollMode === 'disadvantage' ? result.rollMode : 'normal',
    },
    targetAc,
  };

  if (typeof result.weaponName === 'string' && result.weaponName) meta.weapon = result.weaponName;

  if (hit) {
    const damageTotal = typeof result.damageTotal === 'number' ? result.damageTotal : undefined;
    const damageRaw = typeof result.damageRaw === 'number' ? result.damageRaw : damageTotal;
    const damageType = typeof result.damageType === 'string' ? result.damageType : 'дробящий';
    if (damageTotal != null) {
      meta.damage = {
        total: damageTotal,
        raw: damageRaw ?? damageTotal,
        damageType,
        breakdown: {
          rolls: Array.isArray(result.damageRolls) ? (result.damageRolls as number[]) : [],
          bonus: typeof result.damageBonus === 'number' ? result.damageBonus : 0,
        },
      };
    }
    if (typeof result.targetPreviousHp === 'number') meta.hpBefore = result.targetPreviousHp;
    if (typeof result.targetNewHp === 'number') meta.hpAfter = result.targetNewHp;
    if (result.targetIsOut) meta.targetIsOut = true;
  }

  return meta;
};

const isStrikeResult = (value: unknown): value is IStrikeResult =>
  typeof value === 'object' &&
  value !== null &&
  'hit' in value &&
  'attackerName' in value &&
  'targetName' in value;

export const factsFromPlayerToolCalls = (toolCalls: IToolCallLog[], playerName: string): TNarrationFact[] => {
  const facts: TNarrationFact[] = [];
  const heroNames = heroNamesFromFacts(playerName);
  let step = 1;

  for (const tc of toolCalls) {
    if (!tc.ok || !tc.result || hasErrorCode(tc.result)) continue;
    if (typeof tc.result !== 'object' || tc.result === null) continue;
    const result = tc.result as Record<string, unknown>;

    if (tc.name === 'resolve_player_attack') {
      const meta = playerAttackResultToMeta(result, playerName);
      if (meta) facts.push(attackMetaToFact(meta, { targetIsHero: false, step: step++ }));
      continue;
    }

    if (tc.name !== 'move_player_in_combat') continue;

    const actionRaw = typeof result.action === 'string' ? result.action : undefined;
    const actionArg =
      tc.args && typeof tc.args === 'object' && 'action' in tc.args
        ? String((tc.args as { action?: string }).action)
        : actionRaw;
    const action =
      actionArg === 'approach' || actionArg === 'retreat' || actionArg === 'move_away' ? actionArg : 'retreat';
    const movedFeet = typeof result.movedFeet === 'number' ? result.movedFeet : 0;
    const interrupted = Boolean(result.interruptedByOpportunity);

    if (movedFeet > 0 || interrupted || result.fled) {
      facts.push({
        kind: 'move',
        step: step++,
        actor: typeof result.playerName === 'string' ? result.playerName : playerName,
        target: typeof result.targetName === 'string' ? result.targetName : undefined,
        action,
        movedFeet,
        fled: Boolean(result.fled) || undefined,
        interruptedByOpportunity: interrupted || undefined,
      });
    }

    const oas = Array.isArray(result.opportunityAttacks) ? result.opportunityAttacks : [];
    for (const oa of oas) {
      if (!isStrikeResult(oa)) continue;
      const meta = toAttackLogMeta(oa);
      facts.push(
        attackMetaToFact(meta, {
          targetIsHero: isHeroName(meta.target, heroNames),
          step: step++,
        })
      );
    }
  }

  return facts;
};

export const shouldNarrateFacts = (facts: TNarrationFact[], opts?: { includeMoves?: boolean }): boolean =>
  facts.some((fact) => {
    if (fact.kind === 'attack') return true;
    if (fact.kind === 'death_save') return fact.isDead || fact.isRevived;
    if (fact.kind === 'out')
      return fact.reason === 'hp' || fact.reason === 'death' || fact.reason === 'left' || fact.reason === 'fled';
    if (fact.kind === 'move') {
      if (fact.interruptedByOpportunity || fact.fled) return true;
      return Boolean(opts?.includeMoves) && fact.movedFeet > 0;
    }
    return false;
  });
