import { monsterInstanceRepository } from '@/data/monster';
import { db } from '@/data/shared';
import type { QuestStatus } from '@/domain/shared';
import type { ILlmTool, IToolContext } from './types';

/** Статусы, в которые можно перевести квест через tool. `completed` принимается как синоним `done`. */
const TARGET_STATUSES = ['active', 'done', 'failed'] as const;
type TargetStatus = (typeof TARGET_STATUSES)[number];

interface IArgs {
  questId: string;
  status: TargetStatus;
}

const STATUS_LABEL: Record<QuestStatus, string> = {
  available: 'доступен',
  active: 'принят',
  done: 'выполнен',
  failed: 'провален',
};

const parseArgs = (args: unknown): IArgs => {
  if (!args || typeof args !== 'object') throw new Error('Аргументы смены статуса квеста обязательны.');
  const raw = args as Record<string, unknown>;
  if (typeof raw.questId !== 'string' || !raw.questId.trim()) throw new Error('questId обязателен.');
  if (typeof raw.status !== 'string') throw new Error('status обязателен.');
  const status = raw.status.trim() === 'completed' ? 'done' : raw.status.trim();
  if (!TARGET_STATUSES.includes(status as TargetStatus))
    throw new Error('Недопустимый status. Допустимо: active, done (completed), failed.');
  return { questId: raw.questId.trim(), status: status as TargetStatus };
};

/** Этап квеста, при котором отравленные враги считаются обречёнными, хотя ещё живы. */
const POISONED_PROGRESS = 'poisoned';

/**
 * Обязательный этап для квеста без локации: описание квеста из сценария прямо называет его,
 * например «только если у него этап progress = bait_placed». Без такого указания этап не требуется.
 */
const requiredProgressFromDescription = (description: string): string | null => {
  const marker = 'progress = ';
  const idx = description.indexOf(marker);
  if (idx < 0) return null;
  const tail = description.slice(idx + marker.length).trimStart();
  let end = 0;
  while (end < tail.length && /[A-Za-z0-9_]/.test(tail[end])) end += 1;
  return end > 0 ? tail.slice(0, end) : null;
};

const refuse = (questId: string, status: QuestStatus | null, error: string) => ({
  ok: false as const,
  questId,
  status,
  error,
});

/** Разрешённые переходы: available -> active, available -> done (цель выполнена до формального принятия), available | active -> failed. */
const isAllowedTransition = (from: QuestStatus, to: TargetStatus) => {
  if (from === 'available') return to === 'active' || to === 'done' || to === 'failed';
  if (from === 'active') return to === 'done' || to === 'failed';
  return false;
};

export const updateQuestStatusTool: ILlmTool = {
  name: 'update_quest_status',
  description:
    'Меняет статус квеста кампании. status: active (игрок согласился взять доступный квест), done (игрок отчитался и цель выполнена; синоним completed), failed (квест провален, в том числе если игрок встал на другую сторону). questId бери из раздела «Квесты» в снимке. NPC может менять только квесты, с которыми он связан. Перевод в done отклоняется, если в локации квеста ещё есть живые враги и у квеста нет этапа progress = poisoned (яд подсыпан, но действует не сразу), если квест без локации требует этапа progress, который ещё не записан, и если квест уже выполнен или провален. Этап progress каждого квеста виден в разделе «Квесты». Награду за квест выдавай через transfer_coins только после успешного перевода в done.',
  parameters: {
    type: 'object',
    properties: {
      questId: { type: 'string', description: 'ID квеста из раздела «Квесты»' },
      status: {
        type: 'string',
        enum: ['active', 'done', 'completed', 'failed'],
        description: 'Новый статус: active, done (или completed), failed',
      },
    },
    required: ['questId', 'status'],
    additionalProperties: false,
  },
  execute: async (args: unknown, ctx: IToolContext) => {
    const parsed = parseArgs(args);

    const quest = await db.quest.findUnique({
      where: { id: parsed.questId },
      include: { location: { select: { name: true } } },
    });
    if (!quest || quest.campaignId !== ctx.campaignId) {
      return refuse(parsed.questId, null, 'Квест не найден в этой кампании.');
    }

    const current = quest.status as QuestStatus;

    if (ctx.npcId) {
      const link = await db.questNpc.findFirst({ where: { questId: quest.id, npcId: ctx.npcId } });
      if (!link) return refuse(quest.id, current, 'Этот NPC не связан с квестом и не может менять его статус.');
    }

    if (current === 'done') {
      return refuse(quest.id, current, 'Квест уже завершён, повторно закрывать его и выдавать награду нельзя.');
    }
    if (current === 'failed') {
      return refuse(quest.id, current, 'Квест уже провален, менять его статус и выдавать награду нельзя.');
    }

    if (!isAllowedTransition(current, parsed.status)) {
      return refuse(
        quest.id,
        current,
        `Нельзя перевести квест из статуса «${STATUS_LABEL[current]}» в «${STATUS_LABEL[parsed.status]}».`
      );
    }

    let objective: { locationName: string | null; alive: number; dead: number } | null = null;
    if (parsed.status === 'done' && quest.locationId) {
      const monsters = (await monsterInstanceRepository.listByLocationId(quest.locationId)).filter(
        (m) => m.campaignId === ctx.campaignId
      );
      const alive = monsters.filter((m) => m.hpCurrent > 0).length;
      objective = { locationName: quest.location?.name ?? null, alive, dead: monsters.length - alive };
      // Яд действует не сразу: если еда врагов отравлена (этап poisoned), квест можно закрыть, пока враги ещё живы.
      if (alive > 0 && quest.progress !== POISONED_PROGRESS) {
        const where = quest.location?.name ? ` в локации «${quest.location.name}»` : ' в локации квеста';
        return refuse(
          quest.id,
          current,
          `Квест нельзя закрыть: цель не выполнена, живых врагов${where} ещё ${alive} из ${monsters.length}. Награду не выдавай.`
        );
      }
    }

    // Квест без локации, в описании которого указан обязательный этап (например progress = bait_placed),
    // закрывается только когда этот этап записан.
    if (parsed.status === 'done' && !quest.locationId) {
      const required = requiredProgressFromDescription(quest.description);
      if (required && quest.progress !== required) {
        return refuse(
          quest.id,
          current,
          `Квест нельзя закрыть: нужный этап ещё не выполнен (progress = ${quest.progress ?? 'нет'}, требуется ${required}). Награду не выдавай.`
        );
      }
    }

    // Условное обновление: если статус успели поменять параллельно, повторно закрыть квест не получится.
    const updated = await db.quest.updateMany({
      where: { id: quest.id, campaignId: ctx.campaignId, status: current },
      data: { status: parsed.status },
    });
    if (updated.count !== 1) {
      return refuse(quest.id, null, 'Статус квеста уже изменился, повтори проверку. Награду повторно не выдавай.');
    }

    return {
      ok: true as const,
      questId: quest.id,
      title: quest.title,
      previousStatus: current,
      status: parsed.status,
      objective,
    };
  },
};
