import { runPlayerCombatTurn } from '@/services/llm/combat';
import { getActiveEncounter } from '@/services/encounter/getActiveEncounter';
import { encounterLogRepository } from '@/data/encounter';
import { NextRequest, NextResponse } from 'next/server';

interface IRequestBody {
  campaignId: string;
  encounterId: string;
  playerId: string;
  playerAction: string;
}

export const POST = async (req: NextRequest) => {
  let body: IRequestBody | null = null;

  try {
    body = (await req.json()) as IRequestBody;

    if (!body.campaignId?.trim()) {
      return NextResponse.json({ error: 'campaignId обязателен.', errorCode: 'MISSING_CAMPAIGN_ID' }, { status: 400 });
    }
    if (!body.encounterId?.trim()) {
      return NextResponse.json(
        { error: 'encounterId обязателен.', errorCode: 'MISSING_ENCOUNTER_ID' },
        { status: 400 }
      );
    }
    if (!body.playerId?.trim()) {
      return NextResponse.json({ error: 'playerId обязателен.', errorCode: 'MISSING_PLAYER_ID' }, { status: 400 });
    }
    if (!body.playerAction?.trim()) {
      return NextResponse.json(
        { error: 'playerAction обязателен.', errorCode: 'MISSING_PLAYER_ACTION' },
        { status: 400 }
      );
    }

    const startedAt = new Date();

    const result = await runPlayerCombatTurn({
      campaignId: body.campaignId,
      encounterId: body.encounterId,
      playerId: body.playerId,
      playerAction: body.playerAction,
    });

    if (!result.actionRejected) {
      await encounterLogRepository.create({
        encounterId: body.encounterId,
        actorName: result.playerName,
        message: body.playerAction,
        meta: { kind: 'player_input' },
        createdAt: startedAt,
      });

      const masterText = (result.narration ?? result.say).trim();
      if (masterText) {
        await encounterLogRepository.create({
          encounterId: body.encounterId,
          actorName: 'Мастер боя',
          message: masterText,
          meta: { kind: 'master_say' },
          // После заявки игрока и до строк атаки/движения, которые tools уже записали.
          createdAt: new Date(startedAt.getTime() + 1),
        });
      }
    }

    if (result.encounterEnded) {
      let encounter = result.encounter;
      if (encounter) {
        const log = await encounterLogRepository.listByEncounterId(body.encounterId);
        encounter = { ...encounter, log };
      }

      return NextResponse.json({
        success: true,
        encounterEnded: true,
        encounterResult: result.encounterResult,
        encounter,
        say: result.narration ?? result.say,
        do: result.do,
        toolCalls: result.toolCalls,
        actionRejected: result.actionRejected,
        rejectionReason: result.rejectionReason,
      });
    }

    const encounterState = await getActiveEncounter({
      campaignId: body.campaignId,
      playerId: body.playerId,
    });

    return NextResponse.json({
      success: true,
      encounterEnded: false,
      encounterResult: null,
      say: result.narration ?? result.say,
      do: result.do,
      toolCalls: result.toolCalls,
      encounter: encounterState.encounter,
      actionRejected: result.actionRejected,
      rejectionReason: result.rejectionReason,
    });
  } catch (e) {
    console.error(
      `[player-turn] ошибка encounterId=${body?.encounterId ?? '(нет)'} playerAction=${body?.playerAction ?? '(нет)'}`,
      e instanceof Error ? e.stack : e
    );

    const message = e instanceof Error ? e.message : 'Неизвестная ошибка';

    if (message.startsWith('NOT_PLAYER_TURN:')) {
      return NextResponse.json(
        { error: message.replace('NOT_PLAYER_TURN: ', ''), errorCode: 'NOT_PLAYER_TURN' },
        { status: 400 }
      );
    }

    if (message === 'Боевая сцена не активна.') {
      return NextResponse.json({ error: message, errorCode: 'ENCOUNTER_NOT_ACTIVE' }, { status: 400 });
    }

    return NextResponse.json({ error: message, errorCode: 'INTERNAL_ERROR' }, { status: 500 });
  }
};
