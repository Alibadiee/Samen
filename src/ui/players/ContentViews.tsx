import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dialogue, GrammarPoint, Reading, Roleplay, WritingTask } from '../../content/schema';
import { rolePartner } from '../../content/spoken';
import type { RoleplayTurn, WritingEvaluation } from '../../adapters/llm';
import { totalScore } from '../../adapters/llm';
import { PASS_MARK, RUBRIC_CRITERIA } from '../../adapters/rubric';
import type { Place } from '../../content/stories';
import { stageAt } from '../cast/act';
import { useSpeaking } from '../cast/live';
import { Stage } from '../cast/Stage';
import { playSound } from '../sound';
import { Dock } from '../components/Dock';
import { Dutch, LocalWords } from '../components/Dutch';
import { PersianNote, Speak } from '../components/bits';
import { SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import type { Inner } from '../lessonPlace';
import { Portrait } from '../street/Portrait';

export interface ContentOutcome {
  score: number;
  durationMs: number;
  errorTags: string[];
}

/** A step that can be left in the middle: what was kept, and how to keep more. */
interface Kept {
  saved?: Inner;
  onKeep?: (inner: Inner) => void;
}
const keptNumber = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);

type Question = { id: string; question: string; options: string[]; correct: number };

/** Questions about a dialogue or reading, one at a time. */
export function Questions({ questions, saved, onKeep, onDone }: { questions: Question[]; onDone: (score: number) => void } & Kept) {
  const [k, setK] = useState(() => keptNumber(saved?.k, questions.length - 1));
  const [right, setRight] = useState(() => keptNumber(saved?.right, keptNumber(saved?.k, questions.length - 1)));
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const q = questions[k]!;
  const ok = picked === q.correct;
  const check = () => {
    playSound(ok ? 'right' : 'wrong');
    if (ok) setRight(right + 1);
    setChecked(true);
  };
  const next = () => {
    if (k + 1 >= questions.length) return onDone(right / questions.length);
    onKeep?.({ questions: true, k: k + 1, right });
    setK(k + 1);
    setPicked(null);
    setChecked(false);
  };
  useEffect(() => {
    if (checked) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= q.options.length) setPicked(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checked, q]);
  return (
    <>
      <div className="play-body stack" key={q.id}>
        <p className="muted small">
          Question {k + 1} of {questions.length}
        </p>
        <h2>{q.question}</h2>
        <div className="options numbered" role="radiogroup" aria-label={q.question}>
          {q.options.map((o, i) => (
            <button type="button" role="radio" key={i} className={`option ${checked ? (i === q.correct ? 'good' : picked === i ? 'bad' : '') : ''}`} aria-checked={picked === i} disabled={checked} onClick={() => setPicked(i)}>
              {o}
            </button>
          ))}
        </div>
      </div>
      {!checked ? (
        <Dock
          actions={
            <button type="button" className="primary" disabled={picked === null} onClick={check}>
              Check
            </button>
          }
        />
      ) : (
        <Dock
          tone={ok ? 'good' : 'bad'}
          title={ok ? 'Goed zo!' : 'Not quite.'}
          actions={
            <button type="button" className="primary" autoFocus onClick={next}>
              Continue
            </button>
          }
        >
          {!ok && (
            <p>
              Answer: <strong>{q.options[q.correct]}</strong>
            </p>
          )}
        </Dock>
      )}
    </>
  );
}

