// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { answer } from './answer';
import type { ReactNode } from 'react';
import { OfflineLlm, type LlmAdapter } from '../../src/adapters/llm';
import { NoStt, SilentTts } from '../../src/adapters/speech';
import { UNITS } from '../../src/content/load';
import type { Exercise } from '../../src/content/schema';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { setGoesOn } from '../../src/ui/goOn';
import { ExercisePlayer, type ExerciseOutcome } from '../../src/ui/players/ExercisePlayer';
import { WordCard } from '../../src/ui/players/WordCard';

afterEach(cleanup);

function ctx(over: Partial<AppCtx> = {}): AppCtx {
  return {
    adapters: { llm: new OfflineLlm(), tts: new SilentTts(), stt: new NoStt() },
    showPersian: true,
    notice: vi.fn(),
    go: vi.fn(),
    profileId: 'p1',
    ...over,
  } as unknown as AppCtx;
}

function wrap(node: ReactNode, c = ctx()) {
  return render(<AppContext.Provider value={c}>{node}</AppContext.Provider>);
}

const ALL: Exercise[] = UNITS.flatMap((u) => u.exercises);
const KINDS = [...new Set(ALL.map((e) => e.kind))].sort();
const first = <K extends Exercise['kind']>(kind: K) => ALL.find((e) => e.kind === kind) as Extract<Exercise, { kind: K }>;

