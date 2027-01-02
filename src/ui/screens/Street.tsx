import { useEffect, useRef, useState } from 'react';
import { localDay } from '../../core/days';
import { lessonKey } from '../../learn/planner';
import { decorations, houses, HOUSES_PER_STREET, NEIGHBOURHOODS, tulips, type HouseState } from '../../learn/street';
import { profileStreak, type ProfileState } from '../../core/fold';
import { openLesson } from '../lessonPlace';
import { useApp } from '../context';
import { Garden, House, isWinter, Rider, riderLook, Scene } from '../street/Scene';
import { useLive } from '../useService';

const W = 1240;
const H = 440;
const BASE = H - 110;
const STEP = W / HOUSES_PER_STREET;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function describe(h: HouseState): string {
  if (h.skipped) return 'skipped';
  if (h.lantern) return h.flowers ? 'finished by you both' : 'finished';
  if (h.done === h.lessons) return 'only the unit test left';
  return h.done ? `${h.done} of ${h.lessons} lessons` : h.current ? 'start here' : '';
}

/** The course map: 32 houses along the canal, in four neighbourhoods of Utrecht. */
export function Street() {
  const { learning, profileId, go } = useApp();
  const [now] = useState(() => new Date());
  const [picked, setPicked] = useState<string | null>(null);
  const data = useLive(
    async (s) => {
      return { me: await s.profileState(profileId), partner: await s.partnerState(profileId) };
    },
    [profileId],
  );
  const here = useRef<HTMLButtonElement>(null);
  const ready = !!data;
  useEffect(() => {
    // On a phone the row of houses scrolls sideways: bring the current one into view.
    const b = here.current;
    const box = b?.closest<HTMLElement>('.strip');
    if (b && box) box.scrollLeft = b.offsetLeft - box.clientWidth / 2 + b.clientWidth / 2;
  }, [ready]);
  if (!data) return <p>Loading…</p>;
  const { me, partner } = data;
  const mine = houses(learning.units, me, partner);
  const theirs = partner && houses(learning.units, partner);
  const finished = mine.filter((h) => h.lantern).length;
  const today = localDay(now.getTime(), -now.getTimezoneOffset());
  const garden = tulips(learning.cards(me).values());
  const decor = decorations(me);
  const openId = picked ?? mine.find((h) => h.current)?.unitId ?? mine.at(-1)!.unitId;
  const places = [...Array(Math.ceil(mine.length / HOUSES_PER_STREET)).keys()];

  return (
    <section className="stack wide">
      <h1>Lessons</h1>
      <p className="lead">
        The whole course, from your first hello to B1. Each house is a unit of seven lessons and a test. Press a house to see its lessons.
      </p>
      <p className="small muted">
        {finished ? `${plural(finished, 'house')} of ${mine.length} finished. ` : ''}A lesson lights a window (fully from 70%), the seventh opens the door, and the test lights the lantern in the gable.
        {partner && ' Flower boxes appear when you have both finished a house.'}
      </p>
      {places.map((p) => {
        const row = mine.slice(p * HOUSES_PER_STREET, (p + 1) * HOUSES_PER_STREET);
        const units = row.map((h) => learning.unit(h.unitId));
        const levels = [...new Set(units.map((u) => u.level))];
        const meAt = row.findIndex((h) => h.current);
        const partnerAt = theirs ? row.findIndex((h) => theirs[h.number - 1]!.current) : -1;
        const open = row.find((h) => h.unitId === openId);
        return (
          <section key={p} className="place" aria-label={NEIGHBOURHOODS[p]}>
            <h2>
              {NEIGHBOURHOODS[p]}{' '}
              <span className="muted small">
                {levels.join(' and ')}, units {row[0]!.number} to {row.at(-1)!.number}
              </span>
            </h2>
            <div className="strip">
              <div className="strip-in">
                <Scene
                  width={W}
                  height={H}
                  now={now}
                  decor={meAt >= 0 ? decor.earned : []}
                  front={
                    <>
                      {partnerAt >= 0 && <Rider x={partnerAt * STEP + (partnerAt === meAt ? 84 : 46)} y={BASE + 8} look={riderLook(partner!.settings.displayName, true)} scale={0.8} />}
                      {meAt >= 0 && <Rider x={meAt * STEP + (partnerAt === meAt ? 14 : 46)} y={BASE + 8} look={riderLook(me.settings.displayName, false)} scale={0.8} />}
                    </>
                  }
                >
                  {row.map((h, i) => (
                    <House key={h.unitId} h={h} x={i * STEP + (STEP - 124) / 2} base={BASE} snow={isWinter(now)} onClick={() => setPicked(h.unitId)} />
                  ))}
                </Scene>
                <div className="plates">
                  {row.map((h, i) => (
                    <button type="button" key={h.unitId} ref={h.current ? here : undefined} className={`plate${h.current ? ' current' : ''}`} aria-expanded={h.unitId === openId} onClick={() => setPicked(h.unitId)}>
                      <strong>{h.number}</strong>
                      <span>{units[i]!.title}</span>
                      <span className="muted small">{describe(h)}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {open && <UnitPanel key={open.unitId} h={open} me={me} />}
          </section>
        );
      })}

      <div className="grid">
        <section className="card stack">
          <h2>Your tulips</h2>
          {garden.length ? (
            <>
              <Garden flowers={garden} />
              <p className="small muted">Each tulip is a word that kept slipping away until you learned it. It closes when the word is due and opens when you remember it.</p>
            </>
          ) : (
            <p className="muted">A tulip grows here when you master a word that kept slipping away.</p>
          )}
          <button type="button" onClick={() => go({ name: 'trouble' })}>
            Practise trouble words
          </button>
        </section>
        <section className="card stack">
          <h2>Played together</h2>
          <p>{decor.next ? `Play ${plural(decor.next.inGames, 'more game')} together to add ${decor.next.name} to the canal.` : 'Your canal has every decoration.'}</p>
          {partner && (
            <p className="muted">
              {partner.settings.displayName} has practised {plural(profileStreak(partner, today).current, 'day')} in a row.
            </p>
          )}
          <button type="button" onClick={() => go({ name: 'coop' })}>
            Play a game
          </button>
        </section>
      </div>
    </section>
  );
}

/** Everything in one house: its lessons, the unit test and what you can do afterwards. */
function UnitPanel({ h, me }: { h: HouseState; me: ProfileState }) {
  const { learning, profileId, go } = useApp();
  const u = learning.unit(h.unitId);
  const test = me.lessons[lessonKey(u.id, 'test')];
  const next = u.lessons.find((l) => !me.lessons[lessonKey(u.id, l.id)]);
  return (
    <div className="card stack unit" role="region" aria-label={`Unit ${u.number}`}>
      <div>
        <h3>
          {u.number}. {u.title}{' '}
          <span className="muted" lang="nl">
            {u.titleNl}
          </span>
        </h3>
        <p>{u.scenario}</p>
      </div>
      <ol className="lessons">
        {u.lessons.map((l, i) => {
          const done = !!me.lessons[lessonKey(u.id, l.id)];
          const half = h.windows[i] === 'half';
          const place = openLesson(profileId, u, l.id).place;
          return (
            <li key={l.id}>
              <button type="button" className={`option lesson${done ? (half ? ' done half' : ' done') : ''}${next?.id === l.id && h.built ? ' next' : ''}`} onClick={() => go({ name: 'lesson', unitId: u.id, lessonId: l.id })}>
                <span className={`pip${i === 6 ? ' tall' : ''}`} aria-hidden="true" />
                <span>
                  {l.title}
                  <span className="muted small">
                    {' '}
                    {place ? `step ${Math.min(place.step + 1, place.of)} of ${place.of}` : `${l.estMinutes} min${half ? ', half lit: do it again to light the window' : done ? ', done' : ''}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" className={`option lesson${h.lantern ? ' done' : ''}`} onClick={() => go({ name: 'lesson', unitId: u.id, lessonId: 'test' })}>
            <span className="pip round" aria-hidden="true" />
            <span>
              Unit test
              <span className="muted small"> {test ? `best ${Math.round(test.bestScore * 100)}%, ` : `${u.unitTest.length} questions, `}70% to pass</span>
            </span>
          </button>
        </li>
      </ol>
      <details>
        <summary>What you can do after this unit</summary>
        <ul>
          {u.canDo.map((c) => (
            <li key={c.id}>{c.text}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
