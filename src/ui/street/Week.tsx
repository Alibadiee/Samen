import { addDays, isoWeek } from '../../core/days';
import type { ProfileState } from '../../core/fold';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function mondayOf(today: string): string {
  let d = today;
  while (isoWeek(addDays(d, -1)) === isoWeek(today)) d = addDays(d, -1);
  return d;
}

/** This week, day by day: one window for each learner, lit when that learner practised. */
export function Week({ learners, today }: { learners: ProfileState[]; today: string }) {
  const monday = mondayOf(today);
  return (
    <ol className="week">
      {DAYS.map((name, k) => {
        const day = addDays(monday, k);
        const who = learners.filter((l) => l.practisedDays.has(day)).map((l) => l.settings.displayName);
        return (
          <li key={name} className={day === today ? 'today' : day > today ? 'later' : ''}>
            <span className="week-house" aria-hidden="true">
              {learners.map((l, i) => (
                <i key={i} className={l.practisedDays.has(day) ? `lit p${i}` : ''} />
              ))}
            </span>
            <span aria-hidden="true">{name}</span>
            <span className="sr-only">
              {LONG[k]}: {who.length ? `${who.join(' and ')} practised` : 'nobody yet'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The last weeks as a wall of windows, brighter for longer evenings. */
export function Calendar({ state, today, weeks = 18 }: { state: ProfileState; today: string; weeks?: number }) {
  const first = addDays(mondayOf(today), -7 * (weeks - 1));
  const days = Array.from({ length: weeks * 7 }, (_, k) => addDays(first, k)).filter((d) => d <= today);
  const goal = state.settings.dailyGoalMinutes;
  const level = (d: string) => (!state.practisedDays.has(d) ? 0 : (state.minutesByDay[d] ?? 0) >= goal ? 3 : (state.minutesByDay[d] ?? 0) >= goal / 3 ? 2 : 1);
  const practised = days.filter((d) => state.practisedDays.has(d)).length;
  return (
    <div className="calendar" role="img" aria-label={`Practised on ${practised} of the last ${days.length} days`} style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
      {days.map((d) => (
        <i key={d} className={`l${level(d)}`} title={`${d}: ${Math.round(state.minutesByDay[d] ?? 0)} minutes`} />
      ))}
    </div>
  );
}
