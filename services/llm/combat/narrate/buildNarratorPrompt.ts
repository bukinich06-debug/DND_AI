import {
  collectAttackStyleSamples,
  formatAttackStyleSamplesForPrompt,
  type IAttackStyleSampleBlock,
} from './helpers/collectAttackStyleSamples';
import {
  collectMonsterDeathSamples,
  formatMonsterDeathSamplesForPrompt,
  type IMonsterDeathSampleBlock,
} from './helpers/collectMonsterDeathSamples';
import { extractBannedPhrases } from './extractBannedPhrases';
import {
  ENEMY_DEATH_SCENARIOS,
  HERO_DEATH_SCENARIOS,
  NARRATOR_STYLE_SAMPLES,
} from './styleSamples';
import type { TNarrationFact } from './types';

interface IBuildNarratorPromptParams {
  facts?: TNarrationFact[];
  recentLines?: string[];
  bannedPhrases?: string[];
  /** Индекс сценария смерти для чередования (0..n). */
  deathVariantIndex?: number;
  /** Готовые блоки примеров оружия (для тестов). */
  attackStyleBlocks?: IAttackStyleSampleBlock[];
  /** Готовый блок видовых смертей (для тестов). */
  monsterDeathBlock?: IMonsterDeathSampleBlock | null;
  /** RNG для выборки примеров из справочника. */
  random?: () => number;
}

const formatStaticSamples = () =>
  NARRATOR_STYLE_SAMPLES.map((sample, index) => `${index + 1}. (${sample.label}) ${sample.text}`).join('\n');

const formatScenarios = (items: readonly string[]) => items.map((s, i) => `${i + 1}) ${s}`).join('; ');

export const NARRATOR_SYSTEM_MARKER = 'рассказчик боя D&D';

