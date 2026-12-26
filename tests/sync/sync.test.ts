import 'fake-indexeddb/auto';
import { foldProfile } from '../../src/core/fold';
import { uuidv7 } from '../../src/core/ids';
import { LocalStore } from '../../src/store/localStore';
import { SyncEngine, chunkPath } from '../../src/sync/engine';
import { FakeRelay } from '../../src/sync/fakeRelay';
import type { SamenEvent } from '../../src/core/events';

let n = 0;
async function device(relay: FakeRelay, clock: { t: number }, opts: ConstructorParameters<typeof SyncEngine>[2] = {}) {
  const store = await LocalStore.open(`dev-${++n}-${Math.random()}`, () => clock.t);
  const engine = new SyncEngine(store, relay, { now: () => clock.t, backupEveryMs: Number.MAX_SAFE_INTEGER, ...opts });
  return { store, engine };
}

async function createProfile(store: LocalStore, name: string) {
  const profileId = uuidv7();
  await store.record((f) => [f.create(profileId, 'profileCreated', { displayName: name, avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 45 })]);
  return profileId;
}

async function practise(store: LocalStore, profileId: string, count: number, clock: { t: number }, xp = 5) {
  for (let i = 0; i < count; i++) {
    clock.t += 30_000;
    await store.record((f) => [
      f.create(profileId, 'review', { cardId: `card-${i % 9}`, rating: 3, durationMs: 5000 }),
      f.create(profileId, 'xpAwarded', { amount: xp, reason: 'review' }),
    ]);
  }
}

