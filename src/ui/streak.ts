/** Right answers in a row, across lessons and reviews, since the app was opened. */
let row = 0;

/** Counts an answer and gives the number in a row after it. */
export function countAnswer(ok: boolean): number {
  row = ok ? row + 1 : 0;
  return row;
}

/** For an answer that was wrongly marked wrong: carries on from `before`. */
export function restoreRow(before: number): number {
  row = before + 1;
  return row;
}

export const inRow = () => row;

/** Worth a cheer: three, five, and every five after that. */
export const isMilestone = (n: number) => n === 3 || (n > 0 && n % 5 === 0);
