import { STORIES, type Story } from '../content/stories';

/** The stories someone has seen to the end, kept on this device. */
const key = (profileId: string) => `samen.stories.${profileId}`;

export function watched(profileId: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key(profileId)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markWatched(profileId: string, id: string) {
  try {
    localStorage.setItem(key(profileId), JSON.stringify([...new Set([...watched(profileId), id])]));
  } catch {
    // Storage refused: it is offered as new again.
  }
}

/** The first story not seen yet; after that they take turns, a new one each day. */
export function nextStory(profileId: string, day = Math.floor(Date.now() / 86_400_000)): Story {
  const seen = new Set(watched(profileId));
  return STORIES.find((s) => !seen.has(s.id)) ?? STORIES[day % STORIES.length]!;
}
