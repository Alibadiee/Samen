import { useMemo, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { stripAccents } from '../../content/text';
import { seededShuffle } from '../../learn/coop';
import { PHRASE_UNIT, PHRASES } from '../../content/phrases';
import { lexemeOf, openedUnits } from '../../learn/planner';
import type { CardState } from '../../learn/srs';
import { strengthOf, STRENGTH, type Strength } from '../../learn/strength';
import { ownId, ownLexeme } from '../../learn/ownWords';
import { AddWord } from '../components/AddWord';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { Star } from '../components/Star';
import { PersianNote, Speak } from '../components/bits';
import { Examples } from '../players/WordCard';
import { useApp } from '../context';
import { MatchGame } from '../players/MatchGame';
import { useLive } from '../useService';

interface Row {
  /** Card id without a direction. */
  key: string;
  /** The unit it comes from; 0 for an everyday phrase. */
  unit: number;
  l: LexemeEntry;
  r?: CardState;
  p?: CardState;
  strength: Strength;
  /** When it was first met. */
  met: number;
  /** From a house the starting check skipped, because the learner could do that already. */
  skipped?: boolean;
}

/** Rows on the screen at first, and with each "Show more". */
const PAGE = 60;

type Filter = Strength | 'all' | 'saved' | 'phrases' | 'own';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'saved', label: 'Saved' },
  { id: 'own', label: 'My own' },
  { id: 'phrases', label: 'Phrases' },
  { id: 'trouble', label: 'Trouble' },
  { id: 'learning', label: 'Learning' },
  { id: 'known', label: 'Known' },
  { id: 'strong', label: 'Strong' },
  { id: 'new', label: 'Not yet met' },
];

const day = 86_400_000;
function nextReview(r: Row, now: number): string {
  const due = [r.r, r.p].flatMap((c) => (c ? [c.card.due.getTime()] : []));
  if (!due.length) return 'Comes up in a session soon.';
  const days = Math.ceil((Math.min(...due) - now) / day);
  return days <= 0 ? 'Ready for review now.' : days === 1 ? 'Next review tomorrow.' : `Next review in ${days} days.`;
}

