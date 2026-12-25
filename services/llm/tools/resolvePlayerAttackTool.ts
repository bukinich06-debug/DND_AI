import { DiceKind } from '@/domain/shared';
import { encounterParticipantRepository, encounterLogRepository, encounterRepository } from '@/data/encounter';
import { itemRepository } from '@/data/item';
import { monsterInstanceRepository } from '@/data/monster';
import { npcRepository, npcStatBlockRepository } from '@/data/npc';
import { playerRepository } from '@/data/player';
import { rollDice } from '@/services/dice/roll/rollDice';
import { isRangedWeapon, isFinesseWeapon } from '@/domain/item/validation/validateProperties';
import { spendAction } from '@/services/encounter/actionEconomy';
import { checkEncounterEnd } from '@/services/encounter/checkEncounterEnd';
import { applyStrikeDamage, loadCombatTarget } from '@/services/encounter/helpers/applyStrikeDamage';
import { resolveCritical } from '@/services/encounter/helpers/resolveCritical';
import { rollAttackD20 } from '@/services/encounter/helpers/rollAttackD20';
import { CombatFlag, combineRollModes, hasFlag, resolveStrikeDamageType, UNARMED_DAMAGE_TYPE } from '@/domain/combat';
import { formatAttackMessage, type IAttackLogMeta } from '@/domain/encounter';
import { attackOutcome } from '@/services/encounter/helpers/toAttackLogMeta';
import type { ILlmTool, IToolContext } from './types';

interface IResolvePlayerAttackArgs {
  attackerPlayerId: string;
  targetParticipantId: string;
  weaponItemId?: string | null;
}

const parseArgs = (args: unknown): IResolvePlayerAttackArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы resolvePlayerAttack обязательны.');

  const raw = args as Record<string, unknown>;
  if (typeof raw.attackerPlayerId !== 'string' || !raw.attackerPlayerId.trim())
    throw new Error('attackerPlayerId обязателен.');
  if (typeof raw.targetParticipantId !== 'string' || !raw.targetParticipantId.trim())
    throw new Error('targetParticipantId обязателен.');

  return {
    attackerPlayerId: raw.attackerPlayerId.trim(),
    targetParticipantId: raw.targetParticipantId.trim(),
    weaponItemId: (raw.weaponItemId as string | null | undefined) ?? null,
  };
};

const calculateAbilityMod = (score: number): number => Math.floor((score - 10) / 2);

const parseDamageFormula = (formula: string): { dieCount: number; die: DiceKind | null; bonus: number } => {
  const fixedOnlyMatch = formula.match(/^(\d+)$/);
  if (fixedOnlyMatch) {
    return { dieCount: 0, die: null, bonus: parseInt(fixedOnlyMatch[1], 10) };
  }

  const fixedPlusBonusMatch = formula.match(/^(\d+)\s*([+-])\s*(\d+)$/);
  if (fixedPlusBonusMatch) {
    const base = parseInt(fixedPlusBonusMatch[1], 10);
    const sign = fixedPlusBonusMatch[2];
    const bonusVal = parseInt(fixedPlusBonusMatch[3], 10);
    const total = sign === '+' ? base + bonusVal : base - bonusVal;
    return { dieCount: 0, die: null, bonus: total };
  }

  const match = formula.match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!match) throw new Error(`Некорректная формула урона: ${formula}`);

  const dieCount = parseInt(match[1], 10);
  const dieValue = parseInt(match[2], 10);
  const bonus = match[3] ? parseInt(match[3], 10) : 0;

  const dieMap: Record<number, DiceKind> = {
    4: DiceKind.d4,
    6: DiceKind.d6,
    8: DiceKind.d8,
    10: DiceKind.d10,
    12: DiceKind.d12,
    20: DiceKind.d20,
  };

  const die = dieMap[dieValue];
  if (!die) throw new Error(`Неподдерживаемый кубик: d${dieValue}`);

  return { dieCount, die, bonus };
};