export function DialogueView({ d, scene, saved, onKeep, onDone }: { d: Dialogue; /** Where the characters act it out. */ scene?: { place: Place; phone?: boolean }; onDone: (o: ContentOutcome) => void } & Kept) {
  const { adapters } = useApp();
  const [start] = useState(() => Date.now());
  const [showEn, setShowEn] = useState(false);
  const [playing, setPlaying] = useState(false);
  /** The line being spoken. */
  const [at, setAt] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [stage, setStage] = useState<'read' | 'questions'>(saved?.questions ? 'questions' : 'read');
  const voiceOf = (name: string) => d.speakers.find((s) => s.name === name)?.voice ?? 'female';
  // The ears go first, where there is a voice.
  const [hidden, setHidden] = useState(() => d.lines.every((l) => adapters.tts.available({ text: l.nl, voice: voiceOf(l.speaker), speaker: l.speaker })));
  // Changes when something else takes over: a single line, or leaving the screen.
  const run = useRef(0);
  const tts = adapters.tts;
  useEffect(
    () => () => {
      run.current++;
      tts.stop();
    },
    [tts],
  );
  const speaking = useSpeaking();
  const voices = useMemo(() => Object.fromEntries(d.speakers.map((s) => [s.name, s.voice])), [d]);
  const cast = useMemo(() => {
    const spots = d.speakers.length === 2 ? [180, 460] : [120, 320, 520];
    const start = Object.fromEntries(d.speakers.map((s, i) => [s.name, { x: spots[i]!, ...(scene?.phone && { hold: 'phone' as const }) }]));
    return stageAt({ start, lines: d.lines }, at ?? -1);
  }, [d, at, scene?.phone]);
  const lines = useRef<HTMLDivElement>(null);
  const playAll = async () => {
    const mine = ++run.current;
    setPlaying(true);
    setProblem(null);
    try {
      for (const [i, l] of d.lines.entries()) {
        if (run.current !== mine) break;
        setAt(i);
        lines.current?.children[i]?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        await adapters.tts.speak(l.nl, { voice: voiceOf(l.speaker), speaker: l.speaker });
      }
    } catch (e) {
      setProblem((e as Error).message);
      setHidden(false);
    } finally {
      if (run.current === mine) {
        setPlaying(false);
        setAt(null);
      }
    }
  };
  const stopAll = () => {
    run.current++;
    setPlaying(false);
    setAt(null);
    adapters.tts.stop();
  };
  if (stage === 'questions')
    return (
      <div className="card play">
        <Questions questions={d.questions} saved={saved} onKeep={onKeep} onDone={(s) => onDone({ score: s, durationMs: Date.now() - start, errorTags: [] })} />
      </div>
    );
  return (
    <div className="card play">
      <div className="play-body stack">
        <div>
          <h2>{d.title}</h2>
          <p className="muted">{d.setting}</p>
        </div>
        {scene && (
          <div className="act">
            <Stage place={scene.place} cast={cast} voices={voices} line={speaking} label={`${d.speakers.map((s) => s.name).join(', ')} talking`} />
          </div>
        )}
        <div className="row">
          <button type="button" onClick={() => (playing ? stopAll() : void playAll())}>
            {playing ? 'Stop' : 'Play the conversation'}
          </button>
          <button type="button" className="chip" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
            Listen first
          </button>
          <button type="button" className="chip" aria-pressed={showEn} onClick={() => setShowEn(!showEn)}>
            English
          </button>
        </div>
        {problem ? <p className="small muted">{problem}</p> : <p className="small muted">{hidden ? 'Listen first: play it and see what you catch. Then read along.' : 'Tap any word to see what it means.'}</p>}
        <div className={`dialogue${at !== null ? ' following' : ''}`} ref={lines}>
          {d.lines.map((l, i) => (
            <div className={`line${d.speakers.findIndex((s) => s.name === l.speaker) % 2 ? ' right' : ''}${at === i ? ' now' : ''}`} key={i}>
              <Portrait name={l.speaker} voice={voiceOf(l.speaker)} />
              <div className="bubble them">
                <div className="who">{l.speaker}</div>
                {hidden ? <span className="hush" role="img" aria-label="Hidden text" style={{ width: `${Math.min(16, l.nl.length / 3)}em` }} /> : <Dutch text={l.nl} />}
                {showEn && !hidden && <div className="en">{l.en}</div>}
              </div>
              <Speak text={l.nl} voice={voiceOf(l.speaker)} speaker={l.speaker} onPlay={() => run.current++} showTextOnFail={false} label="" />
            </div>
          ))}
        </div>
      </div>
      <Dock
        actions={
          hidden ? (
            <button type="button" className="primary" onClick={() => setHidden(false)}>
              Show the text
            </button>
          ) : <button type="button" className="primary" onClick={() => (stopAll(), onKeep?.({ questions: true, k: 0, right: 0 }), setStage('questions'))}>
            Answer questions
          </button>
        }
      />
    </div>
  );
}

