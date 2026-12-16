import type {
  IAttackLogMeta,
  IBonusLogMeta,
  IDeathSaveLogMeta,
  IMoveLogMeta,
  IOutLogMeta,
  TMonsterTurnEvent,
} from './types';
import { capSentence, formatName, inflectName, inflectWeapon, isRangedWeaponName } from './inflectName';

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
  const oaText = (event.opportunityAttacks ?? []).map((strike) => attackClause(strike, 'start')).join('. ');
  const withOa = (base: string) => capSentence(oaText ? `${base}. ${oaText}` : base);

  if (event.interruptedByOpportunity) {
    const actor = formatName(event.actor, 'nom', 'start');
    const base = event.action === 'approach' ? `${actor} не успевает подойти` : `${actor} не успевает отойти`;
    return withOa(base);
  }

  if (event.fled) return capSentence(`${formatName(event.actor, 'nom', 'start')} сбегает из боя`);

  if (event.movedFeet <= 0) return null;

  const actor = formatName(event.actor, 'nom', 'start');
  if (event.action === 'approach' && event.target)
    return withOa(`${actor} подходит к ${formatName(event.target, 'dat', 'mid')}`);
  return withOa(`${actor} отступает`);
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
  if (event.reason === 'left') return capSentence(`${name} покидает бой`);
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

const COUNT_WORDS = ['', 'один', 'два', 'три', 'четыре'] as const;

const hitCountPhrase = (n: number): { count: string; word: string } => {
  const n10 = n % 10;
  const n100 = n % 100;
  const count = n >= 1 && n <= 4 ? COUNT_WORDS[n] : String(n);
  if (n10 === 1 && n100 !== 11) return { count, word: 'удар' };
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return { count, word: 'удара' };
  return { count, word: 'ударов' };
};

const formatMultiattackClause = (attacks: IAttackLogMeta[]): string => {
  const first = attacks[0];
  const actor = formatName(first.attacker, 'nom', 'start');
  const multiName = inflectName(first.multiattack?.name ?? 'Мультиатака', 'acc').toLowerCase();
  const planned = first.multiattack?.count ?? attacks.length;
  const labels = attacks.map((event) => attackLabel(event));
  const uniqueLabels = [...new Set(labels.filter((label): label is string => Boolean(label)))];
  const allSame = uniqueLabels.length <= 1;

  let intro: string;
  if (allSame && uniqueLabels[0]) {
    const { count, word } = hitCountPhrase(planned);
    const weaponIns = inflectWeapon(uniqueLabels[0], 'ins').toLowerCase();
    intro = `${actor} применяет ${multiName}: ${count} ${word} ${weaponIns}`;
  } else if (uniqueLabels.length > 0) {
    intro = `${actor} применяет ${multiName}: ${uniqueLabels.map((label) => label.toLowerCase()).join(' и ')}`;
  } else {
    const { count, word } = hitCountPhrase(planned);
    intro = `${actor} применяет ${multiName}: ${count} ${word}`;
  }

  const strikes = attacks.map((event) => {
    const label = attackLabel(event);
    const nameBit = !allSame && label ? ` (${label.toLowerCase()})` : '';
    const result = outcomeText(event);
    const dmg = damageText(event);
    const hitPart = dmg ? `${result}, ${dmg}` : result;
    const n = event.multiattack?.index ?? 1;
    return `${n}-й удар${nameBit}: ${hitPart}`;
  });

  return `${intro}. ${strikes.join('. ')}`;
};

export const formatMonsterTurnMessage = (say: string | undefined, events: TMonsterTurnEvent[]): string => {
  const parts: string[] = [];
  let i = 0;
  while (i < events.length) {
    const event = events[i];
    if (event.kind === 'attack' && event.multiattack) {
      const group: IAttackLogMeta[] = [];
      const deferredOut: IOutLogMeta[] = [];
      const multiName = event.multiattack.name;
      while (i < events.length) {
        const next = events[i];
        if (next.kind === 'out' && next.reason === 'hp') {
          deferredOut.push(next);
          i += 1;
          continue;
        }
        if (next.kind !== 'attack' || next.multiattack?.name !== multiName) break;
        const lastIndex = group.at(-1)?.multiattack?.index;
        const nextIndex = next.multiattack?.index;
        if (lastIndex != null && nextIndex != null && nextIndex <= lastIndex) break;
        group.push(next);
        i += 1;
      }
      parts.push(formatMultiattackClause(group));
      for (const out of deferredOut) parts.push(formatOutMessage(out));
      continue;
    }
    if (event.kind === 'attack') parts.push(attackClause(event, 'start', { skipOut: true }));
    else if (event.kind === 'move') {
      const text = formatMoveMessage(event);
      if (text) parts.push(text);
    } else if (event.kind === 'out') parts.push(formatOutMessage(event));
    else if (event.kind === 'bonus') parts.push(formatBonusMessage(event));
    i += 1;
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
