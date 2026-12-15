'use server';

import { encounterRepository, encounterParticipantRepository, encounterLogRepository } from '@/data/encounter';
import { playerRepository } from '@/data/player';
import { npcRepository, npcStatBlockRepository } from '@/data/npc';
import { monsterInstanceRepository } from '@/data/monster';
import { parseEncounterOutcome, type IEncounter, type IEncounterLog, type IEncounterResult } from '@/domain/encounter';

interface IGetActiveEncounterInput {
  campaignId: string;
  playerId?: string;
}

interface IParticipantInfo {
  id: string;
  kind: 'player' | 'npc' | 'monster';
  displayName: string;
  hpCurrent: number;
  hpMax: number;
  initiative: number;
  order: number;
  feetFromPlayer: number;
  positionFeet: number;
  isOut: boolean;
  playerId: string | null;
  npcId: string | null;
  monsterInstanceId: string | null;
  actionUsed: boolean;
  bonusActionUsed: boolean;
  reactionUsed: boolean;
  movementUsedFeet: number;
  speed: number;
  deathSaveSuccess: number;
  deathSaveFail: number;
  isStable: boolean;
  dead: boolean;
  conditions: string[];
}

interface IGetActiveEncounterResult {
  hasActiveEncounter: boolean;
  encounter: {
    encounterId: string;
    round: number;
    currentTurnIndex: number;
    status: string;
    currentParticipantId: string | null;
    isPlayerTurn: boolean;
    participants: IParticipantInfo[];
    log: IEncounterLog[];
  } | null;
  encounterResult: IEncounterResult | null;
}

const emptyResult = (): IGetActiveEncounterResult => ({
  hasActiveEncounter: false,
  encounter: null,
  encounterResult: null,
});

export const getActiveEncounter = async (input: IGetActiveEncounterInput): Promise<IGetActiveEncounterResult> => {
  const active = await encounterRepository.getActiveByCampaignId(input.campaignId);
  const encounter: IEncounter | null =
    active ?? (await encounterRepository.getLatestEndedByCampaignId(input.campaignId));

  if (!encounter) return emptyResult();

  const participants = await encounterParticipantRepository.listByEncounterId(encounter.id);

  const orderedParticipants = [...participants].sort((a, b) => a.order - b.order);

  const participantInfos: IParticipantInfo[] = [];

  for (const participant of orderedParticipants) {
    let displayName = 'Unknown';
    let hpCurrent = 0;
    let hpMax = 0;
    let speed = 30;
    let kind: 'player' | 'npc' | 'monster' = 'player';
    let deathSaveSuccess = 0;
    let deathSaveFail = 0;
    let isStable = false;
    let dead = false;
    let conditions: string[] = [];

    if (participant.playerId) {
      const player = await playerRepository.getById(participant.playerId);
      if (player) {
        displayName = player.name;
        hpCurrent = player.hpCurrent;
        hpMax = player.hpMax;
        speed = player.speed;
        kind = 'player';
        deathSaveSuccess = player.deathSaveSuccess;
        deathSaveFail = player.deathSaveFail;
        isStable = player.isStable;
        dead = player.dead;
        conditions = player.conditions;
      }
    } else if (participant.npcId) {
      const npc = await npcRepository.getById(participant.npcId);
      if (npc) {
        displayName = npc.name;
        const statBlock = await npcStatBlockRepository.getByNpcId(npc.id);
        if (statBlock) {
          hpCurrent = statBlock.hpCurrent;
          hpMax = statBlock.hpMax;
          speed = statBlock.speed;
        }
        kind = 'npc';
      }
    } else if (participant.monsterInstanceId) {
      const monster = await monsterInstanceRepository.getById(participant.monsterInstanceId);
      if (monster) {
        displayName = monster.name;
        hpCurrent = monster.hpCurrent;
        hpMax = monster.hpMax;
        speed = monster.speed;
        kind = 'monster';
        conditions = monster.conditions;
      }
    }

    participantInfos.push({
      id: participant.id,
      kind,
      displayName,
      hpCurrent,
      hpMax,
      initiative: participant.initiative,
      order: participant.order,
      feetFromPlayer: participant.feetFromPlayer,
      positionFeet: participant.positionFeet,
      isOut: participant.isOut,
      playerId: participant.playerId,
      npcId: participant.npcId,
      monsterInstanceId: participant.monsterInstanceId,
      actionUsed: participant.actionUsed,
      bonusActionUsed: participant.bonusActionUsed,
      reactionUsed: participant.reactionUsed,
      movementUsedFeet: participant.movementUsedFeet,
      speed,
      deathSaveSuccess,
      deathSaveFail,
      isStable,
      dead,
      conditions,
    });
  }

  const playerPositions = participantInfos.filter((p) => p.kind === 'player').map((p) => p.positionFeet);

  for (const participant of participantInfos) {
    if (participant.kind === 'player') {
      participant.feetFromPlayer = 0;
    } else if (playerPositions.length > 0) {
      participant.feetFromPlayer = Math.min(...playerPositions.map((pos) => Math.abs(participant.positionFeet - pos)));
    }
  }

  const currentParticipant =
    orderedParticipants.length > 0 && encounter.currentTurnIndex < orderedParticipants.length
      ? orderedParticipants[encounter.currentTurnIndex]
      : null;

  const isPlayerTurn =
    currentParticipant != null && input.playerId != null && currentParticipant.playerId === input.playerId;

  const log = await encounterLogRepository.listByEncounterId(encounter.id);
  const isActive = encounter.status === 'active';
  const encounterResult = isActive ? null : parseEncounterOutcome(log);

  return {
    hasActiveEncounter: isActive,
    encounter: {
      encounterId: encounter.id,
      round: encounter.round,
      currentTurnIndex: encounter.currentTurnIndex,
      status: encounter.status,
      currentParticipantId: currentParticipant?.id ?? null,
      isPlayerTurn: isActive && isPlayerTurn,
      participants: participantInfos,
      log,
    },
    encounterResult,
  };
};
