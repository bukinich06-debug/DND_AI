import { db } from '@/data/shared';
import { movePlayerToNeighborTool } from '@/services/llm/tools/movePlayerToNeighborTool';
import type { IToolCallLog } from './runMasterToolLoop';

interface INeighbor {
  id: string;
  name: string;
  isParent: boolean;
  isSecret: boolean;
}

const normalize = (value: string) => value.toLowerCase().replace(/ё/g, 'е');

const WORD_ENDINGS =
  /(иями|ями|ами|ого|его|ому|ему|ыми|ими|ах|ях|ов|ев|ой|ей|ый|ий|ом|ем|ам|ям|ую|юю|ая|яя|ое|ее|ые|ие|ья|а|я|о|е|у|ю|ы|и|ь)$/;

/** Основы значимых слов названия: «Таверна «Ржавый кубок»» даёт «таверн», «ржав», «кубк». */
const nameStems = (name: string): string[] =>
  normalize(name)
    .split(/[^a-zа-я0-9]+/)
    .filter((word) => word.length >= 4)
    .map((word) => {
      const stem = word.replace(WORD_ENDINGS, '');
      return stem.length >= 4 ? stem : word;
    });

const MOVE_VERB =
  /(^|[^а-я])(иду|идем|пойду|пойдем|идти|отправляюсь|направляюсь|поднимаюсь|поднимусь|подняться|поднимаемся|спускаюсь|спущусь|выхожу|выйду|выйти|выходим|ухожу|уйду|уйти|возвращаюсь|вернусь|вернуться|вхожу|войду|войти|залезаю|выбираюсь|выберусь|лезу)([^а-я]|$)/;
const NEGATED_MOVE =
  /(^|[^а-я])не\s+(иду|пойду|буду|стану|хочу|поднимаюсь|поднимусь|выхожу|выйду|ухожу|возвращаюсь|спускаюсь|вхожу)([^а-я]|$)/;
const UP_OR_OUT =
  /(^|[^а-я])(поднимаюсь|поднимусь|подняться|поднимаемся|выхожу|выйду|выйти|выходим|выбираюсь|выберусь|наверх|вверх|наружу)([^а-я]|$)|(^|[^а-я])из\s/;
const DOWN = /(^|[^а-я])(спускаюсь|спущусь|спуститься|вниз)([^а-я]|$)/;

const mentionsAnyStem = (text: string, stems: string[]) => stems.some((stem) => text.includes(stem));

/**
 * Определяет однозначную соседнюю локацию, в которую игрок явно хочет перейти.
 * Возвращает null, если намерение неявное, цель неоднозначна или её нет.
 */
export const resolveExplicitMoveTarget = (input: {
  message: string;
  currentName: string;
  neighbors: INeighbor[];
}): INeighbor | null => {
  const text = normalize(input.message);
  if (!MOVE_VERB.test(text) || NEGATED_MOVE.test(text)) return null;

  const currentStems = new Set(nameStems(input.currentName));
  const stemOwners = new Map<string, number>();
  const neighborStems = input.neighbors.map((n) => {
    const stems = [...new Set(nameStems(n.name))];
    for (const stem of stems) stemOwners.set(stem, (stemOwners.get(stem) ?? 0) + 1);
    return stems;
  });

  // Совпадение по имени: только основы, уникальные для одного соседа и не входящие в название текущей локации.
  const named = input.neighbors.filter((_, index) =>
    neighborStems[index].some((stem) => !currentStems.has(stem) && stemOwners.get(stem) === 1 && text.includes(stem))
  );
  if (named.length === 1) return named[0];
  if (named.length > 1) return null;

  const parent = input.neighbors.find((n) => n.isParent) ?? null;
  const mentionsCurrent = mentionsAnyStem(text, [...currentStems]);

  // Явный подъём или выход наверх без имени цели: в родительскую локацию.
  if (parent && UP_OR_OUT.test(text) && !DOWN.test(text)) {
    if (
      /(^|[^а-я])из\s/.test(text) &&
      !mentionsCurrent &&
      !/(^|[^а-я])(наверх|вверх|наружу|поднимаюсь|поднимусь)([^а-я]|$)/.test(text)
    )
      return null;
    return parent;
  }

  // Явный спуск без имени: только если дочерняя локация ровно одна и она не секретная.
  if (DOWN.test(text)) {
    const children = input.neighbors.filter((n) => !n.isParent);
    if (children.length === 1 && !children[0].isSecret) return children[0];
  }

  return null;
};

/**
 * Серверная страховка move_player: игрок явно переходит в соседнюю локацию, мастер разрешил,
 * но не вызвал move_player, и локация игрока в БД не изменилась.
 */
export const forceExplicitMove = async (input: {
  campaignId: string;
  playerId: string;
  locationBefore: string | null;
  message: string;
}): Promise<IToolCallLog | null> => {
  if (!input.locationBefore) return null;

  const player = await db.player.findUnique({
    where: { id: input.playerId },
    select: { campaignId: true, locationId: true, travelDestinationId: true },
  });
  if (!player || player.campaignId !== input.campaignId) return null;
  if (player.locationId !== input.locationBefore || player.travelDestinationId) return null;

  const current = await db.location.findUnique({
    where: { id: input.locationBefore },
    select: { id: true, name: true, parentId: true },
  });
  if (!current) return null;

  const [parent, children] = await Promise.all([
    current.parentId
      ? db.location.findUnique({ where: { id: current.parentId }, select: { id: true, name: true, isSecret: true } })
      : Promise.resolve(null),
    db.location.findMany({
      where: { parentId: current.id, campaignId: input.campaignId },
      select: { id: true, name: true, isSecret: true },
    }),
  ]);

  const neighbors: INeighbor[] = [
    ...(parent ? [{ id: parent.id, name: parent.name, isParent: true, isSecret: parent.isSecret }] : []),
    ...children.map((c) => ({ id: c.id, name: c.name, isParent: false, isSecret: c.isSecret })),
  ];
  if (neighbors.length === 0) return null;

  const target = resolveExplicitMoveTarget({ message: input.message, currentName: current.name, neighbors });
  if (!target) return null;

  try {
    const result = await movePlayerToNeighborTool.execute(
      { locationId: target.id },
      { campaignId: input.campaignId, playerId: input.playerId }
    );
    return { name: 'move_player', args: { locationId: target.id, auto: true }, ok: true, result };
  } catch (e) {
    return {
      name: 'move_player',
      args: { locationId: target.id, auto: true },
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
};