describe('ExercisePlayer', () => {
  it('the course uses all 13 exercise kinds', () => {
    expect(KINDS).toHaveLength(13);
  });

  it.each(KINDS)('%s: a right answer is praised and passed on as correct', (kind) => {
    const e = first(kind as Exercise['kind']);
    const done = vi.fn<(o: ExerciseOutcome) => void>();
    wrap(<ExercisePlayer exercise={e} onDone={done} />);
    answer(e, true);
    expect(screen.getByRole('status').textContent).toMatch(/Goed zo!|Almost!|small slip/);
    fireEvent.click(screen.getByText('Continue'));
    expect(done).toHaveBeenCalledOnce();
    expect(done.mock.calls[0]![0].correct).toBe(true);
    expect(done.mock.calls[0]![0].score).toBeGreaterThan(0.7);
  });

  it.each(KINDS.filter((k) => k !== 'shadowing'))('%s: a wrong answer shows the right one and records error tags', (kind) => {
    const e = first(kind as Exercise['kind']);
    const done = vi.fn<(o: ExerciseOutcome) => void>();
    wrap(<ExercisePlayer exercise={e} onDone={done} />);
    answer(e, false);
    // Only the learner can judge an answer about themselves, beside an example.
    expect(screen.getByRole('status').textContent).toContain(kind === 'speakAnswer' ? 'Compare it with an example' : 'Not quite.');
    fireEvent.click(screen.getByText(kind === 'speakAnswer' ? 'Not yet' : 'Continue'));
    const o = done.mock.calls[0]![0];
    expect(o.correct).toBe(false);
    expect(o.score).toBeLessThan(1);
  });

  it('"I was right" overrides the marking and is recorded as self-marked', () => {
    const e = first('translate');
    const done = vi.fn<(o: ExerciseOutcome) => void>();
    wrap(<ExercisePlayer exercise={e} onDone={done} />);
    answer(e, false);
    fireEvent.click(screen.getByText('I was right'));
    fireEvent.click(screen.getByText('Continue'));
    expect(done.mock.calls[0]![0]).toMatchObject({ correct: true, evaluator: 'self' });
  });

  describe('the right sentence is heard', () => {
    afterEach(() => vi.useRealTimers());
    const show = (e: Exercise, recorded = true) => {
      vi.useFakeTimers();
      let end = () => {};
      const speak = vi.fn<(text: string) => Promise<void>>(() => new Promise((r) => (end = r)));
      const done = vi.fn();
      wrap(<ExercisePlayer exercise={e} onDone={done} />, ctx({ adapters: { llm: new OfflineLlm(), stt: new NoStt(), tts: { name: 'webspeech', available: () => true, recorded: () => recorded, speak, stop: () => {} } } }));
      return { speak, done, end: () => act(async () => end()) };
    };
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    it('after a right answer, and the next task waits for it', async () => {
      const e = first('wordOrder');
      const { speak, done, end } = show(e);
      answer(e, true);
      await pass(4000);
      expect(speak.mock.calls.map((c) => c[0])).toEqual([e.answers[0]]);
      expect(done).not.toHaveBeenCalled();
      await end();
      await pass(2000);
      expect(done).toHaveBeenCalledOnce();
    });

    it('not in the voice of the browser, unless asked', async () => {
      const e = first('translate');
      const { speak } = show(e, false);
      answer(e, false);
      await pass(2000);
      expect(speak).not.toHaveBeenCalled();
      fireEvent.click(screen.getByLabelText(`Listen: ${e.answers[0]}`));
      expect(speak).toHaveBeenCalledOnce();
    });

    it('after listening, what was said is there to read, and a wrong answer hears it again', async () => {
      const e = first('listenChoose');
      const { speak } = show(e);
      await pass(500);
      answer(e, false);
      expect(screen.getByRole('status').textContent).toContain(e.audioText);
      expect(screen.queryByText('I was right')).toBeNull();
      await pass(1000);
      expect(speak.mock.calls.map((c) => c[0])).toEqual([e.audioText, e.audioText]);
    });
  });

  describe('going on by itself', () => {
    afterEach(() => vi.useRealTimers());
    const e = first('multipleChoice');
    const tap = (i: number) => {
      vi.useFakeTimers();
      const done = vi.fn();
      wrap(<ExercisePlayer exercise={e} onDone={done} />);
      fireEvent.click(screen.getAllByRole('radio')[i]!);
      return done;
    };

    it('one tap answers, and a right answer leads on once', () => {
      const done = tap(e.correct);
      expect(screen.getByText('Goed zo!')).toBeTruthy();
      expect(done).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(5000));
      expect(done).toHaveBeenCalledOnce();
    });

    it('a wrong answer waits, and so does a right one once the screen is touched or the setting is off', () => {
      const wrong = tap((e.correct + 1) % e.options.length);
      act(() => void vi.advanceTimersByTime(5000));
      expect(wrong).not.toHaveBeenCalled();
      cleanup();
      const held = tap(e.correct);
      fireEvent.pointerDown(screen.getByText(e.question));
      act(() => void vi.advanceTimersByTime(5000));
      expect(held).not.toHaveBeenCalled();
      cleanup();
      setGoesOn(false);
      const off = tap(e.correct);
      act(() => void vi.advanceTimersByTime(5000));
      expect(off).not.toHaveBeenCalled();
      setGoesOn(true);
    });
  });

  it('test mode gives no feedback and no hint, and "I don’t know" scores zero', () => {
    const e = first('translate');
    const done = vi.fn<(o: ExerciseOutcome) => void>();
    wrap(<ExercisePlayer exercise={e} onDone={done} test />);
    expect(screen.queryByText('Hint')).toBeNull();
    answer(e, true);
    expect(screen.queryByRole('status')).toBeNull();
    expect(done.mock.calls[0]![0].correct).toBe(true);
    // The answer is reported once, even if a second button is pressed before the next item appears.
    fireEvent.click(screen.getByText('I don’t know'));
    expect(done).toHaveBeenCalledOnce();
    cleanup();
    wrap(<ExercisePlayer exercise={e} onDone={done} test />);
    fireEvent.click(screen.getByText('I don’t know'));
    expect(done.mock.calls[1]![0]).toMatchObject({ correct: false, score: 0 });
  });

  it('Enter submits a typed answer and focus moves to Continue', () => {
    const e = first('translate');
    const done = vi.fn();
    wrap(<ExercisePlayer exercise={e} onDone={done} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: e.answers[0] } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('status')).toBeTruthy();
    // Continue takes focus, so a second Enter presses it (native button behaviour).
    expect(document.activeElement?.textContent).toBe('Continue');
    expect(done).not.toHaveBeenCalled();
  });

  it('a hint comes from the LLM adapter (offline here) and names no full answer', async () => {
    const e = first('translate');
    wrap(<ExercisePlayer exercise={e} onDone={vi.fn()} />);
    fireEvent.click(screen.getByText('Hint'));
    const hint = await screen.findByText((t) => t.length > 5 && t !== '…' && !t.includes(e.prompt), { selector: '.feedback' });
    expect(hint.textContent).not.toContain(e.answers[0]);
  });

  it('"Ask Claude to mark it" appears only with Claude set up, and uses its verdict', async () => {
    const e = first('translate');
    const llm: LlmAdapter = Object.assign(Object.create(OfflineLlm.prototype) as LlmAdapter, {
      name: 'anthropic',
      evaluateAnswer: vi.fn(async () => ({ acceptable: true, score: 0.9, feedback: 'Natural Dutch.', corrections: [] })),
    });
    const done = vi.fn<(o: ExerciseOutcome) => void>();
    wrap(<ExercisePlayer exercise={e} onDone={done} />, ctx({ adapters: { llm, tts: new SilentTts(), stt: new NoStt() } }));
    answer(e, false);
    fireEvent.click(screen.getByText('Ask Claude to mark it'));
    expect(await screen.findByText('Natural Dutch.')).toBeTruthy();
    fireEvent.click(screen.getByText('Continue'));
    expect(done.mock.calls[0]![0]).toMatchObject({ correct: true, evaluator: 'llm' });
  });

  it('dictation without a voice offers the copy-and-check fallback', () => {
    wrap(<ExercisePlayer exercise={first('dictation')} onDone={vi.fn()} />);
    expect(screen.getByText(/ask your partner to read it aloud/)).toBeTruthy();
  });

  it('hides Persian notes when the learner turned them off', () => {
    const e = ALL.find((x) => x.fa)!;
    wrap(<ExercisePlayer exercise={e} onDone={vi.fn()} />, ctx({ showPersian: false }));
    expect(screen.queryByText(e.fa!)).toBeNull();
  });
});

