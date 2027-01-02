import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../../src/content/book';
import { UNITS } from '../../src/content/load';
import { foldProfile, type ProfileState } from '../../src/core/fold';
import { chapterKey } from '../../src/learn/chapters';
import { aloud, lemmaLabel } from '../../src/content/spoken';
import { beatsOf, bookTape, DRILL, drillTape, GROUP, makeTape, trackMs, wordsToHear, type Track } from '../../src/learn/listen';
import { cardStates } from '../../src/learn/srs';

const NOW = Date.UTC(2027, 0, 20, 19);
const DAY = 86_400_000;
const dayStart = NOW - 19 * 3_600_000;

/** Someone who met this many words of the first unit, one of them tonight. */
function learner(words: number): ProfileState {
  const st = foldProfile('p', []);
  UNITS[0]!.lexicon.slice(0, words).forEach((l, i) => {
    st.reviewsByCard[`w:u01:${l.id}:r`] = [{ rating: 3, wall: i === 0 ? NOW - 60_000 : NOW - (i + 1) * DAY, durationMs: 4000, eventId: `e${i}` }];
  });
  return st;
}
const tapeOf = (st: ProfileState, minutes: number, english = true, seed = 'a') => makeTape({ units: UNITS, st, cards: cardStates(st.reviewsByCard, st.settings.targetRetention, NOW), dayStart, minutes, english, seed });
const ms = (tape: Track[], english = true) => tape.reduce((a, t) => a + trackMs(t, english), 0);
const shape = (tape: Track[]) => tape.map((t) => (t.kind === 'word' ? t.ask : 'talk'));

describe('listening along', () => {
  it('gives words, a conversation, and the same words the other way round', () => {
    const tape = tapeOf(learner(12), 10);
    expect(shape(tape).slice(0, 11)).toEqual([...Array<string>(GROUP).fill('nl'), 'talk', ...Array<string>(GROUP).fill('en')]);
    const ids = (from: number) => tape.slice(from, from + GROUP).map((t) => t.kind === 'word' && t.id).sort();
    expect(ids(0)).toEqual(ids(GROUP + 1));
  });

  it.each([5, 10, 20])('%i minutes are about that long, for a beginner and for someone further on', (minutes) => {
    for (const words of [0, 30])
      for (const english of [true, false]) {
        const length = ms(tapeOf(learner(words), minutes, english), english) / 60_000;
        expect(length).toBeGreaterThanOrEqual(minutes);
        // The last conversation is not cut off.
        expect(length).toBeLessThan(minutes + 4);
      }
  });

  it('what was met today comes first, and someone without words hears everyday phrases', () => {
    const st = learner(8);
    expect(wordsToHear(st, cardStates(st.reviewsByCard, 0.9, NOW), dayStart)[0]).toBe(`w:u01:${UNITS[0]!.lexicon[0]!.id}`);
    expect(tapeOf(learner(0), 5).every((t) => t.kind !== 'word' || t.l.pos === 'phrase')).toBe(true);
  });

  it('without English nothing waits for it, and every line is there to repeat', () => {
    for (const t of tapeOf(learner(12), 10, false)) {
      const beats = beatsOf(t, false);
      expect(t.kind !== 'word' || t.ask === 'nl').toBe(true);
      expect(beats.some((b) => 'say' in b && b.say === 'en')).toBe(false);
      expect(beats.some((b) => 'pause' in b && b.why === 'repeat')).toBe(true);
    }
  });

  it('a beginner hears only the easiest stories', () => {
    for (const seed of ['a', 'b', 'c']) for (const t of tapeOf(learner(5), 20, true, seed)) if (t.kind === 'talk' && t.story) expect(t.story.level).toBe('A1.2');
  });

  it('chapters that were read come back, and no others', () => {
    const st = learner(12);
    const read = CHAPTERS.slice(0, 4);
    for (const c of read) st.exerciseLastWall[chapterKey(c.id)] = NOW - DAY;
    const heard = tapeOf(st, 20).flatMap((t) => (t.kind === 'chapter' ? [t.chapter] : []));
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.every((c) => read.includes(c))).toBe(true);
    expect(tapeOf(learner(12), 20).some((t) => t.kind === 'chapter')).toBe(false);
  });

  it('the book goes in the order of the story and ends with the chapter read last', () => {
    const st = learner(0);
    expect(bookTape(st, 10, true)).toEqual([]);
    for (const c of CHAPTERS) st.exerciseLastWall[chapterKey(c.id)] = NOW - DAY;
    for (const english of [true, false]) {
      const tape = bookTape(st, 10, english);
      const at = tape.map((t) => (t.kind === 'chapter' ? CHAPTERS.indexOf(t.chapter) : -1));
      expect(at).toEqual(at.map((_, i) => CHAPTERS.length - at.length + i));
      expect(ms(tape, english) / 60_000).toBeGreaterThanOrEqual(10);
      expect(ms(tape, english) / 60_000).toBeLessThan(14);
    }
  });

  describe('a drill for the gym and the car', () => {
    const drill = (words: number, nth: number, talk = false) => {
      const st = learner(words);
      return drillTape({ units: UNITS, st, cards: cardStates(st.reviewsByCard, st.settings.targetRetention, NOW), dayStart, seed: 'a', nth, talk });
    };
    const ids = (tape: Track[], round: string) => tape.flatMap((t) => (t.kind === 'word' && t.round === round ? [t.id] : []));

    it('takes four words through three rounds, and brings the last four back', () => {
      const first = drill(12, 0);
      expect(first).toHaveLength(3 * DRILL);
      for (const r of ['say', 'line']) expect(ids(first, r).sort()).toEqual(ids(first, 'word').sort());
      const second = drill(12, 1);
      expect(ids(second, 'say').slice(DRILL).sort()).toEqual(ids(first, 'word').sort());
      expect(ids(second, 'word').some((id) => ids(first, 'word').includes(id))).toBe(false);
    });

    it('never ends, also for someone who has met no words, and has a picture for most', () => {
      for (const words of [0, 12]) for (const nth of [0, 3, 500]) expect(drill(words, nth).length).toBeGreaterThanOrEqual(3);
      const pics = drill(0, 0).filter((t) => t.kind === 'word' && t.round === 'word' && t.l.pos !== 'phrase');
      expect(pics).toHaveLength(DRILL - 1);
    });

    it('says everything that is on the screen, and adds a conversation in the car', () => {
      const tape = drill(12, 0, true);
      expect(tape.at(-1)!.kind).toBe('talk');
      for (const t of tape) {
        if (t.kind !== 'word') continue;
        const said = beatsOf(t, true).flatMap((b) => ('say' in b ? [b.text] : []));
        const text = t.round === 'line' ? t.l.example : { nl: lemmaLabel(t.l), en: t.l.en };
        expect(said).toContain(aloud(text.en));
        expect(said.filter((s) => s === text.nl).length).toBeGreaterThanOrEqual(2);
      }
    });
  });

  it('English is read without brackets and slashes', () => {
    expect(aloud('(male) neighbour; man')).toBe('male neighbour, man');
    expect(aloud('to deal, to cope + met')).toBe('to deal, to cope');
  });
});
