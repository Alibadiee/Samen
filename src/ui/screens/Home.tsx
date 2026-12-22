import { useState } from 'react';
import { weakTagScores } from '../../app/learning';
import { GRAMMAR_TAGS, type GrammarTag } from '../../content/taxonomy';
import { localDay } from '../../core/days';
import { coupleStreak, profileStreak } from '../../core/fold';
import { nextLesson } from '../../learn/planner';
import { describeSkill } from '../../learn/readiness';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { COOP_INFO } from '../../learn/coop';
import { useOpenGame } from '../useOpenGame';
import { useLive } from '../useService';
import { ConflictCenter } from './ConflictCenter';
import { statusLabel } from './SyncSettings';

export function Home() {
  const { learning, profileId, go, service } = useApp();
  const [now] = useState(() => Date.now());
  const tz = -new Date(now).getTimezoneOffset();
  const today = localDay(now, tz);
  const [minutes, setMinutes] = useState<number | null>(null);
  const data = useLive(
    async (s) => {
      const state = await s.profileState(profileId);
      const others = await Promise.all((await s.profiles()).filter((p) => p.profileId !== profileId).map((p) => s.profileState(p.profileId)));
      const report = await learning.report(profileId);
      const { plan } = await learning.plan(profileId);
      return { state, others, report, plan };
    },
    [profileId],
  );
  const open = useOpenGame(profileId, 15_000);
  if (!data) return <p>Loading…</p>;
  const { state, others, report, plan } = data;
  const streak = profileStreak(state, today);
  const minutesToday = state.minutesByDay[today] ?? 0;
  const goal = state.settings.dailyGoalMinutes;
  const length = minutes ?? goal;
  const partner = others[0];
  const together = partner ? coupleStreak(state, partner, today) : null;
  const lesson = nextLesson({ units: learning.units, completedLessonIds: new Set(Object.keys(state.lessons)), startUnitId: state.placement?.startUnitId ?? state.settings.startUnitId ?? 'u01', testedOutUnitIds: state.placement?.testedOutUnitIds ?? [] });
  const weak = Object.entries(weakTagScores(state, now)).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const due = plan.reviews.length + plan.deferredDue;

  return (
    <section className="stack">
      <div className="between">
        <h1>Hoi {state.settings.displayName}!</h1>
        <button type="button" className="ghost small" onClick={() => go({ name: 'settings' })}>
          {service.isPaired ? `Connection: ${statusLabel(service.lastReport, true)}` : 'Connect your computers'}
        </button>
      </div>
      {open && (
        <div className="card soft between" role="status">
          <strong>
            {open.hostName} started a game: {COOP_INFO[open.mode].title}
          </strong>
          <button type="button" className="primary" onClick={() => go({ name: 'coop', join: open.code })}>
            Join {open.hostName}
          </button>
        </div>
      )}
      {state.conflicts.length > 0 && <ConflictCenter profileId={profileId} conflicts={state.conflicts} />}
      {!state.placement && (
        <div className="card soft between">
          <div>
            <strong>Find your starting point</strong>
            <p className="small muted">A 15-minute placement test across all five skills. You can skip units you already know.</p>
          </div>
          <button type="button" className="primary" onClick={() => go({ name: 'placement' })}>
            Take the test
          </button>
        </div>
      )}
      <div className="grid">
        <div className="card stat">
          <span className="value flame">🔥 {streak.current}</span>
          <span className="label">day streak{streak.frozenDays.length ? ` (${streak.frozenDays.length} freeze day${streak.frozenDays.length > 1 ? 's' : ''} used)` : ''}{!streak.practisedToday && streak.current > 0 ? ' · practise today to keep it' : ''}</span>
        </div>
        <div className="card stat">
          <span className="value">{Math.round(minutesToday)}/{goal}</span>
          <span className="label">minutes today</span>
          <ProgressBar value={minutesToday / goal} label="Daily goal" />
        </div>
        <div className="card stat">
          <span className="value">{state.xpTotal}</span>
          <span className="label">XP · {state.xpByDay[today] ?? 0} today</span>
        </div>
        {together && (
          <div className="card stat">
            <span className="value">💞 {together.current}</span>
            <span className="label">days you both practised</span>
          </div>
        )}
      </div>

      <div className="card stack">
        <h2>Tonight</h2>
        <p>
          {due > 0 ? `${due} word reviews due` : 'No reviews due'} · {plan.newCards.length} new words
          {plan.weak.length > 0 && ` · weak points: ${plan.weak.map((w) => GRAMMAR_TAGS[w.tag]).join(', ')}`}
        </p>
        {lesson && (
          <p>
            Then: <strong>{lesson.lesson.title}</strong> <span className="muted">(unit {lesson.unit.number}: {lesson.unit.title})</span>
          </p>
        )}
        <div className="row" role="group" aria-label="Session length">
          {[20, 30, 45, 60].map((m) => (
            <button type="button" key={m} className="chip" aria-pressed={length === m} onClick={() => setMinutes(m)}>
              {m} min
            </button>
          ))}
        </div>
        <div className="row">
          <button type="button" className="primary big" onClick={() => go({ name: 'session', minutes: length })}>
            Start tonight’s session
          </button>
          {lesson && (
            <button type="button" onClick={() => go({ name: 'lesson', unitId: lesson.unit.id, lessonId: lesson.lesson.id })}>
              Go straight to the lesson
            </button>
          )}
        </div>
        {plan.leeches.length > 0 && (
          <p className="small">
            {plan.leeches.length} trouble word{plan.leeches.length > 1 ? 's' : ''} need extra attention.{' '}
            <button type="button" className="ghost" onClick={() => go({ name: 'trouble' })}>
              Practise them
            </button>
          </p>
        )}
      </div>

      <div className="grid">
        <div className="card stack">
          <div className="between">
            <h2>Where am I?</h2>
            <span className="badge accent">B1 readiness {report.b1Readiness}%</span>
          </div>
          <ProgressBar value={report.b1Readiness / 100} label="B1 readiness" />
          <ul className="small">
            {report.skills.map((s) => (
              <li key={s.skill}>{describeSkill(s)}</li>
            ))}
          </ul>
          <button type="button" className="ghost" onClick={() => go({ name: 'report' })}>
            Full report
          </button>
        </div>
        <div className="card stack">
          <h2>Together</h2>
          {partner ? (
            <>
              <p>
                {partner.settings.displayName}: 🔥 {profileStreak(partner, today).current} days · {partner.xpByDay[today] ?? 0} XP today
              </p>
              <p className="small muted">Play a co-op game: word duel, grammar relay, spot the error and more.</p>
            </>
          ) : (
            <p className="small muted">Add your partner as a second learner (Switch learner) to unlock co-op games and the shared streak.</p>
          )}
          <button type="button" onClick={() => go({ name: 'coop' })}>
            Co-op games
          </button>
        </div>
      </div>

      {weak.length > 0 && (
        <div className="card">
          <h2>Mistakes to work on</h2>
          <ul>
            {weak.map(([tag, n]) => (
              <li key={tag}>
                {GRAMMAR_TAGS[tag as GrammarTag] ?? tag} <span className="muted small">({n} recent)</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
