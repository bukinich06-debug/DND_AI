/** Класс оружия для справочника боевых описаний. */

export const DEFAULT_WEAPON_CLASS = 'по умолчанию';

interface IWeaponClassRule {
  weaponClass: string;
  match: RegExp;
}

/** Порядок важен: более узкие совпадения раньше. */
const RULES: IWeaponClassRule[] = [
  { weaponClass: 'укус', match: /укус/i },
  { weaponClass: 'безоружный', match: /безоружн/i },
  { weaponClass: 'кинжал', match: /кинжал/i },
  { weaponClass: 'лук', match: /лук/i },
  { weaponClass: 'арбалет', match: /арбалет/i },
  { weaponClass: 'духовая', match: /духов/i },
  { weaponClass: 'топор', match: /топор|секир/i },
  { weaponClass: 'копьё', match: /копь[её]|пика|трезубец/i },
  { weaponClass: 'молот', match: /молот/i },
  { weaponClass: 'булава', match: /булав|дубин|палиц|моргенштерн|цеп/i },
  { weaponClass: 'посох', match: /посох/i },
  { weaponClass: 'кнут', match: /кнут/i },
  { weaponClass: 'серп', match: /серп/i },
  { weaponClass: 'дротик', match: /дротик/i },
  { weaponClass: 'праща', match: /пращ/i },
  { weaponClass: 'алебарда', match: /алебард|глеф/i },
  { weaponClass: 'кирка', match: /кирк/i },
  { weaponClass: 'сеть', match: /сеть/i },
  { weaponClass: 'меч', match: /меч|рапир|ятаган|скимитар|scimitar/i },
];

export const mapWeaponClass = (weaponOrAttack?: string | null): string => {
  const raw = (weaponOrAttack ?? '').trim();
  if (!raw) return DEFAULT_WEAPON_CLASS;

  for (const rule of RULES) {
    if (rule.match.test(raw)) return rule.weaponClass;
  }

  return DEFAULT_WEAPON_CLASS;
};

export const resolveAttackWeaponLabel = (weapon?: string | null, attackName?: string | null): string =>
  (weapon?.trim() || attackName?.trim() || '');
