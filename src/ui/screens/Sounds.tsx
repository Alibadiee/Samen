import { REAL } from '../../content/real';
import { SOUNDS } from '../../content/sounds';
import { earsById, soundKey } from '../../learn/sounds';
import { useApp } from '../context';
import { EarsPlayer } from '../players/EarsPlayer';
import { useLive } from '../useService';

/** For the ears: the hard sounds, and Dutch as people say it. */
export function Sounds({ id }: { id?: string }) {
  const { go, profileId } = useApp();
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const lesson = id ? earsById(id) : undefined;
  const all = () => go({ name: 'sounds' });
  if (lesson)
    return (
      <section className="stack runner">
        <EarsPlayer lesson={lesson} onClose={all} onDone={all} />
      </section>
    );
  return (
    <section className="wide levels">
      <h1>Train your ears</h1>
      <p className="lead">Two minutes each: first hear it, in many voices, and then say it.</p>
      {[
        { title: 'Hard sounds', about: 'Dutch has sounds that Persian and English don’t.', rows: SOUNDS.map((s) => ({ id: s.id, title: s.title, sub: s.level })) },
        { title: 'Real Dutch', about: 'What people really say: words that shrink, and little words that no book explains.', rows: REAL.map((r) => ({ id: r.id, title: r.title, sub: r.lines[0]!.nl.replaceAll('*', '') })) },
      ].map((part) => (
        <div key={part.title}>
          <h2>{part.title}</h2>
          <p className="muted">{part.about}</p>
          <ul className="gym-list">
            {part.rows.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => go({ name: 'sounds', id: s.id })}>
                  <strong>{s.title}</strong>
                  <span className="muted small">{s.sub}</span>
                  {st?.exerciseLastWall[soundKey(s.id)] !== undefined && <span className="badge good">Done</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** A mouth and the sounds that come from it. */
export function MouthPicture() {
  return (
    <svg className="still mouth-picture" viewBox="0 0 320 200" aria-hidden="true">
      <rect width={320} height={200} fill="var(--surface-2)" />
      <circle cx={118} cy={104} r={66} fill="#f2c6a0" />
      <path d="M52 100a66 66 0 0 1 132 0c-14-22-36-34-66-34s-52 12-66 34z" fill="#3a2a24" />
      <circle cx={97} cy={98} r={6} fill="#1d2a44" />
      <circle cx={141} cy={98} r={6} fill="#1d2a44" />
      <ellipse cx={120} cy={133} rx={13} ry={15} fill="#8d2f2b" />
      <ellipse cx={120} cy={141} rx={8} ry={5} fill="#e88a80" />
      {(
        [
          ['ui', 232, 62, 30],
          ['eu', 270, 112, 24],
          ['uu', 218, 142, 22],
        ] as const
      ).map(([t, x, y, r]) => (
        <g key={t}>
          <circle cx={x} cy={y} r={r} fill="var(--lamp)" />
          <text x={x} y={y + r * 0.28} textAnchor="middle" fontSize={r * 0.95} fontWeight={800} fill="#14264d">
            {t}
          </text>
        </g>
      ))}
    </svg>
  );
}