describe('WordCard', () => {
  const noun = UNITS.flatMap((u) => u.lexicon).find((l) => l.pos === 'noun' && l.article)!;

  it('recognise: reveal, then the learner rates', () => {
    const rated = vi.fn();
    wrap(<WordCard lexeme={noun} direction="r" onRated={rated} />);
    expect(screen.queryByText(noun.en)).toBeNull();
    fireEvent.click(screen.getByText('Show meaning'));
    expect(screen.getByText(noun.en)).toBeTruthy();
    fireEvent.click(screen.getByText('Hard'));
    expect(rated.mock.calls[0]![0]).toBe(2);
  });

  it('produce: the article is required, a right answer grades 3 or 4', () => {
    const rated = vi.fn();
    wrap(<WordCard lexeme={noun} direction="p" onRated={rated} />);
    fireEvent.change(screen.getByLabelText('Dutch word'), { target: { value: `${noun.article} ${noun.lemma}` } });
    fireEvent.click(screen.getByText('Check'));
    fireEvent.click(screen.getByText('Continue'));
    expect(rated.mock.calls[0]![0]).toBeGreaterThanOrEqual(3);
  });

  const typeWord = (text: string) => {
    fireEvent.change(screen.getByLabelText('Dutch word'), { target: { value: text } });
    fireEvent.click(screen.getByText('Check'));
  };

  it('produce: the wrong article is only a slip, a wrong word gets one more try', () => {
    const rated = vi.fn();
    const wrong = noun.article === 'de' ? 'het' : 'de';
    wrap(<WordCard lexeme={noun} direction="p" onRated={rated} />);
    typeWord(`${wrong} ${noun.lemma}`);
    expect(screen.getByText('Good, with a small slip')).toBeTruthy();
    fireEvent.click(screen.getByText('Continue'));
    expect(rated.mock.calls[0]![0]).toBe(2);
    cleanup();
    wrap(<WordCard lexeme={noun} direction="p" onRated={rated} />);
    typeWord('qqqq');
    expect(screen.getByText('Not yet. Try once more.')).toBeTruthy();
    typeWord(`${noun.article} ${noun.lemma}`);
    fireEvent.click(screen.getByText('Continue'));
    expect(rated.mock.calls[1]![0]).toBe(2);
    cleanup();
    wrap(<WordCard lexeme={noun} direction="p" onRated={rated} />);
    fireEvent.click(screen.getByText('I don’t know'));
    fireEvent.click(screen.getByText('Continue'));
    expect(rated.mock.calls[2]![0]).toBe(1);
  });
});
