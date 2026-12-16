const ATTACK_RE = /атак|бью|удар|стреля|выстрел|рубл|наношу|нанесу|удари|бить|пораж/i;

const looksLikeAttack = (text: string): boolean => ATTACK_RE.test(text.toLowerCase());

interface INeedsAttackToolRetryParams {
  playerAction: string;
  replyText: string;
  rejected: boolean;
  attackCalled: boolean;
}

export const needsAttackToolRetry = ({
  playerAction,
  replyText,
  rejected,
  attackCalled,
}: INeedsAttackToolRetryParams): boolean => {
  if (rejected || attackCalled) return false;
  if (!looksLikeAttack(playerAction)) return false;
  return looksLikeAttack(replyText);
};
