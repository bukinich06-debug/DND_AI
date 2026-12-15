export { matchCatalogAction } from './matchAction';
export { getAttackType, isActionInRange, isRangedAtDistance } from './actionRange';
export { CATALOG_TRAIT, hasCatalogTrait } from './matchTrait';
export { bonusKindsFromTraits, bonusKindAllowed } from './bonusKinds';
export type { TMonsterBonusKind } from './bonusKinds';
export { isMultiattackName, isMultiattackAction, expandMultiattack } from './multiattack';
export { pickDefaultAttack } from './pickAttack';
export { finishesDowned } from './finishesDowned';
export { findCatalogNameCases, inflectCatalogName, splitNumberedName } from './nameCases';
