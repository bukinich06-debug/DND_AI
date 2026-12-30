'use server';

import { monsterInstanceRepository } from '@/data/monster';
import { getPlayer } from '@/services/player/crud/getPlayer';

interface IMonstersAtPlayerLocation {
  locationId: string | null;
  monsters: {
    id: string;
    name: string;
    catalogKey: string;
    hpCurrent: number;
    hpMax: number;
  }[];
}

export const listMonstersAtPlayerLocation = async (playerId: string): Promise<IMonstersAtPlayerLocation> => {
  if (!playerId.trim()) throw new Error('Игрок обязателен.');

  const player = await getPlayer(playerId.trim());
  if (!player.locationId) return { locationId: null, monsters: [] };

  const monsters = (await monsterInstanceRepository.listByLocationId(player.locationId))
    .filter((monster) => monster.hpCurrent > 0)
    .map(({ id, name, catalogKey, hpCurrent, hpMax }) => ({ id, name, catalogKey, hpCurrent, hpMax }));

  return { locationId: player.locationId, monsters };
};