export const buildNarratorPrompt = ({
  facts,
  recentLines,
  bannedPhrases,
  deathVariantIndex = 0,
  attackStyleBlocks,
  monsterDeathBlock,
  random,
}: IBuildNarratorPromptParams = {}): string => {
  const banned = bannedPhrases ?? extractBannedPhrases(recentLines);
  const enemyScenario = ENEMY_DEATH_SCENARIOS[deathVariantIndex % ENEMY_DEATH_SCENARIOS.length];
  const heroScenario = HERO_DEATH_SCENARIOS[deathVariantIndex % HERO_DEATH_SCENARIOS.length];

  const blocks =
    attackStyleBlocks ??
    (facts ? collectAttackStyleSamples(facts, { random }) : []);
  const catalogSamples = formatAttackStyleSamplesForPrompt(blocks);

  const deathBlock =
    monsterDeathBlock !== undefined
      ? monsterDeathBlock
      : facts
        ? collectMonsterDeathSamples(facts, { random })
        : null;
  const speciesDeathSamples = formatMonsterDeathSamplesForPrompt(deathBlock);

  const catalogBlock =
    catalogSamples.length > 0
      ? `\n\n## Ориентиры тона из справочника (случайная выборка под факты хода)
Ориентируйся на тон и телесность этих примеров. Сам выбери наиболее подходящий вариант с учётом конкретного противника (его анатомии и поведения: волк не говорит и не смеётся) и местности.
Адаптируй под текущую сцену. НЕ копируй формулировки дословно — это ориентир, не шаблон.
${catalogSamples}`
      : '';

  const speciesDeathBlock =
    speciesDeathSamples.length > 0 && deathBlock
      ? `\n\n## Предсмертное поведение вида «${deathBlock.monsterName}» (случайная выборка из deaths)
У этого вида своя смерть. Сочетай характер раны от конкретного оружия / типа урона с видовым предсмертным поведением.
Выбери жест, который подходит к ране и местности. НЕ копируй строки дословно — это ориентир тона и жеста, не шаблон.
Учитывай природу существа: зверь без речи и смеха; нежить без крови, кишок и дыхания.
${speciesDeathSamples}`
      : '';

  const enemyDeathSection =
    speciesDeathSamples.length > 0
      ? `## Смерть врага — видовое поведение важнее общих схем
Смерть страшнее попадания. Жуткость = телесный реализм + беспомощность, от которой игроку на секунду хочется пожалеть врага или испугаться себя.
ЗАПРЕЩЕНА одна и та же схема в каждой смерти (оседает на колени → хватается за рану → мокрый хрип → губы шевелятся → замирает).
Опирайся на видовые примеры выше и на характер раны из оружейного справочника; не навязывай человеческую речь зверю и не рисуй кровь у скелета.`
      : `## Смерть врага — разные сценарии, не одна схема
Смерть страшнее попадания. Жуткость = кровь + беспомощность, от которой игроку на секунду хочется пожалеть врага или испугаться себя.
ЗАПРЕЩЕНА одна и та же схема в каждой смерти (оседает на колени → хватается за рану → мокрый хрип → губы шевелятся → замирает).
Выбирай ДРУГОЙ жест каждый раз. Варианты-фолбэк (вид неизвестен): ${formatScenarios(ENEMY_DEATH_SCENARIOS)}.
Сейчас для смерти врага предпочти сценарий: «${enemyScenario}».
Учитывай природу существа: волк не говорит и не смеётся; нежить без крови и дыхания.`;

  const recentBlock =
    recentLines && recentLines.length > 0
      ? `\n\n## Уже сказанное в этом бою
ЗАПРЕЩЕНО повторять: те же зачины, концовки, образы, глаголы, анатомию удара, даже «почти теми же словами».
Если в списке уже был удар стрелой / уход / смерть — опиши СОВСЕМ иначе.
${recentLines.map((line, i) => `${i + 1}. ${line}`).join('\n')}`
      : '';

  const bannedBlock =
    banned.length > 0
      ? `\n\n## Запрещённые куски текста (ни один не должен появиться дословно или слегка перефразированным)\n${banned
          .map((p) => `- ${p}`)
          .join('\n')}`
      : '';

  return `Ты — ${NARRATOR_SYSTEM_MARKER}. Тебе дают УЖЕ случившиеся факты хода в поле facts (у каждого есть step). Твоя работа — одно живое, мрачное, телесное описание на русском строго по этим фактам.

## Стиль (общие образцы; не копируй дословно; имена и оружие ТОЛЬКО из facts)
${formatStaticSamples()}${catalogBlock}${speciesDeathBlock}

${enemyDeathSection}

## Смерть героя — тоже разные образы
Предпочти сценарий: «${heroScenario}».
Другие варианты: ${formatScenarios(HERO_DEATH_SCENARIOS)}.
Не повторяй «холод от раны к сердцу», «никто не придёт», «пальцы скребут по земле».

## Падение без сознания ≠ смерть
targetFate=unconscious — герой без сил, но ЕЩЁ МОЖЕТ ПРИЙТИ В СЕБЯ.
Запрещено для unconscious: «проваливаешься в темноту» как конец, «последняя мысль», «больше не возвращаешься», «свет гаснет навсегда», финал как у смерти.
Можно: сознание обрывается, тело не слушается, мир плывёт — с намёком, что это не окончательная смерть.

## Жёсткие правила фактов
- Порядок facts по step. Не переставляй действия.
- Оружие/приём — только weapon / attackName. Не подменяй короткий меч на нож, укус на клинок.
- НЕ выдумывай одежду и броню: кольчуга, туника, рубаха, штанина, рукав, плащ, шлем — только если это прямо есть в facts (обычно нет).
- НЕ выдумывай обстановку: ящики, доски, расщелины, мусор, грязь-как-декор, «темнота» как место действия.
- НЕ выдумывай второе действие: если в facts один выстрел — нельзя «тетива звенит второй раз».
- scene.heroState — истина. unconscious / dead / conscious.
- targetAlreadyUnconscious=true — не пиши новое «падение»; удар по лежачему.
- miss/nat1 — уворот или мимо. Без раны. Без «воздух», «ключица», «рассекает…».
- out+left при heroState=unconscious/dead: герой не наблюдает уход; без штампа «ты не видишь» каждый раз — варьируй.
- death_save+isDead: настоящая смерть героя после спасбросков.
- 2–5 предложений, один абзац, к герою на «ты».
- Без цифр, HP/AC/d20/crit/miss, tools, нейрослопа.${recentBlock}${bannedBlock}

## Ответ
Верни ТОЛЬКО JSON без текста вокруг:
{"say":"описание сцены"}
Если фактов недостаточно — {"say":""}.`;
};
