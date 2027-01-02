import 'fake-indexeddb/auto';
import { LocalStore } from '../../src/store/localStore';
import { uuidv7 } from '../../src/core/ids';

const created = { displayName: 'Ali', avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 45 };

describe('LocalStore', () => {
  it('keeps device identity and seq across restarts', async () => {
    const name = `ls-${Math.random()}`;
    const p = uuidv7();
    const s1 = await LocalStore.open(name);
    await s1.record((f) => [f.create(p, 'profileCreated', created), f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    const id = s1.deviceId;
    await s1.close();
    const s2 = await LocalStore.open(name);
    expect(s2.deviceId).toBe(id);
    const [e] = await s2.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    expect(e!.seq).toBe(3);
  });

  it('repairs a lost seq counter from stored events', async () => {
    const name = `ls-${Math.random()}`;
    const p = uuidv7();
    const s1 = await LocalStore.open(name);
    await s1.record((f) => [f.create(p, 'profileCreated', created)]);
    await s1.db.meta.delete('lastSeq');
    await s1.close();
    const s2 = await LocalStore.open(name);
    const [e] = await s2.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    expect(e!.seq).toBe(2);
  });

  it('does not burn seq numbers when building events fails', async () => {
    const s = await LocalStore.open(`ls-${Math.random()}`);
    const p = uuidv7();
    await s.record((f) => [f.create(p, 'profileCreated', created)]);
    await expect(
      s.record((f) => {
        f.create(p, 'xpAwarded', { amount: 1, reason: 'r' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const [e] = await s.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    expect(e!.seq).toBe(2);
  });

  it('assigns seq in order under concurrent writes', async () => {
    const s = await LocalStore.open(`ls-${Math.random()}`);
    const p = uuidv7();
    await Promise.all(Array.from({ length: 20 }, () => s.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })])));
    const seqs = (await s.eventsForProfile(p)).map((e) => e.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('replace-import keeps our own seq moving forward', async () => {
    const s = await LocalStore.open(`ls-${Math.random()}`);
    const p = uuidv7();
    const evs = await s.record((f) => [f.create(p, 'profileCreated', created), f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    await s.replaceAll(evs.slice(0, 1));
    const [e] = await s.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    expect(e!.seq).toBe(3);
  });

  it('notifies subscribers on change', async () => {
    const s = await LocalStore.open(`ls-${Math.random()}`);
    let n = 0;
    const off = s.subscribe(() => n++);
    await s.record((f) => [f.create(uuidv7(), 'profileCreated', created)]);
    off();
    await s.record((f) => [f.create(uuidv7(), 'profileCreated', created)]);
    expect(n).toBe(1);
  });

  it('the list in memory is what is on disk, after writing, syncing out of order and replacing', async () => {
    const p = uuidv7();
    const [a, b] = [await LocalStore.open(`ls-${Math.random()}`), await LocalStore.open(`ls-${Math.random()}`)];
    const onDisk = async (s: LocalStore) => (await s.db.events.where('profileId').equals(p).toArray()).sort((x, y) => (x.hlc < y.hlc ? -1 : 1));
    const same = async (s: LocalStore) => expect(await s.eventsForProfile(p)).toEqual(await onDisk(s));
    const xp = (s: LocalStore) => s.record((f) => [f.create(p, 'xpAwarded', { amount: 1, reason: 'r' })]);
    await a.record((f) => [f.create(p, 'profileCreated', created)]);
    await same(a);
    const first = await a.eventsForProfile(p);
    expect(await a.eventsForProfile(p)).toBe(first);
    const early = await xp(b);
    await new Promise((r) => setTimeout(r, 2));
    await xp(a);
    expect(first).toHaveLength(1);
    await same(a);
    await a.ingest(early);
    await same(a);
    // Reading and writing at once.
    await Promise.all([a.eventsForProfile(p), xp(a), a.eventsForProfile(p), xp(a)]);
    await same(a);
    const writing = xp(a);
    expect((await a.eventsForProfile(p)).at(-1)).toEqual((await writing)[0]);
    await a.replaceAll(early);
    await same(a);
  });
});
