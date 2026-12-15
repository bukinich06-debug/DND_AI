import { Prisma } from '@/generated/client';
import type { EquipSlot, ItemKind, ItemRarity } from '@/domain/shared';
import type { IEncounter, IEncounterParticipant } from '@/domain/encounter';
import type { IItem } from '@/domain/item';
import type { IMonsterInstance } from '@/domain/monster';
import type { IPlayer } from '@/domain/player';
import { db } from '@/data/shared';
import { encounterLogRepository } from '@/data/encounter/encounterLogRepository';
import { encounterParticipantRepository } from '@/data/encounter/encounterParticipantRepository';
import { encounterRepository } from '@/data/encounter/encounterRepository';
import { itemRepository } from '@/data/item';
import { monsterInstanceRepository } from '@/data/monster';
import { npcStatBlockRepository } from '@/data/npc';
import { playerRepository } from '@/data/player';

interface IPlayerSnap {
  id: string;
  hpCurrent: number;
  hpTemp: number;
  conditions: string[];
  deathSaveSuccess: number;
  deathSaveFail: number;
  isStable: boolean;
  dead: boolean;
}

interface IMonsterSnap {
  id: string;
  hpCurrent: number;
  conditions: string[];
}

interface INpcSnap {
  npcId: string;
  hpCurrent: number;
}

export interface ICombatTurnSnapshot {
  encounterId: string;
  playerId: string;
  encounter: IEncounter;
  participants: IEncounterParticipant[];
  player: IPlayerSnap;
  monsters: IMonsterSnap[];
  npcs: INpcSnap[];
  items: IItem[];
  logIds: string[];
}

const playerSnap = (player: IPlayer): IPlayerSnap => ({
  id: player.id,
  hpCurrent: player.hpCurrent,
  hpTemp: player.hpTemp,
  conditions: [...player.conditions],
  deathSaveSuccess: player.deathSaveSuccess,
  deathSaveFail: player.deathSaveFail,
  isStable: player.isStable,
  dead: player.dead,
});

const monsterSnap = (monster: IMonsterInstance): IMonsterSnap => ({
  id: monster.id,
  hpCurrent: monster.hpCurrent,
  conditions: [...monster.conditions],
});

const itemJson = (item: IItem): Prisma.InputJsonValue | typeof Prisma.JsonNull =>
  item.properties === null ? Prisma.JsonNull : (item.properties as Prisma.InputJsonValue);

export const takeCombatTurnSnapshot = async (input: {
  encounterId: string;
  playerId: string;
}): Promise<ICombatTurnSnapshot> => {
  const encounter = await encounterRepository.getById(input.encounterId);
  if (!encounter) throw new Error('Боевая сцена не найдена.');

  const player = await playerRepository.getById(input.playerId);
  if (!player) throw new Error('Игрок не найден.');

  const participants = await encounterParticipantRepository.listByEncounterId(input.encounterId);
  const logs = await encounterLogRepository.listByEncounterId(input.encounterId);
  const items = await itemRepository.listByPlayerId(input.playerId);

  const monsters: IMonsterSnap[] = [];
  const npcs: INpcSnap[] = [];

  for (const participant of participants) {
    if (participant.monsterInstanceId) {
      const monster = await monsterInstanceRepository.getById(participant.monsterInstanceId);
      if (monster) monsters.push(monsterSnap(monster));
    }
    if (participant.npcId) {
      const stat = await npcStatBlockRepository.getByNpcId(participant.npcId);
      if (stat) npcs.push({ npcId: stat.npcId, hpCurrent: stat.hpCurrent });
    }
  }

  return {
    encounterId: input.encounterId,
    playerId: input.playerId,
    encounter,
    participants,
    player: playerSnap(player),
    monsters,
    npcs,
    items,
    logIds: logs.map((log) => log.id),
  };
};

export const restoreCombatTurnSnapshot = async (snapshot: ICombatTurnSnapshot): Promise<void> => {
  const keepLogIds = new Set(snapshot.logIds);
  const keepItemIds = new Set(snapshot.items.map((item) => item.id));

  await db.$transaction(
    async (tx) => {
      await tx.encounter.update({
        where: { id: snapshot.encounter.id },
        data: {
          status: snapshot.encounter.status,
          round: snapshot.encounter.round,
          currentTurnIndex: snapshot.encounter.currentTurnIndex,
          locationId: snapshot.encounter.locationId,
        },
      });

      for (const participant of snapshot.participants) {
        await tx.encounterParticipant.update({
          where: { id: participant.id },
          data: {
            isOut: participant.isOut,
            feetFromPlayer: participant.feetFromPlayer,
            positionFeet: participant.positionFeet,
            actionUsed: participant.actionUsed,
            bonusActionUsed: participant.bonusActionUsed,
            reactionUsed: participant.reactionUsed,
            movementUsedFeet: participant.movementUsedFeet,
          },
        });
      }

      await tx.player.update({
        where: { id: snapshot.player.id },
        data: {
          hpCurrent: snapshot.player.hpCurrent,
          hpTemp: snapshot.player.hpTemp,
          conditions: snapshot.player.conditions,
          deathSaveSuccess: snapshot.player.deathSaveSuccess,
          deathSaveFail: snapshot.player.deathSaveFail,
          isStable: snapshot.player.isStable,
          dead: snapshot.player.dead,
        },
      });

      for (const monster of snapshot.monsters) {
        await tx.monsterInstance.update({
          where: { id: monster.id },
          data: {
            hpCurrent: monster.hpCurrent,
            conditions: monster.conditions,
          },
        });
      }

      for (const npc of snapshot.npcs) {
        await tx.npcStatBlock.update({
          where: { npcId: npc.npcId },
          data: { hpCurrent: npc.hpCurrent },
        });
      }

      const currentItems = await tx.item.findMany({ where: { playerId: snapshot.playerId } });

      for (const item of currentItems) {
        if (keepItemIds.has(item.id)) continue;
        await tx.item.delete({ where: { id: item.id } });
      }

      for (const item of snapshot.items) {
        const data = {
          campaignId: item.campaignId,
          name: item.name,
          kind: item.kind as ItemKind,
          rarity: item.rarity as ItemRarity | null,
          description: item.description,
          weight: item.weight,
          valueCp: item.valueCp,
          coinsCp: item.coinsCp,
          quantity: item.quantity,
          catalogKey: item.catalogKey,
          isMagical: item.isMagical,
          properties: itemJson(item),
          equipSlot: item.equipSlot as EquipSlot | null,
          playerId: item.playerId,
          npcId: item.npcId,
          locationId: item.locationId,
        };

        const existing = await tx.item.findUnique({ where: { id: item.id } });
        if (existing) {
          await tx.item.update({ where: { id: item.id }, data });
          continue;
        }

        await tx.item.create({
          data: { id: item.id, ...data },
        });
      }

      const currentLogs = await tx.encounterLog.findMany({
        where: { encounterId: snapshot.encounterId },
        select: { id: true },
      });
      const dropIds = currentLogs.filter((log) => !keepLogIds.has(log.id)).map((log) => log.id);
      if (dropIds.length > 0) await tx.encounterLog.deleteMany({ where: { id: { in: dropIds } } });
    },
    { timeout: 15000 }
  );
};
