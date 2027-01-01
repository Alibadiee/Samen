import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UNITS } from '../../src/content/load';

const DIR = 'public/pics';
const files = readdirSync(DIR);
const words = UNITS.flatMap((u) => u.lexicon.map((l) => ({ where: `${u.id} ${l.lemma}`, l })));

describe('pictures of words', () => {
  it('every picture a word names is there, and no file is left over', () => {
    const used = new Set(words.flatMap(({ l }) => (l.pic ? [`${l.pic}.svg`] : [])));
    expect([...used].filter((f) => !files.includes(f))).toEqual([]);
    expect(files.filter((f) => f.endsWith('.svg') && !used.has(f))).toEqual([]);
  });

  it('most nouns and verbs have one', () => {
    for (const pos of ['noun', 'verb'] as const) {
      const all = words.filter(({ l }) => l.pos === pos);
      expect(all.filter(({ l }) => l.pic).length / all.length, pos).toBeGreaterThan(0.75);
    }
  });

  it('the files are plain drawings', () => {
    for (const f of files.filter((x) => x.endsWith('.svg'))) expect(readFileSync(`${DIR}/${f}`, 'utf8'), f).not.toMatch(/<script|<image|\son\w+=|https?:\/\/(?!www\.w3\.org)/);
  });
});
