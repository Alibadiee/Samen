import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lemmaLabel, rolePartner } from '../../content/spoken';
import { checkAnswer, goodEnough, type CheckResult } from '../../learn/checker';
import { compareCards, COOP_INFO, PICK_MODES, CoopChannel, hereItems, lookBack, scoreCoop, type Again, type CardItem, type CoopAnswer, type CoopItem, type CoopMeta, type CoopMode, type CoopProgress, type CoopSet } from '../../learn/coop';
import { planGame, setOf } from '../../learn/gameItems';
import { reach } from '../../account/street';
import { lexemeOf } from '../../learn/planner';
import { Listen, Speak, XpBurst } from '../components/bits';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { Star } from '../components/Star';
import { useApp } from '../context';
import { Dock } from '../components/Dock';
import { Race } from '../street/Race';
import { playSound, soundsOn } from '../sound';
import { ExercisePlayer } from '../players/ExercisePlayer';
import { FlipCard } from '../players/FlipCard';
import { WordBack } from '../players/WordCard';
import { useOpenGame } from '../useOpenGame';
import { useLive } from '../useService';

export type Player = { profileId: string; name: string };

/** The card on the table in a game of flashcards. */
function GameCard({ item, flipped, onFlip, onPush }: { item: CardItem; flipped: boolean; onFlip: () => void; onPush?: (knew: boolean) => void }) {
  const l = item.lexeme;
  return (
    <div className="table" data-left={3}>
      <FlipCard
        flipped={flipped}
        onFlip={onFlip}
        {...(onPush && { onPush: (to) => onPush(to === 'on') })}
        corner={<Star id={`w:${item.id.replace('/', ':')}`} label={lemmaLabel(l)} />}
        front={
          <>
            <h2>What does it mean?</h2>
            <p className={`headword${lemmaLabel(l).length > 18 ? ' long' : ''}`}>
              <Lemma l={l} />
            </p>
            <Speak text={lemmaLabel(l)} autoPlay />
          </>
        }
        back={<WordBack l={l} />}
      />
    </div>
  );
}

/** A flashcard in a game, each on their own device: turn it over and say honestly whether you knew it. */
function CardPlayer({ item, onAnswer }: { item: CardItem; onAnswer: (correct: boolean) => void }) {
  const [flipped, setFlipped] = useState(false);
  const [turned, setTurned] = useState(false);
  const flip = () => {
    setFlipped(!flipped);
    setTurned(true);
  };
  return (
    <div className="card play">
      <div className="play-body deck">
        <GameCard item={item} flipped={flipped} onFlip={flip} {...(turned && { onPush: onAnswer })} />
        {turned && <p className="small muted center deck-help">Swipe right if you knew it, left if you did not.</p>}
      </div>
      <Dock
        actions={
          turned ? (
            <>
              <button type="button" onClick={() => onAnswer(false)}>
                Not yet
              </button>
              <button type="button" className="primary" autoFocus onClick={() => onAnswer(true)}>
                I knew it
              </button>
            </>
          ) : (
            <button type="button" className="primary" autoFocus onClick={flip}>
              Turn over
            </button>
          )
        }
      />
    </div>
  );
}

