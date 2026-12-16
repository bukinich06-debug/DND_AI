import type { TNarrationFact } from './types';

const pickAttackLine = (fact: Extract<TNarrationFact, { kind: 'attack' }>): string => {
  const weapon = (fact.weapon || fact.attackName || 'оружие').toLowerCase();
  const type = fact.damageType ? ` (${fact.damageType})` : '';

  if (fact.outcome === 'miss' || fact.outcome === 'nat1') {
    return `${fact.attacker} замахивается — ${weapon} рассекает воздух у ${fact.target}, не задев плоть.`;
  }

  if (fact.targetFate === 'dead') {
    return `${fact.attacker} вонзает ${weapon}${type} в ${fact.target}. Кровь хлещет, хрип срывается с губ, взгляд тускнеет — жизнь уходит на глазах.`;
  }

  if (fact.targetFate === 'unconscious') {
    return `Удар ${weapon}${type} выбивает почву из-под ног. ${fact.target} оседает, мир гаснет — сознание ускользает.`;
  }

  if (fact.outcome === 'crit' || fact.outcome === 'autocrit' || fact.wound === 'heavy') {
    return `${weapon}${type} входит глубоко: плоть рвётся, ${fact.target} дёргается от боли, кровь заливает рану.`;
  }

  return `${weapon}${type} цепляет ${fact.target}: короткая вспышка боли, тёплая кровь на коже, но удар не валит с ног.`;
};

export const buildDevNarratorStubSay = (facts: TNarrationFact[]): string => {
  const attacks = facts.filter((fact): fact is Extract<TNarrationFact, { kind: 'attack' }> => fact.kind === 'attack');
  if (attacks.length > 0) return `[dev] ${attacks.map(pickAttackLine).join(' ')}`;

  const out = facts.find((fact) => fact.kind === 'out');
  if (out && out.kind === 'out') {
    if (out.reason === 'left') return `[dev] ${out.name} отступает от лежащего тела, оставляя тебя в пыли.`;
    if (out.reason === 'death' || out.reason === 'hp') return `[dev] ${out.name} падает без сил, кровь тёмным пятном расползается под телом.`;
  }

  return '[dev] Сцена боя вспыхивает болью и железом.';
};
