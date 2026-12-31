import type { Heard } from '../../adapters/loudness';

/** A mouth: how wide and how far open, and whether the teeth touch the lip. Units of the drawing. */
export interface Mouth {
  w: number;
  h: number;
  /** Round lips, for oo and uu. */
  round: number;
}

const SHUT: Mouth = { w: 11, h: 0, round: 0 };
const SHAPES: [RegExp, Mouth][] = [
  // Longest first: Dutch writes many single sounds with two letters.
  [/^(oe|oo|uu|eu|ui|ou|au)/, { w: 7, h: 11, round: 1 }],
  [/^(aa|a)/, { w: 13, h: 16, round: 0.2 }],
  [/^(ee|ie|ij|ei|i|y)/, { w: 16, h: 7, round: 0 }],
  [/^e/, { w: 13, h: 9, round: 0 }],
  [/^o/, { w: 9, h: 12, round: 0.8 }],
  [/^u/, { w: 8, h: 8, round: 0.8 }],
  [/^[mbp]/, SHUT],
  [/^[fvw]/, { w: 12, h: 3, round: 0 }],
  [/^(sch|ch|[szgkxc])/, { w: 13, h: 4.5, round: 0 }],
  [/^[\p{L}\d]/u, { w: 12, h: 6, round: 0 }],
];

/** The mouth that belongs to the letters at a position. Accents make no difference to it. */
export function mouthAt(text: string, { at, open }: Heard): Mouth {
  const i = Math.min(text.length - 1, Math.max(0, Math.floor(at)));
  const rest = text.slice(i, i + 3).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const before = text[i - 1]?.toLowerCase();
  // In the second letter of a sound such as "oo" the mouth stays as it was.
  const pair = before && /^(oe|oo|uu|eu|ui|ou|au|aa|ee|ie|ij|ei)/.test(before + rest) ? before + rest : rest;
  let m = SHAPES.find(([r]) => r.test(pair))?.[1] ?? SHUT;
  if (open === undefined) return m;
  // With a recording, the loudness says how far the mouth opens: also where the letters are a little off.
  if (open > 0.5 && m.h < 5) m = { ...m, h: 5 };
  return { ...m, h: m.h * Math.min(1.15, open * 1.3) };
}

/** The outline of a mouth around a middle point. */
export function mouthPath({ w, h, round }: Mouth, x: number, y: number): string {
  const up = h * (0.25 + 0.25 * round);
  const down = h - up;
  // The control points of a curve lie further out than the curve.
  const k = w * (0.55 + 0.35 * round);
  return `M${x - w} ${y}C${x - k} ${y - up * 1.33} ${x + k} ${y - up * 1.33} ${x + w} ${y}C${x + k} ${y + down * 1.33} ${x - k} ${y + down * 1.33} ${x - w} ${y}Z`;
}
