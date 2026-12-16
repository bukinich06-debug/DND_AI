import type { TNarrationFact } from './types';

const pickAttackLine = (fact: Extract<TNarrationFact, { kind: 'attack' }>): string => {
  const weapon = (fact.weapon || fact.attackName || 'оружие').toLowerCase();
  const type = fact.damageType ? `, ${fact.damageType}` : '';

  if (fact.outcome === 'miss' || fact.outcome === 'nat1') {
    return `${fact.attacker} бьёт ${weapon} — мимо: ${fact.target} уходит с линии удара, лезвие не цепляет плоть.`;
  }

  if (fact.targetFate === 'dead' && fact.targetAlreadyUnconscious) {
    return `${fact.attacker} добивает лежачего ${fact.target} (${weapon}${type}). Тело уже не защищается; жизнь уходит в беспомощности, без крика и без шанса отползти.`;
  }

  if (fact.targetFate === 'dead') {
    return `${fact.attacker} рубит ${fact.target} (${weapon}${type}) насмерть. Кровь хлещет из раны; он хватается за неё, хрипит, тянется ладонью будто просит пощады, губы шевелятся беззвучным зовом — и свет в глазах гаснет.`;
  }

  if (fact.targetAlreadyUnconscious) {
    return `${fact.attacker} бьёт уже лежачего ${fact.target} (${weapon}${type}). Ты не можешь закрыться — только глухая боль в беспомощном теле.`;
  }

  if (fact.targetFate === 'unconscious') {
    return `Удар ${weapon}${type} валит ${fact.target}. Тело не слушается, пальцы разжимаются сами; страх успевает мелькнуть до тьмы — сознание уходит.`;
  }

  if (fact.outcome === 'crit' || fact.outcome === 'autocrit' || fact.wound === 'heavy') {
    return `${weapon}${type} входит глубоко в ${fact.target}: плоть рвётся, тело дёргается, кровь заливает рану — но он ещё жив.`;
  }

  return `${weapon}${type} цепляет ${fact.target}: короткая вспышка боли, тёплая кровь на коже, удар не валит с ног.`;
};

const leaveLine = (name: string, heroState?: string): string => {
  if (heroState === 'unconscious' || heroState === 'dead') {
    return `${name} смотрит на твоё неподвижное тело и уходит. Ты этого не видишь — сознание уже не здесь.`;
  }
  return `${name} отступает с линии боя, не желая продолжать.`;
};

export const buildDevNarratorStubSay = (facts: TNarrationFact[]): string => {
  const deathSave = facts.find((fact) => fact.kind === 'death_save' && fact.isDead);
  if (deathSave && deathSave.kind === 'death_save') {
    return `[dev] Силы ${deathSave.actor} кончаются. Ты лежишь и не можешь поднять руку — только страх и холод, пока дыхание обрывается.`;
  }

  const attacks = facts.filter((fact): fact is Extract<TNarrationFact, { kind: 'attack' }> => fact.kind === 'attack');
  if (attacks.length > 0) return `[dev] ${attacks.map(pickAttackLine).join(' ')}`;

  const out = facts.find((fact) => fact.kind === 'out');
  if (out && out.kind === 'out') {
    if (out.reason === 'left') return `[dev] ${leaveLine(out.name, out.heroState)}`;
    if (out.reason === 'death' || out.reason === 'hp') {
      return `[dev] ${out.name} падает, хватаясь за рану; в глазах мольба, потом пустота.`;
    }
  }

  const move = facts.find((fact) => fact.kind === 'move');
  if (move && move.kind === 'move') {
    if (move.action === 'approach') return `[dev] ${move.actor} сближается с ${move.target ?? 'целью'}.`;
    return `[dev] ${move.actor} отступает.`;
  }

  return '[dev] Сцена боя вспыхивает болью и железом.';
};
