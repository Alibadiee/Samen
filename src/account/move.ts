import type { SamenService } from '../app/service';
import { canonicalJson, type SamenEvent } from '../core/events';
import { migrateRawEvent } from '../core/migrations';
import { chunkIndex, chunkPath, serializeChunk } from '../sync/engine';
import { RelayError, type Relay } from '../sync/relay';

/**
 * Copy one learner's whole history from this computer's older storage into their account, then read it back and compare.
 * The older storage is only read, never changed. Safe to repeat: it adds what is missing, so a second laptop with
 * something extra can bring that too.
 */
export async function moveHistory(older: SamenService, account: Relay, profileId: string): Promise<{ events: number }> {
  if (older.isPaired) {
    // First collect what the other computer has already sent.
    const r = await older.syncNow();
    if (r?.status === 'offline') throw new RelayError('Samen needs an internet connection to move your progress. Nothing was changed.', true);
    if (r?.status === 'readOnly') throw new RelayError(r.readOnlyReason ?? 'Update Samen first.', false);
  }
  const events = await older.store.eventsForProfile(profileId);
  const files = new Map<string, SamenEvent[]>();
  for (const e of events) {
    const path = chunkPath(profileId, e.deviceId, chunkIndex(e.seq));
    files.set(path, [...(files.get(path) ?? []), e]);
  }
  const paths = [...files.keys()];
  const before = await account.readMany(paths);
  for (const [path, mine] of files) {
    const all = new Map(parseFile(before[path]).map((e) => [e.id, e]));
    const had = all.size;
    for (const e of mine) if (!all.has(e.id)) all.set(e.id, e);
    if (all.size > had) await account.write(path, serializeChunk([...all.values()].sort((a, b) => a.seq - b.seq)));
  }
  const after = await account.readMany(paths);
  const stored = new Map(paths.flatMap((p) => parseFile(after[p])).map((e) => [e.id, canonicalJson(e)]));
  const missing = events.filter((e) => stored.get(e.id) !== canonicalJson(e)).length;
  if (missing) throw new RelayError(`${missing} of ${events.length} items did not arrive in your account. Your progress here is unchanged. Please try again.`, true);
  return { events: events.length };
}

function parseFile(text: string | null | undefined): SamenEvent[] {
  const out: SamenEvent[] = [];
  for (const line of (text ?? '').split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(migrateRawEvent(JSON.parse(line)));
    } catch {
      // A damaged line is replaced by the copy on this computer.
    }
  }
  return out;
}
