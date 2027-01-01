// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, type TtsAdapter } from '../../src/adapters/speech';
import { bare, SOUNDS, toSay } from '../../src/content/sounds';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { SoundPlayer } from '../../src/ui/players/SoundPlayer';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a hard sound', () => {
  it('is heard in eight words, then said after the voice, and recorded once', async () => {
    const said: string[] = [];
    const tts: TtsAdapter = { name: 'webspeech', available: () => true, speak: (t: string) => (said.push(t), Promise.resolve()), stop: () => {} };
    const learning = { attempt: vi.fn(() => Promise.resolve()), awardXp: vi.fn(() => Promise.resolve()) };
    const ctx = { adapters: { llm: new OfflineLlm(), tts, stt: new NoStt() }, learning, profileId: 'p1', showPersian: true, go: vi.fn() } as unknown as AppCtx;
    const onDone = vi.fn();
    const s = SOUNDS[0]!;
    render(
      <AppContext.Provider value={ctx}>
        <SoundPlayer sound={s} onClose={vi.fn()} onDone={onDone} />
      </AppContext.Provider>,
    );
    expect(screen.getByText(s.fa)).toBeTruthy();
    fireEvent.click(screen.getByText('Start'));
    for (let i = 0; i < 8; i++) {
      const group = s.groups.findIndex((g) => g.words.some((w) => bare(w) === said.at(-1)));
      // One wrong, the rest right.
      fireEvent.click(screen.getByText(s.groups[i === 0 ? 1 - group : group]!.sound));
      if (i === 0) expect(screen.getByText(`It was ${s.groups[group]!.sound}.`)).toBeTruthy();
      fireEvent.click(screen.getByText('Continue'));
    }
    said.length = 0;
    fireEvent.click(screen.getByText('Say them with me'));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByText('Your turn')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(said).toEqual(toSay(s).map(bare));
    fireEvent.click(screen.getByText('Finish'));
    expect(learning.attempt).toHaveBeenCalledExactlyOnceWith('p1', expect.objectContaining({ unitId: 'sounds', score: 7 / 8 }));
    expect(onDone).toHaveBeenCalledOnce();
  });
});
