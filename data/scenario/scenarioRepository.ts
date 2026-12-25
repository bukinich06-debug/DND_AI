import { Prisma } from '@/generated/client';
import { catalogToCreateItem, getCatalogItemByKey } from '@/domain/item';
import {
  buildScenarioNpcFields,
  buildScenarioPlayer,
  type IImportScenarioResult,
  type IScenario,
} from '@/domain/scenario';
import { getCatalogMonsterByKey } from '@/domain/monster';
import { db } from '@/data/shared';

const requireId = (map: Map<string, string>, key: string, what: string) => {
  const id = map.get(key);
  if (!id) throw new Error(`${what} «${key}» не найден в сценарии.`);
  return id;
};

/** Создаёт новую кампанию со всем содержимым сценария одной транзакцией. */
export const createCampaignFromScenario = async (scenario: IScenario): Promise<IImportScenarioResult> => {
  const warnings: string[] = [];

  return db.$transaction(async (tx) => {
    const campaign = await tx.campaign.create({
      data: {
        name: scenario.name,
        description: scenario.description,
        allowWorldExpansion: scenario.allowWorldExpansion,
        dayIndex: scenario.start.dayIndex,
        timeOfDay: scenario.start.timeOfDay,
      },
    });

    // Локации: родители раньше детей.
    const locationIds = new Map<string, string>();
    const pending = [...scenario.locations];
    while (pending.length > 0) {
      const index = pending.findIndex((l) => l.parentKey === null || locationIds.has(l.parentKey));
      if (index === -1) throw new Error('Не удалось упорядочить локации сценария по parentKey.');
      const [location] = pending.splice(index, 1);
      const row = await tx.location.create({
        data: {
          campaignId: campaign.id,
          parentId: location.parentKey ? requireId(locationIds, location.parentKey, 'Локация') : null,
          kind: location.kind,
          name: location.name,
          summary: location.summary,
          description: location.description,
          features: location.features,
          isSecret: location.isSecret,
          tags: location.tags,
        },
      });
      locationIds.set(location.key, row.id);
    }

    for (const link of scenario.locationLinks) {
      await tx.locationLink.create({
        data: {
          campaignId: campaign.id,
          fromId: requireId(locationIds, link.fromKey, 'Локация'),
          toId: requireId(locationIds, link.toKey, 'Локация'),
          days: link.days,
          label: link.label,
        },
      });
    }

    const playerLocationKey = scenario.player?.locationKey ?? scenario.start.locationKey;
    const playerLocationId = playerLocationKey ? requireId(locationIds, playerLocationKey, 'Локация') : null;
    const sheet = buildScenarioPlayer(scenario.player);
    const player = await tx.player.create({
      data: {
        ...sheet,
        campaignId: campaign.id,
        locationId: playerLocationId,
      },
    });

    const npcIds = new Map<string, string>();
    for (const npc of scenario.npcs) {
      const row = await tx.npc.create({
        data: { ...buildScenarioNpcFields(npc), campaignId: campaign.id },
      });
      npcIds.set(npc.key, row.id);

      for (const loc of npc.locations) {
        await tx.npcLocation.create({
          data: {
            npcId: row.id,
            locationId: requireId(locationIds, loc.locationKey, 'Локация'),
            role: loc.role,
            isPrimary: loc.isPrimary,
          },
        });
      }

      if (npc.initialRelation !== null) {
        await tx.npcRelation.create({
          data: { npcId: row.id, playerId: player.id, score: npc.initialRelation },
        });
      }
    }

    for (const npc of scenario.npcs) {
      for (const acq of npc.acquaintances) {
        await tx.npcAcquaintance.upsert({
          where: {
            npcId_otherNpcId: {
              npcId: requireId(npcIds, npc.key, 'NPC'),
              otherNpcId: requireId(npcIds, acq.npcKey, 'NPC'),
            },
          },
          create: {
            npcId: requireId(npcIds, npc.key, 'NPC'),
            otherNpcId: requireId(npcIds, acq.npcKey, 'NPC'),
            note: acq.note,
          },
          update: {},
        });
      }
    }

    const questIds = new Map<string, string>();
    for (const quest of scenario.quests) {
      const row = await tx.quest.create({
        data: {
          campaignId: campaign.id,
          title: quest.title,
          description: quest.description,
          status: quest.status,
          locationId: quest.locationKey ? requireId(locationIds, quest.locationKey, 'Локация') : null,
        },
      });
      questIds.set(quest.key, row.id);

      for (const qn of quest.npcs) {
        await tx.questNpc.create({
          data: { questId: row.id, npcId: requireId(npcIds, qn.npcKey, 'NPC'), role: qn.role },
        });
      }
    }

    for (const npc of scenario.npcs) {
      const npcId = requireId(npcIds, npc.key, 'NPC');
      for (const k of npc.knowledge) {
        await tx.npcKnowledge.create({
          data: {
            npcId,
            title: k.title,
            content: k.content,
            reveal: k.reveal,
            skillHint: k.skillHint,
            dc: k.dc,
            questId: k.questKey ? requireId(questIds, k.questKey, 'Квест') : null,
          },
        });
      }

      for (const m of npc.memories) {
        await tx.npcMemory.create({
          data: {
            npcId,
            summary: m.summary,
            kind: m.kind,
            importance: m.importance,
            playerId: m.aboutPlayer ? player.id : null,
            aboutNpcId: m.aboutNpcKey ? requireId(npcIds, m.aboutNpcKey, 'NPC') : null,
          },
        });
      }
    }

    for (const item of scenario.items) {
      const owner = {
        playerId: item.player ? player.id : null,
        npcId: item.npcKey ? requireId(npcIds, item.npcKey, 'NPC') : null,
        locationId: item.locationKey ? requireId(locationIds, item.locationKey, 'Локация') : null,
      };

      if (item.catalogKey) {
        const created = catalogToCreateItem({
          entry: getCatalogItemByKey(item.catalogKey),
          campaignId: campaign.id,
          quantity: item.quantity,
          playerId: owner.playerId ?? undefined,
          npcId: owner.npcId ?? undefined,
          locationId: owner.locationId ?? undefined,
        });
        await tx.item.create({
          data: {
            campaignId: campaign.id,
            name: created.name,
            kind: created.kind,
            rarity: created.rarity ?? null,
            description: created.description,
            weight: created.weight ?? null,
            valueCp: created.valueCp ?? null,
            quantity: item.quantity,
            catalogKey: created.catalogKey ?? null,
            isMagical: created.isMagical ?? false,
            properties: created.properties ? (created.properties as Prisma.InputJsonValue) : undefined,
            equipSlot: item.player ? item.equipSlot : null,
            ...owner,
          },
        });
        continue;
      }

      await tx.item.create({
        data: {
          campaignId: campaign.id,
          name: item.name as string,
          kind: item.kind as NonNullable<typeof item.kind>,
          rarity: item.rarity,
          description: item.description as string,
          weight: item.weight,
          valueCp: item.valueCp,
          quantity: item.quantity,
          isMagical: item.isMagical,
          equipSlot: item.player ? item.equipSlot : null,
          ...owner,
        },
      });
    }

    // Заготовленные встречи: монстры сразу создаются в своей локации с полным HP.
    // После боя они остаются там, убитые с hpCurrent = 0.
    const placed: string[] = [];
    const unplaced: string[] = [];
    for (const encounter of scenario.encounters) {
      if (!encounter.locationKey) {
        unplaced.push(encounter.key);
        continue;
      }
      const locationId = requireId(locationIds, encounter.locationKey, 'Локация');
      for (const monster of encounter.monsters) {
        const entry = getCatalogMonsterByKey(monster.catalogKey);
        for (let i = 0; i < monster.count; i++) {
          await tx.monsterInstance.create({
            data: {
              campaignId: campaign.id,
              locationId,
              catalogKey: monster.catalogKey,
              name: monster.count > 1 ? `${entry.name} ${i + 1}` : entry.name,
              hpMax: entry.hpMax,
              hpCurrent: entry.hpMax,
              ac: entry.ac,
              speed: entry.speed,
              initiativeBonus: entry.initiativeBonus,
              str: entry.str,
              dex: entry.dex,
              con: entry.con,
              int: entry.int,
              wis: entry.wis,
              cha: entry.cha,
              saveProf: entry.saveProf,
              resistances: entry.resistances,
              immunities: entry.immunities,
              vulnerabilities: entry.vulnerabilities,
              conditionImmunities: entry.conditionImmunities,
            },
          });
        }
      }
      placed.push(encounter.key);
    }
    if (placed.length > 0) {
      warnings.push(
        `Встречи (${placed.join(', ')}): монстры созданы в своих локациях с полным HP. Бой с ними начинает мастер через start_combat, используя этих же монстров.`
      );
    }
    if (unplaced.length > 0) {
      warnings.push(`Встречи без locationKey (${unplaced.join(', ')}) проверены, но монстры для них не созданы.`);
    }

    return {
      scenarioKey: scenario.key,
      campaignId: campaign.id,
      playerId: player.id,
      allowWorldExpansion: campaign.allowWorldExpansion,
      startLocationId: scenario.start.locationKey
        ? requireId(locationIds, scenario.start.locationKey, 'Локация')
        : null,
      locations: Object.fromEntries(locationIds),
      npcs: Object.fromEntries(npcIds),
      quests: Object.fromEntries(questIds),
      warnings,
    };
  });
};