/** Answer one co-op item: a flashcard, a word (typed Dutch) or a course exercise. */
function ItemPlayer({ item, next = 'Continue', onAnswer }: { item: CoopItem; /** What the way on is called. */ next?: string; onAnswer: (correct: boolean, ms: number) => void }) {
  const [shown] = useState(() => Date.now());
  const start = useRef(shown);
  const took = useRef(0);
  const { adapters } = useApp();
  const [typed, setTyped] = useState('');
  const [res, setRes] = useState<CheckResult | null>(null);
  const answered = useRef(false);
  const send = (correct: boolean) => {
    if (answered.current) return;
    answered.current = true;
    onAnswer(correct, took.current || Date.now() - start.current);
  };
  // Nobody stays stuck: the first letter comes by itself, and later the next one. Who knows it at once scores more.
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    if (res || item.kind !== 'word') return;
    const t = setTimeout(() => setWaited(waited + 1), 8000);
    return () => clearTimeout(t);
  }, [waited, res, item.kind]);
  if (item.kind === 'card') return <CardPlayer item={item} onAnswer={send} />;
  if (item.kind === 'exercise') return <ExercisePlayer exercise={item.exercise} oneTry next={next} onDone={(o) => onAnswer(o.correct, o.durationMs)} />;
  const check = () => {
    // The clock stops here: reading the answer costs no points.
    took.current = Date.now() - start.current;
    const r = checkAnswer(typed, item.answers, [], 'nothing');
    playSound(goodEnough(r) ? 'right' : 'wrong');
    setRes(r);
    const line = { text: item.answers[0]! };
    if (soundsOn() && adapters.tts.recorded?.(line)) setTimeout(() => void adapters.tts.speak(line.text).catch(() => {}), 450);
  };
  const ok = !!res && goodEnough(res);
  const word = item.answers[0]!.replace(/^(de|het) /, '');
  const clue = waited ? `It starts with ${word.slice(0, Math.min(waited, 3))}… and has ${word.replace(/ /g, '').length} letters.` : item.hint;
  return (
    <div className="card play">
      <div className="play-body stack word">
        <h2>What is this in Dutch?</h2>
        <p className="big">{item.en}</p>
        <p className="small muted clue">{clue}</p>
        <input
          type="text"
          className={`answer ${res ? (ok ? 'good' : 'bad') : ''}`}
          lang="nl"
          aria-label="Dutch"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={typed}
          disabled={!!res}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || res || !typed.trim()) return;
            e.preventDefault();
            check();
          }}
        />
      </div>
      {!res ? (
        <Dock
          actions={
            <button type="button" className="primary" disabled={!typed.trim()} onClick={check}>
              Check
            </button>
          }
        />
      ) : (
        <Dock
          tone={ok ? 'good' : 'bad'}
          title={!ok ? 'Not quite.' : res.slip ? 'Good, with a small slip' : 'Goed zo!'}
          actions={
            <button type="button" className="primary" autoFocus onClick={() => send(ok)}>
              {next}
            </button>
          }
        >
          <p className="nl" lang="nl">
            {item.answers[0]}
          </p>
        </Dock>
      )}
    </div>
  );
}

/** What the cards showed: who can explain which one to whom. */
function Compared({ players, answers }: { players: Player[]; answers: CoopAnswer[][] }) {
  const { learning } = useApp();
  const c = compareCards(answers[0] ?? [], answers[1] ?? []);
  const [me, other] = [players[0]?.name ?? '', players[1]?.name ?? ''];
  const groups = [
    { title: `${me} can explain these to ${other}`, ids: c.onlyMe },
    { title: `${other} can explain these to ${me}`, ids: c.onlyPartner },
    { title: 'New for both: read the examples aloud to each other', ids: c.neither },
    { title: 'You both know these', ids: c.both },
  ];
  return (
    <div className="misses">
      {groups.map(
        (g) =>
          g.ids.length > 0 && (
            <div key={g.title}>
              <h2>{g.title}</h2>
              <ul className="met-words">
                {g.ids.map((id) => {
                  const key = `w:${id.replace('/', ':')}`;
                  const l = lexemeOf(learning.units, key)?.lexeme;
                  return (
                    l && (
                      <li key={id}>
                        <Star id={key} label={lemmaLabel(l)} />
                        <Pic l={l} />
                        <strong>
                          <Lemma l={l} />
                        </strong>
                        <span className="muted">{l.en}</span>
                      </li>
                    )
                  );
                })}
              </ul>
            </div>
          ),
      )}
    </div>
  );
}

