import { useMemo, useState } from 'react';
import { NOTE_IDEAS } from '../../content/noteIdeas';
import type { FridgeNote, ProfileState } from '../../core/fold';
import { NOTE_MAX, unknownWords } from '../../learn/notes';
import { proofread } from '../../learn/proofread';
import { Marks } from './Marks';
import { useApp } from '../context';
import { Listen } from './bits';
import { Dutch } from './Dutch';

const DAY = 86_400_000;
/** A note hangs for two weeks. */
const HANGS = 14 * DAY;
const NOTE_XP = 10;

const hanging = (n: FridgeNote | undefined, now: number) => (n && now - n.wall < HANGS ? n : undefined);
function when(wall: number, dayStart: number) {
  if (wall >= dayStart) return 'today';
  const days = Math.ceil((dayStart - wall) / DAY);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** The fridge door: a few sentences of Dutch for each other. Real writing for a real reader, and nobody marks it. */
export function Fridge({ st, partner, dayStart }: { st: ProfileState; partner: ProfileState; dayStart: number }) {
  const { learning, profileId } = useApp();
  const [now] = useState(() => Date.now());
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [idea, setIdea] = useState(() => Math.floor(now / DAY) % NOTE_IDEAS.length);
  const [saving, setSaving] = useState(false);
  // The word being typed is not finished yet.
  const unknown = useMemo(() => unknownWords(learning.units, text.replace(/[\p{L}'’-]+$/u, '')), [learning.units, text]);
  // The same for a sentence: only what is finished is looked at.
  const tip = useMemo(() => proofread(learning.units, text).find((e) => !e.maybe && (e.to < text.length - 1 || /[.!?]\s*$/.test(text))), [learning.units, text]);
  const name = partner.settings.displayName;
  const theirs = hanging(partner.note, now);
  const mine = hanging(st.note, now);
  const liked = theirs && st.likedNote === theirs.id;
  const about = NOTE_IDEAS[idea]!;

  const pin = async () => {
    if (saving || !text.trim()) return;
    setSaving(true);
    try {
      const first = !st.note || st.note.wall < dayStart;
      await learning.pinNote(profileId, text);
      if (first) await learning.awardXp(profileId, NOTE_XP, 'A note in Dutch');
      setText('');
      setWriting(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="fridge" aria-label="On the fridge">
      <h2>On the fridge</h2>
      <div className="notes">
        {theirs && (
          <div className="note-paper">
            <p className="note-text">
              <Dutch text={theirs.text} />
            </p>
            <p className="small">
              {name}, {when(theirs.wall, dayStart)}
            </p>
            <div className="row">
              <Listen text={theirs.text} />
              <button type="button" aria-pressed={!!liked} disabled={!!liked} onClick={() => void learning.likeNote(profileId, theirs.id)}>
                <span aria-hidden="true">♥</span> {liked ? 'You like it' : 'Like it'}
              </button>
            </div>
          </div>
        )}
        {mine && !writing ? (
          <div className="note-paper mine">
            <p className="note-text" lang="nl">
              {mine.text}
            </p>
            <p className="small">
              You, {when(mine.wall, dayStart)}.{partner.likedNote === mine.id && ` ♥ ${name} likes it.`}
            </p>
            <div className="row">
              <button type="button" onClick={() => setWriting(true)}>
                Write a new one
              </button>
              <button type="button" className="ghost" onClick={() => void learning.pinNote(profileId, '')}>
                Take it off
              </button>
            </div>
          </div>
        ) : (
          <form
            className="note-form"
            onSubmit={(e) => {
              e.preventDefault();
              void pin();
            }}
          >
            <label htmlFor="note">
              <strong>{theirs ? `Write back to ${name}` : `Leave ${name} a note in Dutch`}</strong>
            </label>
            <p className="small">
              {about.en}:{' '}
              <button type="button" className="chip" lang="nl" onClick={() => setText((t) => (t.trim() ? `${t.trimEnd()} ${about.start}` : about.start))}>
                {about.start.trim()} …
              </button>{' '}
              <button type="button" className="ghost small" onClick={() => setIdea((idea + 1) % NOTE_IDEAS.length)}>
                Another idea
              </button>
            </p>
            <textarea id="note" lang="nl" rows={3} maxLength={NOTE_MAX} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
            <p className="small muted" role="status">
              {tip ? (
                <>
                  <Marks text={tip.original} edits={[{ ...tip, from: 0, to: tip.original.length }]} /> {tip.explanation}
                </>
              ) : unknown.length > 0 ? `Not in the course, so look once more: ${unknown.slice(0, 5).join(', ')}` : `One sentence is enough. Nobody marks it, and only ${name} can read it.`}
            </p>
            <div className="row">
              <button type="submit" className="say" disabled={saving || !text.trim()}>
                Hang it up
              </button>
              {writing && (
                <button type="button" className="ghost" onClick={() => setWriting(false)}>
                  Keep the old one
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
