import { backupFileName, createBackup } from '../core/backup';
import { canonicalJson, SCHEMA_VERSION, type SamenEvent } from '../core/events';
import { findSequenceGaps, type SequenceGap } from '../core/merge';
import { migrateRawEvent, NewerSchemaError } from '../core/migrations';
import type { LocalStore } from '../store/localStore';
import { RelayAuthError, RelayError, type Relay, type RelayFile } from './relay';

export const CHUNK_SIZE = 500;
const MAX_BACKUP_BYTES = 15 * 1024 * 1024;
const EVENTS_RE = /^profiles\/([0-9a-f-]{36})\/events\/([0-9a-f-]{36})\/(\d{6})\.jsonl$/;
const SNAPSHOT_RE = /^profiles\/([0-9a-f-]{36})\/snapshots\/([^/]+)\.json$/;

export function chunkIndex(seq: number, size = CHUNK_SIZE) {
  return Math.floor((seq - 1) / size);
}
export function chunkPath(profileId: string, deviceId: string, idx: number) {
  return `profiles/${profileId}/events/${deviceId}/${String(idx).padStart(6, '0')}.jsonl`;
}
export function serializeChunk(events: SamenEvent[]): string {
  return events.map((e) => canonicalJson(e)).join('\n') + '\n';
}
const byteLength = (s: string) => new TextEncoder().encode(s).length;

export type SyncIssue =
  | { kind: 'corruptFile'; path: string; line: number; message: string }
  | { kind: 'wrongPlace'; path: string; line: number }
  | { kind: 'sequenceGap'; gap: SequenceGap }
  | { kind: 'collision'; eventId: string }
  | { kind: 'auth'; message: string }
  | { kind: 'offline'; message: string }
  | { kind: 'error'; message: string };

export type SyncStatus = 'synced' | 'needsAttention' | 'offline' | 'readOnly' | 'notConfigured';

export interface SyncReport {
  status: SyncStatus;
  pushed: number;
  pulled: number;
  filesRead: number;
  filesWritten: number;
  issues: SyncIssue[];
  readOnlyReason: string | null;
  finishedAt: number;
}

export interface SnapshotFile {
  format: 'samen-snapshot';
  schemaVersion: number;
  profileId: string;
  /** Highest seq included, per device. */
  covers: Record<string, number>;
  events: SamenEvent[];
}

export interface EngineOptions {
  chunkSize?: number;
  snapshotEvery?: number;
  keepSnapshots?: number;
  backupEveryMs?: number;
  keepBackups?: number;
  now?: () => number;
}

/**
 * Two-way sync through the relay. Every device writes only its own files, so no file ever has two writers.
 * The engine is safe to stop at any point: the next run redoes whatever was not confirmed.
 */
export class SyncEngine {
  private running: Promise<SyncReport> | null = null;
  private readonly o: Required<EngineOptions>;

  constructor(
    private readonly store: LocalStore,
    private readonly relay: Relay,
    opts: EngineOptions = {},
  ) {
    this.o = {
      chunkSize: opts.chunkSize ?? CHUNK_SIZE,
      snapshotEvery: opts.snapshotEvery ?? 1000,
      keepSnapshots: opts.keepSnapshots ?? 3,
      backupEveryMs: opts.backupEveryMs ?? 7 * 86_400_000,
      keepBackups: opts.keepBackups ?? 12,
      now: opts.now ?? Date.now,
    };
  }

