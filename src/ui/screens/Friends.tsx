import { useEffect, useMemo, useRef, useState } from 'react';
import type { Game, GameMeta, Person } from '../../account/client';
import { reach } from '../../account/street';
import { COOP_INFO, hereItems, newSeed, PICK_MODES, makeCoopSet, scoreCoop, TOGETHER_ITEMS, togetherMode, type CoopAnswer, type CoopMode, type CoopProgress, type CoopSet } from '../../learn/coop';
import { XpBurst } from '../components/bits';
import { useApp } from '../context';
import { Portrait } from '../street/Portrait';
import { useFriends } from '../useFriends';
import { useLive } from '../useService';
import { OneDevice, Results, Solo, SoloResults, TwoLaptops, type PlayChannel, type Player } from './Coop';

const ITEMS = 10;

function InviteFriend() {
  const { service } = useApp();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const text = 'Learn Dutch with me in Samen:';
  const copy = (url: string) =>
    navigator.clipboard.writeText(url).then(
      () => setMsg('Copied. Paste it in a message to your friend.'),
      () => setMsg('Copying was blocked. Select the link and copy it yourself.'),
    );
  return (
    <div className="card stack">
      <h2>Invite a friend</h2>
      <p>Send one link. They open it, sign in, and you can play together. Each link is for one person.</p>
      {link ? (
        <>
          <input type="text" readOnly aria-label="Invite link" value={link} onFocus={(e) => e.target.select()} />
          <div className="row">
            <button type="button" className="primary" onClick={() => void copy(link)}>
              Copy the link
            </button>
            <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noreferrer">
              Send with WhatsApp
            </a>
            <button type="button" className="ghost" onClick={() => (setLink(null), setMsg(null))}>
              Invite someone else
            </button>
          </div>
          <p className="small muted">It works once, for 14 days.</p>
        </>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setMsg(null);
            service
              .account!.client.invite()
              .then(
                (i) => setLink(`${location.origin}${location.pathname}#join=${i.secret}`),
                (e: Error) => setMsg(e.message),
              )
              .finally(() => setBusy(false));
          }}
        >
          {busy ? 'Making the link…' : 'Make an invite link'}
        </button>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}

function PersonCard({ p, hasPartner, canPlayApart, onPlay, onPlayHere, onChanged }: { p: Person; hasPartner: boolean; canPlayApart: boolean; onPlay: () => void; onPlayHere: () => void; onChanged: () => Promise<void> }) {
  const { service } = useApp();
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const run = (what: Promise<unknown>) => {
    setErr(null);
    what.then(onChanged).catch((e: Error) => setErr(e.message));
  };
  const client = service.account!.client;
  return (
    <li className="card stack">
      <div className="row">
        <Portrait name={p.name} size={56} />
        <div>
          <h3>{p.name}</h3>
          <p className="small muted">
            {p.partner ? 'Your partner · ' : ''}
            {p.online && <span className="dot" aria-hidden="true" />}
            {p.online ? 'in Samen now' : 'not in Samen now'} · house {p.unit}
          </p>
        </div>
      </div>
      <div className="row">
        {canPlayApart && (
          <button type="button" className="primary" onClick={onPlay}>
            {p.online ? `Play with ${p.name} now` : `Send ${p.name} a game`}
          </button>
        )}
        <button type="button" className={canPlayApart ? '' : 'primary'} onClick={onPlayHere}>
          Play on this device
        </button>
      </div>
      {canPlayApart && !p.online && <p className="small muted">You play your half now. {p.name} plays the other half within 48 hours.</p>}
      {!p.partner && p.askedByThem && (
        <div className="card soft stack">
          <p>
            {p.name} would like to be your partner. You would share one street and see each other’s lessons done, practice days and XP. Answers and mistakes stay private.
          </p>
          <div className="row">
            <button type="button" className="primary" onClick={() => run(client.partner(p.id, true))}>
              Yes, partners
            </button>
            <button type="button" onClick={() => run(client.partner(p.id, false))}>
              No, stay friends
            </button>
          </div>
        </div>
      )}
      <details>
        <summary>More</summary>
        <div className="row">
          {p.partner ? (
            <button type="button" className="ghost" onClick={() => run(client.partner(p.id, false))}>
              Stop sharing our street
            </button>
          ) : p.askedByMe ? (
            <span className="small muted">You asked {p.name} to be your partner.</span>
          ) : (
            !hasPartner &&
            !p.askedByThem && (
              <button type="button" className="ghost" onClick={() => run(client.partner(p.id, true))}>
                Ask to share one street as partners
              </button>
            )
          )}
          {removing ? (
            <>
              <button type="button" className="danger" onClick={() => run(client.unfriend(p.id))}>
                Yes, remove {p.name}
              </button>
              <button type="button" onClick={() => setRemoving(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="ghost" onClick={() => setRemoving(true)}>
              Remove {p.name}
            </button>
          )}
        </div>
      </details>
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </li>
  );
}

function outcome(g: Game): string {
  const s = scoreCoop(g.meta.mode, g.mine?.answers ?? [], g.theirs?.answers ?? []);
  return COOP_INFO[g.meta.mode].team ? `team score ${s.team}` : `you ${s.mine}, ${g.friendName} ${s.partner}`;
}

/** Who is in Samen at this moment. */
function HereNow({ people }: { people: Person[] | null }) {
  if (!people?.length) return null;
  const here = people.filter((p) => p.online).map((p) => p.name);
  return (
    <p className="here-now" role="status">
      {here.length > 0 ? (
        <>
          <span className="dot" aria-hidden="true" />
          <strong>In Samen now:</strong> you, {here.join(', ')}
        </>
      ) : (
        <>No friends are in Samen right now. You can play on your own, or start a game that a friend finishes later.</>
      )}
    </p>
  );
}

type Stage =
  | { name: 'pick' }
  | { name: 'apart'; game: Game; initial: CoopAnswer[] }
  | { name: 'solo'; set: CoopSet }
  | { name: 'soloResults'; set: CoopSet; answers: CoopAnswer[] }
  | { name: 'here'; friend: Person; set: CoopSet; meta: GameMeta }
  | { name: 'results'; set: CoopSet; friend?: Person; here: boolean; players: Player[]; answers: CoopAnswer[][] };

/** Play together, signed in: tap a friend and a game. The other person can join now or finish later. */
export function Friends({ join, play, evening }: { join?: string; play?: string; evening?: boolean }) {
  const { service, learning, profileId, go, notice } = useApp();
  const hub = service.account!;
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const [stage, setStage] = useState<Stage>({ name: 'pick' });
  const { people, games, refresh } = useFriends(stage.name === 'pick' ? 8_000 : 30_000);
  const [mode, setMode] = useState<CoopMode>('flashcards');
  const [error, setError] = useState<string | null>(null);
  const [xp, setXp] = useState<number | null>(null);

  const open = (game: Game) => {
    setError(null);
    setStage({ name: 'apart', game, initial: hub.myAnswers(game) });
  };
  const back = () => {
    if (evening) return go({ name: 'session' });
    setStage({ name: 'pick' });
    void refresh();
  };

  // Opened from "Join" on the Tonight screen.
  const joined = useRef(false);
  useEffect(() => {
    if (!join || joined.current) return;
    joined.current = true;
    hub.client.game(join).then(open, (e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [join]);

  // Ten minutes for two, from the end of the evening. Someone who was quicker already has a game waiting: then that one.
  useEffect(() => {
    if (!play || !st || joined.current) return;
    joined.current = true;
    const mode = togetherMode(learning.today());
    Promise.all([hub.client.games(), hub.refreshPeople()])
      .then(([all, known]) => {
        const waiting = all.find((g) => g.friendId === play && !g.mine?.done);
        if (waiting) return waiting;
        const friend = known.find((p) => p.id === play);
        if (!friend) throw new Error('That friend is not in your list any more.');
        return hub.client.startGame(friend.id, { v: 1, mode, seed: newSeed(), upToUnit: Math.min(reach(st, learning.units), friend.unit), count: TOGETHER_ITEMS });
      })
      .then(open, (e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play, !!st]);

  const gameId = stage.name === 'apart' ? stage.game.id : null;
  const channel = useMemo<PlayChannel | null>(() => {
    if (stage.name !== 'apart') return null;
    const g = stage.game;
    return {
      meta: g.meta,
      publish: async (p) => void (await hub.saveGame(g.id, { answers: p.answers, done: p.done })),
      progress: async () => {
        const now = await hub.checkGame(g.id);
        const theirs: Record<string, CoopProgress> = now.theirs ? { [now.friendProfileId]: { v: 1, profileId: now.friendProfileId, displayName: now.friendName, ...now.theirs, updatedAt: 0 } } : {};
        return theirs;
      },
    };
    // The same game keeps the same channel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, hub]);

  if (!st) return null;
  const me: Player = { profileId, name: st.settings.displayName };
  const newMeta = (friend: Person, mode: CoopMode, count = ITEMS): GameMeta => ({ v: 1, mode, seed: newSeed(), upToUnit: Math.min(reach(st, learning.units), friend.unit), count });

  const startHere = (friend: Person, mode: CoopMode) => {
    const meta = newMeta(friend, mode, hereItems(mode));
    setXp(null);
    setStage({ name: 'here', friend, meta, set: makeCoopSet(mode, learning.units, meta.upToUnit, meta.seed, meta.count) });
  };

  if (stage.name === 'results') {
    const again = () => startHere(stage.friend!, stage.set.mode);
    return (
      <section>
        {xp !== null && <XpBurst amount={xp} onDone={() => setXp(null)} />}
        <Results set={stage.set} players={stage.players} answers={stage.answers} here={stage.here} {...(stage.friend && { onAgain: again })} onDone={back} />
      </section>
    );
  }

  const startSolo = () => {
    setXp(null);
    setStage({ name: 'solo', set: makeCoopSet(mode, learning.units, reach(st, learning.units), newSeed(), ITEMS) });
  };

  if (stage.name === 'solo') {
    const { set } = stage;
    return (
      <section className="runner stack">
        <div className="runner-top">
          <button type="button" onClick={back}>
            Stop the game
          </button>
        </div>
        <Solo
          key={set.seed}
          set={set}
          me={me}
          onFinish={(answers) => {
            setStage({ name: 'soloResults', set, answers });
            const right = answers.filter((a) => a.correct).length;
            if (right > 0) learning.soloResult(profileId, set.mode, right).then(setXp, (e: Error) => notice(e.message));
          }}
        />
      </section>
    );
  }

  if (stage.name === 'soloResults') {
    return (
      <section>
        {xp !== null && <XpBurst amount={xp} onDone={() => setXp(null)} />}
        <SoloResults set={stage.set} me={me} answers={stage.answers} onAgain={startSolo} onDone={back} />
      </section>
    );
  }

  if (stage.name === 'apart' && channel) {
    const g = stage.game;
    return (
      <section className="runner stack">
        <div className="runner-top">
          <button type="button" onClick={back}>
            Stop for now
          </button>
        </div>
        <TwoLaptops
          key={g.id}
          channel={channel}
          me={me}
          units={learning.units}
          initial={stage.initial}
          invited={<>{g.friendName} sees your game when they open Samen, and can join now or play their half later. You can start already.</>}
          later={<>{g.friendName} has 48 hours from the start to finish. You both get the result and the XP then.</>}
          onFinish={(mine, theirs) => {
            if (!theirs?.done) return back();
            setStage({ name: 'results', set: makeCoopSet(g.meta.mode, learning.units, g.meta.upToUnit, g.meta.seed, g.meta.count), here: false, players: [me, { profileId: g.friendProfileId, name: g.friendName }], answers: [mine, theirs.answers] });
            // If this fails now, the next sync collects it.
            hub
              .checkGame(g.id)
              .then((now) => hub.collect(now))
              .then(setXp, () => {});
          }}
        />
      </section>
    );
  }

  if (stage.name === 'here') {
    const { friend, set, meta } = stage;
    const players: Player[] = [me, { profileId: friend.profileId, name: friend.name }];
    return (
      <section className="runner stack">
        <div className="runner-top">
          <button type="button" onClick={back}>
            Stop the game
          </button>
        </div>
        <OneDevice
          set={set}
          players={players}
          onFinish={(answers) => {
            setStage({ name: 'results', set, friend, here: true, players, answers });
            const [mine = [], theirs = []] = answers;
            hub.client
              .startGame(friend.id, meta, { answers: mine, done: true }, { answers: theirs, done: true })
              .then((g) => hub.collect(g))
              .catch(async () => {
                notice(`No connection, so this game counts for you but could not be sent to ${friend.name}.`);
                return hub.record(set.mode, mine, theirs, `local-${set.seed}`, friend.profileId);
              })
              .then(setXp, () => {});
          }}
        />
      </section>
    );
  }

  const start = async (friend: Person) => {
    setError(null);
    try {
      open(await hub.client.startGame(friend.id, newMeta(friend, mode)));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const finished = games.filter((g) => g.mine?.done && g.theirs?.done);
  const unfinished = games.filter((g) => !(g.mine?.done && g.theirs?.done));
  const hasPartner = !!people?.some((p) => p.partner);

  return (
    <section className="stack">
      <h1>Play together</h1>
      <HereNow people={people} />
      {error && <p role="alert" className="feedback bad">{error}</p>}
      {unfinished.map((g) => {
        const mineDone = g.mine?.done;
        const title = COOP_INFO[g.meta.mode].title;
        return (
          <div className="card soft between" role="status" key={g.id}>
            <strong>
              {mineDone ? `${title}: waiting for ${g.friendName} to play` : g.hosting ? `Your ${title.toLowerCase()} with ${g.friendName}` : `${g.friendName} wants to play ${title}`}
            </strong>
            <div className="row">
              {!mineDone && (
                <button type="button" className="primary" onClick={() => open(g)}>
                  {g.hosting || hub.myAnswers(g).length ? 'Carry on' : `Join ${g.friendName}`}
                </button>
              )}
              <button type="button" className="ghost" onClick={() => void hub.client.cancelGame(g.id).then(refresh, (e: Error) => setError(e.message))}>
                {g.hosting ? 'Take it back' : 'Not now'}
              </button>
            </div>
          </div>
        );
      })}
      <h2>Choose a game</h2>
      <div className="grid picks">
        {PICK_MODES.map((m) => (
          <button type="button" key={m} className="card option" aria-pressed={mode === m} onClick={() => setMode(m)}>
            <strong>{COOP_INFO[m].title}</strong>
            <div className="small muted">{COOP_INFO[m].blurb}</div>
          </button>
        ))}
      </div>
      <h2>With whom?</h2>
      {mode === 'roleplay' ? (
        <p className="small muted">Roleplay is for sitting together, on one device.</p>
      ) : (
        <div className="card between">
          <div>
            <strong>On your own</strong>
            <p className="small muted">{ITEMS} questions, 1 XP for each right answer.</p>
          </div>
          <button type="button" onClick={startSolo}>
            Play alone
          </button>
        </div>
      )}
      {people === null ? (
        <p>Loading…</p>
      ) : people.length === 0 ? (
        <p>Nobody here yet. Invite someone below, and their name appears here once they sign in.</p>
      ) : (
        <ul className="friends">
          {[...people].sort((x, y) => Number(y.online) - Number(x.online)).map((p) => (
            <PersonCard key={p.id} p={p} hasPartner={hasPartner} canPlayApart={mode !== 'roleplay'} onPlay={() => void start(p)} onPlayHere={() => startHere(p, mode)} onChanged={refresh} />
          ))}
        </ul>
      )}
      <InviteFriend />
      {finished.length > 0 && (
        <div>
          <h2>Last games</h2>
          <ul>
            {finished.slice(0, 5).map((g) => (
              <li key={g.id}>
                {COOP_INFO[g.meta.mode].title} with {g.friendName}: {outcome(g)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="ghost" onClick={() => go({ name: 'home' })}>
        Back
      </button>
    </section>
  );
}
