import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SpeechResult } from '../../adapters/speech';
import type { Exercise, GrammarPoint } from '../../content/schema';
import type { GrammarTag } from '../../content/taxonomy';
import { UNITS } from '../../content/load';
import { checkAnswer, goodEnough, retryHint, type CheckIssue, type Testing } from '../../learn/checker';
import { orderRule } from '../../learn/orderRule';
import { wordRule } from '../../learn/wordRule';
import { verbRule } from '../../learn/verbRule';
import { answerLine, withoutHints, type SpokenLine } from '../../content/spoken';
import { playSound, soundsOn } from '../sound';
import { sameMeaning, wordsOf } from '../../learn/talk';
import { countAnswer, inRow, restoreRow } from '../streak';
import { diffWords } from '../../learn/diff';
import { Continue, Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { Portrait } from '../street/Portrait';
import { IssueList, Listen, PersianNote, Speak } from '../components/bits';
import { PronunciationView, SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import { GrammarRule } from './ContentViews';

export interface ExerciseOutcome {
  score: number;
  correct: boolean;
  errorTags: GrammarTag[];
  evaluator: 'rule' | 'llm' | 'self' | 'exact';
  durationMs: number;
  /** What a right answer looks like, for the summary after the lesson. */
  answer?: string;
}

interface Judged {
  correct: boolean;
  score: number;
  closest?: string;
  issues: CheckIssue[];
  evaluator: ExerciseOutcome['evaluator'];
  note?: ReactNode;
  title?: string;
  /** Nobody can mark this but the learner: shown beside an example. */
  compare?: boolean;
  /** Right answers in a row with this one, and before it. */
  row?: number;
  rowBefore?: number;
}

const OPEN_KINDS = new Set<Exercise['kind']>(['translate', 'transform', 'dialogueComplete', 'speakAnswer']);
const SPEAKER_VOICE: Record<string, 'female' | 'male'> = { Negar: 'female', Marieke: 'female', 'De Vries': 'female', Karin: 'female', Ali: 'male', Daan: 'male', 'Dokter Jansen': 'male' };

const elapsed = (since: number) => Date.now() - since;

/** Score of an answer that was wrong only by a small slip, and of one put right on the second try. */
const SLIP_SCORE = 0.9;
const SECOND_TRY_SCORE = 0.7;

const testingOf = (e: Exercise): Testing => (e.kind === 'dictation' ? 'nothing' : e.skill === 'grammar' ? 'forms' : 'tags');

function judgeTyped(given: string, answers: string[], tags: GrammarTag[], testing: Testing): Judged {
  const r = checkAnswer(given, answers, tags, testing);
  if (r.verdict === 'correct') return { correct: true, score: 1, issues: [], evaluator: 'exact', closest: r.closest };
  if (r.verdict === 'accentOnly') return { correct: true, score: 0.9, issues: [], evaluator: 'exact', closest: r.closest, note: <>Watch the accents: <strong>{r.closest}</strong></> };
  if (r.slip) return { correct: true, score: SLIP_SCORE, issues: r.issues, evaluator: 'rule', closest: r.closest, title: 'Good, with a small slip' };
  return { correct: false, score: 0, issues: r.issues, evaluator: 'rule', closest: r.closest };
}

/**
 * Plays one exercise of any kind. In test mode (placement, unit test) there is no feedback and no hint:
 * the answer is marked and passed on at once. Otherwise a wrong typed answer gets a hint and one more try first.
 */
export function ExercisePlayer({ exercise: e, grammar, level = 'A2', test = false, oneTry = false, next, onDone }: { exercise: Exercise; /** The unit's level, for marking by Claude. */ level?: string; grammar?: GrammarPoint; test?: boolean; /** In a game: the first answer counts. */ oneTry?: boolean; /** Another name for "Continue". */ next?: string; onDone: (o: ExerciseOutcome) => void }) {
  const { adapters, notice } = useApp();
  const [startedAt] = useState(() => Date.now());
  const started = useRef(startedAt);
  const [judged, setJudged] = useState<Judged | null>(null);
  const [tried, setTried] = useState<{ hint: string } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [rule, setRule] = useState(false);
  const [text, setText] = useState(e.kind === 'errorSpot' ? e.sentence : '');
  const [gaps, setGaps] = useState<string[]>(e.kind === 'gapFill' ? e.gaps.map(() => '') : []);
  const [order, setOrder] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [speech, setSpeech] = useState<SpeechResult | null>(null);
  const tiles = useMemo(() => (e.kind === 'wordOrder' ? [...e.tiles].map((t, i) => ({ t, i })).sort((a, b) => (a.t + a.i).localeCompare(b.t + b.i, 'nl')) : []), [e]);

  const oneTap = e.kind === 'multipleChoice' || e.kind === 'listenChoose' || e.kind === 'minimalPair';
  const typed = e.kind !== 'multipleChoice' && e.kind !== 'listenChoose' && e.kind !== 'minimalPair' && e.kind !== 'shadowing';

  const reported = useRef(false);
  /** Report once: a double click or a second Enter must not record the answer twice. */
  const report = (o: ExerciseOutcome) => {
    if (reported.current) return;
    reported.current = true;
    onDone(o);
  };

  const finish = (first: Judged, last = false) => {
    let j = first;
    const given = answerOf();
    if (typed && !j.correct && !test && !oneTry && !last && !tried) {
      const model = e.kind === 'gapFill' ? [j.closest!] : 'answers' in e ? e.answers : [];
      return setTried({ hint: (verbRule(e, typedForm()) ?? orderRule(given, j.closest ?? '', UNITS))?.hint ?? retryHint(given, checkAnswer(given, model, e.tags)) });
    }
    // For a verb form the rule itself says more than a comparison of two words, and it is filed under the right subject.
    const rule = typed && !j.correct ? verbRule(e, typedForm()) : null;
    const moved = typed && !j.correct && !rule ? orderRule(given, j.closest ?? '', UNITS) : null;
    if (rule) j = { ...j, issues: [{ kind: 'form', tags: e.tags, message: rule.why }] };
    // The words are right and only the order is not: say which words, and file it under the rule that was broken.
    if (moved) j = { ...j, issues: [{ kind: 'wordOrder', tags: [...new Set([...moved.tags, ...j.issues.flatMap((i) => i.tags).filter((t) => e.tags.includes(t))])], message: moved.why }] };
    if (tried && j.correct) j = { ...j, score: Math.min(j.score, SECOND_TRY_SCORE), title: j.title ?? 'Right, on the second try' };
    if (typed && !rule && !moved && j.evaluator === 'rule' && j.closest) j = { ...j, issues: j.issues.map((i) => wordRule(i, j.closest!, UNITS)) };
    const outcome: ExerciseOutcome = { score: j.score, correct: j.correct, errorTags: j.correct ? [] : [...new Set(j.issues.flatMap((i) => i.tags.slice(0, 2)))], evaluator: j.evaluator, durationMs: elapsed(started.current), answer: j.closest };
    if (test) report(outcome);
    else {
      playSound(j.correct ? 'right' : 'wrong');
      // In a game the answers of two people come by turns, and after repeating a sentence you mark yourself.
      const rowBefore = inRow();
      setJudged(oneTry || e.kind === 'shadowing' ? j : { ...j, rowBefore, row: countAnswer(j.correct) });
    }
  };

  const typedForm = () => (e.kind === 'gapFill' ? (gaps[0] ?? '') : text);
  const answerOf = (): string => {
    switch (e.kind) {
      case 'gapFill': {
        let k = 0;
        return e.text.replace(/___/g, () => gaps[k++] ?? '');
      }
      case 'wordOrder':
        return order.map((i) => e.tiles[i]).join(' ');
      default:
        return text;
    }
  };

  const judgePick = (i: number) => {
    if (e.kind !== 'multipleChoice' && e.kind !== 'listenChoose' && e.kind !== 'minimalPair') return;
    const correctIdx = e.kind === 'minimalPair' ? e.say : e.correct;
    const ok = i === correctIdx;
    const label = e.kind === 'minimalPair' ? e.pair[correctIdx] : e.options[correctIdx];
    finish({ correct: ok, score: ok ? 1 : 0, issues: ok ? [] : [{ kind: 'form', tags: e.tags, message: `The answer is "${label}".` }], evaluator: 'exact', closest: label });
  };
  /** One tap answers. In a test nothing tells you about a slip of the finger, so there it still takes "Check". */
  const pick = (i: number) => {
    if (judged) return;
    setPicked(i);
    if (!test) judgePick(i);
  };
  /** The last tile of a right sentence checks it. Anything else waits for "Check", so the tiles can still be moved. */
  const lay = (i: number) => {
    const next = [...order, i];
    setOrder(next);
    if (e.kind !== 'wordOrder' || test || next.length < e.tiles.length) return;
    const j = judgeTyped(next.map((k) => e.tiles[k]).join(' '), e.answers, e.tags, testingOf(e));
    if (j.correct && j.score === 1) finish(j);
  };

  /** `last`: show the answer, whatever is there now. */
  const submit = (last = false) => {
    switch (e.kind) {
      case 'gapFill': {
        const results = e.gaps.map((acc, i) => checkAnswer(gaps[i] ?? '', acc, e.tags, testingOf(e)));
        const right = results.filter(goodEnough).length;
        let k = 0;
        const model = e.text.replace(/___/g, () => e.gaps[k++]![0]!);
        const j = judgeTyped(answerOf(), [model], e.tags, testingOf(e));
        const slips = results.filter((r) => r.slip);
        finish(
          right < results.length
            ? { ...j, correct: false, score: right / results.length, closest: model, evaluator: 'rule' }
            : slips.length
              ? { ...j, correct: true, score: SLIP_SCORE, issues: slips.flatMap((r) => r.issues), closest: model, title: 'Good, with a small slip' }
              : { ...j, correct: true, score: results.some((r) => r.verdict === 'accentOnly') ? 0.9 : 1, issues: [], title: undefined },
          last,
        );
        return;
      }
      case 'multipleChoice':
      case 'listenChoose':
      case 'minimalPair':
        if (picked !== null) judgePick(picked);
        return;
      case 'shadowing':
        return;
      default: {
        const answers = 'answers' in e ? e.answers : [];
        const j = judgeTyped(answerOf(), answers, e.tags, testingOf(e));
        const spoken = !test && !oneTry && (e.kind === 'speakAnswer' || (e.kind === 'dialogueComplete' && e.skill === 'speaking'));
        if (spoken && !j.correct && !last) {
          // Speaking is about being understood. The example shows how it sounds best.
          const close = sameMeaning(answerOf(), answers);
          if (close) return finish({ correct: true, score: SLIP_SCORE, issues: [], evaluator: 'rule', closest: close, title: 'Understood!', note: <>It can sound like this: <strong lang="nl">{close}</strong></> });
          // A question about yourself has as many answers as people.
          if (e.kind === 'speakAnswer' && wordsOf(answerOf()).length > 1) return setJudged({ correct: false, compare: true, score: 0.4, issues: [], evaluator: 'self', closest: answers[0] });
        }
        finish(j, last);
      }
    }
  };

  const askHint = async () => {
    const rule = verbRule(e, '');
    if (rule) return setHint(rule.hint);
    const moved = 'answers' in e ? orderRule(answerOf(), checkAnswer(answerOf(), e.answers, e.tags).closest, UNITS) : null;
    if (moved) return setHint(moved.hint);
    setHint('…');
    const accepted = 'answers' in e ? e.answers : e.kind === 'gapFill' ? e.gaps.map((g) => g[0]!) : [];
    setHint(await adapters.llm.hint({ prompt: e.prompt, given: answerOf(), accepted, tags: e.tags, grammar }));
  };

  const askClaude = async () => {
    if (!('answers' in e)) return;
    setAsking(true);
    const q = e.kind === 'translate' ? e.en : e.kind === 'transform' ? `${e.prompt}: ${e.source}` : e.kind === 'speakAnswer' ? e.question : e.prompt;
    const r = await adapters.llm.evaluateAnswer({ question: q, given: answerOf(), models: e.answers, tags: e.tags, learner: { level, knownLemmas: [], showPersian: false } });
    setAsking(false);
    if (adapters.llm.name === 'offline') notice('Claude is not set up, so the built-in checker marked this.');
    setJudged({
      correct: r.acceptable,
      score: r.score,
      issues: r.corrections.map((c) => ({ kind: 'form', given: c.original, expected: c.corrected, tags: [c.tag], message: `${c.original} → ${c.corrected}: ${c.explanation}` })),
      evaluator: 'llm',
      closest: judged?.closest,
      note: r.feedback,
    });
  };

  const disabled = judged !== null;

  // The right sentence is heard as soon as it is known. That is when it sticks.
  const heardAlready: SpokenLine | null = e.kind === 'listenChoose' || e.kind === 'dictation' ? { text: e.audioText } : e.kind === 'minimalPair' ? { text: e.pair[e.say] } : null;
  const line: SpokenLine | null = !judged || judged.compare || test ? null : heardAlready ?? answerLine(e, judged.closest);
  const sayIt = !!line && !oneTry && !(heardAlready && judged!.correct) && soundsOn() && !!adapters.tts.recorded?.(line);
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (!sayIt) return;
    let on = true;
    const t = setTimeout(() => {
      const done = () => on && setSaid(true);
      void adapters.tts.speak(line!.text, { voice: line!.voice, speaker: line!.speaker }).then(done, done);
    }, 450);
    // Some browsers never say that a line has ended.
    const late = setTimeout(() => setSaid(true), 9000);
    return () => {
      on = false;
      clearTimeout(t);
      clearTimeout(late);
      adapters.tts.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sayIt]);
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (judged?.compare) return;
      if (judged) cont();
      else submit();
    }
  };
  const cont = () => {
    if (!judged) return;
    report({ score: judged.score, correct: judged.correct, errorTags: judged.correct ? [] : [...new Set(judged.issues.flatMap((i) => i.tags.slice(0, 2)))], evaluator: judged.evaluator, durationMs: elapsed(started.current), answer: judged.closest });
  };
  const inputClass = `answer ${judged && !judged.compare ? (judged.correct ? 'good' : 'bad') : ''}`;

  const body = (() => {
    switch (e.kind) {
      case 'gapFill': {
        const parts = e.text.split('___');
        return (
          <div className="stack">
            <p className="nl">
              {parts.map((p, i) => (
                <span key={i}>
                  {p}
                  {i < parts.length - 1 && (
                    <input
                      type="text"
                      aria-label={`Gap ${i + 1}`}
                      className={inputClass}
                      style={{ display: 'inline-block', width: `calc(${Math.max(5, e.gaps[i]![0]!.length + 1, (gaps[i] ?? '').length + 1)}ch + 2.2rem)`, maxWidth: '100%', margin: '0 0.25rem' }}
                      value={gaps[i]}
                      disabled={disabled}
                      autoFocus={i === 0}
                      onKeyDown={onKey}
                      onChange={(ev) => setGaps(gaps.map((g, k) => (k === i ? ev.target.value : g)))}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  )}
                </span>
              ))}
            </p>
            {e.en && <p className="muted">{e.en}</p>}
          </div>
        );
      }
      case 'wordOrder':
        return (
          <div className="stack">
            <p className="muted">{e.en}</p>
            <div className="tiles target" aria-label="Your sentence">
              {order.map((i, k) => (
                <button type="button" key={k} className="tile" disabled={disabled} onClick={() => setOrder(order.filter((_, x) => x !== k))}>
                  {e.tiles[i]}
                </button>
              ))}
            </div>
            <div className="tiles" aria-label="Words">
              {tiles.map(({ t, i }) => (
                <button type="button" key={i} className={`tile ${order.includes(i) ? 'used' : ''}`} disabled={disabled || order.includes(i)} onClick={() => lay(i)}>
                  {t}
                </button>
              ))}
            </div>
          </div>
        );
      case 'conjugate':
        return (
          <div className="stack">
            <p>
              <strong>{e.verb}</strong> · {e.subject} · <span className="badge">{e.tense}</span>
            </p>
            {e.sentence && <p className="nl">{e.sentence}</p>}
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="Verb form" />
          </div>
        );
      case 'translate':
        return (
          <div className="stack">
            <p className="big">{e.en}</p>
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="Dutch" />
          </div>
        );
      case 'transform':
        return (
          <div className="stack">
            <p className="nl">
              <Dutch text={e.source} />
            </p>
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="New sentence" />
          </div>
        );
      case 'errorSpot':
        return (
          <div className="stack">
            <p className="nl" aria-label="Sentence with one mistake">
              {e.sentence.split(/(\s+)/).map((w, i) =>
                /\s+/.test(w) ? (
                  w
                ) : (
                  <span key={i} className={`word ${picked === i ? 'picked' : ''}`} role="button" tabIndex={0} onClick={() => !disabled && setPicked(i)} onKeyDown={(ev) => ev.key === 'Enter' && setPicked(i)}>
                    {w}
                  </span>
                ),
              )}
            </p>
            <p className="small muted">Tap the wrong word if you like, then write the corrected sentence.</p>
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="Corrected sentence" />
          </div>
        );
      case 'multipleChoice':
      case 'listenChoose':
        return (
          <div className="stack">
            {e.kind === 'listenChoose' && <Speak big text={e.audioText} autoPlay={!test} showTextOnFail />}
            <p className="big">{e.question}</p>
            <div className="options numbered" role="radiogroup">
              {e.options.map((o, i) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={picked === i}
                  key={i}
                  disabled={disabled}
                  className={`option ${judged ? (i === e.correct ? 'good' : picked === i ? 'bad' : '') : ''}`}
                  aria-pressed={picked === i}
                  onClick={() => pick(i)}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        );
      case 'dictation':
        return (
          <div className="stack">
            <Speak big text={e.audioText} autoPlay={!test} showTextOnFail={false} />
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="What you heard" />
            {!adapters.tts.available({ text: e.audioText }) && <p className="small muted">No Dutch voice here, so this works as a copy-and-check: ask your partner to read it aloud: “{e.audioText}”.</p>}
          </div>
        );
      case 'dialogueComplete':
        return (
          <div className="stack">
            <div className="dialogue">
              {e.lines.map((l, i) => (
                <div key={i} className={`line${i === e.gapIndex ? ' right' : ''}`}>
                  <Portrait name={l.speaker} voice={SPEAKER_VOICE[l.speaker]} />
                  <div className={`bubble ${i === e.gapIndex ? 'me' : 'them'}`}>
                    <div className="who">{l.speaker}</div>
                    {i === e.gapIndex ? <span className="gap">{text || <>&nbsp;?&nbsp;</>}</span> : <Dutch text={l.nl} />}
                  </div>
                </div>
              ))}
            </div>
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="Your line" />
            {!disabled && <SpeechInput expected={e.answers[0]} onResult={(r) => setText(r.text)} />}
          </div>
        );
      case 'shadowing':
        return (
          <div className="stack">
            <p className="nl">
              <Dutch text={e.text} />
            </p>
            <p className="muted">{e.en}</p>
            {e.focus && <p className="small">Focus: {e.focus}</p>}
            <Speak text={e.text} autoPlay={!test} />
            <SpeechInput expected={e.text} onResult={(r) => setSpeech(r)} />
            {speech && <PronunciationView result={speech} />}
            {!judged && (
              <div className="row">
                {speech?.pronunciation ? (
                  <button type="button" className="primary" onClick={() => finish({ correct: speech.pronunciation!.accuracy >= 70, score: speech.pronunciation!.accuracy / 100, issues: [], evaluator: 'rule' })}>
                    Done
                  </button>
                ) : (
                  <>
                    <span className="small muted">How did it go?</span>
                    <button type="button" onClick={() => finish({ correct: false, score: 0.4, issues: [], evaluator: 'self' })}>Hard</button>
                    <button type="button" onClick={() => finish({ correct: true, score: 0.8, issues: [], evaluator: 'self' })}>OK</button>
                    <button type="button" onClick={() => finish({ correct: true, score: 1, issues: [], evaluator: 'self' })}>Easy</button>
                  </>
                )}
              </div>
            )}
          </div>
        );
      case 'minimalPair':
        return (
          <div className="stack">
            <Speak text={e.pair[e.say]} autoPlay={!test} showTextOnFail={false} big label="Listen to one word" />
            {e.focus && <p className="small">Focus: {e.focus}</p>}
            <div className="options">
              {e.pair.map((o, i) => (
                <button type="button" key={i} disabled={disabled} className={`option ${judged ? (i === e.say ? 'good' : picked === i ? 'bad' : '') : ''}`} aria-pressed={picked === i} onClick={() => pick(i)}>
                  {o}
                </button>
              ))}
            </div>
          </div>
        );
      case 'speakAnswer':
        return (
          <div className="stack">
            <div className="line">
              <Portrait name="Marieke" size={64} />
              <div className="bubble them">
                <Dutch className="nl" text={e.question} />
                <div className="en">{e.questionEn}</div>
              </div>
              <Speak text={e.question} autoPlay={!test} label="" />
            </div>
            {!disabled && <SpeechInput expected={e.answers[0]} onResult={(r) => (setText(r.text), setSpeech(r))} />}
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="Your answer (spoken or typed)" />
            {speech && <PronunciationView result={speech} />}
          </div>
        );
    }
  })();

  // Number keys answer; in a test Enter checks the one picked.
  const choices = e.kind === 'multipleChoice' || e.kind === 'listenChoose' ? e.options.length : 0;
  useEffect(() => {
    if (!choices || disabled) return;
    const onDigit = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.target instanceof HTMLInputElement) return;
      const n = Number(ev.key);
      if (n >= 1 && n <= choices) pick(n - 1);
      else if (ev.key === 'Enter' && ev.target === document.body && picked !== null) {
        ev.preventDefault();
        submit();
      }
    };
    window.addEventListener('keydown', onDigit);
    return () => window.removeEventListener('keydown', onDigit);
  });

  const canSubmit = (() => {
    switch (e.kind) {
      case 'gapFill':
        return gaps.every((g) => g.trim());
      case 'wordOrder':
        return order.length === e.tiles.length;
      case 'multipleChoice':
      case 'listenChoose':
      case 'minimalPair':
        return picked !== null;
      case 'shadowing':
        return false;
      default:
        return text.trim().length > 0;
    }
  })();

  // Typed sentences are compared word by word; choices and single words show the answer only.
  const diff = judged && (!judged.correct || judged.issues.length > 0) && judged.closest && typed && answerOf().trim() ? diffWords(withoutHints(answerOf()), withoutHints(judged.closest)) : null;
  // Nothing in common: marking every word says nothing.
  const showDiff = diff && diff.given.length > 1 && diff.given.some((w) => !w.changed);

  // The marked words already show what is missing or extra, and an answer that is mostly different needs the model, not a list.
  const wrongWords = diff?.model.filter((w) => w.changed).length ?? 0;
  const issues = !judged || oneTap ? [] : diff && wrongWords > Math.max(2, diff.model.length / 2) ? [] : judged.issues.filter((x) => !diff || !/^"[^"]*" (is (missing|not needed)|instead of "[^"]*")\.$/.test(x.message));

  /** The way back to the explanation, for who made a mistake. */
  const seeRule = grammar && !test && !oneTry && !rule && (
    <button type="button" className="chip" onClick={() => setRule(true)}>
      See the rule
    </button>
  );

  /** What was said, now that it gives nothing away. */
  const listened = e.kind === 'listenChoose' ? heardAlready : null;

  return (
    <div className="card play" onKeyDown={e.kind === 'wordOrder' || e.kind === 'multipleChoice' ? onKey : undefined}>
      <div className="play-body stack">
        <h2>{e.prompt}</h2>
        {body}
        {!test && <PersianNote text={e.fa} />}
        {hint && !judged && <p className="feedback warn">{hint}</p>}
        {rule && grammar && <GrammarRule g={grammar} />}
      </div>
      {judged?.compare ? (
        <Dock
          tone="warn"
          title="Compare it with an example"
          coach={{ seed: e.id }}
          actions={
            <>
              <button type="button" onClick={() => report({ score: 0.4, correct: false, errorTags: [], evaluator: 'self', durationMs: elapsed(started.current), answer: judged.closest })}>
                Not yet
              </button>
              <button type="button" className="primary" autoFocus onClick={() => (playSound('right'), countAnswer(true), report({ score: SLIP_SCORE, correct: true, errorTags: [], evaluator: 'self', durationMs: elapsed(started.current), answer: judged.closest }))}>
                Mine was fine
              </button>
            </>
          }
        >
          <p>Your own answer can be different and still be right. A Dutch answer could be:</p>
          {'answers' in e && e.answers.slice(0, 2).map((a) => (
            <p key={a}>
              <Listen text={a} /> <strong><Dutch text={a} /></strong>
            </p>
          ))}
        </Dock>
      ) : judged ? (
        <Dock
          coach={{ seed: e.id, row: judged.row }}
          tone={judged.correct ? 'good' : 'bad'}
          title={judged.title ?? (judged.correct ? (judged.score < 1 ? 'Almost!' : 'Goed zo!') : 'Not quite.')}
          actions={
            <>
              {!judged.correct && !oneTap && (
                <button type="button" className="ghost" onClick={() => setJudged({ ...judged, correct: true, score: 1, issues: [], evaluator: 'self', note: 'Marked right by you.', ...(judged.rowBefore !== undefined && { row: restoreRow(judged.rowBefore) }) })}>
                  I was right
                </button>
              )}
              {!judged.correct && OPEN_KINDS.has(e.kind) && adapters.llm.name === 'anthropic' && (
                <button type="button" className="ghost" disabled={asking} onClick={() => void askClaude()}>
                  {asking ? 'Asking Claude…' : 'Ask Claude to mark it'}
                </button>
              )}
              <Continue auto={judged.correct && judged.score === 1 && judged.evaluator !== 'self' && !judged.note} hold={sayIt && !said} label={next} onPress={cont} />
            </>
          }
        >
          {judged.note && <p>{judged.note}</p>}
          {showDiff && (
            <p className="diff">
              You wrote: <Marked words={diff.given} as="given" />
            </p>
          )}
          {(!judged.correct || judged.issues.length > 0) && judged.closest && (
            <p className="diff">
              {line && !heardAlready && <Listen {...line} />} Answer: <strong>{showDiff ? <Marked words={diff.model} as="model" /> : withoutHints(judged.closest)}</strong>
            </p>
          )}
          {e.kind === 'errorSpot' ? !judged.correct && <p>{e.why}</p> : <IssueList issues={issues} />}
          {!judged.correct && seeRule}
          {listened && (
            <p>
              <Listen {...listened} /> <Dutch text={listened.text} />
            </p>
          )}
        </Dock>
      ) : (
        e.kind !== 'shadowing' && (test || !oneTap) && (
          <Dock
            {...(tried && { tone: 'warn' as const, title: 'Not yet. Try once more.', coach: { seed: e.id } })}
            actions={
              <>
                {tried ? (
                  <button type="button" className="ghost" onClick={() => submit(true)}>
                    Show the answer
                  </button>
                ) : test ? (
                  <button type="button" className="ghost" onClick={() => report({ score: 0, correct: false, errorTags: [], evaluator: 'exact', durationMs: Date.now() - started.current })}>
                    I don’t know
                  </button>
                ) : (
                  <button type="button" className="ghost" onClick={() => void askHint()} disabled={hint === '…'}>
                    Hint
                  </button>
                )}
                <button type="button" className="primary" disabled={!canSubmit} onClick={() => submit()}>
                  Check
                </button>
              </>
            }
          >
            {tried && <p>{tried.hint}</p>}
            {tried && seeRule}
          </Dock>
        )
      )}
    </div>
  );
}

