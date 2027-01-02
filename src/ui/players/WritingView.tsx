import { useEffect, useRef, useState } from 'react';
import type { WritingEvaluation } from '../../adapters/llm';
import { totalScore } from '../../adapters/llm';
import { PASS_MARK, RUBRIC_CRITERIA } from '../../adapters/rubric';
import type { WritingTask } from '../../content/schema';
import { proofread, type Edit } from '../../learn/proofread';
import { writingScore } from '../../learn/writing';
import { Listen } from '../components/bits';
import { Dock } from '../components/Dock';
import { EditList, Marks } from '../components/Marks';
import { useApp } from '../context';
import type { ContentOutcome, Kept } from './ContentViews';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * Write a text, see what to change, put it right, and compare it with one that is good. Without a key for Claude the rules in
 * proofread.ts look for the most common mistakes, the learner says what is in the text, and no marks are made up.
 */
export function WritingView({ w, level = 'A2', saved, onKeep, onDone }: { w: WritingTask; level?: string; onDone: (o: ContentOutcome) => void } & Kept) {
  const { learning, adapters, showPersian } = useApp();
  const [start] = useState(() => Date.now());
  const [text, setText] = useState(typeof saved?.text === 'string' ? saved.text : '');
  const [busy, setBusy] = useState(false);
  const [ev, setEv] = useState<WritingEvaluation | null>(null);
  const [edits, setEdits] = useState<Edit[] | null>(null);
  /** What the first version had wrong: that is what comes back for practice. */
  const [first, setFirst] = useState<Edit[] | null>(null);
  /** What to put right, while the text is open again. */
  const [tips, setTips] = useState<Edit[] | null>(null);
  const [has, setHas] = useState<number[]>([]);
  const [showModel, setShowModel] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const report = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (edits) report.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [edits]);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const offline = adapters.llm.name === 'offline';
  const done = !!ev || !!edits;
  const mark = async () => {
    if (offline) {
      const found = proofread(learning.units, text, w.register);
      setEdits(found);
      setFirst(first ?? found);
      setTips(null);
      return;
    }
    setBusy(true);
    setEv(await adapters.llm.evaluateWriting({ task: w, text, learner: { level, knownLemmas: [], showPersian } }));
    setBusy(false);
  };
  const finish = () => {
    const durationMs = Date.now() - start;
    if (ev) return onDone({ score: totalScore(ev), durationMs, errorTags: ev.corrections.map((c) => c.tag) });
    const slips = first!.filter((e) => !e.maybe);
    onDone({ score: writingScore({ words, minWords: w.minWords, slips: edits!.filter((e) => !e.maybe).length, has: has.length, points: w.contentPoints.length }), durationMs, errorTags: slips.map((e) => e.tag) });
  };
  const sure = edits?.filter((e) => !e.maybe) ?? [];
  return (
    <div className="card play">
      <div className="play-body stack">
        <span className="badge accent">Writing, {w.register}</span>
        <p className="big">{w.prompt}</p>
        {w.promptNl && <p lang="nl">{w.promptNl}</p>}
        {!edits && !tips && (
          <ul>
            {w.contentPoints.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        )}
        {tips && tips.length > 0 && <EditList edits={tips} />}
        {!edits && (
          <>
            <textarea ref={field} lang="nl" aria-label="Your text" value={text} disabled={done} onChange={(e) => (setText(e.target.value), onKeep?.({ text: e.target.value.slice(0, 6000) }))} spellCheck={false} />
            <p className={`small ${words < w.minWords || words > w.maxWords ? 'muted' : ''}`}>
              {words} words (aim for {w.minWords} to {w.maxWords})
            </p>
          </>
        )}
        {edits && (
          <div className="stack" ref={report} role="status">
            <div className={`feedback ${sure.length ? 'warn' : 'good'}`}>
              <p>
                <strong>{sure.length ? `${plural(sure.length, 'thing')} to change` : first!.some((e) => !e.maybe) ? 'You put it right.' : 'No common mistakes found.'}</strong>
              </p>
              <p className="marked">
                <Marks text={text} edits={edits} />
              </p>
              {edits.length > 0 && <EditList edits={edits} />}
              <p className="small muted">This looks for the most common mistakes, not for all of them.{words < w.minWords && ` Your text has ${words} words; ${w.minWords} is the aim.`}</p>
            </div>
            <fieldset className="in-text">
              <legend>What is in your text?</legend>
              {w.contentPoints.map((c, i) => (
                <label key={i} className="row">
                  <input type="checkbox" checked={has.includes(i)} onChange={() => setHas(has.includes(i) ? has.filter((x) => x !== i) : [...has, i])} />
                  <span>{c}</span>
                </label>
              ))}
            </fieldset>
            <div className="card soft">
              <h3>One way to write it</h3>
              <Listen text={w.modelAnswer} />
              <p className="small muted">Is there a sentence you would like to use yourself?</p>
              <p lang="nl" style={{ whiteSpace: 'pre-wrap' }}>
                {w.modelAnswer}
              </p>
            </div>
          </div>
        )}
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
          done ? (
            <>
              {edits && (
                <button
                  type="button"
                  className={sure.length ? '' : 'ghost'}
                  onClick={() => {
                    setTips(edits);
                    setEdits(null);
                    setTimeout(() => field.current?.focus(), 0);
                  }}
                >
                  {sure.length ? 'Put it right myself' : 'Change something'}
                </button>
              )}
              <button type="button" className="primary" onClick={finish}>
                Continue
              </button>
            </>
          ) : (
            <button type="button" className="primary" disabled={busy || words < 3} onClick={() => void mark()}>
              {busy ? 'Marking…' : offline ? 'Check my text' : 'Mark my text'}
            </button>
          )
        }
      />
    </div>
  );
}
