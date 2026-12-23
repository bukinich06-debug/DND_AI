import type { IAttackNarrationFact, TNarrationFact } from '../types';
import { findWeaponSamples } from './loadCombatStyleSamples';
import { mapWeaponClass, resolveAttackWeaponLabel } from './mapWeaponClass';
import { pickStyleSamples, type IPickStyleSamplesOptions } from './pickStyleSamples';
import { resolveSampleDamageType } from './resolveSampleDamageType';
import { resolveSampleOutcome, type TSampleOutcome } from './resolveSampleOutcome';

export interface IAttackStyleSampleBlock {
  damageType: string;
  weaponClass: string;
  weaponLabel: string;
  outcome: TSampleOutcome;
  samples: string[];
}

export interface ICollectAttackStyleSamplesOptions extends IPickStyleSamplesOptions {
  /** Максимум блоков атак в промпте (по значимости). */
  maxBlocks?: number;
}

const outcomeRank = (outcome: TSampleOutcome): number => {
  if (outcome === 'смерть') return 3;
  if (outcome === 'попадание') return 2;
  return 1;
};

export const collectAttackStyleSamples = (
  facts: readonly TNarrationFact[],
  options: ICollectAttackStyleSamplesOptions = {}
): IAttackStyleSampleBlock[] => {
  const maxBlocks = options.maxBlocks ?? 3;
  const attacks = facts.filter((fact): fact is IAttackNarrationFact => fact.kind === 'attack');

  const ranked = [...attacks].sort((a, b) => {
    const byOutcome = outcomeRank(resolveSampleOutcome(b)) - outcomeRank(resolveSampleOutcome(a));
    if (byOutcome !== 0) return byOutcome;
    return a.step - b.step;
  });

  const blocks: IAttackStyleSampleBlock[] = [];
  const seen = new Set<string>();

  for (const fact of ranked) {
    if (blocks.length >= maxBlocks) break;

    const weaponLabel = resolveAttackWeaponLabel(fact.weapon, fact.attackName);
    const weaponClass = mapWeaponClass(weaponLabel);
    const damageType = resolveSampleDamageType({
      damageType: fact.damageType,
      weapon: fact.weapon,
      attackName: fact.attackName,
    });
    const outcome = resolveSampleOutcome(fact);
    const key = `${damageType}|${weaponClass}|${outcome}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const pool = findWeaponSamples({ damageType, weaponClass });
    if (!pool) continue;

    const samples = pickStyleSamples(pool[outcome], { random: options.random });
    if (samples.length === 0) continue;

    blocks.push({ damageType, weaponClass, weaponLabel, outcome, samples });
  }

  return blocks;
};

export const formatAttackStyleSamplesForPrompt = (blocks: readonly IAttackStyleSampleBlock[]): string => {
  if (blocks.length === 0) return '';

  const lines: string[] = [];
  let index = 1;
  for (const block of blocks) {
    const label = block.weaponLabel
      ? `${block.damageType} / ${block.weaponClass} (${block.weaponLabel}) / ${block.outcome}`
      : `${block.damageType} / ${block.weaponClass} / ${block.outcome}`;
    for (const sample of block.samples) {
      lines.push(`${index}. (${label}) ${sample}`);
      index += 1;
    }
  }

  return lines.join('\n');
};
