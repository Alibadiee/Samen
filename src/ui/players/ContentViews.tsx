import { useEffect, useRef, useState } from 'react';
import type { Dialogue, GrammarPoint, Reading, Roleplay, WritingTask } from '../../content/schema';
import type { RoleplayTurn, WritingEvaluation } from '../../adapters/llm';
import { totalScore } from '../../adapters/llm';
import { PASS_MARK, RUBRIC_CRITERIA } from '../../adapters/rubric';
import { PersianNote, Speak } from '../components/bits';
import { SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import { Portrait } from '../street/Portrait';

export interface ContentOutcome {
  score: number;
  durationMs: number;
  errorTags: string[];
}

type Question = { id: string; question: string; options: string[]; correct: number };

/** Multiple-choice questions after a dialogue or reading. */
function Questions({ questions, onDone }: { questions: Question[]; onDone: (score: number) => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(questions.map(() => null));
  const [checked, setChecked] = useState(false);
  const right = questions.filter((q, i) => answers[i] === q.correct).length;
  return (
    <div className="stack">
      <h3>Questions</h3>
      {questions.map((q, i) => (
        <fieldset key={q.id}>
          <legend>{q.question}</legend>
          <div className="options">
            {q.options.map((o, k) => (
              <button
                type="button"
                key={k}
                className={`option ${checked ? (k === q.correct ? 'good' : answers[i] === k ? 'bad' : '') : ''}`}
                aria-pressed={answers[i] === k}
                disabled={checked}
                onClick={() => setAnswers(answers.map((a, x) => (x === i ? k : a)))}
              >
                {o}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      {!checked ? (
        <button type="button" className="primary" disabled={answers.includes(null)} onClick={() => setChecked(true)}>
          Check answers
        </button>
      ) : (
        <div className={`feedback ${right === questions.length ? 'good' : 'warn'}`}>
          {right} of {questions.length} right.
          <div className="row">
            <button type="button" className="primary" autoFocus onClick={() => onDone(right / questions.length)}>
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const VOICE: Record<string, 'female' | 'male'> = {};

export function DialogueView({ d, onDone }: { d: Dialogue; onDone: (o: ContentOutcome) => void }) {
  const { adapters } = useApp();
  const [start] = useState(() => Date.now());
  const [showEn, setShowEn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [stage, setStage] = useState<'read' | 'questions'>('read');
  const voiceOf = (name: string) => d.speakers.find((s) => s.name === name)?.voice ?? VOICE[name] ?? 'female';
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
  const playAll = async () => {
    const mine = ++run.current;
    setPlaying(true);
    try {
      for (const l of d.lines) {
        if (run.current !== mine) break;
        await adapters.tts.speak(l.nl, { voice: voiceOf(l.speaker), speaker: l.speaker });
      }
    } catch {
      // Speak buttons on each line show the reason.
    } finally {
      setPlaying(false);
    }
  };
  if (stage === 'questions') return <div className="card"><Questions questions={d.questions} onDone={(s) => onDone({ score: s, durationMs: Date.now() - start, errorTags: [] })} /></div>;
  return (
    <div className="card stack">
      <h2>{d.title}</h2>
      <p className="muted">{d.setting}</p>
      <div className="row">
        <button type="button" onClick={() => void playAll()} disabled={playing}>
          Play the conversation
        </button>
        <button type="button" className="chip" aria-pressed={showEn} onClick={() => setShowEn(!showEn)}>
          English
        </button>
        {playing && (
          <button type="button" className="ghost" onClick={() => adapters.tts.stop()}>
            Stop
          </button>
        )}
      </div>
      <div className="dialogue">
        {d.lines.map((l, i) => (
          <div className={`line${d.speakers.findIndex((s) => s.name === l.speaker) % 2 ? ' right' : ''}`} key={i}>
            <Portrait name={l.speaker} voice={voiceOf(l.speaker)} />
            <div className="bubble them">
              <div className="who">{l.speaker}</div>
              <span lang="nl">{l.nl}</span>
              {showEn && <div className="en">{l.en}</div>}
            </div>
            <Speak text={l.nl} voice={voiceOf(l.speaker)} speaker={l.speaker} onPlay={() => run.current++} label="" />
          </div>
        ))}
      </div>
      <button type="button" className="primary" onClick={() => setStage('questions')}>
        Answer questions
      </button>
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

export function GrammarView({ g, onDone }: { g: GrammarPoint; onDone: () => void }) {
  return (
    <div className="card stack">
      <span className="badge accent">Grammar</span>
      <h2>{g.title}</h2>
      {g.explanation.split(/\n\n+/).map((para, i) => (
        <p key={i}>
          <Md text={para} />
        </p>
      ))}
      <h3>Examples</h3>
      <table>
        <tbody>
          {g.examples.map((x, i) => (
            <tr key={i}>
              <td lang="nl">
                <strong>{x.nl}</strong>
              </td>
              <td className="muted">{x.en}</td>
              <td>
                <Speak text={x.nl} label="" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Common mistakes</h3>
      <ul>
        {g.commonErrors.map((c, i) => (
          <li key={i}>
            <s>{c.wrong}</s> → <strong>{c.right}</strong> <span className="muted">{c.why}</span>
          </li>
        ))}
      </ul>
      <PersianNote text={g.fa} />
      <button type="button" className="primary" onClick={onDone}>
        Practise it
      </button>
    </div>
  );
}

export function ReadingView({ r, onDone }: { r: Reading; onDone: (o: ContentOutcome) => void }) {
  const [start] = useState(() => Date.now());
  const [stage, setStage] = useState<'read' | 'questions'>('read');
  const [gloss, setGloss] = useState(false);
  return (
    <div className="card stack">
      <div className="between">
        <h2>{r.title}</h2>
        <span className="badge">{r.genre}</span>
      </div>
      <div lang="nl" style={{ whiteSpace: 'pre-wrap', fontSize: '1.08rem' }}>
        {r.text}
      </div>
      <div className="row">
        <Speak text={r.text} label="Read aloud" />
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
      {stage === 'read' ? (
        <button type="button" className="primary" onClick={() => setStage('questions')}>
          Answer questions
        </button>
      ) : (
        <Questions questions={r.questions} onDone={(s) => onDone({ score: s, durationMs: Date.now() - start, errorTags: [] })} />
      )}
    </div>
  );
}

export function WritingView({ w, onDone }: { w: WritingTask; onDone: (o: ContentOutcome) => void }) {
  const { adapters, notice, showPersian } = useApp();
  const [start] = useState(() => Date.now());
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [ev, setEv] = useState<WritingEvaluation | null>(null);
  const [showModel, setShowModel] = useState(false);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const mark = async () => {
    setBusy(true);
    const r = await adapters.llm.evaluateWriting({ task: w, text, learner: { level: 'A2', knownLemmas: [], showPersian } });
    if (adapters.llm.name === 'offline') notice('Writing was checked offline. Add an Anthropic key in Settings for full marking.');
    setEv(r);
    setBusy(false);
  };
  return (
    <div className="card stack">
      <span className="badge accent">Writing · {w.register}</span>
      <p className="big">{w.prompt}</p>
      {w.promptNl && <p lang="nl">{w.promptNl}</p>}
      <ul>
        {w.contentPoints.map((c, i) => (
          <li key={i}>{c}</li>
        ))}
      </ul>
      <textarea lang="nl" aria-label="Your text" value={text} disabled={!!ev} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <p className={`small ${words < w.minWords || words > w.maxWords ? 'muted' : ''}`}>
        {words} words (aim for {w.minWords} to {w.maxWords})
      </p>
      {!ev ? (
        <div className="row">
          <button type="button" className="primary" disabled={busy || words < 3} onClick={() => void mark()}>
            {busy ? 'Marking…' : 'Mark my text'}
          </button>
        </div>
      ) : (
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
          <button type="button" className="primary" onClick={() => onDone({ score: totalScore(ev), durationMs: Date.now() - start, errorTags: ev.corrections.map((c) => c.tag) })}>
            Continue
          </button>
        </div>
      )}
    </div>
  );
}

export function RoleplayView({ rp, onDone }: { rp: Roleplay; onDone: (o: ContentOutcome) => void }) {
  const { adapters, showPersian } = useApp();
  const [start] = useState(() => Date.now());
  const [history, setHistory] = useState<{ role: 'partner' | 'learner'; text: string; en?: string; correction?: RoleplayTurn['correction'] }[]>([]);
  const [goals, setGoals] = useState<number[]>([]);
  const [done, setDone] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEn, setShowEn] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const turnNo = history.filter((h) => h.role === 'learner').length;
  const scriptHint = rp.script[turnNo - (history.at(-1)?.role === 'partner' ? 0 : 1)]?.hintEn;

  const next = async (h: typeof history) => {
    setBusy(true);
    const t = await adapters.llm.roleplayTurn({ roleplay: rp, history: h.map(({ role, text }) => ({ role, text })), learner: { level: 'A2', knownLemmas: [], showPersian } });
    const withCorrection = t.correction && h.length ? h.map((x, i) => (i === h.length - 1 ? { ...x, correction: t.correction } : x)) : h;
    if (t.correction) setErrors((e) => [...e, t.correction!.tag]);
    setHistory([...withCorrection, { role: 'partner', text: t.reply, en: t.replyEn }]);
    setGoals(t.goalsMet);
    setDone(t.done || withCorrection.filter((x) => x.role === 'learner').length >= 12);
    setBusy(false);
    void adapters.tts.speak(t.reply).catch(() => {});
  };

  const send = (text: string) => {
    if (!text.trim()) return;
    const h = [...history, { role: 'learner' as const, text: text.trim() }];
    setHistory(h);
    setInput('');
    void next(h);
  };

  return (
    <div className="card stack">
      <span className="badge accent">Roleplay {adapters.llm.name === 'anthropic' ? '· with Claude' : '· scripted'}</span>
      <p>{rp.setting}</p>
      <p className="small">
        You: <strong>{rp.learnerRole}</strong> · Partner: {rp.partnerRole}
      </p>
      <ul className="small">
        {rp.goals.map((g, i) => (
          <li key={i}>{goals.includes(i) ? <s>{g}</s> : g}</li>
        ))}
      </ul>
      {history.length === 0 ? (
        <button type="button" className="primary" disabled={busy} onClick={() => void next([])}>
          Start
        </button>
      ) : (
        <>
          <div className="chat" aria-live="polite">
            {history.map((h, i) => (
              <div key={i} className={`bubble ${h.role === 'partner' ? 'them' : 'me'}`}>
                <span lang="nl">{h.text}</span>
                {showEn && h.en && <div className="small muted">{h.en}</div>}
                {h.correction && (
                  <div className="small">
                    <s>{h.correction.original}</s> → <strong>{h.correction.corrected}</strong> <span className="muted">{h.correction.explanation}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="row">
            <button type="button" className="chip" aria-pressed={showEn} onClick={() => setShowEn(!showEn)}>
              English
            </button>
            {scriptHint && !done && <span className="small muted">Idea: {scriptHint}</span>}
          </div>
          {!done ? (
            <div className="stack">
              <div className="row">
                <input type="text" lang="nl" aria-label="Your reply" value={input} disabled={busy} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(input)} style={{ flex: 1 }} />
                <button type="button" className="primary" disabled={busy || !input.trim()} onClick={() => send(input)}>
                  Send
                </button>
              </div>
              <SpeechInput onResult={(r) => setInput(r.text)} />
            </div>
          ) : (
            <button type="button" className="primary" onClick={() => onDone({ score: Math.max(0.3, goals.length / rp.goals.length - errors.length * 0.05), durationMs: Date.now() - start, errorTags: errors })}>
              Finish
            </button>
          )}
        </>
      )}
    </div>
  );
}


