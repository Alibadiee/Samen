import { useState } from 'react';
import type { LexemeEntry } from '../../content/schema';

const src = (name: string) => `/pics/${name}.svg`;

/** The picture of a word, on a light tile so that it also shows in the dark. Words without one, mostly abstract, show nothing. */
export function Pic({ l, size = 's' }: { l: Pick<LexemeEntry, 'pic'>; size?: 's' | 'm' | 'l' }) {
  const [gone, setGone] = useState<string>();
  if (!l.pic || gone === l.pic) return null;
  return (
    <span className={`pic ${size}`} aria-hidden="true">
      <img src={src(l.pic)} alt="" width={32} height={32} draggable={false} onError={() => setGone(l.pic)} />
    </span>
  );
}

/** Fetch the pictures of words that come up soon, so that none of them appears late. */
export function fetchPics(words: LexemeEntry[]) {
  for (const l of words) if (l.pic) new Image().src = src(l.pic);
}
