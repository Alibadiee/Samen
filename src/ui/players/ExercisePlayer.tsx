import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SpeechResult } from '../../adapters/speech';
import type { Exercise, GrammarPoint } from '../../content/schema';
import type { GrammarTag } from '../../content/taxonomy';
import { matchAnswer } from '../../content/text';
import { checkAnswer, type CheckIssue } from '../../learn/checker';
import { IssueList, PersianNote, Speak } from '../components/bits';
import { PronunciationView, SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';

export interface ExerciseOutcome {
  score: number;
  correct: boolean;
  errorTags: GrammarTag[];
  evaluator: 'rule' | 'llm' | 'self' | 'exact';
  durationMs: number;
}

interface Judged {
  correct: boolean;
  score: number;
  closest?: string;
  issues: CheckIssue[];
  evaluator: ExerciseOutcome['evaluator'];
  note?: ReactNode;
}

const OPEN_KINDS = new Set<Exercise['kind']>(['translate', 'transform', 'dialogueComplete', 'speakAnswer']);
const SPEAKER_VOICE: Record<string, 'female' | 'male'> = { Negar: 'female', Marieke: 'female', 'mevrouw De Vries': 'female', Ali: 'male', Daan: 'male', 'dokter Jansen': 'male' };

function judgeTyped(given: string, answers: string[], tags: GrammarTag[]): Judged {
  const r = checkAnswer(given, answers, tags);
  if (r.verdict === 'correct') return { correct: true, score: 1, issues: [], evaluator: 'exact', closest: r.closest };
  if (r.verdict === 'accentOnly') return { correct: true, score: 0.9, issues: [], evaluator: 'exact', closest: r.closest, note: <>Watch the accents: <strong>{r.closest}</strong></> };
  return { correct: false, score: 0, issues: r.issues, evaluator: 'rule', closest: r.closest };
}

/**
 * Plays one exercise of any kind. In test mode (placement, unit test) there is no feedback and no hint:
 * the answer is marked and passed on at once.
 */
export function ExercisePlayer({ exercise: e, grammar, test = false, onDone }: { exercise: Exercise; grammar?: GrammarPoint; test?: boolean; onDone: (o: ExerciseOutcome) => void }) {
  const { adapters, notice } = useApp();
  const [startedAt] = useState(() => Date.now());
  const started = useRef(startedAt);
  const [judged, setJudged] = useState<Judged | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState(e.kind === 'errorSpot' ? e.sentence : '');
  const [gaps, setGaps] = useState<string[]>(e.kind === 'gapFill' ? e.gaps.map(() => '') : []);
  const [order, setOrder] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [speech, setSpeech] = useState<SpeechResult | null>(null);
  const tiles = useMemo(() => (e.kind === 'wordOrder' ? [...e.tiles].map((t, i) => ({ t, i })).sort((a, b) => (a.t + a.i).localeCompare(b.t + b.i, 'nl')) : []), [e]);

  const reported = useRef(false);
  /** Report once: a double click or a second Enter must not record the answer twice. */
  const report = (o: ExerciseOutcome) => {
    if (reported.current) return;
    reported.current = true;
    onDone(o);
  };

  const finish = (j: Judged) => {
    const outcome: ExerciseOutcome = { score: j.score, correct: j.correct, errorTags: j.correct ? [] : [...new Set(j.issues.flatMap((i) => i.tags.slice(0, 2)))], evaluator: j.evaluator, durationMs: Date.now() - started.current };
    if (test) report(outcome);
    else setJudged(j);
  };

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

  const submit = () => {
    switch (e.kind) {
      case 'gapFill': {
        const results = e.gaps.map((acc, i) => matchAnswer(gaps[i] ?? '', acc));
        const right = results.filter((r) => r !== 'wrong').length;
        let k = 0;
        const model = e.text.replace(/___/g, () => e.gaps[k++]![0]!);
        const j = judgeTyped(answerOf(), [model], e.tags);
        finish(right === results.length ? { ...j, correct: true, score: results.includes('accentOnly') ? 0.9 : 1, issues: [] } : { ...j, correct: false, score: right / results.length, closest: model, evaluator: 'rule' });
        return;
      }
      case 'multipleChoice':
      case 'listenChoose':
      case 'minimalPair': {
        const correctIdx = e.kind === 'minimalPair' ? e.say : e.correct;
        const ok = picked === correctIdx;
        const label = e.kind === 'minimalPair' ? e.pair[correctIdx] : e.options[correctIdx];
        finish({ correct: ok, score: ok ? 1 : 0, issues: ok ? [] : [{ kind: 'form', tags: e.tags, message: `The answer is "${label}".` }], evaluator: 'exact', closest: label });
        return;
      }
      case 'shadowing':
        return;
      default:
        finish(judgeTyped(answerOf(), 'answers' in e ? e.answers : [], e.tags));
    }
  };

  const askHint = async () => {
    setHint('…');
    const accepted = 'answers' in e ? e.answers : e.kind === 'gapFill' ? e.gaps.map((g) => g[0]!) : [];
    setHint(await adapters.llm.hint({ prompt: e.prompt, given: answerOf(), accepted, tags: e.tags, grammar }));
  };

  const askClaude = async () => {
    if (!('answers' in e)) return;
    setAsking(true);
    const q = e.kind === 'translate' ? e.en : e.kind === 'transform' ? `${e.prompt}: ${e.source}` : e.kind === 'speakAnswer' ? e.question : e.prompt;
    const r = await adapters.llm.evaluateAnswer({ question: q, given: answerOf(), models: e.answers, tags: e.tags, learner: { level: 'A2', knownLemmas: [], showPersian: false } });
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
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (judged) cont();
      else submit();
    }
  };
  const cont = () => {
    if (!judged) return;
    report({ score: judged.score, correct: judged.correct, errorTags: judged.correct ? [] : [...new Set(judged.issues.flatMap((i) => i.tags.slice(0, 2)))], evaluator: judged.evaluator, durationMs: Date.now() - started.current });
  };
  const inputClass = `answer ${judged ? (judged.correct ? 'good' : 'bad') : ''}`;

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
                      style={{ display: 'inline-block', width: `${Math.max(6, (e.gaps[i]![0]!.length + 3))}ch`, margin: '0 0.25rem' }}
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
                <button type="button" key={i} className={`tile ${order.includes(i) ? 'used' : ''}`} disabled={disabled || order.includes(i)} onClick={() => setOrder([...order, i])}>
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
            <p className="nl">{e.source}</p>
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
            {judged && <p className="small">{e.why}</p>}
          </div>
        );
      case 'multipleChoice':
      case 'listenChoose':
        return (
          <div className="stack">
            {e.kind === 'listenChoose' && <Speak text={e.audioText} autoPlay={!test} showTextOnFail />}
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
                  onClick={() => setPicked(i)}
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
            <Speak text={e.audioText} autoPlay={!test} showTextOnFail={false} />
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="What you heard" />
            {!adapters.tts.available() && <p className="small muted">No Dutch voice here, so this works as a copy-and-check: ask your partner to read it aloud: “{e.audioText}”.</p>}
          </div>
        );
      case 'dialogueComplete':
        return (
          <div className="stack">
            <div className="chat">
              {e.lines.map((l, i) => (
                <div key={i} className={`bubble ${i === e.gapIndex ? 'me' : 'them'}`}>
                  <strong>{l.speaker}: </strong>
                  {i === e.gapIndex ? <span className="gap">&nbsp;?&nbsp;</span> : l.nl}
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
            <p className="nl">{e.text}</p>
            <p className="muted">{e.en}</p>
            <p className="small">Focus: {e.focus}</p>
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
            <Speak text={e.pair[e.say]} autoPlay={!test} showTextOnFail={false} label="Listen to one word" />
            <p className="small">Focus: {e.focus}</p>
            <div className="options">
              {e.pair.map((o, i) => (
                <button type="button" key={i} disabled={disabled} className={`option ${judged ? (i === e.say ? 'good' : picked === i ? 'bad' : '') : ''}`} aria-pressed={picked === i} onClick={() => setPicked(i)}>
                  {o}
                </button>
              ))}
            </div>
          </div>
        );
      case 'speakAnswer':
        return (
          <div className="stack">
            <Speak text={e.question} autoPlay={!test} />
            <p className="nl">{e.question}</p>
            <p className="muted small">{e.questionEn}</p>
            {!disabled && <SpeechInput expected={e.answers[0]} onResult={(r) => (setText(r.text), setSpeech(r))} />}
            <TypedInput value={text} setValue={setText} className={inputClass} disabled={disabled} onKey={onKey} label="Your answer (spoken or typed)" />
            {speech && <PronunciationView result={speech} />}
          </div>
        );
    }
  })();

  // Number keys pick an answer, Enter checks it.
  const choices = e.kind === 'multipleChoice' || e.kind === 'listenChoose' ? e.options.length : 0;
  useEffect(() => {
    if (!choices || disabled) return;
    const onDigit = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.target instanceof HTMLInputElement) return;
      const n = Number(ev.key);
      if (n >= 1 && n <= choices) setPicked(n - 1);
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

  return (
    <div className="card stack" onKeyDown={e.kind === 'wordOrder' || e.kind === 'multipleChoice' ? onKey : undefined}>
      <div className="between">
        <h2 style={{ margin: 0 }}>{e.prompt}</h2>
        <span className="badge">{e.skill}</span>
      </div>
      {body}
      {!test && <PersianNote text={e.fa} />}
      {!judged && e.kind !== 'shadowing' && (
        <div className="row">
          <button type="button" className="primary" disabled={!canSubmit} onClick={submit}>
            Check
          </button>
          {!test && (
            <button type="button" className="ghost" onClick={() => void askHint()} disabled={hint === '…'}>
              Hint
            </button>
          )}
          {test && (
            <button type="button" className="ghost" onClick={() => report({ score: 0, correct: false, errorTags: [], evaluator: 'exact', durationMs: Date.now() - started.current })}>
              I don’t know
            </button>
          )}
        </div>
      )}
      {hint && !judged && <p className="feedback warn">{hint}</p>}
      {judged && (
        <div className={`feedback ${judged.correct ? 'good' : 'bad'}`} role="status">
          <strong>{judged.correct ? (judged.score < 1 ? 'Almost!' : 'Goed zo!') : 'Not quite.'}</strong>
          {judged.note && <p>{judged.note}</p>}
          {!judged.correct && judged.closest && (
            <p>
              Answer: <strong>{judged.closest}</strong>
            </p>
          )}
          <IssueList issues={judged.issues} />
          <div className="row" style={{ marginTop: '0.5rem' }}>
            <button type="button" className="primary" onClick={cont} autoFocus>
              Continue
            </button>
            {!judged.correct && (
              <button type="button" className="ghost" onClick={() => setJudged({ ...judged, correct: true, score: 1, issues: [], evaluator: 'self', note: 'Marked right by you.' })}>
                I was right
              </button>
            )}
            {!judged.correct && OPEN_KINDS.has(e.kind) && adapters.llm.name === 'anthropic' && (
              <button type="button" className="ghost" disabled={asking} onClick={() => void askClaude()}>
                {asking ? 'Asking Claude…' : 'Ask Claude to mark it'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TypedInput({ value, setValue, className, disabled, onKey, label }: { value: string; setValue: (v: string) => void; className: string; disabled: boolean; onKey: (e: React.KeyboardEvent) => void; label: string }) {
  return (
    <input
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
  );
}

export { SPEAKER_VOICE };
