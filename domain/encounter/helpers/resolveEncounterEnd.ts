import type { IEncounterMonsterRef, IEncounterResult, THeroFate } from '../types';

export interface IEncounterEndMonster {
  name: string;
  catalogKey: string;
  isOut: boolean;
  hpCurrent: number;
}

export interface IEncounterEndPlayer {
  name: string;
  dead: boolean;
  hpCurrent: number;
  isStable: boolean;
}

interface IResolveEncounterEndInput {
  player: IEncounterEndPlayer;
  playerFled: boolean;
  monsters: IEncounterEndMonster[];
  enemiesLeftDownedHero: boolean;
}

export interface IResolveEncounterEndResult {
  ended: boolean;
  result: IEncounterResult | null;
  message: string | null;
}

const asRef = (monster: IEncounterEndMonster): IEncounterMonsterRef => ({
  name: monster.name,
  catalogKey: monster.catalogKey,
});

const namesOf = (rows: IEncounterEndMonster[]): string[] => rows.map((row) => row.name);

const resultOf = (input: {
  victory: boolean;
  outcome: IEncounterResult['outcome'];
  defeated: string[];
  survivors: string[];
  defeatedMonsters: IEncounterMonsterRef[];
  capturedBy?: string[];
  leftEnemies: IEncounterMonsterRef[];
  heroSurvived?: boolean;
  heroFate?: THeroFate;
}): IEncounterResult => ({
  victory: input.victory,
  outcome: input.outcome,
  defeated: input.defeated,
  survivors: input.survivors,
  defeatedMonsters: input.defeatedMonsters,
  capturedBy: input.capturedBy ?? [],
  leftEnemies: input.leftEnemies,
  ...(input.heroSurvived !== undefined ? { heroSurvived: input.heroSurvived } : {}),
  ...(input.heroFate ? { heroFate: input.heroFate } : {}),
});

const abandonedMessage = (survived: boolean): string =>
  survived ? 'Враги одолели вас и ушли. Вы выжили.' : 'Враги одолели вас и ушли. Вы погибли.';

const heroFateOf = (player: IEncounterEndPlayer): THeroFate => {
  if (player.dead) return 'dead';
  if (player.hpCurrent > 0) return 'revived';
  return 'stable';
};

export const resolveEncounterEnd = (input: IResolveEncounterEndInput): IResolveEncounterEndResult => {
  const alive = input.monsters.filter((m) => !m.isOut);
  const left = input.monsters.filter((m) => m.isOut && m.hpCurrent > 0);
  const killed = input.monsters.filter((m) => m.isOut && m.hpCurrent <= 0);
  const out = input.monsters.filter((m) => m.isOut);
  const leftRefs = left.map(asRef);
  const killedRefs = killed.map(asRef);
  const outRefs = out.map(asRef);

  if (input.player.dead) {
    if (alive.length === 0 && input.enemiesLeftDownedHero) {
      const result = resultOf({
        victory: false,
        outcome: 'abandoned',
        defeated: [input.player.name, ...namesOf(killed)],
        survivors: namesOf(left),
        defeatedMonsters: killedRefs,
        leftEnemies: leftRefs,
        heroSurvived: false,
        heroFate: 'dead',
      });
      return { ended: true, result, message: abandonedMessage(false) };
    }

    const result = resultOf({
      victory: false,
      outcome: 'defeat',
      defeated: [input.player.name, ...namesOf(out)],
      survivors: namesOf(alive),
      defeatedMonsters: outRefs,
      leftEnemies: leftRefs,
    });
    return { ended: true, result, message: `Поражение. ${input.player.name} мёртв.` };
  }

  if (input.playerFled) {
    if (alive.length === 0) {
      const result = resultOf({
        victory: false,
        outcome: 'fled',
        defeated: namesOf(out),
        survivors: [input.player.name],
        defeatedMonsters: outRefs,
        leftEnemies: leftRefs,
      });
      const beaten = outRefs.map((m) => m.name).join(', ');
      return { ended: true, result, message: `${input.player.name} сбежал из боя. Побеждены: ${beaten}.` };
    }

    const result = resultOf({
      victory: false,
      outcome: 'fled',
      defeated: namesOf(out),
      survivors: [input.player.name, ...namesOf(alive)],
      defeatedMonsters: outRefs,
      leftEnemies: leftRefs,
    });
    return { ended: true, result, message: `${input.player.name} сбежал из боя.` };
  }

  if (alive.length === 0) {
    if (input.enemiesLeftDownedHero && input.player.hpCurrent === 0 && !input.player.isStable)
      return { ended: false, result: null, message: null };

    if (input.enemiesLeftDownedHero) {
      const fate = heroFateOf(input.player);
      const result = resultOf({
        victory: false,
        outcome: 'abandoned',
        defeated: namesOf(killed),
        survivors: [input.player.name, ...namesOf(left)],
        defeatedMonsters: killedRefs,
        leftEnemies: leftRefs,
        heroSurvived: true,
        heroFate: fate,
      });
      return { ended: true, result, message: abandonedMessage(true) };
    }

    const result = resultOf({
      victory: true,
      outcome: 'victory',
      defeated: namesOf(out),
      survivors: [input.player.name],
      defeatedMonsters: outRefs,
      leftEnemies: leftRefs,
    });
    return {
      ended: true,
      result,
      message: `Победа! Побеждены: ${outRefs.map((m) => m.name).join(', ')}.`,
    };
  }

  return { ended: false, result: null, message: null };
};
