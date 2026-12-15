import { formatAttackMessage } from '@/domain/encounter';
import { toAttackLogMeta } from './toAttackLogMeta';
import type { IStrikeResult } from './strikeTypes';

export const formatStrikeMessage = (res: IStrikeResult): string => formatAttackMessage(toAttackLogMeta(res));
