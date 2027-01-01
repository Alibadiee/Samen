// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, type TtsAdapter } from '../../src/adapters/speech';
import { CHAPTERS } from '../../src/content/book';
import { UNITS } from '../../src/content/load';
import { foldProfile } from '../../src/core/fold';
import { chapterKey, chapterTonight, nextChapter } from '../../src/learn/chapters';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { ChapterPlayer } from '../../src/ui/players/ChapterPlayer';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('the book', () => {
  it('is read aloud sentence by sentence, asks its questions and keeps the bookmark', async () => {
    const said: string[] = [];
    const tts: TtsAdapter = { name: 'webspeech', available: () => true, speak: (t: string) => (said.push(t), new Promise((r) => setTimeout(r, 1000))), stop: () => {} };
    const learning = { attempt: vi.fn(() => Promise.resolve()), awardXp: vi.fn(() => Promise.resolve()) };
    const ctx = { adapters: { llm: new OfflineLlm(), tts, stt: new NoStt() }, learning, profileId: 'p1', showPersian: false, go: vi.fn() } as unknown as AppCtx;
    const onDone = vi.fn();
    const c = CHAPTERS[0]!;
    const view = render(
      <AppContext.Provider value={ctx}>
        <ChapterPlayer chapter={c} onClose={vi.fn()} onDone={onDone} />
      </AppContext.Provider>,
    );
    fireEvent.click(screen.getByText('Read it to me'));
    await pass(1500);
    const lines = c.text.flat().map((s) => s.nl);
    expect(said).toEqual(lines.slice(0, 2));
    expect(view.container.querySelector('.now')!.textContent!.trim()).toBe(lines[1]);
    // It waits, and goes on where it was.
    fireEvent.click(screen.getByText('Pause'));
    await pass(5000);
    expect(said).toHaveLength(2);
    fireEvent.click(screen.getByText('Read on to me'));
    await pass(100);
    expect(said.at(-1)).toBe(lines[1]);
    fireEvent.click(screen.getByText('English'));
    expect(screen.getByText(new RegExp(c.text[0]![0]!.en))).toBeTruthy();
    fireEvent.click(screen.getByText('Answer questions'));
    for (const q of c.questions) {
      fireEvent.click(screen.getAllByRole('radio')[q.correct]!);
      fireEvent.click(screen.getByText('Continue'));
    }
    await pass(100);
    expect(learning.attempt).toHaveBeenCalledExactlyOnceWith('p1', expect.objectContaining({ unitId: 'book', score: 1, exercise: { id: c.id, skill: 'reading', tags: [] } }));
    expect(screen.getByText(CHAPTERS[1]!.title)).toBeTruthy();
    fireEvent.click(screen.getByText('To the book'));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('comes once a day, in order, and not far above the lessons', () => {
    const st = foldProfile('p', []);
    const t = { st, units: UNITS, dayStart: 1000 };
    expect(chapterTonight(t)).toBe(CHAPTERS[0]);
    st.exerciseLastWall[chapterKey(CHAPTERS[0]!.id)] = 2000;
    expect(chapterTonight(t)).toBeUndefined();
    expect(nextChapter(st)).toBe(CHAPTERS[1]);
    expect(chapterTonight({ ...t, dayStart: 3000 })).toBe(CHAPTERS[1]);
    for (const c of CHAPTERS.filter((x) => x.level !== 'B1' && x.level !== 'A2.2')) st.exerciseLastWall[chapterKey(c.id)] = 1;
    expect(nextChapter(st)!.level).toBe('A2.2');
    expect(chapterTonight(t)).toBeUndefined();
  });
});
