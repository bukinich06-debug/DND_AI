import type { TNarrationFact } from './types';

const hashName = (text: string): number => {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
};

const enemyDeathLines = (attacker: string, target: string, weapon: string, type: string): string[] => [
  `${attacker} рубит ${target} (${weapon}${type}). Кровь хлещет из шеи; сквозь бульканье он отчётливо шепчет «мама…» и смотрит на тебя, будто ты можешь его спасти.`,
  `${attacker} валит ${target} (${weapon}${type}). Тот ещё жив: цепляется ногтями за землю, пытается отползти по собственному следу крови — и обмякает лицом вниз.`,
  `${attacker} пробивает ${target} (${weapon}${type}). Враг хватает тебя за запястье мокрой ладонью — не ударить, удержаться — глаза полны детской мольбы, пока хватка слабеет.`,
  `${attacker} вонзает ${weapon}${type} в ${target}. Короткий безумный смех срывается в хрип; он смотрит на кровь на твоих руках и гаснет с открытым ртом.`,
  `${attacker} поражает ${target} (${weapon}${type}). Тот пытается зажать рану обеими ладонями, всхлипывает воздух и не может вдохнуть — взгляд тускнеет на полуслове.`,
];

const heroDeathLines = (actor: string): string[] => [
  `Дыхание ${actor} становится мелким. Ты пытаешься позвать кого угодно — голоса нет, только пузырьки крови на губах. Мысль обрывается, и ты не возвращаешься.`,
  `Боль вдруг отступает — и это страшнее боли. Тело ${actor} становится чужим, пальцы сами разжимаются; страх остаётся последним ясным ощущением.`,
  `Слух и зрение ${actor} гаснут по очереди. Ты ещё чувствуешь холод земли щекой — потом пустота.`,
];

const pickAttackLine = (fact: Extract<TNarrationFact, { kind: 'attack' }>): string => {
  const weapon = (fact.weapon || fact.attackName || 'оружие').toLowerCase();
  const type = fact.damageType ? `, ${fact.damageType}` : '';
  const variant = hashName(`${fact.attacker}:${fact.target}:${weapon}`) % 5;

  if (fact.outcome === 'miss' || fact.outcome === 'nat1') {
    return `${fact.attacker} бьёт ${weapon} — мимо: ${fact.target} уходит с линии удара, лезвие не цепляет плоть.`;
  }

  if (fact.targetFate === 'dead' && fact.targetAlreadyUnconscious) {
    return `${fact.attacker} добивает лежачего ${fact.target} (${weapon}${type}). Тело уже не защищается; жизнь уходит без крика и без шанса отползти.`;
  }

  if (fact.targetFate === 'dead') {
    return enemyDeathLines(fact.attacker, fact.target, weapon, type)[variant] ?? enemyDeathLines(fact.attacker, fact.target, weapon, type)[0];
  }

  if (fact.targetAlreadyUnconscious) {
    return `${fact.attacker} бьёт уже лежачего ${fact.target} (${weapon}${type}). Ты не можешь закрыться — только глухая боль в беспомощном теле.`;
  }

  if (fact.targetFate === 'unconscious') {
    return `Удар ${weapon}${type} валит ${fact.target}. Ноги не слушаются, мир плывёт; сознание обрывается. Ты без сил — но это ещё не смерть.`;
  }

  if (fact.outcome === 'crit' || fact.outcome === 'autocrit' || fact.wound === 'heavy') {
    return `${weapon}${type} входит глубоко в ${fact.target}: плоть рвётся, тело дёргается, кровь заливает рану — но он ещё жив.`;
  }

  return `${weapon}${type} цепляет ${fact.target}: короткая вспышка боли, тёплая кровь на коже, удар не валит с ног.`;
};

const leaveLine = (name: string, heroState?: string): string => {
  if (heroState === 'unconscious' || heroState === 'dead') {
    return `${name} пятится от твоего неподвижного тела и уходит. Для тебя этот миг уже пуст: сознание погасло раньше.`;
  }
  return `${name} отступает с линии боя, не желая продолжать.`;
};

export const buildDevNarratorStubSay = (facts: TNarrationFact[]): string => {
  const deathSave = facts.find((fact) => fact.kind === 'death_save' && fact.isDead);
  if (deathSave && deathSave.kind === 'death_save') {
    const line = heroDeathLines(deathSave.actor)[hashName(deathSave.actor) % heroDeathLines(deathSave.actor).length];
    return `[dev] ${line}`;
  }

  const attacks = facts.filter((fact): fact is Extract<TNarrationFact, { kind: 'attack' }> => fact.kind === 'attack');
  if (attacks.length > 0) return `[dev] ${attacks.map(pickAttackLine).join(' ')}`;

  const out = facts.find((fact) => fact.kind === 'out');
  if (out && out.kind === 'out') {
    if (out.reason === 'left') return `[dev] ${leaveLine(out.name, out.heroState)}`;
    if (out.reason === 'death' || out.reason === 'hp') {
      return `[dev] ${out.name} оседает, пытаясь удержать жизнь в ране; в глазах мольба, потом пустота.`;
    }
  }

  const move = facts.find((fact) => fact.kind === 'move');
  if (move && move.kind === 'move') {
    if (move.action === 'approach') return `[dev] ${move.actor} сближается с ${move.target ?? 'целью'}.`;
    return `[dev] ${move.actor} отступает.`;
  }

  return '[dev] Сцена боя вспыхивает болью и железом.';
};
