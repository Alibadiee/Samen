import { TALKS, type Talk } from '../../content/talks';
import { talkKey } from '../../learn/talk';
import { Stage } from '../cast/Stage';
import { useApp } from '../context';
import { TalkPlayer, talkCast } from '../players/TalkPlayer';
import { useLive } from '../useService';

export function TalkPicture({ talk }: { talk: Talk }) {
  const first = talk.turns[talk.start]!;
  return (
    <div className="still">
      <Stage place={talk.place} cast={talkCast(talk, first, undefined)} voices={{ [talk.who.name]: talk.who.voice }} label="" />
    </div>
  );
}

const LEVELS: Talk['level'][] = ['A1.2', 'A2.1', 'A2.2', 'B1'];

/** Conversations in your own words: pick one, or have it. */
export function Talks({ id }: { id?: string }) {
  const { go, profileId } = useApp();
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const talk = TALKS.find((t) => t.id === id);
  const all = () => go({ name: 'talks' });
  if (talk)
    return (
      <section className="stack runner">
        <TalkPlayer talk={talk} onSkip={all} onDone={all} />
      </section>
    );
  return (
    <section className="wide levels">
      <h1>Just talk</h1>
      <p className="lead">Real situations, answered in your own words. Mistakes are fine: if they understand you, the conversation goes on.</p>
      {LEVELS.map((level) => (
        <div key={level}>
          <h2>{level}</h2>
          <ul className="story-list">
            {TALKS.filter((t) => t.level === level).map((t) => (
              <li key={t.id}>
                <button type="button" className="story-card" onClick={() => go({ name: 'talks', id: t.id })}>
                  <TalkPicture talk={t} />
                  <strong lang="nl">{t.title}</strong>
                  <span className="muted">{t.titleEn}</span>
                  <span className="row">{st?.exerciseLastWall[talkKey(t.id)] !== undefined && <span className="badge good">Done</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