  /** Runs one sync; concurrent callers share the same run. */
  sync(): Promise<SyncReport> {
    if (!this.running) this.running = this.run().finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<SyncReport> {
    const report: SyncReport = { status: 'synced', pushed: 0, pulled: 0, filesRead: 0, filesWritten: 0, issues: [], readOnlyReason: null, finishedAt: 0 };
    try {
      const files = await this.relay.list('profiles');
      await this.pull(files, report);
      report.readOnlyReason = (await this.store.getMeta('readOnlyReason')) ?? null;
      if (!report.readOnlyReason) {
        await this.push(files, report);
        await this.maybeSnapshot(files, report);
        await this.maybeBackup(report);
      }
      const all = await this.store.allEvents();
      for (const gap of findSequenceGaps(all)) {
        if (gap.deviceId !== this.store.deviceId) report.issues.push({ kind: 'sequenceGap', gap });
      }
      await this.store.setMeta('lastSyncAt', this.o.now());
    } catch (err) {
      if (err instanceof RelayAuthError) report.issues.push({ kind: 'auth', message: err.message });
      else if (err instanceof RelayError && err.retryable) report.issues.push({ kind: 'offline', message: err.message });
      else report.issues.push({ kind: 'error', message: (err as Error).message });
    }
    report.status = report.readOnlyReason
      ? 'readOnly'
      : report.issues.some((i) => i.kind === 'offline')
        ? 'offline'
        : report.issues.length
          ? 'needsAttention'
          : 'synced';
    report.finishedAt = this.o.now();
    return report;
  }

  private async pull(files: RelayFile[], report: SyncReport) {
    const cursor = { ...((await this.store.getMeta('remoteCursor')) ?? {}) };
    const me = this.store.deviceId;
    const localEvents = await this.store.allEvents();
    const haveSeq = new Map<string, number>(); // "profile|device" -> highest contiguous seq held locally
    for (const g of groupContiguous(localEvents)) haveSeq.set(g.key, g.contiguous);

    // Fresh device: load the newest snapshot per profile first, so old chunks can be skipped.
    const snapshotsByProfile = new Map<string, RelayFile[]>();
    for (const f of files) {
      const m = SNAPSHOT_RE.exec(f.path);
      if (m) snapshotsByProfile.set(m[1]!, [...(snapshotsByProfile.get(m[1]!) ?? []), f]);
    }
    for (const [profileId, snaps] of snapshotsByProfile) {
      const knowsProfile = localEvents.some((e) => e.profileId === profileId);
      if (knowsProfile) continue;
      const newest = [...snaps].sort((a, b) => (a.path < b.path ? 1 : -1))[0]!;
      const contents = await this.relay.readMany([newest.path]);
      report.filesRead++;
      const text = contents[newest.path];
      if (!text) continue;
      try {
        const snap = JSON.parse(text) as SnapshotFile;
        if (snap.schemaVersion > SCHEMA_VERSION) throw new NewerSchemaError(snap.schemaVersion);
        const evs = snap.events.map((e) => migrateRawEvent(e));
        const r = await this.store.ingest(evs);
        report.pulled += r.added.length;
        for (const g of groupContiguous(evs)) haveSeq.set(g.key, Math.max(haveSeq.get(g.key) ?? 0, g.contiguous));
      } catch (err) {
        if (err instanceof NewerSchemaError) return this.enterReadOnly(err, report);
        report.issues.push({ kind: 'corruptFile', path: newest.path, line: 0, message: (err as Error).message });
      }
    }

    const toRead: RelayFile[] = [];
    for (const f of files) {
      const m = EVENTS_RE.exec(f.path);
      if (!m) continue;
      const [, profileId, deviceId, idxStr] = m;
      if (deviceId === me) continue;
      const c = cursor[f.path];
      if (c && c.size === f.size && c.modified === f.modified) continue;
      const lastSeqInChunk = (Number(idxStr) + 1) * this.o.chunkSize;
      if ((haveSeq.get(`${profileId}|${deviceId}`) ?? 0) >= lastSeqInChunk) {
        cursor[f.path] = { size: f.size, modified: f.modified };
        continue;
      }
      toRead.push(f);
    }

    for (let i = 0; i < toRead.length; i += 50) {
      const batch = toRead.slice(i, i + 50);
      const contents = await this.relay.readMany(batch.map((f) => f.path));
      for (const f of batch) {
        report.filesRead++;
        const text = contents[f.path];
        if (text == null) continue; // deleted between list and read
        const m = EVENTS_RE.exec(f.path)!;
        const parsed: SamenEvent[] = [];
        let corrupt = false;
        const lines = text.split('\n');
        for (let ln = 0; ln < lines.length; ln++) {
          const line = lines[ln]!;
          if (!line.trim()) continue;
          try {
            const ev = migrateRawEvent(JSON.parse(line));
            if (ev.profileId !== m[1] || ev.deviceId !== m[2] || chunkIndex(ev.seq, this.o.chunkSize) !== Number(m[3])) {
              report.issues.push({ kind: 'wrongPlace', path: f.path, line: ln + 1 });
              corrupt = true;
              continue;
            }
            parsed.push(ev);
          } catch (err) {
            if (err instanceof NewerSchemaError) return this.enterReadOnly(err, report);
            corrupt = true;
            report.issues.push({ kind: 'corruptFile', path: f.path, line: ln + 1, message: (err as Error).message.slice(0, 200) });
          }
        }
        const r = await this.store.ingest(parsed);
        report.pulled += r.added.length;
        for (const c of r.collisions) report.issues.push({ kind: 'collision', eventId: c.id });
        // A damaged file is read again next time, in case its device repairs it.
        if (!corrupt) cursor[f.path] = { size: f.size, modified: f.modified };
      }
    }
    await this.store.setMeta('remoteCursor', cursor);
  }

  private async enterReadOnly(err: NewerSchemaError, report: SyncReport) {
    await this.store.setMeta('readOnlyReason', err.message);
    report.readOnlyReason = err.message;
  }

  private async push(files: RelayFile[], report: SyncReport) {
    const me = this.store.deviceId;
    const uploaded = { ...((await this.store.getMeta('uploadedSeq')) ?? {}) };
    const lastSeq = (await this.store.getMeta('lastSeq')) ?? {};
    const remoteOwn = new Map(files.filter((f) => f.path.includes(`/events/${me}/`)).map((f) => [f.path, f]));

    for (const [profileId, last] of Object.entries(lastSeq)) {
      const dirty = new Set<number>();
      const up = uploaded[profileId] ?? 0;
      if (last > up) for (let k = chunkIndex(up + 1, this.o.chunkSize); k <= chunkIndex(last, this.o.chunkSize); k++) dirty.add(k);
      // Self-repair: an own file whose size differs from what we hold was damaged (e.g. a dropped upload).
      for (let k = 0; k <= chunkIndex(Math.max(1, Math.min(up, last)), this.o.chunkSize) && up > 0; k++) {
        const path = chunkPath(profileId, me, k);
        const remote = remoteOwn.get(path);
        const events = await this.chunkEvents(profileId, k);
        if (!events.length) continue;
        if (!remote || remote.size !== byteLength(serializeChunk(events))) dirty.add(k);
      }
      for (const k of [...dirty].sort((a, b) => a - b)) {
        const events = await this.chunkEvents(profileId, k);
        if (!events.length) continue;
        await this.relay.write(chunkPath(profileId, me, k), serializeChunk(events));
        report.filesWritten++;
        report.pushed += events.filter((e) => e.seq > up).length;
        uploaded[profileId] = Math.max(uploaded[profileId] ?? 0, events.at(-1)!.seq);
        await this.store.setMeta('uploadedSeq', uploaded);
      }
    }
  }

  private async chunkEvents(profileId: string, k: number) {
    const from = k * this.o.chunkSize + 1;
    const to = (k + 1) * this.o.chunkSize;
    const evs = (await this.store.ownEventsInRange(profileId, from, to)).sort((a, b) => a.seq - b.seq);
    // Only upload a contiguous run, so the file never claims to hold events it doesn't.
    const out: SamenEvent[] = [];
    for (const e of evs) {
      if (e.seq !== from + out.length) break;
      out.push(e);
    }
    return out;
  }

  private async maybeSnapshot(files: RelayFile[], report: SyncReport) {
    const all = await this.store.allEvents();
    const gaps = findSequenceGaps(all);
    const counts = new Map<string, SamenEvent[]>();
    for (const e of all) {
      let list = counts.get(e.profileId);
      if (!list) counts.set(e.profileId, (list = []));
      list.push(e);
    }
    const last = { ...((await this.store.getMeta('lastSnapshotCount')) ?? {}) };
    for (const [profileId, events] of counts) {
      if (events.length - (last[profileId] ?? 0) < this.o.snapshotEvery) continue;
      if (gaps.some((g) => g.profileId === profileId)) continue; // never snapshot an incomplete history
      const covers: Record<string, number> = {};
      for (const e of events) covers[e.deviceId] = Math.max(covers[e.deviceId] ?? 0, e.seq);
      const snap: SnapshotFile = { format: 'samen-snapshot', schemaVersion: SCHEMA_VERSION, profileId, covers, events };
      const stamp = new Date(this.o.now()).toISOString().replace(/[:.]/g, '-');
      await this.relay.write(`profiles/${profileId}/snapshots/${stamp}_${this.store.deviceId.slice(0, 8)}.json`, JSON.stringify(snap));
      report.filesWritten++;
      last[profileId] = events.length;
      await this.store.setMeta('lastSnapshotCount', last);
      const old = files
        .filter((f) => f.path.startsWith(`profiles/${profileId}/snapshots/`))
        .sort((a, b) => (a.path < b.path ? 1 : -1))
        .slice(this.o.keepSnapshots - 1);
      for (const f of old) await this.relay.trash(f.path);
    }
  }

  private async maybeBackup(report: SyncReport) {
    const lastAt = (await this.store.getMeta('lastBackupAt')) ?? 0;
    if (this.o.now() - lastAt < this.o.backupEveryMs) return;
    const all = await this.store.allEvents();
    if (!all.length) return;
    const now = new Date(this.o.now());
    const backup = await createBackup(all, this.store.deviceId, now);
    const text = JSON.stringify(backup);
    // Past what one file may hold, the event files are the only online copy; downloading a backup still works.
    if (byteLength(text) > MAX_BACKUP_BYTES) return this.store.setMeta('lastBackupAt', this.o.now());
    await this.relay.write(`backups/${backupFileName(this.store.deviceId, now)}`, text);
    report.filesWritten++;
    await this.store.setMeta('lastBackupAt', this.o.now());
    const existing = (await this.relay.list('backups')).sort((a, b) => (a.path < b.path ? 1 : -1));
    for (const f of existing.slice(this.o.keepBackups)) await this.relay.trash(f.path);
  }
}

function groupContiguous(events: SamenEvent[]) {
  const seqs = new Map<string, Set<number>>();
  for (const e of events) {
    const k = `${e.profileId}|${e.deviceId}`;
    let s = seqs.get(k);
    if (!s) seqs.set(k, (s = new Set()));
    s.add(e.seq);
  }
  return [...seqs].map(([key, s]) => {
    let c = 0;
    while (s.has(c + 1)) c++;
    return { key, contiguous: c };
  });
}