/** Small markdown-light: *italic* Dutch examples and **bold**. */
function Md({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('*') ? <em key={i} lang="nl">{p.slice(1, -1)}</em> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

/** One block of an explanation: a paragraph, a list (lines that start with "- ") or a small table (lines that start with "|"). */
function MdBlock({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => l.trim());
  const groups: { kind: 'text' | 'list' | 'table'; lines: string[] }[] = [];
  for (const l of lines) {
    const kind = /^\s*- /.test(l) ? 'list' : /^\s*\|/.test(l) ? 'table' : 'text';
    const last = groups.at(-1);
    if (last?.kind === kind && kind !== 'text') last.lines.push(l);
    else groups.push({ kind, lines: [l] });
  }
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  return (
    <>
      {groups.map((g, i) => {
        if (g.kind === 'list')
          return (
            <ul key={i}>
              {g.lines.map((l, k) => (
                <li key={k}>
                  <Md text={l.replace(/^\s*- /, '')} />
                </li>
              ))}
            </ul>
          );
        if (g.kind === 'table') {
          const [head, ...rows] = g.lines.filter((l) => !/^[\s|:-]+$/.test(l)).map(cells);
          return (
            <table key={i} className="rule">
              <thead>
                <tr>
                  {head!.map((c, k) => (
                    <th key={k}>
                      <Md text={c} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, n) => (
                  <tr key={n}>
                    {r.map((c, k) => (
                      <td key={k}>
                        <Md text={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }
        return (
          <p key={i}>
            <Md text={g.lines[0]!} />
          </p>
        );
      })}
    </>
  );
}

export function GrammarView({ g, onDone }: { g: GrammarPoint; onDone: () => void }) {
  return (
    <div className="card play">
      <div className="play-body stack grammar">
      <span className="badge accent">Grammar</span>
      <h2>{g.title}</h2>
      {g.explanation.split(/\n\n+/).map((para, i) => (
        <MdBlock key={i} text={para} />
      ))}
      <h3>Examples</h3>
      <table>
        <tbody>
          {g.examples.map((x, i) => (
            <tr key={i}>
              <td>
                <strong>
                  <Dutch text={x.nl} />
                </strong>
                <div className="muted small">{x.en}</div>
              </td>
              <td>
                <Speak text={x.nl} label="" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Common mistakes</h3>
      <ul className="mistakes">
        {g.commonErrors.map((c, i) => (
          <li key={i}>
            <s lang="nl">{c.wrong}</s>
            <strong lang="nl">{c.right}</strong>
            <span className="muted small">{c.why}</span>
          </li>
        ))}
      </ul>
      <PersianNote text={g.fa} />
      </div>
      <Dock
        actions={
          <button type="button" className="primary" onClick={onDone}>
            Practise it
          </button>
        }
      />
    </div>
  );
}

export function ReadingView({ r, saved, onKeep, onDone }: { r: Reading; onDone: (o: ContentOutcome) => void } & Kept) {
  const [start] = useState(() => Date.now());
  const [stage, setStage] = useState<'read' | 'questions'>(saved?.questions ? 'questions' : 'read');
  const [gloss, setGloss] = useState(false);
  const text = (
    <LocalWords value={r.glossary}>
      <article className="paper">
        {r.text.split(/\n+/).map((para, i) => (
          <p key={i}>
            <Dutch text={para} />
          </p>
        ))}
      </article>
    </LocalWords>
  );
  if (stage === 'questions')
    return (
      <div className="card play">
        <details className="reread">
          <summary>Read the text again</summary>
          {text}
        </details>
        <Questions questions={r.questions} saved={saved} onKeep={onKeep} onDone={(s) => onDone({ score: s, durationMs: Date.now() - start, errorTags: [] })} />
      </div>
    );
  return (
    <div className="card play">
      <div className="play-body stack">
        <div>
          <h2>{r.title}</h2>
          <p className="small muted">Tap any word to see what it means.</p>
        </div>
        {text}
        <div className="row">
          <Speak text={r.text} label="Read aloud" showTextOnFail={false} />
          {r.glossary.length > 0 && (
            <button type="button" className="chip" aria-pressed={gloss} onClick={() => setGloss(!gloss)}>
              Word help
            </button>
          )}
        </div>
        {gloss && (
          <ul className="small">
            {r.glossary.map((x, i) => (
              <li key={i}>
                <strong lang="nl">{x.nl}</strong>: {x.en}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Dock
        actions={
          <button type="button" className="primary" onClick={() => (onKeep?.({ questions: true, k: 0, right: 0 }), setStage('questions'))}>
            Answer questions
          </button>
        }
      />
    </div>
  );
}

export function WritingView({ w, level = 'A2', saved, onKeep, onDone }: { w: WritingTask; level?: string; onDone: (o: ContentOutcome) => void } & Kept) {
  const { adapters, notice, showPersian } = useApp();
  const [start] = useState(() => Date.now());
  const [text, setText] = useState(typeof saved?.text === 'string' ? saved.text : '');
  const [busy, setBusy] = useState(false);
  const [ev, setEv] = useState<WritingEvaluation | null>(null);
  const [showModel, setShowModel] = useState(false);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const mark = async () => {
    setBusy(true);
    const r = await adapters.llm.evaluateWriting({ task: w, text, learner: { level, knownLemmas: [], showPersian } });
    if (adapters.llm.name === 'offline') notice('Writing was checked offline. Add an Anthropic key in Settings for full marking.');
    setEv(r);
    setBusy(false);
  };
  return (
    <div className="card play">
      <div className="play-body stack">
      <span className="badge accent">Writing, {w.register}</span>
      <p className="big">{w.prompt}</p>
      {w.promptNl && <p lang="nl">{w.promptNl}</p>}
      <ul>
        {w.contentPoints.map((c, i) => (
          <li key={i}>{c}</li>
        ))}
      </ul>
      <textarea lang="nl" aria-label="Your text" value={text} disabled={!!ev} onChange={(e) => (setText(e.target.value), onKeep?.({ text: e.target.value.slice(0, 6000) }))} spellCheck={false} />
      <p className={`small ${words < w.minWords || words > w.maxWords ? 'muted' : ''}`}>
        {words} words (aim for {w.minWords} to {w.maxWords})
      </p>
      {ev && (
        <div className="stack">
          <div className={`feedback ${totalScore(ev) >= PASS_MARK ? 'good' : 'warn'}`}>
            <p>
              <strong>{Math.round(totalScore(ev) * 20)}/20</strong> · about {ev.cefr}
            </p>
            <table className="small">
              <tbody>
                {RUBRIC_CRITERIA.map((c) => (
                  <tr key={c}>
                    <td>{c}</td>
                    <td>{'●'.repeat(ev.scores[c])}{'○'.repeat(4 - ev.scores[c])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>{ev.summary}</p>
            {ev.corrections.length > 0 && (
              <ul>
                {ev.corrections.map((c, i) => (
                  <li key={i}>
                    <s>{c.original}</s> → <strong>{c.corrected}</strong> <span className="muted">{c.explanation}</span>
                  </li>
                ))}
              </ul>
            )}
            {ev.correctedText && ev.correctedText !== text && (
              <details>
                <summary>Corrected text</summary>
                <p lang="nl" style={{ whiteSpace: 'pre-wrap' }}>{ev.correctedText}</p>
              </details>
            )}
          </div>
          <button type="button" className="chip" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>
            Model answer
          </button>
          {showModel && <p lang="nl" className="card soft" style={{ whiteSpace: 'pre-wrap' }}>{w.modelAnswer}</p>}
        </div>
      )}
      </div>
      <Dock
        actions={
          ev ? (
            <button type="button" className="primary" onClick={() => onDone({ score: totalScore(ev), durationMs: Date.now() - start, errorTags: ev.corrections.map((c) => c.tag) })}>
              Continue
            </button>
          ) : (
            <button type="button" className="primary" disabled={busy || words < 3} onClick={() => void mark()}>
              {busy ? 'Marking…' : 'Mark my text'}
            </button>
          )
        }
      />
    </div>
  );
}

/** A role as written in the course, ready to stand in a sentence. */
const bare = (role: string) => role.replace(/\.$/, '').replace(/^(You are|The|An?) /, (w) => (w === 'You are ' ? '' : w.toLowerCase()));

type Turn = { role: 'partner' | 'learner'; text: string; en?: string; correction?: RoleplayTurn['correction'] };
interface KeptTalk {
  history: Turn[];
  goals: number[];
  errors: string[];
  done: boolean;
}

export function RoleplayView({ rp, level = 'A2', me = '', saved, onKeep, onDone }: { rp: Roleplay; level?: string; /** The learner's name, for their portrait. */ me?: string; onDone: (o: ContentOutcome) => void } & Kept) {
  // Kept after each answer of the other part, so a conversation always resumes at your turn.
  const kept = Array.isArray(saved?.history) ? (saved as unknown as KeptTalk) : null;
  const { adapters, showPersian } = useApp();
  const partner = rolePartner(rp);
  const [start] = useState(() => Date.now());
  const [history, setHistory] = useState<Turn[]>(kept?.history ?? []);
  const [goals, setGoals] = useState<number[]>(kept?.goals ?? []);
  const [done, setDone] = useState(kept?.done ?? false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEn, setShowEn] = useState(false);
  const [errors, setErrors] = useState<string[]>(kept?.errors ?? []);
  const turnNo = history.filter((h) => h.role === 'learner').length;
  const scriptHint = rp.script[turnNo - (history.at(-1)?.role === 'partner' ? 0 : 1)]?.hintEn;

  const next = async (h: typeof history) => {
    setBusy(true);
    const t = await adapters.llm.roleplayTurn({ roleplay: rp, history: h.map(({ role, text }) => ({ role, text })), learner: { level, knownLemmas: [], showPersian } });
    const withCorrection = t.correction && h.length ? h.map((x, i) => (i === h.length - 1 ? { ...x, correction: t.correction } : x)) : h;
    const now: KeptTalk = {
      history: [...withCorrection, { role: 'partner', text: t.reply, en: t.replyEn }],
      goals: t.goalsMet,
      errors: t.correction ? [...errors, t.correction.tag] : errors,
      done: t.done || withCorrection.filter((x) => x.role === 'learner').length >= 12,
    };
    setErrors(now.errors);
    setHistory(now.history);
    setGoals(now.goals);
    setDone(now.done);
    onKeep?.({ ...now });
    setBusy(false);
    void adapters.tts.speak(t.reply, partner).catch(() => {});
  };

  const send = (text: string) => {
    if (!text.trim()) return;
    const h = [...history, { role: 'learner' as const, text: text.trim() }];
    setHistory(h);
    setInput('');
    void next(h);
  };

  return (
    <div className="card play">
      <div className="play-body stack">
        <div>
          <h2>{rp.setting}</h2>
          <p className="muted">
            Your part: {bare(rp.learnerRole)}. The other part: {bare(rp.partnerRole)}
            {adapters.llm.name === 'anthropic' ? ', played by Claude.' : '.'}
          </p>
        </div>
        <ul className="goals">
          {rp.goals.map((g, i) => (
            <li key={i} className={goals.includes(i) ? 'met' : ''}>
              {g}
              {goals.includes(i) && <span className="sr-only"> (done)</span>}
            </li>
          ))}
        </ul>
        {history.length > 0 && (
          <>
            <div className="dialogue" aria-live="polite">
              {history.map((h, i) => (
                <div key={i} className={`line${h.role === 'partner' ? '' : ' right'}`}>
                  <Portrait name={h.role === 'partner' ? partner.speaker : me} voice={partner.voice} />
                  <div className={`bubble ${h.role === 'partner' ? 'them' : 'me'}`}>
                    {h.role === 'partner' ? <Dutch text={h.text} /> : <span lang="nl">{h.text}</span>}
                    {showEn && h.en && <div className="en">{h.en}</div>}
                    {h.correction && (
                      <div className="small">
                        <s>{h.correction.original}</s> <strong>{h.correction.corrected}</strong> <span className="muted">{h.correction.explanation}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {busy && <span className="hush" aria-label="Your partner is answering" role="img" style={{ width: '4em' }} />}
            </div>
            <div className="row">
              <button type="button" className="chip" aria-pressed={showEn} onClick={() => setShowEn(!showEn)}>
                English
              </button>
              {scriptHint && !done && <span className="small muted">Idea: {scriptHint}</span>}
            </div>
          </>
        )}
        {history.length > 0 && !done && <SpeechInput onResult={(r) => setInput(r.text)} />}
      </div>
      <Dock
        actions={
          history.length === 0 ? (
            <button type="button" className="primary" disabled={busy} onClick={() => void next([])}>
              Start
            </button>
          ) : done ? (
            <button type="button" className="primary" onClick={() => onDone({ score: Math.max(0.3, goals.length / rp.goals.length - errors.length * 0.05), durationMs: Date.now() - start, errorTags: errors })}>
              Finish
            </button>
          ) : (
            <>
              <input type="text" lang="nl" aria-label="Your reply" placeholder="Your reply" value={input} disabled={busy} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(input)} style={{ flex: 1 }} />
              <button type="button" className="primary" disabled={busy || !input.trim()} onClick={() => send(input)}>
                Send
              </button>
            </>
          )
        }
      />
    </div>
  );
}
