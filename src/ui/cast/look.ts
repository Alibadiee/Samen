import { VOICES } from '../../content/spoken';

/** How the people in the course look, in their portraits and on the stage. Anyone not listed gets a look based on their name. */

export interface Look {
  bg: string;
  skin: string;
  hair: string;
  style: 'short' | 'long' | 'bob' | 'bun' | 'bald';
  top: string;
  glasses?: boolean;
  beard?: boolean;
  /** Trousers or skirt, on the stage. */
  legs: string;
  skirt?: boolean;
  /** Height on the stage, 1 for most people. */
  tall?: number;
}

const CAST: Record<string, Look> = {
  Negar: { bg: '#fde6ea', skin: '#e9b48f', hair: '#2a1d1a', style: 'long', top: '#2f8a6f', legs: '#3d3a5c' },
  Ali: { bg: '#e4f0f8', skin: '#dba27c', hair: '#2a1d1a', style: 'short', top: '#c94a34', beard: true, legs: '#2f4468' },
  Marieke: { bg: '#fff2cc', skin: '#f1bf9f', hair: '#e9e6e1', style: 'bob', top: '#2f6f73', glasses: true, legs: '#7a2f3b', skirt: true, tall: 0.9 },
  Daan: { bg: '#e3f1e6', skin: '#f3c7a6', hair: '#d9a441', style: 'short', top: '#1f4fa3', legs: '#8a6d4b', tall: 1.08 },
  'Dokter Jansen': { bg: '#e4f0f8', skin: '#f0bd9c', hair: '#8c8c8c', style: 'bald', top: '#ffffff', glasses: true, legs: '#46507a' },
  'De Vries': { bg: '#fde6ea', skin: '#f3c7a6', hair: '#7a4a2a', style: 'bun', top: '#46507a', legs: '#2f3557', skirt: true },
  Karin: { bg: '#e3f1e6', skin: '#8d5a3b', hair: '#1d1512', style: 'bun', top: '#d98a3d', legs: '#46507a', tall: 0.96 },
};
const HAIR = ['#2a1d1a', '#7a4a2a', '#d9a441', '#a3512b'];
const SKIN = ['#f3c7a6', '#e9b48f', '#b97a52', '#8d5a3b'];
const TOP = ['#1f4fa3', '#7a2f3b', '#2f6f73', '#46507a'];
const BG = ['#e4f0f8', '#fde6ea', '#fff2cc', '#e3f1e6'];
const LEGS = ['#46507a', '#8a6d4b', '#2f4468', '#3d3a5c'];

export function nameHash(name: string): number {
  let n = 0;
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

export function lookOf(name: string, voice?: 'female' | 'male'): Look {
  if (Object.hasOwn(CAST, name)) return CAST[name]!;
  const n = nameHash(name);
  return {
    bg: BG[n % 4]!,
    skin: SKIN[(n >> 2) % 4]!,
    hair: HAIR[(n >> 4) % 4]!,
    style: voice === 'male' ? 'short' : n % 2 ? 'bob' : 'long',
    top: TOP[(n >> 6) % 4]!,
    legs: LEGS[(n >> 8) % 4]!,
    tall: 0.94 + ((n >> 10) % 4) * 0.04,
  };
}

/** Whose face goes with each recorded voice: the main characters have their own, two neighbours have the others. */
export const FACES: Record<string, { name: string; gender: 'female' | 'male' }> = {
  [VOICES.Emma]: { name: 'Marieke', gender: 'female' },
  [VOICES.Melanie]: { name: 'Negar', gender: 'female' },
  [VOICES.Lotte]: { name: 'Karin', gender: 'female' },
  [VOICES.Thomas]: { name: 'Ali', gender: 'male' },
  [VOICES.Ido]: { name: 'Daan', gender: 'male' },
  [VOICES.Arjen]: { name: 'Bram', gender: 'male' },
  [VOICES.Marceles]: { name: 'Joris', gender: 'male' },
};
