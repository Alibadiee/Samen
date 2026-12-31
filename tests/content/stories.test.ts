import raw from '../../content/stories.json';
import { loadDictionary } from '../../scripts/content-node';
import { castVoice } from '../../src/content/spoken';
import { GULL, STORIES, storyLines } from '../../src/content/stories';
import { validateStories } from '../../src/content/validate';
import { gesture, stageAt } from '../../src/ui/cast/act';
import { mouthAt, mouthPath } from '../../src/ui/cast/mouth';

describe('the little stories', () => {
  it('are complete and spelled right', () => {
    expect(validateStories(raw, loadDictionary())).toEqual([]);
    const bad = structuredClone(raw) as unknown as { lines: { speaker: string }[] }[];
    bad[0]!.lines[0]!.speaker = 'Piet';
    expect(validateStories(bad).map((i) => i.message)).toContain('unknown speaker Piet');
  });

  it('everyone in a story has a voice of their own', () => {
    for (const s of STORIES) {
      const voices = new Map(storyLines(s).map((l) => [l.speaker, castVoice(l)]));
      expect(new Set(voices.values()).size).toBe(voices.size);
    }
  });

  it('nobody stands on top of someone else', () => {
    for (const s of STORIES)
      for (let i = -1; i < s.lines.length; i++) {
        const xs = stageAt(s, i).filter((a) => s.speakers.some((x) => x.name === a.name) && !a.away).map((a) => a.x).sort((a, b) => a - b);
        for (let k = 1; k < xs.length; k++) expect(xs[k]! - xs[k - 1]!).toBeGreaterThanOrEqual(120);
      }
  });

  it('things in hands stay, gestures last one line', () => {
    const s = STORIES.find((x) => x.id === 'st-friet')!;
    const who = (i: number, name: string) => stageAt(s, i).find((a) => a.name === name)!;
    expect(who(5, 'Ali')).toMatchObject({ hold: 'fries', pose: 'hold' });
    expect(who(8, 'Ali').hold).toBe('');
    expect(who(8, GULL).hold).toBe('fries');
    expect(who(0, 'Negar').pose).toBe('explain');
    expect(who(1, 'Negar').pose).toBe('rest');
    // The listener looks at the speaker.
    expect(who(1, 'Negar').look).toBe(1);
  });

  it('a line without directions gets a gesture that fits', () => {
    expect(gesture('Goedemorgen!', 0).pose).toBe('wave');
    expect(gesture('Helaas, dat kan niet.', 0).mood).toBe('sad');
    expect(gesture('Wat leuk!', 0).pose).toBe('cheer');
  });

  it('mouths follow the letters and the loudness', () => {
    expect(mouthAt('maan', { at: 0 }).h).toBe(0);
    expect(mouthAt('maan', { at: 1 }).h).toBeGreaterThan(12);
    expect(mouthAt('maan', { at: 2 })).toEqual(mouthAt('maan', { at: 1 }));
    expect(mouthAt('boom', { at: 1 }).round).toBe(1);
    expect(mouthAt('één', { at: 0 }).w).toBe(mouthAt('een', { at: 0 }).w);
    expect(mouthAt('maan', { at: 1, open: 0 }).h).toBe(0);
    expect(mouthAt('maan', { at: 0, open: 0.9 }).h).toBeGreaterThan(3);
    expect(mouthAt('', { at: 0 }).h).toBe(0);
    expect(mouthPath({ w: 10, h: 10, round: 0 }, 100, 113)).toMatch(/^M90 113C/);
  });
});
