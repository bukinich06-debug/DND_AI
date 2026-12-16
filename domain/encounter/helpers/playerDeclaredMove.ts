const MOVE_RE =
  /подхож|подход|подойд|подойт|подош[её]л|подбеж|подбег|подбега|сближ|прибли[жз]|перемещ|двин|двиг|отступ|отойд|отход|отойти|отхожу|отбег|отбеж|убега|убеж|убегу|сбег|ухожу|уйду|уйти|отскак|шагн|шагаю|навстречу|поближе|бегу|побег|побеж|иду\s+к|пойду\s+к|иду\s+на|approach|retreat|flee|run\s+away|back\s+away|\bdash\b|\bmove\b|\bwalk\b|\brun\b|\bstep\b|come\s+closer|close\s+in/i;

export const playerDeclaredMove = (text: string): boolean => MOVE_RE.test(text.trim());
