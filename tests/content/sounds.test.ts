import { existsSync } from 'node:fs';
import raw from '../../content/sounds.json';
import { REAL } from '../../src/content/real';
import rawReal from '../../content/real.json';
import { rounds, SOUNDS, soundLines, toSay } from '../../src/content/sounds';
import { recordingId } from '../../src/content/spoken';
import { validateReal, validateSounds } from '../../src/content/validate';
import { foldProfile } from '../../src/core/fold';
import { earsById, earsFor, soundKey } from '../../src/learn/sounds';

describe('the hard sounds', () => {
  it('have only words that were recorded: a browser voice can miss the very difference', () => {
    expect(validateSounds(raw)).toEqual([]);
    const missing = SOUNDS.flatMap(soundLines).filter((l) => {
      const id = recordingId(l);
      return !existsSync(`public/audio/${id.slice(0, 2)}/${id}.mp3`);
    });
    expect(missing).toEqual([]);
  });

  it('ask every sound of the group, and let you say some of each', () => {
    for (const s of SOUNDS.filter((x) => x.groups.length > 1)) {
      const r = rounds(s, 'x');
      expect(r).toHaveLength(8);
      expect(new Set(r.map((x) => x.word)).size).toBe(8);
      expect(new Set(r.map((x) => x.group)).size).toBe(s.groups.length);
      expect(toSay(s)).toHaveLength(6);
    }
  });

  it('take turns with real spoken Dutch of the learner’s level, one a day until all are done', () => {
    expect(validateReal(rawReal)).toEqual([]);
    const st = foldProfile('p1', []);
    const seen: string[] = [];
    for (let day = 1; ; day++) {
      const x = earsFor(st, 'A2.1', day * 1000);
      if (!x) break;
      seen.push(x.id);
      st.exerciseLastWall[soundKey(x.id)] = day * 1000 + 1;
      expect(earsFor(st, 'A2.1', day * 1000)).toBeUndefined();
      expect(earsById(x.id)).toBe(x);
    }
    const own = REAL.filter((r) => r.level === 'A2.1');
    expect(seen.slice(0, 4)).toEqual([SOUNDS[0]!.id, own[0]!.id, SOUNDS[1]!.id, own[1]!.id]);
    expect(seen).toHaveLength(SOUNDS.length + REAL.filter((r) => r.level <= 'A2.1').length);
    // The rest waits for its level.
    expect(earsFor(st, 'A2.2')!.id).toBe(REAL.find((r) => r.level === 'A2.2')!.id);
  });
});
