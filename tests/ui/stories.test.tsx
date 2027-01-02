// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, SpeechError, type SpeakOptions, type TtsAdapter } from '../../src/adapters/speech';
import { VOICES } from '../../src/content/spoken';
import { STORIES } from '../../src/content/stories';
import { withMouths } from '../../src/ui/cast/live';
import { teacherFor } from '../../src/ui/cast/Teacher';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { StoryPlayer } from '../../src/ui/players/StoryPlayer';
import { nextStory, watched } from '../../src/ui/watched';

const story = STORIES[0]!;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

/** A voice whose lines end when the test says so. */
function voice(fail = false) {
  const said: { text: string; opts: SpeakOptions; end: () => void }[] = [];
  const tts: TtsAdapter = {
    name: 'webspeech',
    available: () => !fail,
    speak: (text, opts = {}) => {
      if (fail) return Promise.reject(new SpeechError('No Dutch voice', 'unsupported'));
      return new Promise((resolve) => {
        said.push({ text, opts, end: resolve });
        opts.onSound?.(() => ({ at: 0 }));
      });
    },
    stop: () => said.at(-1)?.end(),
  };
  return { tts: withMouths(tts), said };
}
function show(tts: TtsAdapter) {
  const awardXp = vi.fn(() => Promise.resolve());
  const onDone = vi.fn();
  const ctx = { adapters: { llm: new OfflineLlm(), tts, stt: new NoStt() }, learning: { awardXp }, profileId: 'p1', showPersian: true, go: vi.fn() } as unknown as AppCtx;
  const view = render(
    <AppContext.Provider value={ctx}>
      <StoryPlayer story={story} onClose={vi.fn()} onDone={onDone} />
    </AppContext.Provider>,
  );
  return { awardXp, onDone, talking: () => view.container.querySelectorAll('.person.talking').length };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('a little story', () => {
  it('goes line by line with the voice, and only the speaker’s mouth moves', async () => {
    const { tts, said } = voice();
    const { talking } = show(tts);
    fireEvent.click(screen.getByText('Play the story'));
    await pass(700);
    expect(said[0]).toMatchObject({ text: story.lines[0]!.nl, opts: { speaker: 'Daan', voice: 'male' } });
    expect(screen.getByText(story.lines[0]!.nl)).toBeTruthy();
    expect(talking()).toBe(1);
    // The next line waits for this one.
    await pass(1000);
    expect(said).toHaveLength(1);
    said[0]!.end();
    await pass(100);
    expect(talking()).toBe(0);
    await pass(1200);
    expect(said[1]!.text).toBe(story.lines[1]!.nl);
    fireEvent.click(screen.getByText('Pause'));
    await pass(5000);
    expect(said).toHaveLength(2);
    fireEvent.click(screen.getByText('Play'));
    await pass(700);
    expect(said[2]!.text).toBe(story.lines[1]!.nl);
  });

  it('is acted out without a voice too, then asks questions and pays once', async () => {
    const { tts } = voice(true);
    const { awardXp, onDone, talking } = show(tts);
    fireEvent.click(screen.getByText('Play the story'));
    await pass(700);
    expect(talking()).toBe(1);
    expect(screen.getByText(/no Dutch voice/)).toBeTruthy();
    await pass(90_000);
    fireEvent.click(screen.getByText('Answer questions'));
    // A wrong answer brings back the line that had the right one, in writing and aloud.
    const [asked, ...others] = story.questions;
    fireEvent.click(screen.getAllByRole('radio')[(asked!.correct + 1) % asked!.options.length]!);
    expect(screen.getByLabelText('You heard it here').textContent).toContain(story.lines[asked!.from[0]!]!.en);
    fireEvent.click(screen.getByText('Continue'));
    for (const q of others) {
      fireEvent.click(screen.getByRole('radio', { name: q.options[q.correct]! }));
      fireEvent.click(screen.getByText('Continue'));
    }
    expect(screen.getByText(story.tips[0]!.nl)).toBeTruthy();
    expect(awardXp).toHaveBeenCalledOnce();
    expect(watched('p1')).toEqual([story.id]);
    expect(nextStory('p1').id).toBe(STORIES[1]!.id);
    fireEvent.click(screen.getByText('All stories'));
    expect(onDone).toHaveBeenCalledOnce();
  });
});

describe('who presents a flashcard', () => {
  it('is the one whose voice it has, or someone who can sound like the voice there is', () => {
    expect(teacherFor({ recordedVoice: () => VOICES.Thomas }, 'de naam').name).toBe('Ali');
    for (const w of ['de naam', 'wonen', 'het huis', 'leuk']) expect(teacherFor({ genders: () => ['female'] }, w).gender).toBe('female');
  });
});
