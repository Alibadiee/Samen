import { existsSync } from 'node:fs';
import raw from '../../content/sounds.json';
import { rounds, SOUNDS, soundLines, toSay } from '../../src/content/sounds';
import { recordingId } from '../../src/content/spoken';
import { validateSounds } from '../../src/content/validate';
import { foldProfile } from '../../src/core/fold';
import { soundFor, soundKey } from '../../src/learn/sounds';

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

  it('come one a day until all are done', () => {
    const st = foldProfile('p1', []);
    expect(soundFor(st, 1000)!.id).toBe(SOUNDS[0]!.id);
    st.exerciseLastWall[soundKey(SOUNDS[0]!.id)] = 1500;
    expect(soundFor(st, 1000)).toBeUndefined();
    expect(soundFor(st, 2000)!.id).toBe(SOUNDS[1]!.id);
    for (const s of SOUNDS) st.exerciseLastWall[soundKey(s.id)] = 1500;
    expect(soundFor(st, 2000)).toBeUndefined();
  });
});
