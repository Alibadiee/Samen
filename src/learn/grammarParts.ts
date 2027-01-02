import type { GrammarPoint } from '../content/schema';

/** About what fits on a phone without scrolling. */
const ROOM = 340;
const isRow = (l: string) => /^\s*(-|\||\d+\.) ?/.test(l);
const whole = (t: string) => (t.replaceAll('**', '').match(/\*/g)?.length ?? 0) % 2 === 0 && (t.match(/\*\*/g)?.length ?? 0) % 2 === 0;

/** Sentences of a paragraph, never cut inside *an example* or after "e.g.". */
function sentences(p: string): string[] {
  const out: string[] = [];
  for (const s of p.split(/(?<=[.?!:][*)"”]*) +(?=[*"“(]*[A-Z€])/)) {
    const last = out.at(-1);
    // An example belongs to the sentence that announces it, and a sentence in brackets to the one before.
    if (last !== undefined && (!whole(last) || last.endsWith(':') || /^[*(]/.test(s))) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}

/**
 * The explanation of a grammar point in small parts, one idea each, for reading one at a time.
 * Parts hold whole paragraphs where they fit; joined again they are the explanation.
 */
export function grammarParts(g: Pick<GrammarPoint, 'explanation'>): string[] {
  const out: string[] = [];
  let open = false;
  const add = (piece: string, glue: string) => {
    const last = out.at(-1);
    // A sentence about another word is another idea.
    const other = glue === ' ' && piece.startsWith('**') && (last?.length ?? 0) > 120;
    if (open && !other && last !== undefined && last.length + piece.length <= ROOM) out[out.length - 1] = last + glue + piece;
    else out.push(piece);
    open = true;
  };
  for (const p of g.explanation.split(/\n\n+/)) {
    // A list or a table stays with the line that announces it.
    if (p.split('\n').some(isRow)) {
      const last = out.at(-1);
      if (isRow(p) && last?.trimEnd().endsWith(':')) out[out.length - 1] = `${last}\n\n${p}`;
      else if (p.length > 1.5 * ROOM) {
        open = false;
        for (const row of p.split('\n')) add(row, '\n');
        open = false;
      } else add(p, '\n\n');
    } else if (p.length <= ROOM) add(p, '\n\n');
    else {
      open = false;
      for (const s of sentences(p)) add(s, ' ');
      open = false;
    }
  }
  // A line on its own is not worth a page: it goes with what follows, and the last one with what came before.
  for (let i = 0; out.length > 1 && i < out.length; ) {
    if (out[i]!.length >= 120) i++;
    else {
      const at = Math.min(i, out.length - 2);
      out.splice(at, 2, `${out[at]}\n\n${out[at + 1]}`);
    }
  }
  return out;
}

export interface Styled {
  text: string;
  nl: boolean;
  strong: boolean;
}

/** *Dutch* and **important**, also inside each other: *Ik **ga** morgen*. */
export function styled(text: string): Styled[] {
  const out: Styled[] = [];
  let nl = false;
  let strong = false;
  for (const t of text.split(/(\*+)/)) {
    if (!t) continue;
    if (/^\*+$/.test(t)) {
      if (t.length !== 2) nl = !nl;
      if (t.length >= 2) strong = !strong;
    } else out.push({ text: t, nl, strong });
  }
  return out;
}
