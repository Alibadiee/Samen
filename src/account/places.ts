import type { KeyValueStorage } from '../adapters/keys';
import type { Relay } from '../sync/relay';

/** Where someone stopped in each lesson, so a phone can carry on from a laptop. The newest one wins. */
export const PLACES_FILE = 'state/places.json';
const KEEP_MS = 14 * 86_400_000;

type Place = { at: number } & Record<string, unknown>;
type Places = Record<string, Place>;

const prefix = (profileId: string) => `samen.place.${profileId}.`;

export interface ListableStorage extends KeyValueStorage {
  keys(): string[];
}

export function localPlaces(storage: ListableStorage, profileId: string): Places {
  const out: Places = {};
  for (const k of storage.keys()) {
    if (!k.startsWith(prefix(profileId))) continue;
    const p = parse(storage.getItem(k));
    if (p) out[k.slice(prefix(profileId).length)] = p;
  }
  return out;
}

function parse(raw: string | null): Place | null {
  try {
    const p = JSON.parse(raw ?? 'null') as Place | null;
    return p && typeof p.at === 'number' ? p : null;
  } catch {
    return null;
  }
}

export async function syncPlaces(relay: Relay, storage: ListableStorage, profileId: string, now = Date.now()): Promise<void> {
  const raw = (await relay.readMany([PLACES_FILE]))[PLACES_FILE] ?? null;
  let remote: Places = {};
  try {
    remote = (JSON.parse(raw ?? '{}') as { places?: Places }).places ?? {};
  } catch {
    // Damaged: replaced below by what this device knows.
  }
  const local = localPlaces(storage, profileId);
  const merged: Places = {};
  for (const k of [...new Set([...Object.keys(remote), ...Object.keys(local)])].sort()) {
    const r = remote[k];
    const l = local[k];
    const best = !r ? l! : !l ? r : l.at >= r.at ? l : r;
    if (typeof best.at !== 'number' || now - best.at > KEEP_MS) {
      storage.removeItem(prefix(profileId) + k);
      continue;
    }
    merged[k] = best;
    if (best !== l) storage.setItem(prefix(profileId) + k, JSON.stringify(best));
  }
  const text = JSON.stringify({ v: 1, places: merged });
  if (text !== raw && (raw !== null || Object.keys(merged).length)) await relay.write(PLACES_FILE, text);
}
