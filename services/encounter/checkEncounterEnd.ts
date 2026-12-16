'use server';

import { encounterRepository, encounterParticipantRepository, encounterLogRepository } from '@/data/encounter';
import { playerRepository } from '@/data/player';
import { monsterInstanceRepository } from '@/data/monster';
import {
  logsHaveEnemyLeft,
  parseEncounterOutcome,
  resolveEncounterEnd,
  type IEncounterEndMonster,
  type IEncounterResult,
} from '@/domain/encounter';
import { db } from '@/data/shared';

interface ICheckEncounterEndInput {
  encounterId: string;
}

interface ICheckEncounterEndResult {
  ended: boolean;
  result: IEncounterResult | null;
}

export const checkEncounterEnd = async (input: ICheckEncounterEndInput): Promise<ICheckEncounterEndResult> => {
  const encounter = await encounterRepository.getById(input.encounterId);

  if (!encounter) return { ended: false, result: null };

  if (encounter.status !== 'active') {
    const logs = await encounterLogRepository.listByEncounterId(input.encounterId);
    return { ended: true, result: parseEncounterOutcome(logs) };
  }

  const participants = await encounterParticipantRepository.listByEncounterId(input.encounterId);
  const playerParticipant = participants.find((p) => p.playerId);
  const monsterParticipants = participants.filter((p) => p.monsterInstanceId);

  if (!playerParticipant) return { ended: false, result: null };

  const player = await playerRepository.getById(playerParticipant.playerId!);
  if (!player) return { ended: false, result: null };

  if (player.dead && !playerParticipant.isOut)
    await encounterParticipantRepository.update(playerParticipant.id, { isOut: true });

  const monsters: IEncounterEndMonster[] = [];
  for (const p of monsterParticipants) {
    const monster = await monsterInstanceRepository.getById(p.monsterInstanceId!);
    monsters.push({
      name: monster?.name ?? 'Монстр',
      catalogKey: monster?.catalogKey ?? 'unknown',
      isOut: p.isOut,
      hpCurrent: monster?.hpCurrent ?? 0,
    });
  }

  const logs = await encounterLogRepository.listByEncounterId(input.encounterId);
  const playerFled = playerParticipant.isOut && player.hpCurrent > 0 && !player.dead;
  const decided = resolveEncounterEnd({
    player: {
      name: player.name,
      dead: player.dead,
      hpCurrent: player.hpCurrent,
      isStable: player.isStable,
    },
    playerFled,
    monsters,
    enemiesLeftDownedHero: logsHaveEnemyLeft(logs),
  });

  if (!decided.ended || !decided.result) return { ended: false, result: null };

  const updateResult = await db.encounter.updateMany({
    where: { id: input.encounterId, status: 'active' },
    data: { status: 'ended' },
  });

  if (updateResult.count === 0) return { ended: false, result: null };

  await encounterLogRepository.create({
    encounterId: input.encounterId,
    actorName: null,
    message: decided.message ?? '',
    meta: decided.result,
  });

  return { ended: true, result: decided.result };
};
