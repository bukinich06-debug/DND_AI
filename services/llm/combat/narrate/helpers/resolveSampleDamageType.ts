import { damageTypeLabel, DEFAULT_DAMAGE_TYPE, parseDamageType } from '@/domain/combat';
import { ItemKind } from '@/domain/shared';
import { loadCatalog } from '@/domain/item/catalog/loadCatalog';
import { mapWeaponClass, DEFAULT_WEAPON_CLASS } from './mapWeaponClass';

/** Запасной тип урона по классу оружия, если в факте нет damageType (промах). */
const CLASS_DEFAULT_DAMAGE: Record<string, string> = {
  меч: 'рубящий',
  кинжал: 'колющий',
  лук: 'колющий',
  арбалет: 'колющий',
  топор: 'рубящий',
  копьё: 'колющий',
  булава: 'дробящий',
  молот: 'дробящий',
  посох: 'дробящий',
  кнут: 'рубящий',
  укус: 'колющий',
  безоружный: 'дробящий',
  серп: 'рубящий',
  дротик: 'колющий',
  праща: 'дробящий',
  алебарда: 'рубящий',
  кирка: 'колющий',
  духовая: 'колющий',
  сеть: 'дробящий',
  [DEFAULT_WEAPON_CLASS]: DEFAULT_DAMAGE_TYPE,
};

const EXTRA_NAME_DAMAGE: Record<string, string> = {
  скимитар: 'рубящий',
  ятаган: 'рубящий',
  рапира: 'колющий',
  'короткий меч': 'колющий',
  'длинный меч': 'рубящий',
  'двуручный меч': 'рубящий',
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/ё/g, 'е');

const damageFromCatalogName = (name: string): string | null => {
  const needle = normalize(name);
  if (!needle) return null;

  const extra = EXTRA_NAME_DAMAGE[needle];
  if (extra) return extra;

  const catalog = loadCatalog();
  for (const item of catalog) {
    if (item.kind !== ItemKind.weapon) continue;
    const names = [item.name, ...(item.aliases ?? [])].map(normalize);
    if (!names.includes(needle)) continue;
    const damageProp = item.properties?.find((prop) => prop.type === 'damage');
    if (!damageProp || !('damageType' in damageProp) || !damageProp.damageType) continue;
    return damageTypeLabel(damageProp.damageType) ?? damageProp.damageType;
  }

  return null;
};

export const resolveSampleDamageType = (params: {
  damageType?: string | null;
  weapon?: string | null;
  attackName?: string | null;
}): string => {
  const fromFact = damageTypeLabel(params.damageType);
  if (fromFact && parseDamageType(fromFact)) return fromFact;

  const label = (params.weapon?.trim() || params.attackName?.trim() || '');
  const fromName = damageFromCatalogName(label);
  if (fromName) return fromName;

  const weaponClass = mapWeaponClass(label);
  return CLASS_DEFAULT_DAMAGE[weaponClass] ?? DEFAULT_DAMAGE_TYPE;
};
