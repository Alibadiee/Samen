import { useMemo } from 'react';
import { lemmaLabel } from '../../content/spoken';
import type { Beat, Track } from '../../learn/listen';
import { stageAt } from '../cast/act';
import { useSpeaking } from '../cast/live';
import { byPhone, placeOfUnit } from '../cast/places';
import { Stage } from '../cast/Stage';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { Star } from '../components/Star';
import { chapterCast, chapterVoices } from './ChapterPlayer';

export type Said = Extract<Beat, { say: unknown }>;

/** What someone hears now, large enough to read from across the kitchen. */
export function HearNow({ track, beat, said, answered }: { track: Track; beat: Beat | undefined; /** The last thing that was said: it stays on the screen in the silence after it. */ said: Said | undefined; answered: boolean }) {
  const speaking = useSpeaking();
  const line = said?.line;
  const cast = useMemo(() => {
    if (track.kind !== 'talk') return [];
    if (track.story) return stageAt(track.story, line ?? -1);
    const { speakers, lines } = track.talk;
    const spots = speakers.length === 2 ? [180, 460] : [120, 320, 520];
    return stageAt({ start: Object.fromEntries(speakers.map((s, i) => [s.name, { x: spots[i]!, ...(byPhone(track.unit!) && { hold: 'phone' as const }) }])), lines }, line ?? -1);
  }, [track, line]);

  if (track.kind === 'talk') {
    const l = line === undefined ? undefined : track.talk.lines[line];
    return (
      <div className="stack hear-talk">
        <h2 lang="nl">{track.talk.title}</h2>
        <Stage place={track.story?.place ?? placeOfUnit(track.unit!)} rain={track.story?.rain} cast={cast} voices={Object.fromEntries(track.talk.speakers.map((s) => [s.name, s.voice]))} line={speaking} label={track.talk.setting} />
        {l ? (
          <div className="hear-line">
            <p className="nl" lang="nl">
              {l.nl}
            </p>
            <p className="muted">{said?.say === 'en' ? l.en : '\u00a0'}</p>
          </div>
        ) : (
          <p className="muted hear-line">{track.talk.setting}</p>
        )}
      </div>
    );
  }
  if (track.kind === 'chapter') {
    const c = track.chapter;
    const s = line === undefined ? undefined : c.text.flat()[line];
    return (
      <div className="stack hear-talk">
        <h2 lang="nl">{c.title}</h2>
        <Stage place={c.place} cast={chapterCast(c)} voices={chapterVoices(c)} label="" />
        <div className="hear-line">
          <p className="nl" lang="nl">
            {s?.nl ?? '\u00a0'}
          </p>
          <p className="muted">{s ? (said?.say === 'en' ? s.en : '\u00a0') : c.titleEn}</p>
        </div>
      </div>
    );
  }
  const { l, ask } = track;
  const why = beat && 'pause' in beat ? beat.why : undefined;
  const nl = ask === 'nl' || answered;
  const en = ask === 'en' || answered;
  return (
    <div className="stack hear-word">
      <span className="hear-pic">{en && <Pic l={l} size="l" />}</span>
      <p className={`headword${lemmaLabel(l).length > 18 ? ' long' : ''}`}>{nl ? <Lemma l={l} /> : l.en}</p>
      <p className="big">{nl && en ? l.en : '\u00a0'}</p>
      <p className="nl" lang="nl">
        {ask === 'nl' && answered ? l.example.nl : '\u00a0'}
      </p>
      <p className="hear-cue" role="status">
        {why === 'repeat' ? 'Say it after me' : why === 'think' ? (ask === 'en' ? 'Say it in Dutch' : 'What does it mean?') : '\u00a0'}
      </p>
      <Star id={track.id} label={lemmaLabel(l)} />
    </div>
  );
}
