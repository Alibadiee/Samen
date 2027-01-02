import { useState } from 'react';
import { MISSIONS, phraseOf, STAY_DUTCH } from '../../content/missions';
import type { ProfileState } from '../../core/fold';
import { doneSince, MISSION_UNIT, MISSION_XP, missionFor, missionsDone } from '../../learn/missions';
import { useApp } from '../context';
import { Listen } from './bits';
import { Pic } from './Pic';

const key = (profileId: string) => `samen.missions.${profileId}`;
function skippedOnes(profileId: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key(profileId)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function Phrase({ id }: { id: string }) {
  const p = phraseOf(id);
  return (
    <>
      <Listen text={p.lemma} /> <strong lang="nl">{p.lemma}</strong> <span className="muted small">{p.en}</span>
    </>
  );
}

/** One small thing to do in Dutch outside: on the home page, and for tomorrow at the end of an evening. */
export function MissionCard({ st, dayStart, tomorrow = false }: { st: ProfileState; dayStart: number; tomorrow?: boolean }) {
  const { learning, profileId } = useApp();
  const [skipped, setSkipped] = useState(() => skippedOnes(profileId));
  const [english, setEnglish] = useState(false);
  const [saving, setSaving] = useState(false);
  const done = doneSince(st, dayStart);
  const count = missionsDone(st);
  if (done && !tomorrow)
    return (
      <div className="card soft mission" role="status">
        <Pic l={done} size="m" />
        <div>
          <h2>You did it: {done.title.charAt(0).toLowerCase() + done.title.slice(1)}</h2>
          {english ? (
            <>
              <p>They answered in English? That happens to everyone, and it counts. Next time, say this and go on in Dutch:</p>
              <p>
                <Phrase id={STAY_DUTCH} />
              </p>
            </>
          ) : (
            <p>That is real Dutch, with a real person. Did you hear a new word? Put it in below.</p>
          )}
          <p className="muted small">
            {count} of {MISSIONS.length} done. The next one comes tomorrow.
          </p>
        </div>
      </div>
    );
  const m = missionFor(st, skipped, Math.round(dayStart / 86_400_000) + (tomorrow ? 1 : 0));
  const finish = async (inEnglish: boolean) => {
    if (saving) return;
    setSaving(true);
    setEnglish(inEnglish);
    try {
      await learning.attempt(profileId, { unitId: MISSION_UNIT, exercise: { id: m.id, skill: 'speaking', tags: [] }, score: 1, errorTags: [], durationMs: 0, evaluator: 'self' });
      await learning.awardXp(profileId, MISSION_XP, 'Dutch outside');
    } finally {
      setSaving(false);
    }
  };
  const skip = () => {
    const next = [...skipped.filter((x) => x !== m.id), m.id];
    setSkipped(next);
    try {
      localStorage.setItem(key(profileId), JSON.stringify(next));
    } catch {
      // Storage refused: it comes back next time.
    }
  };
  return (
    <div className="card soft mission">
      <Pic l={m} size="m" />
      <div>
        <p className="small muted">{tomorrow ? 'For tomorrow, outside' : 'Today, outside'}</p>
        <h2>{m.title}</h2>
        <p>{m.how}</p>
        <ul>
          {m.say.map((id) => (
            <li key={id}>
              <Phrase id={id} />
            </li>
          ))}
        </ul>
        {!tomorrow && (
          <div className="row">
            <button type="button" className="say" disabled={saving} onClick={() => void finish(false)}>
              I did it
            </button>
            <button type="button" disabled={saving} onClick={() => void finish(true)}>
              They answered in English
            </button>
            <button type="button" className="ghost" onClick={skip}>
              Another one
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
