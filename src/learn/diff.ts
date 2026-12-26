export interface DiffWord {
  text: string;
  /** Not in the other sentence at this place. */
  changed: boolean;
}

const same = (a: string, b: string) => {
  const n = (s: string) => s.toLowerCase().replace(/[.,!?;:"“”]/g, '').replace(/[’‘]/g, "'");
  return n(a) === n(b);
};

/** Compare two sentences word by word (longest common run), to show what to change. */
export function diffWords(given: string, model: string): { given: DiffWord[]; model: DiffWord[] } {
  const a = given.trim().split(/\s+/).filter(Boolean);
  const b = model.trim().split(/\s+/).filter(Boolean);
  const len = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) len[i]![j] = same(a[i]!, b[j]!) ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!);
  }
  const ga = a.map((text) => ({ text, changed: true }));
  const mb = b.map((text) => ({ text, changed: true }));
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (same(a[i]!, b[j]!)) {
      ga[i++]!.changed = false;
      mb[j++]!.changed = false;
    } else if (len[i + 1]![j]! >= len[i]![j + 1]!) i++;
    else j++;
  }
  return { given: ga, model: mb };
}
