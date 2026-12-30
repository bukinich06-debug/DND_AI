import { normalizeSkillKey, skillLabel, toolLabel, type Skill, type Tool } from '@/domain/player';

export interface ICheckOutcome {
  skill: Skill | Tool;
  dc: number;
  d20: number;
  bonus: number;
  total: number;
  passed: boolean;
  knowledgeId: string | null;
}

const checkLabel = (skill: Skill | Tool) => {
  const asSkill = normalizeSkillKey(skill);
  if (asSkill) return skillLabel(asSkill);
  return toolLabel(skill as Tool);
};

export const formatCheckOutcome = (outcome: ICheckOutcome): string => {
  const result = outcome.passed ? 'успех' : 'провал';
  const knowledge = outcome.knowledgeId ? ` knowledgeId=${outcome.knowledgeId}.` : '';
  const head = `Проверка ${checkLabel(outcome.skill)} (${outcome.skill}): d20=${outcome.d20}, бонус ${outcome.bonus >= 0 ? '+' : ''}${outcome.bonus}, сумма ${outcome.total} против Сл ${outcome.dc}: ${result}.${knowledge}`;
  const skill = normalizeSkillKey(outcome.skill);
  if (outcome.passed) {
    return `${head} Не проси новую проверку. Не возвращай поле check. Исход проверки нужно применить в состоянии мира через подходящие tools и продвинуть сцену вперёд: например, если игрок незаметно подсыпал яд или подложил подкормку, вызови advance_quest_progress с нужным questId, этапом progress (poisoned для яда, bait_placed для подкормки) и consumeItemCatalogKey потраченного предмета, и только после ok: true опиши результат. Не повторяй текст, который был до броска, и не ограничивайся описанием без вызова tools, если действие меняет мир.`;
  }
  const stealth =
    skill === 'stealth'
      ? ' Провалена Скрытность: если в текущей локации есть живые враги (monstersHere.alive не пуст), они замечают игрока, поэтому обязательно начни бой: вызови start_combat с этими живыми монстрами и верни verdict defer_combat. Предметы при провале не трать и этап квеста не записывай.'
      : '';
  return `${head} Не проси новую проверку. Не возвращай поле check. Отыграй последствия провала и продвинь сцену вперёд, не повторяй прошлую реплику, которая была до броска.${stealth}`;
};

export interface IResumeHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Явный контекст броска для истории мастера на resume.
 * UI присылает messages на момент запроса проверки, без реплики мастера до броска,
 * поэтому добавляется короткая пара: фиксация запрошенной проверки и итог броска.
 * Если реплика мастера до броска известна, используется она.
 */
export const buildResumeHistoryContext = (
  outcome: ICheckOutcome,
  masterSayBeforeRoll?: string | null
): IResumeHistoryMessage[] => {
  const label = checkLabel(outcome.skill);
  const before = masterSayBeforeRoll?.trim();
  const requested =
    before || JSON.stringify({ verdict: 'check', say: `Запрошена проверка (${label}, Сл ${outcome.dc}).` });
  const result = outcome.passed ? 'Успех' : 'Провал';
  return [
    { role: 'assistant', content: requested },
    {
      role: 'user',
      content: `Проверка ${label} уже выполнена: ${result}, выпало ${outcome.total} против Сл ${outcome.dc}. Не запрашивай проверку повторно и не повторяй текст до броска: сразу примени исход через нужные инструменты и опиши результат.`,
    },
  ];
};

/** Корректирующее сообщение, если мастер на resume снова вернул verdict check. */
export const buildResumeRetryInstruction = (outcome: ICheckOutcome): string => {
  const result = outcome.passed ? 'успех' : 'провал';
  return `Проверка уже брошена (${result}). Повторный verdict: "check" запрещён. Вызови нужные инструменты для применения исхода и верни allowed, partial или denied с описанием того, что произошло ПОСЛЕ броска.`;
};

const CHECK_VERDICT_IN_TEXT = /"verdict"\s*:\s*"check"/;

/** Ответ мастера снова запрашивает проверку: verdict check или verdict check прямо в тексте ответа. */
export const isRepeatedCheckReply = (reply: { verdict: string }, rawContent?: string | null): boolean => {
  if (reply.verdict === 'check') return true;
  return Boolean(rawContent && CHECK_VERDICT_IN_TEXT.test(rawContent));
};
