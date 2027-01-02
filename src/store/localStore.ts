import Dexie from 'dexie';
import type { Person } from '../account/client';
import { HlcClock } from '../core/hlc';
import { EventFactory } from '../core/factory';
import type { SamenEvent } from '../core/events';
import { uuidv7 } from '../core/ids';
import { mergeEvents, sortEvents, type MergeReport } from '../core/merge';
import { SamenDb } from './db';

/** Metadata keys. Everything here stays on this device and is never synced. */
export interface MetaShape {
  deviceId: string;
  clock: string;
  /** Highest seq this device has used per profile. */
  lastSeq: Record<string, number>;
  /** Highest seq of this device's events already uploaded, per profile. */
  uploadedSeq: Record<string, number>;
  /** Last seen size and modified time per remote file, to skip unchanged files. */
  remoteCursor: Record<string, { size: number; modified: number }>;
  relay: { url: string; key?: string; code: string } | null;
  /** Set when remote data was written by a newer app version. No writes until the app is updated. */
  readOnlyReason: string | null;
  lastSyncAt: number | null;
  lastBackupAt: number | null;
  /** Events at which a snapshot was last written, per profile. */
  lastSnapshotCount: Record<string, number>;
  activeProfileId: string | null;
  /** Friends as last seen, for a signed-in account. */
  people: Person[];
}

const DEFAULTS: Omit<MetaShape, 'deviceId' | 'clock'> = {
  lastSeq: {},
  uploadedSeq: {},
  remoteCursor: {},
  relay: null,
  readOnlyReason: null,
  lastSyncAt: null,
  lastBackupAt: null,
  lastSnapshotCount: {},
  activeProfileId: null,
  people: [],
};

/** Whether everything from `from` on comes after what stands before it. */
const inOrder = (all: readonly SamenEvent[], from: number) => all.every((e, i) => i < Math.max(1, from) || all[i - 1]!.hlc < e.hlc);

export class ReadOnlyError extends Error {}

/**
 * The device's own database. All writes go through here so the seq counter, clock and events stay in step.
 */
export class LocalStore {
  readonly db: SamenDb;
  private factory!: EventFactory;
  private clock!: HlcClock;
  private lastSeq!: Record<string, number>;
  private listeners = new Set<() => void>();
  /** The events of each profile in order, read from disk once. Replaced, never changed, so a fold of a list stays right. */
  private lists = new Map<string, SamenEvent[] | Promise<SamenEvent[]>>();
  private writeChain: Promise<unknown> = Promise.resolve();

  private constructor(
    dbName: string,
    private readonly now: () => number,
  ) {
    this.db = new SamenDb(dbName);
  }

  static async open(dbName = 'samen', now: () => number = Date.now): Promise<LocalStore> {
    const s = new LocalStore(dbName, now);
    await s.init();
    return s;
  }

  private async init() {
    let deviceId = await this.getMeta('deviceId');
    if (!deviceId) {
      deviceId = uuidv7(this.now());
      await this.setMeta('deviceId', deviceId);
    }
    const clockStr = await this.getMeta('clock');
    this.clock = new HlcClock(deviceId, this.now, clockStr ?? undefined);
    this.lastSeq = (await this.getMeta('lastSeq')) ?? {};
    // Repair: if the app crashed after writing events but before saving lastSeq, trust the events.
    // The seq and the clock of a device only go up, so its last event of each profile says enough.
    for (const profileId of (await this.db.events.orderBy('profileId').uniqueKeys()) as string[]) {
      const e = await this.db.events.where('[profileId+deviceId+seq]').between([profileId, deviceId, Dexie.minKey], [profileId, deviceId, Dexie.maxKey]).last();
      if (!e) continue;
      this.lastSeq[e.profileId] = Math.max(this.lastSeq[e.profileId] ?? 0, e.seq);
      this.clock.receive(e.hlc);
    }
    this.factory = new EventFactory({ deviceId, clock: this.clock, lastSeq: this.lastSeq, now: this.now });
  }

  get deviceId(): string {
    return this.factory.deviceId;
  }

  async getMeta<K extends keyof MetaShape>(key: K): Promise<MetaShape[K] | undefined> {
    const row = await this.db.meta.get(key);
    if (row) return row.value as MetaShape[K];
    // Copy so callers can never mutate the shared defaults.
    const d = (DEFAULTS as Partial<MetaShape>)[key];
    return d && typeof d === 'object' ? structuredClone(d) : d;
  }

