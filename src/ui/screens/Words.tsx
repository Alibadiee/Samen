import { useMemo, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { stripAccents } from '../../content/text';
import { seededShuffle } from '../../learn/coop';
import { openedUnits } from '../../learn/planner';
import { wordCardId, type CardState } from '../../learn/srs';
import { strengthOf, STRENGTH, type Strength } from '../../learn/strength';
import { Dutch } from '../components/Dutch';
import { Lemma } from '../components/Lemma';
import { PersianNote, Speak } from '../components/bits';
import { useApp } from '../context';
import { MatchGame } from '../players/MatchGame';
import { useLive } from '../useService';

interface Row {
  key: string;
  unit: number;
  l: LexemeEntry;
  r?: CardState;
  p?: CardState;
  strength: Strength;
}

const FILTERS: { id: Strength | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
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
export function Words() {
  const { learning, profileId, go } = useApp();
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<Strength | 'all'>('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [game, setGame] = useState<LexemeEntry[] | null>(null);
  const state = useLive((s) => s.profileState(profileId), [profileId]);
  const rows = useMemo<Row[]>(() => {
    if (!state) return [];
    const cards = learning.cards(state);
    const units = openedUnits({
      units: learning.units,
      completedLessonIds: new Set(Object.keys(state.lessons)),
      startUnitId: state.placement?.startUnitId ?? state.settings.startUnitId ?? 'u01',
      testedOutUnitIds: state.placement?.testedOutUnitIds ?? [],
    });
    return units.flatMap((u) =>
      u.lexicon.map((l) => {
        const r = cards.get(wordCardId(u.id, l.id, 'r'));
        const p = cards.get(wordCardId(u.id, l.id, 'p'));
        return { key: `${u.id}/${l.id}`, unit: u.number, l, r, p, strength: strengthOf(r, p) };
      }),
    );
  }, [state, learning]);
  if (!state) return <p>Loading…</p>;
  if (game) return <MatchGame words={game} onDone={() => setGame(null)} />;

  const count = (id: Strength | 'all') => (id === 'all' ? rows.length : rows.filter((r) => r.strength === id).length);
  const q = stripAccents(query.trim().toLowerCase());
  const shown = rows.filter((r) => (filter === 'all' || r.strength === filter) && (!q || stripAccents(`${lemmaLabel(r.l)} ${r.l.en}`.toLowerCase()).includes(q)));
  const met = rows.filter((r) => r.strength !== 'new');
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
          <button type="button" className="primary" onClick={() => setGame(gameWords())}>
            Play word match
          </button>
        </div>
      </div>
      <p className="lead">
        You have met {met.length} of the {rows.length} words in the houses you have reached.
      </p>
      <div className="meter" role="img" aria-label={(['strong', 'known', 'learning', 'trouble', 'new'] as const).map((s) => `${STRENGTH[s]}: ${count(s)}`).join(', ')}>
        {(['strong', 'known', 'learning', 'trouble', 'new'] as const).map((s) => count(s) > 0 && <span key={s} className={s} style={{ flexGrow: count(s) }} />)}
      </div>
      <input type="text" aria-label="Search your words" placeholder="Search in Dutch or English" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="row" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button type="button" key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label} {count(f.id)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="muted">No words here.</p>
      ) : (
        <ul className="words">
          {shown.map((r) => (
            <li key={r.key}>
              <button type="button" className="word-row" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>
                <span className={`dots ${r.strength}`} title={STRENGTH[r.strength]} aria-hidden="true">
                  <i />
                  <i />
                  <i />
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
                  <p>
                    <Dutch text={r.l.example.nl} />
                    <br />
                    <span className="muted">{r.l.example.en}</span>
                  </p>
                  {r.l.note && <p className="muted small">{r.l.note}</p>}
                  <PersianNote text={r.l.fa} />
                  <p className="muted small">
                    {STRENGTH[r.strength]}, from unit {r.unit}. {nextReview(r, now)}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