function Marked({ words, as }: { words: { text: string; changed: boolean }[]; as: 'given' | 'model' }) {
  return (
    <span lang="nl">
      {words.map((w, i) => (
        <span key={i}>
          {i > 0 && ' '}
          {w.changed ? as === 'given' ? <s>{w.text}</s> : <mark>{w.text}</mark> : w.text}
        </span>
      ))}
    </span>
  );
}

function TypedInput({ value, setValue, className, disabled, onKey, label }: { value: string; setValue: (v: string) => void; className: string; disabled: boolean; onKey: (e: React.KeyboardEvent) => void; label: string }) {
  const field = useRef<HTMLInputElement>(null);
  const insert = (c: string) => {
    const el = field.current!;
    const at = el.selectionStart ?? value.length;
    setValue(value.slice(0, at) + c + value.slice(el.selectionEnd ?? at));
    // Put the cursor back after the letter once React has written the new value.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + 1, at + 1);
    });
  };
  return (
    <div>
      <input
        ref={field}
      type="text"
      aria-label={label}
      placeholder={label}
      className={className}
      value={value}
      disabled={disabled}
      autoFocus
      autoComplete="off"
      spellCheck={false}
      lang="nl"
      onKeyDown={onKey}
      onChange={(ev) => setValue(ev.target.value)}
    />
      {!disabled && (
        <div className="accents" role="group" aria-label="Accented letters">
          {['é', 'ë', 'ï', 'ö', 'ü', 'è'].map((c) => (
            <button type="button" key={c} tabIndex={-1} onClick={() => insert(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
