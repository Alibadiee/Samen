import { canonicalJson, type SamenEvent } from './events';
import { compareHlc } from './hlc';

export function sortEvents(events: SamenEvent[]): SamenEvent[] {
  return [...events].sort((a, b) => compareHlc(a.hlc, b.hlc) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface MergeReport {
  events: SamenEvent[];
  added: SamenEvent[];
  duplicates: number;
  /** Same id, different content. Should never happen; the local copy is kept and the case is reported. */
  collisions: { id: string; kept: SamenEvent; rejected: SamenEvent }[];
}

/**
 * Union of two event sets. Commutative, associative and idempotent on the resulting event set,
 * which is what lets two devices converge whatever order they sync in.
 */
export function mergeEvents(local: SamenEvent[], incoming: SamenEvent[]): MergeReport {
  const byId = new Map<string, SamenEvent>();
  for (const e of local) byId.set(e.id, e);
  const added: SamenEvent[] = [];
  const collisions: MergeReport['collisions'] = [];
  let duplicates = 0;
  for (const e of incoming) {
    const existing = byId.get(e.id);
    if (!existing) {
      byId.set(e.id, e);
      added.push(e);
    } else if (canonicalJson(existing) === canonicalJson(e)) {
      duplicates++;
    } else {
      // Deterministic winner so both devices keep the same copy: lower canonical JSON wins.
      const keepExisting = canonicalJson(existing) <= canonicalJson(e);
      const kept = keepExisting ? existing : e;
      const rejected = keepExisting ? e : existing;
      byId.set(e.id, kept);
      collisions.push({ id: e.id, kept, rejected });
    }
  }
  return { events: sortEvents([...byId.values()]), added: sortEvents(added), duplicates, collisions };
}

export interface SequenceGap {
  profileId: string;
  deviceId: string;
  /** Sequence numbers that are missing between 1 and the highest one seen. */
  missing: number[];
  highest: number;
}

/** Each device numbers its events per profile 1, 2, 3, ... A hole means a lost or damaged file. */
export function findSequenceGaps(events: SamenEvent[]): SequenceGap[] {
  const groups = new Map<string, { profileId: string; deviceId: string; seqs: Set<number> }>();
  for (const e of events) {
    const key = `${e.profileId}|${e.deviceId}`;
    let g = groups.get(key);
    if (!g) {
      g = { profileId: e.profileId, deviceId: e.deviceId, seqs: new Set() };
      groups.set(key, g);
    }
    g.seqs.add(e.seq);
  }
  const gaps: SequenceGap[] = [];
  for (const g of groups.values()) {
    const highest = Math.max(...g.seqs);
    const missing: number[] = [];
    for (let s = 1; s <= highest && missing.length < 1000; s++) if (!g.seqs.has(s)) missing.push(s);
    if (missing.length) gaps.push({ profileId: g.profileId, deviceId: g.deviceId, missing, highest });
  }
  return gaps;
}
