import { locationRepository } from '@/data/location';
import { locationLinkRepository } from '@/data/location-link';
import { monsterInstanceRepository } from '@/data/monster';
import { playerRepository } from '@/data/player';
import { db } from '@/data/shared';
import { movePlayer } from '@/services/player/location/movePlayer';
import type { ILlmTool, IToolContext } from './types';

interface IArgs {
  locationId: string;
}

const parseArgs = (args: unknown): IArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы перемещения обязательны.');

  const raw = args as Record<string, unknown>;
  if (typeof raw.locationId !== 'string' || !raw.locationId.trim()) throw new Error('id локации обязателен.');

  return { locationId: raw.locationId.trim() };
};

/**
 * Перемещение игрока мастером только в соседнюю существующую локацию:
 * родитель, дочерняя или связанная переходом в 0 дней. Новые места не создаёт.
 */
export const movePlayerToNeighborTool: ILlmTool = {
  name: 'move_player',
  description:
    'Перемещает игрока в уже существующую соседнюю локацию, когда он сам заявляет, что идёт, входит, выходит, спускается или поднимается туда (например «спускаюсь в погреб»). Соседняя — родительская локация, дочерняя (из children снимка) или связанная переходом. Не создаёт места. Не для «вокруг», «рядом», «снаружи», осмотра. Дальние дороги на дни — start_travel. В ответе monstersHere — живые и убитые монстры новой локации: по нему решай, начинать ли бой.',
  parameters: {
    type: 'object',
    properties: {
      locationId: {
        type: 'string',
        description: 'ID существующей соседней локации из снимка (parent, children) или связанной переходом.',
      },
    },
    required: ['locationId'],
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);
    if (!ctx.playerId) throw new Error('ID игрока отсутствует в контексте.');

    const player = await playerRepository.getById(ctx.playerId);
    if (!player) throw new Error('Игрок не найден.');
    if (player.campaignId !== ctx.campaignId) throw new Error('Игрок не принадлежит этой кампании.');
    if (!player.locationId) throw new Error('У игрока нет текущей локации.');
    if (player.travelDestinationId) throw new Error('Игрок в пути: перемещение по дороге — advance_travel.');

    const destination = await locationRepository.getById(parsed.locationId);
    if (!destination) throw new Error('Локация не найдена.');
    if (destination.campaignId !== ctx.campaignId) throw new Error('Локация из другой кампании.');
    if (destination.id === player.locationId) throw new Error('Игрок уже находится в этой локации.');

    const current = await locationRepository.getById(player.locationId);
    if (!current) throw new Error('Текущая локация не найдена.');

    const activeEncounter = await db.encounter.findFirst({
      where: { campaignId: ctx.campaignId, status: 'active' },
      select: { id: true },
    });
    if (activeEncounter) throw new Error('Идёт бой: локацию можно сменить только после его окончания.');

    const isParentOrChild = destination.id === current.parentId || destination.parentId === current.id;
    let isLinked = false;
    if (!isParentOrChild) {
      const links = await locationLinkRepository.listByCampaignId(ctx.campaignId);
      const link = links.find(
        (l) =>
          (l.fromId === current.id && l.toId === destination.id) ||
          (l.toId === current.id && l.fromId === destination.id)
      );
      if (link && link.days > 0)
        throw new Error('До этой локации ведёт дорога на несколько дней: используй start_travel.');
      isLinked = Boolean(link);
    }

    if (!isParentOrChild && !isLinked)
      throw new Error(
        `«${destination.name}» не соседствует с текущей локацией «${current.name}». Переместить можно только в родительскую, дочернюю или связанную локацию.`
      );

    const moved = await movePlayer({
      campaignId: ctx.campaignId,
      playerId: player.id,
      locationId: destination.id,
    });

    // Монстры новой локации: снимок мастера собран до перемещения и описывает прежнюю локацию.
    const monsters = (await monsterInstanceRepository.listByLocationId(destination.id)).filter(
      (m) => m.campaignId === ctx.campaignId
    );
    const monstersHere = {
      alive: monsters
        .filter((m) => m.hpCurrent > 0)
        .map((m) => ({ id: m.id, name: m.name, catalogKey: m.catalogKey, hpCurrent: m.hpCurrent, hpMax: m.hpMax })),
      dead: monsters
        .filter((m) => m.hpCurrent <= 0)
        .map((m) => ({
          id: m.id,
          name: m.name,
          catalogKey: m.catalogKey,
          hpCurrent: m.hpCurrent,
          hpMax: m.hpMax,
          status: 'убит' as const,
        })),
    };

    return { moved: true, from: current.name, to: destination.name, location: moved, monstersHere };
  },
};