describe('sync engine with the fake relay', () => {
  it('two computers converge: husband and wife profiles both visible on both', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const b = await device(relay, clock);
    const ali = await createProfile(a.store, 'Ali');
    const wife = await createProfile(b.store, 'Negar');
    await practise(a.store, ali, 10, clock);
    await practise(b.store, wife, 7, clock, 8);
    expect((await a.engine.sync()).status).toBe('synced');
    expect((await b.engine.sync()).status).toBe('synced');
    expect((await a.engine.sync()).status).toBe('synced');
    const evA = await a.store.allEvents();
    const evB = await b.store.allEvents();
    expect(evA.map((e) => e.id)).toEqual(evB.map((e) => e.id));
    expect(foldProfile(ali, evB).xpTotal).toBe(50);
    expect(foldProfile(wife, evA).xpTotal).toBe(56);
  });

  it('offline work on both sides for the same profile merges without loss', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const b = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    await a.engine.sync();
    await b.engine.sync();
    await practise(a.store, p, 4, clock);
    await practise(b.store, p, 6, clock);
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    const sa = foldProfile(p, await a.store.allEvents());
    const sb = foldProfile(p, await b.store.allEvents());
    expect(sa.xpTotal).toBe(50);
    expect(sb.xpTotal).toBe(50);
    expect(sa.reviewsByCard).toEqual(sb.reviewsByCard);
  });

  it('only writes its own files and skips unchanged remote files', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const b = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    await practise(a.store, p, 3, clock);
    await a.engine.sync();
    await b.engine.sync();
    relay.calls = [];
    const r = await b.engine.sync();
    expect(r.filesRead).toBe(0);
    expect(relay.calls.filter((c) => c.op === 'write')).toEqual([]);
    for (const path of relay.files.keys()) expect(path.includes(a.store.deviceId)).toBe(true);
  });

  it('splits long histories into chunks and a fresh computer loads from a snapshot', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock, { chunkSize: 10, snapshotEvery: 20 });
    const p = await createProfile(a.store, 'Ali');
    await practise(a.store, p, 15, clock); // 31 events
    await a.engine.sync();
    const chunks = [...relay.files.keys()].filter((k) => k.includes('/events/'));
    expect(chunks).toHaveLength(4);
    expect([...relay.files.keys()].some((k) => k.includes('/snapshots/'))).toBe(true);
    await practise(a.store, p, 2, clock); // 4 more events, beyond the snapshot
    await a.engine.sync();
    const fresh = await device(relay, clock, { chunkSize: 10, snapshotEvery: 20 });
    relay.calls = [];
    const r = await fresh.engine.sync();
    expect(r.status).toBe('synced');
    expect((await fresh.store.allEvents()).length).toBe(35);
    // Read the snapshot plus only the chunks it doesn't cover (31..35 lives in chunk 3, i.e. 31-40).
    expect(r.filesRead).toBe(2);
  });

  it('recovers from a dropped upload that left a damaged file', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const b = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    await practise(a.store, p, 5, clock);
    relay.inject('truncate');
    const r1 = await a.engine.sync();
    expect(r1.status).toBe('offline');
    // B sees a damaged file meanwhile: it reports it and keeps the good lines.
    const rb = await b.engine.sync();
    expect(rb.status).toBe('needsAttention');
    expect(rb.issues.some((i) => i.kind === 'corruptFile')).toBe(true);
    // A's next sync rewrites the file; B then reads it cleanly.
    expect((await a.engine.sync()).status).toBe('synced');
    const rb2 = await b.engine.sync();
    expect(rb2.status).toBe('synced');
    expect(foldProfile(p, await b.store.allEvents()).xpTotal).toBe(25);
  });

  it('repairs its own file if it was damaged after a reported success', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    await practise(a.store, p, 3, clock);
    await a.engine.sync();
    const path = chunkPath(p, a.store.deviceId, 0);
    relay.files.set(path, { content: relay.files.get(path)!.content.slice(0, 50), modified: 1 });
    await a.engine.sync();
    expect(relay.files.get(path)!.content.split('\n').filter(Boolean)).toHaveLength(7);
  });

  it('reports a missing chunk from another device as a gap', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock, { chunkSize: 4 });
    const b = await device(relay, clock, { chunkSize: 4 });
    const p = await createProfile(a.store, 'Ali');
    await practise(a.store, p, 5, clock); // 11 events -> chunks 0,1,2
    await a.engine.sync();
    relay.files.delete(chunkPath(p, a.store.deviceId, 1));
    // A would repair it on its next sync; check what B sees before that.
    const r = await b.engine.sync();
    expect(r.status).toBe('needsAttention');
    const gap = r.issues.find((i) => i.kind === 'sequenceGap');
    expect(gap && gap.kind === 'sequenceGap' && gap.gap.missing).toEqual([5, 6, 7, 8]);
    await a.engine.sync();
    expect((await b.engine.sync()).status).toBe('synced');
  });

  it('rejects events filed under the wrong device path', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const b = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    await a.engine.sync();
    const real = relay.files.get(chunkPath(p, a.store.deviceId, 0))!;
    const fakeDevice = uuidv7();
    relay.files.set(chunkPath(p, fakeDevice, 0), real);
    const r = await b.engine.sync();
    expect(r.issues.some((i) => i.kind === 'wrongPlace')).toBe(true);
  });

  it('switches to read-only when another computer runs a newer app version', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const b = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    await a.engine.sync();
    const path = chunkPath(p, a.store.deviceId, 0);
    const ev = JSON.parse(relay.files.get(path)!.content.trim()) as SamenEvent;
    relay.files.set(path, { content: JSON.stringify({ ...ev, schemaVersion: 99 }) + '\n', modified: 2 });
    const r = await b.engine.sync();
    expect(r.status).toBe('readOnly');
    await expect(b.store.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'x' })])).rejects.toThrow();
  });

  it('stays usable offline and catches up later', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    const p = await createProfile(a.store, 'Ali');
    relay.inject('network');
    expect((await a.engine.sync()).status).toBe('offline');
    await practise(a.store, p, 2, clock);
    expect((await a.engine.sync()).status).toBe('synced');
    expect([...relay.files.values()][0]!.content.split('\n').filter(Boolean)).toHaveLength(5);
  });

  it('shares one run between overlapping sync calls', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock);
    await createProfile(a.store, 'Ali');
    const [r1, r2] = await Promise.all([a.engine.sync(), a.engine.sync()]);
    expect(r1).toBe(r2);
  });

  it('writes a weekly backup and keeps only the newest ones', async () => {
    const relay = new FakeRelay();
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const a = await device(relay, clock, { backupEveryMs: 7 * 86_400_000, keepBackups: 2 });
    const p = await createProfile(a.store, 'Ali');
    for (let w = 0; w < 4; w++) {
      await practise(a.store, p, 1, clock);
      await a.engine.sync();
      clock.t += 7 * 86_400_000;
    }
    const backups = [...relay.files.keys()].filter((k) => k.startsWith('backups/'));
    expect(backups).toHaveLength(2);
  });

  it('turns a wrong sync code into a clear needs-attention state', async () => {
    const clock = { t: Date.UTC(2026, 11, 21, 19) };
    const relay = new FakeRelay();
    const { RelayAuthError } = await import('../../src/sync/relay');
    relay.list = async () => {
      throw new RelayAuthError();
    };
    const a = await device(relay, clock);
    const r = await a.engine.sync();
    expect(r.status).toBe('needsAttention');
    expect(r.issues[0]!.kind).toBe('auth');
  });
});