export const resolvePlayerAttackTool: ILlmTool = {
  name: 'resolve_player_attack',
  description:
    'Разрешает атаку игрока против цели. НЕЛЬЗЯ атаковать выбывших целей (isOut=true) или цели с 0 HP. Автоматически проверяет дистанцию (рукопашная ≤5 футов, дальнобойная/метательная ≤rangeNormal), бросок атаки d20+бонус против AC цели; при попадании — бросок урона и применение к HP. Автоматически помечает участника isOut, если HP<=0. Вернёт hit/miss, броски, новый HP цели или errorCode. Если weaponItemId не указан, используется безоружная атака (d20 + STR mod vs AC, урон 1 + STR mod). Все параметры оружия (урон, дистанция, бонус) берутся из БД, не передавай их вручную.',
  parameters: {
    type: 'object',
    properties: {
      attackerPlayerId: {
        type: 'string',
        description: 'ID атакующего игрока',
      },
      targetParticipantId: {
        type: 'string',
        description: 'ID участника боя — цели атаки',
      },
      weaponItemId: {
        type: 'string',
        description:
          'ID предмета-оружия из инвентаря игрока (из списка экипированного оружия: mainHand, offHand или ranged). Если не указан, используется безоружная атака.',
      },
    },
    required: ['attackerPlayerId', 'targetParticipantId'],
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);

    if (!ctx.playerId) throw new Error('playerId отсутствует в контексте.');
    if (parsed.attackerPlayerId !== ctx.playerId)
      throw new Error('FORBIDDEN: Нельзя атаковать от имени другого игрока.');

    const attacker = await playerRepository.getById(parsed.attackerPlayerId);
    if (!attacker) throw new Error('Атакующий игрок не найден.');

    if (attacker.dead) throw new Error('PLAYER_DEAD: Игрок мёртв и не может действовать.');

    if (attacker.hpCurrent <= 0) throw new Error('PLAYER_UNCONSCIOUS: Игрок без сознания (0 HP) и не может атаковать.');

    const blockingConditions = ['unconscious', 'paralyzed', 'stunned', 'incapacitated', 'petrified'];
    const hasBlockingCondition = attacker.conditions.some((c) => blockingConditions.includes(c.toLowerCase()));
    if (hasBlockingCondition)
      throw new Error(
        'PLAYER_INCAPACITATED: Игрок не может атаковать из-за состояния (unconscious/paralyzed/stunned/incapacitated/petrified).'
      );

    if (attacker.exhaustionLevel >= 6) throw new Error('PLAYER_EXHAUSTED: Игрок истощён до смерти (exhaustion 6).');

    const targetParticipant = await encounterParticipantRepository.getById(parsed.targetParticipantId);
    if (!targetParticipant) throw new Error('Участник боя не найден.');

    if (!ctx.encounterId) throw new Error('encounterId отсутствует в контексте.');

    const attackerParticipants = await encounterParticipantRepository.listByEncounterId(ctx.encounterId);
    const attackerParticipant = attackerParticipants.find((p) => p.playerId === parsed.attackerPlayerId);
    if (!attackerParticipant) throw new Error('Участник атакующего игрока не найден в боевой сцене.');

    const encounter = await encounterRepository.getById(ctx.encounterId);
    if (!encounter) throw new Error('Боевая сцена не найдена.');

    const orderedParticipants = [...attackerParticipants].sort((a, b) => a.order - b.order);
    const currentParticipant = orderedParticipants[encounter.currentTurnIndex];

    if (!currentParticipant || currentParticipant.id !== attackerParticipant.id || currentParticipant.isOut) {
      throw new Error('NOT_PLAYER_TURN: Сейчас не ход игрока.');
    }

    if (targetParticipant.playerId === parsed.attackerPlayerId)
      throw new Error('INVALID_TARGET: Нельзя атаковать самого себя.');

    if (targetParticipant.npcId) {
      return {
        hit: false,
        errorCode: 'ALLIED_TARGET',
        message: 'Нельзя атаковать союзного NPC.',
      };
    }

    if (targetParticipant.isOut) throw new Error('INVALID_TARGET: Цель уже выбыла из боя.');

    let targetHpCheck = 1;
    if (targetParticipant.playerId) {
      const targetPlayer = await playerRepository.getById(targetParticipant.playerId);
      if (targetPlayer) targetHpCheck = targetPlayer.hpCurrent;
    } else if (targetParticipant.npcId) {
      const targetStatBlock = await npcStatBlockRepository.getByNpcId(targetParticipant.npcId);
      if (targetStatBlock) targetHpCheck = targetStatBlock.hpCurrent;
    } else if (targetParticipant.monsterInstanceId) {
      const targetMonster = await monsterInstanceRepository.getById(targetParticipant.monsterInstanceId);
      if (targetMonster) targetHpCheck = targetMonster.hpCurrent;
    }

    if (targetHpCheck <= 0) {
      return {
        hit: false,
        errorCode: 'TARGET_DOWN',
        message: 'Нельзя атаковать цель с 0 HP.',
      };
    }

    const distance = Math.abs(attackerParticipant.positionFeet - targetParticipant.positionFeet);

    let weaponName = 'Безоружная атака';
    let isRangedAttack = false;
    let normalRange: number | null = null;
    let damageFormula = `1${calculateAbilityMod(attacker.str) >= 0 ? '+' : ''}${calculateAbilityMod(attacker.str)}`;
    let attackBonus = calculateAbilityMod(attacker.str) + attacker.proficiencyBonus;
    let damageType = UNARMED_DAMAGE_TYPE;

    if (parsed.weaponItemId) {
      const item = await itemRepository.getById(parsed.weaponItemId);

      if (!item) {
        return {
          hit: false,
          errorCode: 'UNKNOWN_WEAPON',
          message: 'У вас нет такого оружия.',
        };
      }

      if (item.playerId !== parsed.attackerPlayerId) {
        return {
          hit: false,
          errorCode: 'UNKNOWN_WEAPON',
          message: 'У вас нет такого оружия.',
        };
      }

      if (
        !item.equipSlot ||
        (item.equipSlot !== 'mainHand' && item.equipSlot !== 'offHand' && item.equipSlot !== 'ranged')
      ) {
        return {
          hit: false,
          errorCode: 'WEAPON_NOT_EQUIPPED',
          message: 'Оружие не экипировано (должно быть в mainHand, offHand или ranged).',
        };
      }

      weaponName = item.name;

      const props = item.properties ?? [];
      const damageProp = props.find((p) => p.type === 'damage');
      const rangeProp = props.find((p) => p.type === 'range');

      const isRanged = isRangedWeapon(props);
      const isFinesse = isFinesseWeapon(props);
      const isThrown = rangeProp && rangeProp.type === 'range' && !isRanged;

      if (isRanged) {
        isRangedAttack = true;
        normalRange = rangeProp && rangeProp.type === 'range' ? rangeProp.normal : null;
        attackBonus = calculateAbilityMod(attacker.dex) + attacker.proficiencyBonus;
      } else if (isFinesse) {
        const strMod = calculateAbilityMod(attacker.str);
        const dexMod = calculateAbilityMod(attacker.dex);
        attackBonus = Math.max(strMod, dexMod) + attacker.proficiencyBonus;
      } else {
        attackBonus = calculateAbilityMod(attacker.str) + attacker.proficiencyBonus;
      }

      if (isThrown && distance > 5) {
        isRangedAttack = true;
        normalRange = rangeProp && rangeProp.type === 'range' ? rangeProp.normal : null;
      }

      if (damageProp && damageProp.type === 'damage') {
        let abilityMod: number;
        if (isRanged) {
          abilityMod = calculateAbilityMod(attacker.dex);
        } else if (isFinesse) {
          abilityMod = Math.max(calculateAbilityMod(attacker.str), calculateAbilityMod(attacker.dex));
        } else {
          abilityMod = calculateAbilityMod(attacker.str);
        }
        damageFormula = `${damageProp.dice}${abilityMod >= 0 ? '+' : ''}${abilityMod}`;
        damageType = resolveStrikeDamageType(damageProp.damageType);
      }
    }

    let targetName = 'Неизвестный';

    if (targetParticipant.playerId) {
      const player = await playerRepository.getById(targetParticipant.playerId);
      if (player) targetName = player.name;
    } else if (targetParticipant.npcId) {
      const npc = await npcRepository.getById(targetParticipant.npcId);
      if (npc) targetName = npc.name;
    } else if (targetParticipant.monsterInstanceId) {
      const monster = await monsterInstanceRepository.getById(targetParticipant.monsterInstanceId);
      if (monster) targetName = monster.name;
    }

    const weaponNote = parsed.weaponItemId && weaponName !== 'Безоружная атака' ? ` (${weaponName})` : '';

    if (!isRangedAttack && distance > 5) {
      return {
        hit: false,
        errorCode: 'OUT_OF_REACH',
        targetName,
        distance,
        message: `Нельзя ударить ${targetName}${weaponNote}: до него ${distance} фт.`,
      };
    }

    if (isRangedAttack && normalRange !== null && distance > normalRange) {
      return {
        hit: false,
        errorCode: 'OUT_OF_REACH',
        targetName,
        distance,
        message: `Нельзя атаковать ${targetName}${weaponNote}: до него ${distance} фт (дальность ${normalRange} фт).`,
      };
    }

    const spendResult = await spendAction(attackerParticipant.id, 'action');
    if (!spendResult.success) {
      return {
        hit: false,
        errorCode: spendResult.errorCode,
        message: 'Основное действие уже использовано в этом ходу.',
      };
    }

    let targetAc = 10;
    let targetIsUnconscious = false;
    let targetHidden = false;

    if (targetParticipant.playerId) {
      const player = await playerRepository.getById(targetParticipant.playerId);
      if (!player) throw new Error('Игрок не найден.');
      targetAc = player.ac;
      targetName = player.name;
      targetIsUnconscious = player.conditions.includes('unconscious');
    } else if (targetParticipant.npcId) {
      const npc = await npcRepository.getById(targetParticipant.npcId);
      if (!npc) throw new Error('NPC не найден.');
      const statBlock = await npcStatBlockRepository.getByNpcId(targetParticipant.npcId);
      if (!statBlock) throw new Error('NPC статблок не найден.');
      targetAc = statBlock.ac;
      targetName = npc.name;
    } else if (targetParticipant.monsterInstanceId) {
      const monster = await monsterInstanceRepository.getById(targetParticipant.monsterInstanceId);
      if (!monster) throw new Error('Монстр-цель не найден.');
      targetAc = monster.ac;
      targetName = monster.name;
      targetHidden = hasFlag(monster.conditions, CombatFlag.hidden);
    } else {
      throw new Error('Участник боя не имеет привязанной сущности.');
    }

    const rollMode = combineRollModes(false, targetHidden);
    const attackRoll = await rollAttackD20({
      campaignId: ctx.campaignId,
      note: `Атака игрока ${attacker.name} по ${targetName} (${weaponName})`,
      mode: rollMode,
      playerId: attacker.id,
    });

    const attackTotal = attackRoll.value + attackBonus;

    const critResult = resolveCritical({
      attackRoll: attackRoll.value,
      attackTotal,
      targetAc,
      targetIsUnconscious,
      isRangedAttack,
      distance,
    });

    const hit = critResult.hit;
    const isCritical = critResult.isCritical;
    const isNatural20 = critResult.isNatural20;
    const isNatural1 = critResult.isNatural1;

    let damageTotal = 0;
    const damageRolls: number[] = [];

    if (hit) {
      const parsedDamage = parseDamageFormula(damageFormula);
      const { dieCount, die, bonus } = parsedDamage;

      if (die === null) {
        damageTotal = bonus;
      } else {
        const effectiveDieCount = isCritical ? dieCount * 2 : dieCount;

        for (let i = 0; i < effectiveDieCount; i += 1) {
          const roll = await rollDice({
            campaignId: ctx.campaignId,
            die,
            note: `Урон игрока ${attacker.name} по ${targetName} (кубик ${i + 1})${isCritical ? ' [КРИТ]' : ''}`,
            npcId: null,
            playerId: attacker.id,
          });
          damageRolls.push(roll.value);
        }

        damageTotal = damageRolls.reduce((sum, val) => sum + val, 0) + bonus;
      }

      const target = await loadCombatTarget(targetParticipant);
      const applied = await applyStrikeDamage({
        targetParticipant,
        target,
        damageTotal,
        damageType,
        isCritical,
      });

      if (ctx.encounterId) {
        const effects: string[] = [];
        if (targetHidden) effects.push('цель скрыта');
        if (applied.deathSaveFailuresAdded > 0) effects.push(`провалы спасброска +${applied.deathSaveFailuresAdded}`);

        const attackMeta: IAttackLogMeta = {
          kind: 'attack',
          attacker: attacker.name,
          target: targetName,
          weapon: weaponName,
          outcome: attackOutcome({
            hit: true,
            isNatural1: false,
            isNatural20,
            isCritical,
            isAutocrit: critResult.reason === 'unconscious_melee_autocrit',
          }),
          d20: {
            natural: attackRoll.value,
            modifier: attackBonus,
            total: attackTotal,
            rolls: attackRoll.rolls,
            rollMode,
          },
          targetAc,
          damage: {
            total: applied.damageTotal,
            raw: applied.damageRaw,
            damageType: applied.damageType ?? 'дробящий',
            breakdown: { rolls: damageRolls, bonus: parsedDamage.bonus },
            ...(applied.damageModifiers.length > 0 ? { modifiers: applied.damageModifiers } : {}),
          },
          hpBefore: target.hp,
          hpAfter: applied.newHp,
          effects: effects.length > 0 ? effects : undefined,
          targetIsOut: applied.targetIsOut || undefined,
        };

        await encounterLogRepository.create({
          encounterId: ctx.encounterId,
          actorName: attacker.name,
          message: formatAttackMessage(attackMeta),
          meta: attackMeta,
        });

        // Итог боя («Победа!») пишем только после строки удара и выбывания цели.
        await checkEncounterEnd({ encounterId: ctx.encounterId });
      }

      return {
        hit: true,
        isCritical,
        isNatural20,
        isNatural1: false,
        attackRoll: attackRoll.value,
        attackRolls: attackRoll.rolls,
        rollMode,
        targetHidden,
        attackBonus,
        attackTotal,
        targetAc,
        damageFormula,
        damageRolls,
        damageBonus: parsedDamage.bonus,
        damageRaw: applied.damageRaw,
        damageTotal: applied.damageTotal,
        damageType: applied.damageType,
        damageModifiers: applied.damageModifiers,
        targetName,
        targetPreviousHp: target.hp,
        targetNewHp: applied.newHp,
        targetMaxHp: target.maxHp,
        targetIsOut: applied.targetIsOut,
        weaponName,
      };
    }

    if (ctx.encounterId) {
      const attackMeta: IAttackLogMeta = {
        kind: 'attack',
        attacker: attacker.name,
        target: targetName,
        weapon: weaponName,
        outcome: attackOutcome({
          hit: false,
          isNatural1,
          isNatural20: false,
          isCritical: false,
        }),
        d20: {
          natural: attackRoll.value,
          modifier: attackBonus,
          total: attackTotal,
          rolls: attackRoll.rolls,
          rollMode,
        },
        targetAc,
        effects: targetHidden ? ['цель скрыта'] : undefined,
      };

      await encounterLogRepository.create({
        encounterId: ctx.encounterId,
        actorName: attacker.name,
        message: formatAttackMessage(attackMeta),
        meta: attackMeta,
      });
    }

    return {
      hit: false,
      isCritical: false,
      isNatural20: false,
      isNatural1,
      attackRoll: attackRoll.value,
      attackRolls: attackRoll.rolls,
      rollMode,
      targetHidden,
      attackBonus,
      attackTotal,
      targetAc,
      targetName,
      weaponName,
    };
  },
};
