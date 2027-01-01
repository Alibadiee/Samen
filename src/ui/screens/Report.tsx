import { useState } from 'react';
import { weakTagScores } from '../../app/learning';
import type { MonthlyReview } from '../../adapters/llm';
import type { Unit } from '../../content/schema';
import { GRAMMAR_TAGS, type GrammarTag } from '../../content/taxonomy';
import { localDay } from '../../core/days';
import { profileStreak } from '../../core/fold';
import { canDoReport, canDoText } from '../../learn/canDo';
import { describeSkill } from '../../learn/readiness';
import { ProgressBar, SkillRadar } from '../components/bits';
import { useApp } from '../context';
import { Calendar } from '../street/Week';
import { useLive } from '../useService';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Fewer trouble words than this are not worth a round of their own. */
const ENOUGH_TROUBLE = 3;

function CanDoList({ unit, done = true }: { unit: Unit; done?: boolean }) {
  return (
    <ul className={`can-do${done ? '' : ' later'}`}>
      {unit.canDo.map((c) => (
        <li key={c.id}>{canDoText(c.text)}</li>
      ))}
    </ul>
  );
}

/** Progress: what you can do in Dutch now, what comes next, and the numbers for who wants them. */
export function Report() {
  const { learning, profileId, adapters, showPersian, go } = useApp();
  const [now] = useState(() => Date.now());
  const data = useLive(
    async (s) => ({ state: await s.profileState(profileId), report: await learning.report(profileId), trouble: (await learning.tonight(profileId)).leeches.length }),
    [profileId],
  );
  const [review, setReview] = useState<MonthlyReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!data) return null;
  const { state, report, trouble } = data;
  const tz = -new Date(now).getTimezoneOffset();
  const today = localDay(now, tz);
  const last30 = Array.from({ length: 30 }, (_, k) => localDay(now - (29 - k) * 86_400_000, tz));
  const minutes30 = Math.round(last30.reduce((n, d) => n + (state.minutesByDay[d] ?? 0), 0));
  const days30 = last30.filter((d) => state.practisedDays.has(d)).length;
  const weak = weakTagScores(state, now);
  const slips = Object.entries(weak)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => GRAMMAR_TAGS[t as GrammarTag] ?? t);
  const streak = profileStreak(state, today);
  const { done, skipped, next } = canDoReport(learning.units, state);
  const [latest, ...older] = done;

  const monthly = async () => {
    setBusy(true);
    setFailed(false);
    const stats = `${days30} of the last 30 days practised, ${minutes30} minutes, ${state.xpTotal} XP total, units passed: ${report.unitsPassed.length}, known words: ${report.knownWords}/${report.totalWords}. Skills: ${report.skills.map((s) => `${s.skill} ${s.level}${s.accuracy !== undefined ? ` (${Math.round(s.accuracy * 100)}% right)` : ''}`).join(', ')}.`;
    try {
      setReview(await adapters.llm.monthlyReview({ learnerName: state.settings.displayName, stats, errorTags: weak, learner: { level: report.skills.find((s) => s.skill === 'grammar')!.level, knownLemmas: [], showPersian } }));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="stack progress-page">
      <h1>Progress</h1>

      {latest && (
        <div className="card stack">
          <h2>You can now</h2>
          <CanDoList unit={latest} />
          {older.length > 0 && (
            <details>
              <summary>And what you learned in {plural(older.length, 'earlier house')}</summary>
              {older.map((u) => (
                <div key={u.id}>
                  <h3>{u.title}</h3>
                  <CanDoList unit={u} />
                </div>
              ))}
            </details>
          )}
        </div>
      )}

      {next && (
        <div className="card stack">
          <h2>{latest ? 'Coming next' : 'When your first house is lit, you can'}</h2>
          <p>
            House {next.unit.number}, {next.unit.title}. {next.done} of {plural(next.lessons, 'lesson')} done.
          </p>
          <ProgressBar value={next.done / next.lessons} label="Lessons done in this house" />
          <CanDoList unit={next.unit} done={false} />
          <div className="row">
            <button type="button" className="primary" onClick={() => go({ name: 'home' })}>
              Go to tonight
            </button>
          </div>
        </div>
      )}
      {skipped.length > 0 && <p className="muted">Your placement test skipped {plural(skipped.length, 'house')}: you could do that already.</p>}

      {(trouble >= ENOUGH_TROUBLE || slips.length > 0) && (
        <div className="card stack">
          <h2>Worth some practice</h2>
          {slips.length > 0 && <p>Most slips this month: {slips.join(', ')}. Your evenings bring these back by themselves.</p>}
          {trouble >= ENOUGH_TROUBLE && (
            <div className="between">
              <p>{trouble} words keep slipping away.</p>
              <button type="button" onClick={() => go({ name: 'trouble' })}>
                Practise trouble words
              </button>
            </div>
          )}
        </div>
      )}

      <div className="card stack">
        <h2>Your evenings</h2>
        <div className="finish-facts">
          <div>
            <strong>{streak.current}</strong>
            <span>{streak.current === 1 ? 'day' : 'days'} in a row</span>
          </div>
          <div>
            <strong>{days30}</strong>
            <span>of the last 30 days</span>
          </div>
          <div>
            <strong>{report.knownWords}</strong>
            <span>words you know well</span>
          </div>
        </div>
        <Calendar state={state} today={today} />
      </div>

      <details className="card">
        <summary>All the numbers, and how far B1 is</summary>
        <div className="grid">
          <div className="center">
            <SkillRadar values={report.skills} />
          </div>
          <div className="stack">
            <h2>{report.b1Readiness}% of the way to B1</h2>
            <ProgressBar value={report.b1Readiness / 100} label="The way to B1" />
            <p className="small muted">Counts your skill levels for half, known words for 30% and unit tests for 20%. B1 here means ready for Staatsexamen NT2 programme I.</p>
            <p>
              {plural(minutes30, 'minute')} in the last 30 days, {state.xpTotal} XP in all. Longest row: {plural(streak.longest, 'day')}. Unit tests passed: {report.unitsPassed.length} of {learning.units.length}.
            </p>
          </div>
        </div>
        <ul>
          {report.skills.map((s) => (
            <li key={s.skill}>
              {describeSkill(s)}
              {s.accuracy !== undefined && (
                <span className="small muted">
                  {' '}
                  · {Math.round(s.accuracy * 100)}% right over {s.attempts} answers
                </span>
              )}
            </li>
          ))}
        </ul>
      </details>

      {adapters.llm.name === 'anthropic' && (
        <div className="card stack">
          <h2>Monthly review</h2>
          {!review ? (
            <>
              <button type="button" disabled={busy} onClick={() => void monthly()}>
                {busy ? 'Writing your review…' : 'Write my monthly review'}
              </button>
              {failed && <p role="alert">That did not work. Please try again in a moment.</p>}
            </>
          ) : (
            <div className="stack">
              <p>{review.summary}</p>
              {review.strengths.length > 0 && (
                <>
                  <h3>Going well</h3>
                  <ul>{review.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </>
              )}
              {review.focus.length > 0 && (
                <>
                  <h3>Focus</h3>
                  <ul>
                    {review.focus.map((f, i) => (
                      <li key={i}>
                        <strong>{GRAMMAR_TAGS[f.tag]}</strong>: {f.why} {f.howToPractise}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h3>Next month</h3>
              <ul>{review.nextMonthPlan.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