  async setMeta<K extends keyof MetaShape>(key: K, value: MetaShape[K]): Promise<void> {
    await this.db.meta.put({ key, value });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  /** Serialise writes so seq numbers are assigned and stored in order. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.writeChain.then(fn, fn);
    this.writeChain = run.catch(() => undefined);
    return run;
  }

  /** Record new local events. The builder receives the factory so several events share one transaction. */
  async record(build: (f: EventFactory) => SamenEvent[]): Promise<SamenEvent[]> {
    return this.serial(async () => {
      const ro = await this.getMeta('readOnlyReason');
      if (ro) throw new ReadOnlyError(ro);
      const snapshotSeq = { ...this.lastSeq };
      let events: SamenEvent[];
      try {
        events = build(this.factory);
      } catch (err) {
        Object.assign(this.lastSeq, snapshotSeq);
        for (const k of Object.keys(this.lastSeq)) if (!(k in snapshotSeq)) delete this.lastSeq[k];
        throw err;
      }
      await this.db.transaction('rw', this.db.events, this.db.meta, async () => {
        await this.db.events.bulkAdd(events);
        await this.db.meta.put({ key: 'lastSeq', value: { ...this.lastSeq } });
        await this.db.meta.put({ key: 'clock', value: this.clock.current() });
      });
      this.remember(events);
      this.emit();
      return events;
    });
  }

  /** Bring in events from elsewhere (sync or import). Union merge; nothing local is removed. */
  async ingest(incoming: SamenEvent[]): Promise<MergeReport> {
    return this.serial(async () => {
      const ids = incoming.map((e) => e.id);
      const existing = await this.db.events.bulkGet(ids);
      const local = existing.filter((e): e is SamenEvent => !!e);
      const report = mergeEvents(local, incoming);
      const toPut = [...report.added, ...report.collisions.map((c) => c.kept)];
      if (toPut.length) {
        this.factory.observe(report.added);
        await this.db.transaction('rw', this.db.events, this.db.meta, async () => {
          await this.db.events.bulkPut(toPut);
          await this.db.meta.put({ key: 'clock', value: this.clock.current() });
        });
        if (report.collisions.length) this.lists.clear();
        else this.remember(report.added);
        this.emit();
      }
      return report;
    });
  }

  /** Replace every event (import in "replace" mode). Keeps device identity and settings. */
  async replaceAll(events: SamenEvent[]): Promise<void> {
    return this.serial(async () => {
      await this.db.transaction('rw', this.db.events, this.db.meta, async () => {
        await this.db.events.clear();
        await this.db.events.bulkAdd(events);
        // Our own seq must keep counting up from what is now stored, or we'd reuse numbers.
        for (const e of events) {
          if (e.deviceId === this.deviceId) this.lastSeq[e.profileId] = Math.max(this.lastSeq[e.profileId] ?? 0, e.seq);
        }
        this.factory.observe(events);
        await this.db.meta.put({ key: 'lastSeq', value: { ...this.lastSeq } });
        await this.db.meta.put({ key: 'clock', value: this.clock.current() });
        await this.db.meta.put({ key: 'remoteCursor', value: {} });
      });
      this.lists.clear();
      this.emit();
    });
  }

  async allEvents(): Promise<SamenEvent[]> {
    const ids = (await this.db.events.orderBy('profileId').uniqueKeys()) as string[];
    const lists = await Promise.all(ids.map((id) => this.eventsForProfile(id)));
    return lists.length === 1 ? lists[0]! : sortEvents(lists.flat());
  }

  /** Put what was just written in the lists, without reading them again. */
  private remember(added: readonly SamenEvent[]) {
    for (const profileId of new Set(added.map((e) => e.profileId))) {
      const list = this.lists.get(profileId);
      if (!Array.isArray(list)) {
        this.lists.delete(profileId);
        continue;
      }
      const all = [...list, ...added.filter((e) => e.profileId === profileId)];
      this.lists.set(profileId, inOrder(all, list.length) ? all : sortEvents(all));
    }
  }

  async eventsForProfile(profileId: string): Promise<SamenEvent[]> {
    // A read that comes after a write sees it, also when that write is still on its way.
    await this.writeChain;
    const kept = this.lists.get(profileId);
    if (kept) return kept;
    // Two that ask at the same time read once. A write that comes in between takes the promise away, and then this list is not kept.
    const reading = this.db.events
      .where('profileId')
      .equals(profileId)
      .toArray()
      .then((all) => {
        const sorted = sortEvents(all);
        if (this.lists.get(profileId) === reading) this.lists.set(profileId, sorted);
        return sorted;
      });
    reading.catch(() => this.lists.delete(profileId));
    this.lists.set(profileId, reading);
    return reading;
  }

  async ownEventsAfter(profileId: string, seqExclusive: number): Promise<SamenEvent[]> {
    return this.db.events
      .where('[profileId+deviceId+seq]')
      .between([profileId, this.deviceId, seqExclusive + 1], [profileId, this.deviceId, Number.MAX_SAFE_INTEGER])
      .toArray();
  }

  async ownEventsInRange(profileId: string, fromSeq: number, toSeq: number): Promise<SamenEvent[]> {
    return this.db.events
      .where('[profileId+deviceId+seq]')
      .between([profileId, this.deviceId, fromSeq], [profileId, this.deviceId, toSeq], true, true)
      .toArray();
  }

  /** Is there anything here that has not reached the account or the shared storage yet? */
  async hasUnsent(): Promise<boolean> {
    const sent = (await this.getMeta('uploadedSeq')) ?? {};
    return Object.entries(this.lastSeq).some(([p, seq]) => seq > (sent[p] ?? 0));
  }

  async close() {
    this.db.close();
  }
}