/** The right answers to what went wrong, to hear and say once more. */
function LookBack({ title, items }: { title: string; items: Again[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h2>{title}</h2>
      <ul className="again">
        {items.map((x) => (
          <li key={x.id}>
            <Listen {...x.line} />
            <div>
              <strong lang="nl">{x.line.text}</strong>
              <span className="muted">{x.en}</span>
            </div>
            {x.star && <Star id={x.star} label={x.line.text} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface ResultsProps {
  set: CoopSet;
  players: Player[];
  answers: CoopAnswer[][];
  /** Played side by side: then there is nothing to hide from each other. */
  here: boolean;
  onAgain?: () => void;
  onDone: () => void;
}

export function Results({ set, players, answers, here, onAgain, onDone }: ResultsProps) {
  const { mode } = set;
  const [mine = [], theirs = []] = answers;
  const s = scoreCoop(mode, mine, theirs);
  const team = COOP_INFO[mode].team;
  const winner = s.mine === s.partner ? null : s.mine > s.partner ? players[0] : players[1];
  const right = [...mine, ...theirs].filter((a) => a.correct).length;
  const sameQuestions = mine.some((a) => theirs.some((b) => b.itemId === a.itemId));
  return (
    <div className="center stack finish">
      <h1>{mode === 'roleplay' ? 'You both played both parts!' : team ? `Together: ${s.team} points` : winner ? `${winner.name} wins!` : 'A draw!'}</h1>
      <Race riders={players.map((p, k) => ({ name: p.name, done: (answers[k] ?? []).filter((a) => a.correct).length, of: Math.max(1, (answers[k] ?? []).length) }))} />
      <p>
        {team ? (
          <>
            {right} of {mine.length + theirs.length} {mode === 'flashcards' ? 'known' : mode === 'roleplay' ? 'lines without help' : 'right'}
            {mode === 'coopQuiz' && sameQuestions && <>, and {s.bothRight} that you both had right</>}
          </>
        ) : (
          <>
            {players[0]?.name}: {s.mine} points, {players[1]?.name}: {s.partner} points
          </>
        )}
      </p>
      <div className="row">
        {onAgain && (
          <button type="button" className="big" onClick={onAgain}>
            Play again
          </button>
        )}
        <button type="button" className="primary big" onClick={onDone}>
          Done
        </button>
      </div>
      {mode === 'flashcards' ? (
        <Compared players={players} answers={answers} />
      ) : (
        <div className="misses">
          <LookBack title={here ? `Say these once more, ${players[0]?.name}` : 'Say these once more'} items={lookBack(set, mine)} />
          {here && <LookBack title={`Say these once more, ${players[1]?.name}`} items={lookBack(set, theirs)} />}
        </div>
      )}
    </div>
  );
}

/** Playing alone: the same items, against your own score. */
export function Solo({ set, me, onFinish }: { set: CoopSet; me: Player; onFinish: (answers: CoopAnswer[]) => void }) {
  const [answers, setAnswers] = useState<CoopAnswer[]>([]);
  const k = answers.length;
  const item = set.items[k];
  if (!item) return null;
  return (
    <div className="stack">
      <div className="between small muted">
        <span>{COOP_INFO[set.mode].title}, on your own</span>
        <span>
          {k + 1} / {set.items.length}
        </span>
      </div>
      <Race riders={[{ name: me.name, done: answers.filter((a) => a.correct).length, of: set.items.length }]} />
      <div key={k} className="step">
        <ItemPlayer
          item={item}
          onAnswer={(correct, ms) => {
            const next = [...answers, { itemId: item.id, correct, ms }];
            if (next.length >= set.items.length) onFinish(next);
            else setAnswers(next);
          }}
        />
      </div>
    </div>
  );
}

export function SoloResults({ set, me, answers, onAgain, onDone }: { set: CoopSet; me: Player; answers: CoopAnswer[]; onAgain: () => void; onDone: () => void }) {
  const right = answers.filter((a) => a.correct).length;
  return (
    <div className="center stack finish">
      <h1>
        {right} of {answers.length} right
      </h1>
      <Race riders={[{ name: me.name, done: right, of: Math.max(1, answers.length) }]} />
      <div className="row">
        <button type="button" className="primary big" onClick={onAgain}>
          Play again
        </button>
        <button type="button" onClick={onDone}>
          Done
        </button>
      </div>
      <div className="misses">
        <LookBack title="Say these once more" items={lookBack(set, answers)} />
      </div>
    </div>
  );
}

interface OneDeviceProps {
  set: CoopSet;
  players: Player[];
  onFinish: (answers: CoopAnswer[][]) => void;
}

/** A game on one device, in the way that fits it. */
export function OneDevice(p: OneDeviceProps) {
  if (p.set.mode === 'roleplay') return <RoleplayTogether {...p} />;
  if (p.set.mode === 'flashcards') return <CardsTogether {...p} />;
  return <SameLaptop {...p} />;
}

/** Flashcards side by side: one card for both. Say what it means, turn it over, and tick who knew it. */
function CardsTogether({ set, players, onFinish }: OneDeviceProps) {
  const [answers, setAnswers] = useState<CoopAnswer[][]>([[], []]);
  const [flipped, setFlipped] = useState(false);
  const [turned, setTurned] = useState(false);
  const [knew, setKnew] = useState([false, false]);
  const k = answers[0]!.length;
  const item = set.items[k];
  const moved = useRef(-1);
  if (item?.kind !== 'card') return null;
  const flip = () => {
    setFlipped(!flipped);
    setTurned(true);
  };
  const next = () => {
    if (moved.current === k) return;
    moved.current = k;
    const all = answers.map((a, p) => [...a, { itemId: item.id, correct: knew[p]!, ms: 0 }]);
    if (k + 1 >= set.items.length) return onFinish(all);
    setAnswers(all);
    setFlipped(false);
    setTurned(false);
    setKnew([false, false]);
  };
  return (
    <div className="stack">
      <div className="between small muted">
        <span>{COOP_INFO[set.mode].title}</span>
        <span>
          {k + 1} / {set.items.length}
        </span>
      </div>
      <Race riders={players.map((p, n) => ({ name: p.name, done: answers[n]!.filter((a) => a.correct).length, of: set.items.length }))} />
      <div className="card play">
        <div className="play-body deck">
          <GameCard key={k} item={item} flipped={flipped} onFlip={flip} {...(turned && { onPush: next })} />
          {!turned && <p className="small muted center deck-help">Both say what it means. Then turn the card over.</p>}
        </div>
        <Dock
          actions={
            turned ? (
              <>
                <div className="row" role="group" aria-label="Who knew it?">
                  {players.map((p, n) => (
                    <button type="button" key={p.profileId} className="chip knew" aria-pressed={knew[n]} onClick={() => setKnew(knew.map((x, i) => (i === n ? !x : x)))}>
                      {p.name} knew it
                    </button>
                  ))}
                </div>
                <button type="button" className="primary" onClick={next}>
                  Next
                </button>
              </>
            ) : (
              <button type="button" className="primary" onClick={flip}>
                Turn over
              </button>
            )
          }
        />
      </div>
    </div>
  );
}

/** One device: take turns. Each question is for one of the two, because whoever sits beside it sees the answer. */
function SameLaptop({ set, players, onFinish }: OneDeviceProps) {
  const [k, setK] = useState(0);
  const [answers, setAnswers] = useState<CoopAnswer[][]>([[], []]);
  const [readOut, setReadOut] = useState(set.mode === 'dictationSwap');
  const [reveal, setReveal] = useState(false);
  const item = set.items[k];
  if (!item) return null;
  const turn = k % 2;
  const who = players[turn]!;
  const other = players[1 - turn]!;
  if (readOut && item.kind === 'exercise' && item.exercise.kind === 'dictation') {
    return (
      <div className="card center stack">
        <h2>{who.name}’s turn</h2>
        <p>
          {other.name}: read this aloud to {who.name} (or use the speaker button).
        </p>
        {reveal ? <p className="nl" lang="nl">{item.exercise.audioText}</p> : <button type="button" onClick={() => setReveal(true)}>Show the sentence to {other.name}</button>}
        <button
          type="button"
          className="primary big"
          onClick={() => {
            setReadOut(false);
            setReveal(false);
          }}
        >
          {who.name} is ready
        </button>
      </div>
    );
  }
  const last = k + 1 >= set.items.length;
  return (
    <div className="stack">
      <div className="between small muted">
        <span>{COOP_INFO[set.mode].title}</span>
        <span>
          {k + 1} / {set.items.length}
        </span>
      </div>
      <Race riders={players.map((p, n) => ({ name: p.name, done: answers[n]!.filter((a) => a.correct).length, of: set.items.filter((_, i) => i % 2 === n).length }))} />
      <p key={`t${k}`} className={`whose p${turn}`} role="status">
        {who.name}’s turn
      </p>
      <div key={k} className="step">
        <ItemPlayer
          item={item}
          next={last ? 'See the result' : `${other.name}’s turn`}
          onAnswer={(correct, ms) => {
            const next = answers.map((a, p) => (p === turn ? [...a, { itemId: item.id, correct, ms }] : a));
            setAnswers(next);
            if (last) return onFinish(next);
            setK(k + 1);
            setReadOut(set.mode === 'dictationSwap');
          }}
        />
      </div>
    </div>
  );
}

/** Roleplay together on one device: one reads the other person's lines aloud, the other answers aloud. Then they swap. */
function RoleplayTogether({ set, players, onFinish }: OneDeviceProps) {
  const rp = set.roleplay!.roleplay;
  const [round, setRound] = useState(0);
  const [line, setLine] = useState(-1);
  const [answers, setAnswers] = useState<CoopAnswer[][]>([[], []]);
  const [said, setSaid] = useState<'self' | 'helped' | null>(null);
  const { adapters } = useApp();
  const learner = players[round]!;
  const partner = players[1 - round]!;
  /** The example comes after the learner's own answer, and is heard at once. */
  const answered = (how: 'self' | 'helped') => {
    setSaid(how);
    if (soundsOn()) void adapters.tts.speak(rp.script[line]!.expected[0]!).catch(() => {});
  };
  const last = line + 1 >= rp.script.length;
  const next = () => {
    const all = answers.map((a, p) => (p === round ? [...a, { itemId: `${round}-${line}`, correct: said === 'self', ms: 0 }] : a));
    setAnswers(all);
    setSaid(null);
    if (!last) setLine(line + 1);
    else if (round === 0) {
      setRound(1);
      setLine(-1);
    } else onFinish(all);
  };
  if (line < 0) {
    return (
      <div className="card play">
        <div className="play-body stack center">
          <h2>{round === 0 ? 'Talk to each other' : 'Now swap'}</h2>
          <p>{rp.setting}</p>
          <dl className="parts">
            <dt>{partner.name}</dt>
            <dd>{rp.partnerRole}</dd>
            <dt>{learner.name}</dt>
            <dd>{rp.learnerRole}</dd>
          </dl>
          <p className="small muted">
            {partner.name} reads the lines aloud. {learner.name} answers aloud, in their own words.
          </p>
        </div>
        <Dock
          actions={
            <button type="button" className="primary" autoFocus onClick={() => setLine(0)}>
              Begin
            </button>
          }
        />
      </div>
    );
  }
  const s = rp.script[line]!;
  return (
    <div className="stack">
      <div className="between small muted">
        <span>{round === 0 ? 'First round' : 'Second round'}</span>
        <span>
          {line + 1} / {rp.script.length}
        </span>
      </div>
      <div key={`${round}-${line}`} className="card play step">
        <div className="play-body stack">
          <p className={`whose p${1 - round}`}>{partner.name} reads aloud</p>
          <div className="bubble them wide">
            <p className="nl" lang="nl">
              <Listen text={s.partner} {...rolePartner(rp)} /> {s.partner}
            </p>
            <details>
              <summary>In English</summary>
              {s.partnerEn}
            </details>
          </div>
          <p className={`whose p${round}`}>{learner.name} answers aloud</p>
          <p className="big">{s.hintEn}</p>
          {said && (
            <div className="bubble me wide">
              <p className="small muted">{said === 'self' ? 'It can also sound like this' : 'Say it after this'}</p>
              <p className="nl" lang="nl">
                <Listen text={s.expected[0]!} /> {s.expected[0]}
              </p>
            </div>
          )}
        </div>
        <Dock
          actions={
            said ? (
              <button key="next" type="button" className="primary" autoFocus onClick={next}>
                {!last ? 'Next line' : round === 0 ? 'Swap parts' : 'Finish'}
              </button>
            ) : (
              <>
                <button type="button" onClick={() => answered('helped')}>
                  Help me
                </button>
                <button key="said" type="button" className="primary" onClick={() => answered('self')}>
                  I said it
                </button>
              </>
            )
          }
        />
      </div>
    </div>
  );
}

/** A game on two devices, whichever way it travels. */
export interface PlayChannel {
  meta: Pick<CoopMeta, 'mode' | 'seed' | 'upToUnit' | 'count' | 'items'> & { code?: string };
  publish(p: Omit<CoopProgress, 'v'>): Promise<void>;
  progress(): Promise<Record<string, CoopProgress>>;
}

interface TwoLaptopsProps {
  channel: PlayChannel;
  me: Player;
  units: Parameters<typeof setOf>[0];
  /** Answers given before, when carrying on with a game. */
  initial?: CoopAnswer[];
  /** Shown while the other person has not joined. */
  invited?: ReactNode;
  /** The other person may finish later: what to say, instead of asking to wait. */
  later?: ReactNode;
  onFinish: (mine: CoopAnswer[], partner: CoopProgress | undefined) => void;
}

/** Two devices: both play the same items and see each other's progress. */
export function TwoLaptops({ channel, me, units, initial = [], invited, later, onFinish }: TwoLaptopsProps) {
  const set = useMemo(() => setOf(units, channel.meta), [channel, units]);
  const [k, setK] = useState(initial.length);
  const [mine, setMine] = useState<CoopAnswer[]>(initial);
  const first = useRef(initial);
  const [partner, setPartner] = useState<CoopProgress | undefined>();
  const [waiting, setWaiting] = useState(false);
  const finished = useRef(false);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const all = await channel.progress();
        const other = Object.values(all).find((p) => p.profileId !== me.profileId);
        if (alive) setPartner(other);
      } catch {
        // Next poll will try again.
      }
    };
    // Say we are here before the first answer, so the partner sees it at once.
    void channel.publish({ profileId: me.profileId, displayName: me.name, answers: first.current, done: false, updatedAt: Date.now() }).catch(() => {}).then(poll);
    const t = setInterval(() => void poll(), 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [channel, me.profileId, me.name]);

  useEffect(() => {
    if (waiting && partner?.done && !finished.current) {
      finished.current = true;
      onFinish(mine, partner);
    }
  }, [waiting, partner, mine, onFinish]);

  const item = set.items[k];
  if (waiting || !item) {
    return (
      <div className="card center stack">
        <h2>{later ? 'Your half is done' : <>Waiting for {partner?.displayName ?? 'your partner'}…</>}</h2>
        {later && <p>{later}</p>}
        <p className="small muted">{partner ? `${partner.displayName}: ${partner.answers.length} of ${set.items.length} answered` : 'Not joined yet'}</p>
        <button type="button" className="ghost" onClick={() => !finished.current && ((finished.current = true), onFinish(mine, partner))}>
          {later ? 'Done for now' : 'Don’t wait'}
        </button>
        <div className="misses">
          <LookBack title="Meanwhile, say these once more" items={lookBack(set, mine)} />
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="between small muted">
        <span>
          {channel.meta.code && `Code ${channel.meta.code} · `}
          {COOP_INFO[channel.meta.mode].title}
        </span>
        <span>
          You {k}/{set.items.length} · {partner ? `${partner.displayName} ${partner.answers.length}/${set.items.length}` : 'partner not joined yet'}
        </span>
      </div>
      <Race
        riders={[
          { name: me.name, done: mine.filter((a) => a.correct).length, of: set.items.length },
          ...(partner ? [{ name: partner.displayName, done: partner.answers.filter((a) => a.correct).length, of: set.items.length }] : []),
        ]}
      />
      {!partner && (
        <div className="card soft center">
          {invited ?? (
            <>
              Your partner can press <strong>Join</strong> on the other laptop, or enter code <strong className="big">{channel.meta.code}</strong> there. You can start already.
            </>
          )}
        </div>
      )}
      <div key={k} className="step">
        <ItemPlayer
          item={item}
          onAnswer={async (correct, ms) => {
            const next = [...mine, { itemId: item.id, correct, ms }];
            setMine(next);
            const done = k + 1 >= set.items.length;
            await channel.publish({ profileId: me.profileId, displayName: me.name, answers: next, done, updatedAt: Date.now() }).catch(() => {});
            if (done) setWaiting(true);
            else setK(k + 1);
          }}
        />
      </div>
    </div>
  );
}

export function Coop({ join }: { join?: string }) {
  const { learning, profileId, service, go, onSignIn } = useApp();
  const data = useLive(async (s) => {
    const profiles = await s.profiles();
    const states = Object.fromEntries(await Promise.all(profiles.map(async (p) => [p.profileId, await s.profileState(p.profileId)] as const)));
    return { profiles, states };
  }, []);
  const [mode, setMode] = useState<CoopMode>('flashcards');
  const [stage, setStage] = useState<'pick' | 'play' | 'remote' | 'results'>('pick');
  const [set, setSet] = useState<CoopSet | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [answers, setAnswers] = useState<CoopAnswer[][]>([]);
  const [channel, setChannel] = useState<CoopChannel | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [xp, setXp] = useState<number | null>(null);
  const [local, setLocal] = useState(false);

  const open = useOpenGame(profileId, 5_000, stage === 'pick');
  const joinGame = async (c: string) => {
    setError(null);
    try {
      const relay = await service.coopRelay();
      setChannel(await CoopChannel.join(relay!, c));
      setStage('remote');
    } catch (e) {
      setError((e as Error).message);
    }
  };
  // Opened from "Join" on the Today screen.
  const joined = useRef(false);
  useEffect(() => {
    if (!join || joined.current) return;
    joined.current = true;
    const t = setTimeout(() => void joinGame(join), 0);
    return () => {
      clearTimeout(t);
      joined.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [join]);

  if (!data) return null;
  const me: Player = { profileId, name: data.states[profileId]?.settings.displayName ?? 'Me' };
  const partners = data.profiles.filter((p) => p.profileId !== profileId);

  const finish = async (played: CoopSet, ps: Player[], ans: CoopAnswer[][], sessionId: string, local: boolean) => {
    setAnswers(ans);
    setPlayers(ps);
    const { mode } = played;
    setSet(played);
    setLocal(local);
    setStage('results');
    const s = scoreCoop(mode, ans[0] ?? [], ans[1] ?? []);
    const myScore = COOP_INFO[mode].team ? s.team : s.mine;
    const gained = await learning.coopResult(ps[0]!.profileId, { sessionId, mode, partnerProfileId: ps[1]!.profileId, score: myScore, partnerScore: COOP_INFO[mode].team ? s.team : s.partner });
    if (local) await learning.coopResult(ps[1]!.profileId, { sessionId, mode, partnerProfileId: ps[0]!.profileId, score: COOP_INFO[mode].team ? s.team : s.partner, partnerScore: myScore });
    setXp(gained);
  };

  const startLocal = (partner: Player) => {
    const up = Math.min(reach(data.states[profileId]!, learning.units), reach(data.states[partner.profileId]!, learning.units));
    setPlayers([me, partner]);
    setSet(setOf(learning.units, planGame(mode, learning.units, [data.states[profileId]!, data.states[partner.profileId]!], up, hereItems(mode))));
    setXp(null);
    setStage('play');
  };

  if (stage === 'results' && set) {
    return (
      <section>
        {xp !== null && <XpBurst amount={xp} onDone={() => setXp(null)} />}
        <Results set={set} players={players} answers={answers} here={local} {...(local && { onAgain: () => startLocal(players[1]!) })} onDone={() => setStage('pick')} />
      </section>
    );
  }

  if (stage === 'play' && set) {
    return (
      <section className="runner stack">
        <div className="runner-top">
          <button type="button" onClick={() => setStage('pick')}>
            Stop the game
          </button>
        </div>
        <OneDevice set={set} players={players} onFinish={(ans) => void finish(set, players, ans, `local-${set.seed}`, true)} />
      </section>
    );
  }

  if (stage === 'remote' && channel) {
    return (
      <section className="runner stack">
        <div className="runner-top">
          <button type="button" onClick={() => setStage('pick')}>
            Stop the game
          </button>
        </div>
        <TwoLaptops
          channel={channel}
          me={me}
          units={learning.units}
          onFinish={(mine, partner) => {
            const ps = [me, { profileId: partner?.profileId ?? 'unknown', name: partner?.displayName ?? 'Partner' }];
            // A game nobody joined is removed at once; a played game stays until the next sweep so the partner can read the result.
            if (!partner && channel.meta.hostProfileId === profileId) void channel.cleanUp().catch(() => {});
            if (partner) void finish(setOf(learning.units, channel.meta), ps, [mine, partner.answers], channel.meta.code, false);
            else setStage('pick');
          }}
        />
      </section>
    );
  }

  return (
    <section className="stack">
      <h1>Play together</h1>
      {open && (
        <div className="card soft between" role="status">
          <strong>
            {open.hostName} started a game: {COOP_INFO[open.mode].title}
          </strong>
          <button type="button" className="primary" onClick={() => void joinGame(open.code)}>
            Join {open.hostName}
          </button>
        </div>
      )}
      <div className="grid picks">
        {PICK_MODES.map((m) => (
          <button type="button" key={m} className="card option" aria-pressed={mode === m} onClick={() => setMode(m)}>
            <strong>{COOP_INFO[m].title}</strong>
            <div className="small muted">{COOP_INFO[m].blurb}</div>
          </button>
        ))}
      </div>
      <div className="grid">
        <div className="card stack">
          <h2>One laptop</h2>
          {partners.length === 0 ? (
            <p className="small muted">Add your partner as a learner first (Switch learner, then add).</p>
          ) : (
            partners.map((p) => (
              <button type="button" key={p.profileId} className="primary" onClick={() => startLocal({ profileId: p.profileId, name: p.displayName })}>
                Play with {p.displayName}
              </button>
            ))
          )}
        </div>
        {!onSignIn && (
        <div className="card stack">
          <h2>Two laptops</h2>
          {!service.isPaired ? (
            <p className="small muted">Both computers need sync set up (Settings) to play on two laptops.</p>
          ) : mode === 'roleplay' ? (
            <p className="small muted">Roleplay is played on one laptop, sitting together.</p>
          ) : (
            <>
              <button
                type="button"
                className="primary"
                onClick={async () => {
                  setError(null);
                  try {
                    const relay = await service.coopRelay();
                    const up = reach(data.states[profileId]!, learning.units);
                    const ch = await CoopChannel.host(relay!, { ...planGame(mode, learning.units, [data.states[profileId]!], up, 10), hostProfileId: profileId, hostName: me.name });
                    setChannel(ch);
                    setStage('remote');
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Start a game on two laptops
              </button>
              <div className="row">
                <input type="text" aria-label="Game code" placeholder="Code from the other laptop" value={code} onChange={(e) => setCode(e.target.value)} style={{ maxWidth: '12rem' }} />
                <button
                  type="button"
                  disabled={code.trim().length < 5}
                  onClick={() => void joinGame(code)}
                >
                  Join
                </button>
              </div>
            </>
          )}
          {error && <p role="alert" className="feedback bad">{error}</p>}
        </div>
        )}
      </div>
      <button type="button" className="ghost" onClick={() => go({ name: 'home' })}>
        Back
      </button>
    </section>
  );
}
