import type { CardState } from './srs';

export type Strength = 'new' | 'trouble' | 'learning' | 'known' | 'strong';
export const STRENGTH: Record<Strength, string> = { new: 'Not yet met', trouble: 'Trouble', learning: 'Learning', known: 'Known', strong: 'Strong' };

/** Days a word is likely to stay remembered before it counts as known, and as strong. */
export const KNOWN_DAYS = 7;
export const STRONG_DAYS = 30;

/** How well a word is known, from its two cards. Strong needs both directions: seeing it and saying it. */
export function strengthOf(recognise: CardState | undefined, produce: CardState | undefined): Strength {
  if (!recognise && !produce) return 'new';
  if (recognise?.isLeech || produce?.isLeech) return 'trouble';
  const r = recognise?.card.stability ?? 0;
  const p = produce?.card.stability ?? 0;
  if (r >= STRONG_DAYS && p >= STRONG_DAYS) return 'strong';
  return Math.max(r, p) >= KNOWN_DAYS ? 'known' : 'learning';
}