/** Every word of the units you have opened, and how well you know each one. */
export function Words({ add, sentence }: { add?: string; sentence?: string }) {
  const { learning, profileId, go } = useApp();
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(add !== undefined);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [most, setMost] = useState(PAGE);
  const [game, setGame] = useState<LexemeEntry[] | null>(null);
  const state = useLive((s) => s.profileState(profileId), [profileId]);
  const { rows, phrases, saved, own } = useMemo<Record<'rows' | 'phrases' | 'saved' | 'own', Row[]>>(() => {
    if (!state) return { rows: [], phrases: [], saved: [], own: [] };
    const cards = learning.cards(state);
    const units = openedUnits({
      units: learning.units,
      completedLessonIds: new Set(Object.keys(state.lessons)),
      startUnitId: state.placement?.startUnitId ?? state.settings.startUnitId ?? 'u01',
      testedOutUnitIds: state.placement?.testedOutUnitIds ?? [],
    });
    const tested = new Set(state.placement?.testedOutUnitIds ?? []);
    const row = (key: string, unit: number, l: LexemeEntry): Row => {
      const r = cards.get(`${key}:r`);
      const p = cards.get(`${key}:p`);
      const met = Math.min(Infinity, ...(state.reviewsByCard[`${key}:r`] ?? []).map((x) => x.wall));
      return { key, unit, l, r, p, strength: strengthOf(r, p), met, skipped: tested.has(key.split(':')[1]!) };
    };
    return {
      // The words you have met come first, the latest on top. Then those of the house you are in, and the skipped ones last.
      rows: units
        .flatMap((u) => u.lexicon.map((l) => row(`w:${u.id}:${l.id}`, u.number, l)))
        .sort((a, b) => (a.met !== b.met ? (a.met === Infinity ? 1 : b.met === Infinity ? -1 : b.met - a.met) : Number(a.skipped) - Number(b.skipped))),
      phrases: PHRASES.map((l) => row(`w:${PHRASE_UNIT}:${l.id}`, 0, l)),
      own: Object.keys(state.ownWords)
        .reverse()
        .flatMap((id) => {
          const l = ownLexeme(id);
          return l ? [row(ownId(id), 0, l)] : [];
        }),
      // Newest first, also from houses not reached yet: any word in a text can be saved.
      saved: Object.entries(state.starred)
        .sort((a, b) => b[1] - a[1])
        .flatMap(([id]) => {
          const found = lexemeOf(learning.units, id);
          return found ? [row(id, found.unit?.number ?? 0, found.lexeme)] : [];
        }),
    };
  }, [state, learning]);
  if (!state) return <p>Loading…</p>;
  if (game) return <MatchGame words={game} onDone={() => setGame(null)} />;

  const of = (id: Filter) => (id === 'all' ? rows : id === 'saved' ? saved : id === 'phrases' ? phrases : id === 'own' ? own : rows.filter((r) => r.strength === id));
  const count = (id: Filter) => of(id).length;
  const q = stripAccents(query.trim().toLowerCase());
  // A search from "All" also looks through the phrases.
  const shown = (filter === 'all' && q ? [...rows, ...own, ...phrases] : of(filter)).filter((r) => (!q || stripAccents(`${lemmaLabel(r.l)} ${r.l.en}`.toLowerCase()).includes(q)));
  const met = rows.filter((r) => r.strength !== 'new');
  const skipped = rows.filter((r) => r.strength === 'new' && r.skipped).length;
  const gameWords = () => seededShuffle(met.length >= 10 ? met : rows, crypto.randomUUID()).slice(0, 15).map((r) => r.l);

  return (
    <section className="stack">
      <div className="between">
        <h1>Your words</h1>
        <div className="row">
          {count('trouble') > 0 && (
            <button type="button" onClick={() => go({ name: 'trouble' })}>
              Practise trouble words
            </button>
          )}
          {saved.length > 0 && (
            <button type="button" onClick={() => go({ name: 'saved' })}>
              Review saved words
            </button>
          )}
          <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            Add a word
          </button>
          <button type="button" className="primary" onClick={() => setGame(gameWords())}>
            Play word match
          </button>
        </div>
      </div>
      <p className="lead">
        You have met {met.length} of the {rows.length} words in the houses you have reached.
        {skipped > 0 && ` ${skipped} of the others are from houses you skipped.`}
      </p>
      <div className="meter" role="img" aria-label={(['strong', 'known', 'learning', 'trouble', 'new'] as const).map((s) => `${STRENGTH[s]}: ${count(s)}`).join(', ')}>
        {(['strong', 'known', 'learning', 'trouble', 'new'] as const).map((s) => count(s) > 0 && <span key={s} className={s} style={{ flexGrow: count(s) }} />)}
      </div>
      {adding && <AddWord word={add} sentence={sentence} met={(id) => !!state.reviewsByCard[`${id}:r`]?.length} />}
      <input type="text" aria-label="Search your words" placeholder="Search in Dutch or English" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="row" role="group" aria-label="Show">
        {FILTERS.filter((f) => f.id === filter || ['all', 'saved', 'own'].includes(f.id) || count(f.id) > 0).map((f) => (
          <button type="button" key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => (setFilter(f.id), setMost(PAGE))}>
            {f.label} {count(f.id)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="muted">{filter === 'saved' ? 'Nothing saved yet. Tap the star on a card, or tap a word in a text and then the star.' : filter === 'own' ? 'None yet. Press “Add a word” when you hear or read a new one.' : 'No words here.'}</p>
      ) : (
        <ul className="words">
          {shown.slice(0, most).map((r) => (
            <li key={r.key}>
              <Star id={r.key} label={lemmaLabel(r.l)} />
              <button type="button" className="word-row" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>
                <span className={`dots ${r.strength}`} title={STRENGTH[r.strength]} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span>
                  <Pic l={r.l} />
                </span>
                <span className="word-nl">
                  <Lemma l={r.l} />
                </span>
                <span className="muted">{r.l.en}</span>
                <span className="sr-only">{STRENGTH[r.strength]}</span>
              </button>
              {open === r.key && (
                <div className="word-more stack">
                  <div className="row">
                    <Speak text={lemmaLabel(r.l)} />
                    {r.l.plural && <span lang="nl">de {r.l.plural}</span>}
                    {r.l.verb && (
                      <span lang="nl">
                        {r.l.verb.present3}, {r.l.verb.pastSg}, {r.l.verb.aux === 'zijn' ? 'is' : 'heeft'} {r.l.verb.participle}
                      </span>
                    )}
                  </div>
                  <Examples l={r.l} />
                  {r.l.note && <p className="muted small">{r.l.note}</p>}
                  <PersianNote text={r.l.fa} />
                  <p className="muted small">
                    {STRENGTH[r.strength]}{r.unit > 0 && `, from unit ${r.unit}`}. {nextReview(r, now)}
                  </p>
                  {state.ownWords[r.l.id] && r.key === ownId(r.l.id) && (
                    <div className="row">
                      <button type="button" className="ghost small" onClick={() => void learning.removeWord(profileId, state.ownWords[r.l.id]!)}>
                        Take this word away
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {shown.length > most && (
        <button type="button" onClick={() => setMost(most + 2 * PAGE)}>
          Show more ({shown.length - most} left)
        </button>
      )}
    </section>
  );
}
