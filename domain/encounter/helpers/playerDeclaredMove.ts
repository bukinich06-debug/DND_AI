const MOVE_RE =
  /подхож|подход|подойд|подойт|подош[её]л|подбеж|подбег|сближ|прибли[жз]|перемещ|двин|двиг|отступ|отойд|отход|отойти|отхожу|шагн|шагаю|навстречу|поближе|бегу\s+к|побег|иду\s+к|пойду\s+к|иду\s+на|подбега|approach|retreat|\bdash\b|\bmove\b|\bwalk\b|\brun\b|\bstep\b|come\s+closer|close\s+in/i;

export const playerDeclaredMove = (text: string): boolean => MOVE_RE.test(text.trim());
