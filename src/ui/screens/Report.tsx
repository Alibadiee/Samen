import { useState } from 'react';
import type { MonthlyReview } from '../../adapters/llm';
import { GRAMMAR_TAGS, type GrammarTag } from '../../content/taxonomy';
import { localDay } from '../../core/days';
import { profileStreak } from '../../core/fold';
import { describeSkill } from '../../learn/readiness';
import { weakTagScores } from '../../app/learning';
import { ProgressBar, SkillRadar } from '../components/bits';
import { Calendar } from '../street/Week';
import { useApp } from '../context';
import { useLive } from '../useService';

export function Report() {
  const { learning, profileId, adapters, showPersian, notice, go } = useApp();
  const [now] = useState(() => Date.now());
  const data = useLive(async (s) => ({ state: await s.profileState(profileId), report: await learning.report(profileId) }), [profileId]);
  const [review, setReview] = useState<MonthlyReview | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const { state, report } = data;
  const tz = -new Date(now).getTimezoneOffset();
  const last30 = Array.from({ length: 30 }, (_, k) => localDay(now - (29 - k) * 86_400_000, tz));
  const minutes30 = last30.reduce((n, d) => n + (state.minutesByDay[d] ?? 0), 0);
  const days30 = last30.filter((d) => state.practisedDays.has(d)).length;
  const weak = weakTagScores(state, now);
  const streak = profileStreak(state, localDay(now, tz));

  const monthly = async () => {
    setBusy(true);
    const stats = `${days30} of the last 30 days practised, ${Math.round(minutes30)} minutes, ${state.xpTotal} XP total, units passed: ${report.unitsPassed.length}, known words: ${report.knownWords}/${report.totalWords}. Skills: ${report.skills.map((s) => `${s.skill} ${s.level}${s.accuracy !== undefined ? ` (${Math.round(s.accuracy * 100)}% right)` : ''}`).join(', ')}.`;
    const r = await adapters.llm.monthlyReview({ learnerName: state.settings.displayName, stats, errorTags: weak, learner: { level: report.skills.find((s) => s.skill === 'grammar')!.level, knownLemmas: [], showPersian } });
    if (adapters.llm.name === 'offline') notice('This is the offline summary. Add an Anthropic key for a written review.');
    setReview(r);
    setBusy(false);
  };

  return (
    <section className="stack">
      <h1>Progress</h1>
      <div className="finish-facts">
        <div>
          <strong>{streak.current}</strong>
          <span>days in a row (best {streak.longest})</span>
        </div>
        <div>
          <strong>{state.xpTotal}</strong>
          <span>XP</span>
        </div>
        <div>
          <strong>{report.knownWords}</strong>
          <span>words you know well</span>
        </div>
        <div>
          <strong>{report.unitsPassed.length}</strong>
          <span>of {learning.units.length} units passed</span>
        </div>
      </div>
      <div className="card stack">
        <h2>Your evenings</h2>
        <Calendar state={state} today={localDay(now, tz)} />
      </div>
      <div className="grid">
        <div className="card center">
          <SkillRadar values={report.skills} />
        </div>
        <div className="card stack">
          <h2>B1 readiness: {report.b1Readiness}%</h2>
          <ProgressBar value={report.b1Readiness / 100} label="B1 readiness" />
          <p className="small muted">Combines your skill levels (50%), known words (30%) and units passed (20%). B1 here means ready for Staatsexamen NT2 programme I.</p>
          <p>
            Last 30 days: {days30} days, {Math.round(minutes30)} minutes
          </p>
        </div>
      </div>
      <div className="card">
        <h2>Skills</h2>
        <ul>
          {report.skills.map((s) => (
            <li key={s.skill}>
              {describeSkill(s)}
              {s.accuracy !== undefined && <span className="small muted"> · {Math.round(s.accuracy * 100)}% right over {s.attempts} answers</span>}
            </li>
          ))}
        </ul>
        {report.strongest && report.weakest && (
          <p className="small">
            Strongest: <strong>{report.strongest}</strong> · needs most work: <strong>{report.weakest}</strong>
          </p>
        )}
      </div>
      <div className="card">
        <div className="between">
          <h2>Mistake patterns (last 30 days)</h2>
          <button type="button" onClick={() => go({ name: 'trouble' })}>
            Practise trouble words
          </button>
        </div>
        {Object.keys(weak).length === 0 ? (
          <p className="muted">No repeated mistakes right now.</p>
        ) : (
          <table>
            <tbody>
              {Object.entries(weak)
                .sort((a, b) => b[1] - a[1])
                .map(([t, n]) => (
                  <tr key={t}>
                    <td>{GRAMMAR_TAGS[t as GrammarTag] ?? t}</td>
                    <td>{n}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="card stack">
        <h2>Monthly review</h2>
        {!review ? (
          <button type="button" disabled={busy} onClick={() => void monthly()}>
            {busy ? 'Writing your review…' : 'Write my monthly review'}
          </button>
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
    </section>
  );
}
