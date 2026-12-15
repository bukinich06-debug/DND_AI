import type { IAttackLogMeta, TAttackOutcome } from '@/domain/encounter';
import type { IStrikeResult } from './strikeTypes';

export const attackOutcome = (input: {
  hit: boolean;
  isNatural1: boolean;
  isNatural20: boolean;
  isCritical: boolean;
  isAutocrit?: boolean;
}): TAttackOutcome => {
  if (input.isNatural1) return 'nat1';
  if (input.isAutocrit) return 'autocrit';
  if (input.isCritical) return 'crit';
  if (input.hit) return 'hit';
  return 'miss';
};

export const toAttackLogMeta = (res: IStrikeResult): IAttackLogMeta => {
  const effects = [...(res.advantageReasons ?? [])];
  if (res.deathSaveFailuresAdded && res.deathSaveFailuresAdded > 0)
    effects.push(`провалы спасброска +${res.deathSaveFailuresAdded}`);

  const meta: IAttackLogMeta = {
    kind: 'attack',
    attacker: res.attackerName,
    target: res.targetName,
    outcome: attackOutcome(res),
    d20: {
      natural: res.attackRoll,
      modifier: res.attackBonus,
      total: res.attackTotal,
      rolls: res.attackRolls,
      rollMode: res.rollMode,
    },
    targetAc: res.targetAc,
    effects: effects.length > 0 ? effects : undefined,
    isOpportunityAttack: res.isOpportunityAttack || undefined,
    targetIsOut: res.targetIsOut || undefined,
  };

  if (res.weaponName) meta.weapon = res.weaponName;
  if (res.attackName) meta.attackName = res.attackName;
  if (res.multiattack) meta.multiattack = res.multiattack;

  if (res.hit && res.damageTotal !== undefined) {
    meta.damage = {
      total: res.damageTotal,
      raw: res.damageRaw ?? res.damageTotal,
      damageType: res.damageType ?? 'дробящий',
      breakdown: {
        rolls: res.damageRolls ?? [],
        bonus: res.damageBonus ?? 0,
      },
      ...(res.damageModifiers && res.damageModifiers.length > 0 ? { modifiers: res.damageModifiers } : {}),
    };
    meta.hpBefore = res.targetPreviousHp;
    meta.hpAfter = res.targetNewHp;
  }

  return meta;
};
