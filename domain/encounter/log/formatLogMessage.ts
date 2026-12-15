import type {
  IAttackLogMeta,
  IBonusLogMeta,
  IDeathSaveLogMeta,
  IMoveLogMeta,
  IOutLogMeta,
  TMonsterTurnEvent,
} from './types';
import { capSentence, formatName, inflectWeapon, isRangedWeaponName } from './inflectName';

const DAMAGE_TYPE_GEN: Record<string, string> = {
  колющий: 'колющего',
  рубящий: 'рубящего',
  дробящий: 'дробящего',
  огонь: 'огня',
  холод: 'холода',
  электричество: 'электричества',
  звук: 'звука',
  кислота: 'кислоты',
  яд: 'яда',
  некротический: 'некротического',
  излучение: 'излучения',
  силовой: 'силового',
  психический: 'психического',
};

const ATTACK_VERBS: Record<string, string> = {
  укус: 'кусает',
};

const skipWeaponPhrase = (name: string | undefined): boolean =>
  !name || name.toLowerCase() === 'безоружная атака' || Boolean(ATTACK_VERBS[name.toLowerCase()]);

const attackLabel = (event: IAttackLogMeta): string | undefined => event.attackName ?? event.weapon;

const outcomeText = (event: IAttackLogMeta): string => {
  if (event.outcome === 'miss' || event.outcome === 'nat1') return 'промах';
  if (event.outcome === 'autocrit') return 'критическое попадание по лежачему';
  if (event.outcome === 'crit') return 'критическое попадание';
  return 'попадание';
};

const damageText = (event: IAttackLogMeta): string => {
  if (!event.damage) return '';
  const typeGen = DAMAGE_TYPE_GEN[event.damage.damageType] ?? event.damage.damageType;
  return `${event.damage.total} ${typeGen}`;
};

const attackClause = (event: IAttackLogMeta, actorPlace: 'start' | 'mid', opts?: { skipOut?: boolean }): string => {
  const attacker = formatName(event.attacker, 'nom', actorPlace);
  const targetAcc = formatName(event.target, 'acc', 'mid');
  const label = attackLabel(event);
  const verb = label ? ATTACK_VERBS[label.toLowerCase()] : undefined;

  let action: string;
  if (verb) action = `${attacker} ${verb} ${targetAcc}`;
  else if (isRangedWeaponName(label) && label) {
    const from = inflectWeapon(label, 'gen').toLowerCase();
    action = `${attacker} стреляет в ${targetAcc} из ${from}`;
  } else if (label && !skipWeaponPhrase(label)) {
    const weaponIns = inflectWeapon(label, 'ins').toLowerCase();
    action = `${attacker} бьёт ${targetAcc} ${weaponIns}`;
  } else action = `${attacker} бьёт ${targetAcc}`;

  if (event.isOpportunityAttack) action = `провокационная атака: ${action}`;

  const result = outcomeText(event);
  const dmg = damageText(event);
  const hitPart = dmg ? `${result}, ${dmg}` : result;
  const outPart =
    !opts?.skipOut && event.targetIsOut ? `. ${formatName(event.target, 'nom', 'start')} выбывает из боя` : '';
  return `${action}: ${hitPart}${outPart}`;
};

export const formatAttackMessage = (event: IAttackLogMeta): string => capSentence(attackClause(event, 'start'));

export const formatMoveMessage = (event: IMoveLogMeta): string | null => {
  if (event.interruptedByOpportunity) {
    const actor = formatName(event.actor, 'nom', 'start');
    const oa = (event.opportunityAttacks ?? []).map((strike) => attackClause(strike, 'start')).join('. ');
    const base = event.action === 'approach' ? `${actor} не успевает подойти` : `${actor} не успевает отойти`;
    return capSentence(oa ? `${base}. ${oa}` : base);
  }

  if (event.fled) return capSentence(`${formatName(event.actor, 'nom', 'start')} сбегает из боя`);

  if (event.movedFeet <= 0) return null;

  const actor = formatName(event.actor, 'nom', 'start');
  if (event.action === 'approach' && event.target)
    return capSentence(`${actor} подходит к ${formatName(event.target, 'dat', 'mid')}`);
  return capSentence(`${actor} отступает`);
};

export const formatDeathSaveMessage = (event: IDeathSaveLogMeta): string => {
  const actor = formatName(event.actor, 'nom', 'start');
  if (event.isRevived) return capSentence(`${actor} приходит в себя`);
  if (event.isDead) return capSentence(`${actor} не выдерживает — смерть`);
  if (event.isStable) return capSentence(`${actor} стабилизируется`);
  if (event.success) return capSentence(`${actor} удерживается на грани`);
  return capSentence(`${actor} слабеет`);
};

export const formatOutMessage = (event: IOutLogMeta): string => {
  const name = formatName(event.name, 'nom', 'start');
  if (event.reason === 'fled') return capSentence(`${name} сбегает из боя`);
  if (event.reason === 'death') return capSentence(`${name} погибает`);
  return capSentence(`${name} выбывает из боя`);
};

export const formatBonusMessage = (event: IBonusLogMeta): string => {
  const actor = formatName(event.actor, 'nom', 'start');
  if (event.bonusKind === 'disengage') return capSentence(`${actor} совершает отход`);
  if (event.bonusKind === 'hide')
    return capSentence(event.hidden === false ? `${actor} не смог скрыться` : `${actor} скрывается`);
  if (event.bonusKind === 'aggressive' && event.target)
    return capSentence(`${actor} срывается к ${formatName(event.target, 'dat', 'mid')}`);
  return capSentence(`${actor} использует бонусное действие`);
};

export const formatMonsterTurnMessage = (say: string | undefined, events: TMonsterTurnEvent[]): string => {
  const parts: string[] = [];
  for (const event of events) {
    if (event.kind === 'attack') parts.push(attackClause(event, 'start', { skipOut: true }));
    else if (event.kind === 'move') {
      const text = formatMoveMessage(event);
      if (text) parts.push(text);
    } else if (event.kind === 'out') parts.push(formatOutMessage(event));
    else if (event.kind === 'bonus') parts.push(formatBonusMessage(event));
  }

  const body = parts.join('. ');
  const sayText = say?.trim();
  const sayIsRussian = sayText ? /[а-яё]/i.test(sayText) : false;
  if (sayIsRussian && body) return `«${sayText}» — ${capSentence(body)}`;
  if (body) return capSentence(body);
  if (sayIsRussian) return `«${sayText}»`;
  return '';
};

export const formatStableMessage = (actor: string): string =>
  capSentence(`${formatName(actor, 'nom', 'start')} стабилен, но без сознания`);
