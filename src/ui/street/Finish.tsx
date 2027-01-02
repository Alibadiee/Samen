import { useState } from 'react';
import { currentLesson, houses } from '../../learn/street';
import { lessonKey } from '../../learn/planner';
import { PASS_SCORE } from '../../learn/readiness';
import { Dutch } from '../components/Dutch';
import { useApp } from '../context';
import { useLive } from '../useService';
import { House, isWinter, Rider, riderLook, Scene, Tree } from './Scene';

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

export interface Miss {
  id: string;
  prompt: string;
  answer: string;
}

/** The house you worked on, with what this lesson added lighting up. */
export function Finish({ unitId, lessonId, score, xp, passedUnit, newlyLit = false, misses = [], onRetry, retries = 0, onCarryOn }: { unitId: string; lessonId: string; score: number; xp: number; passedUnit: boolean; newlyLit?: boolean; misses?: Miss[]; /** Offered when the window is only half lit. */ onRetry?: () => void; retries?: number; /** In the evening: back to it, instead of the ways on from a single lesson. */ onCarryOn?: () => void }) {
  const { learning, profileId, go } = useApp();
  const [now] = useState(() => new Date());
  const data = useLive(
    async (s) => {
      return { me: await s.profileState(profileId), partner: await s.partnerState(profileId) };
    },
    [profileId],
  );
  if (!data) return null;
  const { me, partner } = data;
  const isTest = lessonId === 'test';
  const passed = score >= PASS_SCORE;
  const isNew = isTest ? passedUnit : newlyLit || me.lessons[lessonKey(unitId, lessonId)]?.completions === 1;
  const street = houses(learning.units, me, partner);
  const at = street.findIndex((h) => h.unitId === unitId);
  const h = { ...street[at]!, built: true, skipped: false };
  const from = Math.min(Math.max(0, at - 1), street.length - 3);
  const at7 = learning.unit(unitId).lessons.findIndex((l) => l.id === lessonId);
  const half = !isTest && h.windows[at7] === 'half';
  const spot = at7 === 6 ? 'door' : `${ORDINAL[at7] ?? 'next'} window`;
  const title = isTest ? (passed ? 'The lantern is lit' : 'Not lit yet') : half ? `The ${spot} is half lit` : !isNew ? 'Lesson done again' : at7 === 6 ? 'The door is open' : `The ${spot} is lit`;
  const winter = isWinter(now);
  const next = currentLesson(learning.units, me);
  const testNext = !isTest && h.done >= h.lessons && !h.lantern;
  return (
    <section className={`finish${onCarryOn ? ' midway' : ''}`}>
      <div className="finish-top">
        <h1>{title}</h1>
        <p>{isTest ? (passed ? `You passed the test of unit ${h.number}.` : 'You need 70% to pass. Try again any time.') : half ? `Lesson complete, unit ${h.number}. At 70% it lights up fully.` : `Lesson complete, unit ${h.number}.`}</p>
      </div>
      <Scene
        width={1000}
        height={500}
        now={now}
        className="finish-art"
        front={
          <>
            <Rider x={300} y={400} look={riderLook(me.settings.displayName, false)} scale={1.15} arrive />
            {partner && <Rider x={640} y={400} look={riderLook(partner.settings.displayName, true)} scale={1.15} />}
          </>
        }
      >
        <Tree x={170} y={390} winter={winter} />
        <Tree x={840} y={390} winter={winter} scale={1.1} />
        {street.slice(from, from + 3).map((s, i) => (
          <House key={s.unitId} h={s.unitId === unitId ? h : s} x={236 + i * 182} base={390} w={164} snow={winter} fresh={s.unitId === unitId && isNew ? (isTest ? 7 : at7) : undefined} />
        ))}
      </Scene>
      <div className="finish-facts">
        <div>
          <strong>{Math.round(score * 100)}%</strong>
          <span>{isTest ? 'right' : 'score'}</span>
        </div>
        <div>
          <strong>+{xp}</strong>
          <span>{passedUnit ? 'XP, including the unit bonus' : 'XP'}</span>
        </div>
        <div>
          <strong>
            {h.done}/{h.lessons}
          </strong>
          <span>lessons on this house</span>
        </div>
      </div>
      {isNew && !isTest && h.flowers && <p className="center">You have both finished this house, so it has flower boxes now.</p>}
      <div className="row middle">
        {onRetry && (
          <button type="button" className={onCarryOn ? 'big' : 'primary big'} onClick={onRetry}>
            {retries === 1 ? 'Try the missed one again' : `Try the ${retries} missed ones again`}
          </button>
        )}
        {onCarryOn ? (
          <button type="button" className="primary big" autoFocus onClick={onCarryOn}>
            Carry on
          </button>
        ) : testNext ? (
          <button type="button" className="primary big" autoFocus onClick={() => go({ name: 'lesson', unitId, lessonId: 'test' })}>
            Take the unit test
          </button>
        ) : next ? (
          <button type="button" className="primary big" autoFocus onClick={() => go({ name: 'lesson', unitId: next.unit.id, lessonId: next.lesson.id })}>
            Next: {next.lesson.title}
          </button>
        ) : null}
        {!onCarryOn && (
          <>
            <button type="button" className="big" onClick={() => go({ name: 'units' })}>
              See the lessons
            </button>
            <button type="button" className="ghost" onClick={() => go({ name: 'home' })}>
              Done for tonight
            </button>
          </>
        )}
      </div>
      {misses.length > 0 && (
        <div className="misses">
          <h2>Worth another look</h2>
          <ul>
            {misses.map((m) => (
              <li key={m.id}>
                <span className="muted">{m.prompt}</span>
                <Dutch text={m.answer} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** You arriving at the house you are working on: the end of a practice session. */
export function Arrival() {
  const { learning, profileId } = useApp();
  const [now] = useState(() => new Date());
  const me = useLive((s) => s.profileState(profileId), [profileId]);
  if (!me) return null;
  const street = houses(learning.units, me);
  const unit = currentLesson(learning.units, me)?.unit;
  const from = Math.min(Math.max(0, (unit ? unit.number : street.length) - 2), street.length - 3);
  const winter = isWinter(now);
  return (
    <Scene width={1000} height={500} now={now} className="finish-art" front={<Rider x={300} y={400} look={riderLook(me.settings.displayName, false)} scale={1.15} arrive />}>
      <Tree x={170} y={390} winter={winter} />
      <Tree x={840} y={390} winter={winter} scale={1.1} />
      {street.slice(from, from + 3).map((h, i) => (
        <House key={h.unitId} h={h} x={236 + i * 182} base={390} w={164} snow={winter} />
      ))}
    </Scene>
  );
}
