import 'fake-indexeddb/auto';
import { ConflictPendingError, SamenService } from '../../src/app/service';
import { FakeRelay } from '../../src/sync/fakeRelay';

async function pairOfComputers() {
  const relay = new FakeRelay();
  const opts = { relayFactory: () => relay, autoSyncMs: 0 };
  const a = await SamenService.start(`svc-a-${Math.random()}`, opts);
  const b = await SamenService.start(`svc-b-${Math.random()}`, opts);
  await a.pair({ url: 'https://test.supabase.co', key: 'k', code: 'code' });
  await b.pair({ url: 'https://test.supabase.co', key: 'k', code: 'code' });
  return { a, b, relay };
}

describe('SamenService', () => {
  it('an old Apps Script pairing is dropped on start, so the computer pairs again with Supabase', async () => {
    const name = `svc-old-${Math.random()}`;
    const s1 = await SamenService.start(name, { autoSyncMs: 0 });
    await s1.store.setMeta('relay', { url: 'https://script.google.com/x', code: 'OLD' });
    await s1.shutdown();
    const s2 = await SamenService.start(name, { autoSyncMs: 0 });
    expect(s2.isPaired).toBe(false);
    expect(await s2.store.getMeta('relay')).toBeNull();
  });

  it('pairing checks the relay and saves the details', async () => {
    const { a } = await pairOfComputers();
    expect(a.isPaired).toBe(true);
    expect(await a.store.getMeta('relay')).toEqual({ url: 'https://test.supabase.co', key: 'k', code: 'CODE', home: 'CODE' });
  });

  it('end to end: offline edits on two computers produce a prompt, and the choice syncs', async () => {
    const { a, b } = await pairOfComputers();
    const p = await a.createProfile('Ali', 'tulip');
    await a.syncNow();
    await b.syncNow();
    await a.changeSetting(p, 'dailyGoalMinutes', 30);
    await b.changeSetting(p, 'dailyGoalMinutes', 60);
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    const stA = await a.profileState(p);
    expect(stA.conflicts).toHaveLength(1);
    await expect(a.changeSetting(p, 'dailyGoalMinutes', 40)).rejects.toBeInstanceOf(ConflictPendingError);
    const keep60 = stA.conflicts[0]!.candidates.find((c) => c.value === 60)!;
    await a.resolveConflict(p, 'dailyGoalMinutes', keep60.id);
    await a.syncNow();
    await b.syncNow();
    const stB = await b.profileState(p);
    expect(stB.conflicts).toEqual([]);
    expect(stB.settings.dailyGoalMinutes).toBe(60);
  });

  it('export then import into a fresh computer restores both profiles', async () => {
    const { a } = await pairOfComputers();
    await a.createProfile('Ali', 'tulip');
    await a.createProfile('Negar', 'bike');
    const { json } = await a.exportBackup();
    const fresh = await SamenService.start(`svc-c-${Math.random()}`, { autoSyncMs: 0 });
    const { preview, events } = await fresh.previewBackup(json);
    expect(preview.profiles.every((p) => p.isNewProfile)).toBe(true);
    await fresh.importBackup(events, 'merge');
    expect((await fresh.profiles()).map((p) => p.displayName).sort()).toEqual(['Ali', 'Negar']);
  });

  it('rejects invalid setting values before writing anything', async () => {
    const { a } = await pairOfComputers();
    const p = await a.createProfile('Ali', 'tulip');
    await expect(a.changeSetting(p, 'dailyGoalMinutes', 1)).rejects.toThrow();
    expect((await a.store.eventsForProfile(p)).length).toBe(1);
  });

  it('overlapping sync calls share one run, and shutdown waits for it and closes the database', async () => {
    const { a, relay } = await pairOfComputers();
    await a.createProfile('Ali', 'tulip');
    await a.syncNow();
    const spy = vi.spyOn(relay, 'list');
    await a.syncNow();
    const one = spy.mock.calls.length;
    spy.mockClear();
    const [r1, r2] = await Promise.all([a.syncNow(), a.syncNow()]);
    expect(r1).toBe(r2);
    expect(spy.mock.calls.length).toBe(one);
    const pending = a.syncNow();
    await a.shutdown();
    expect((await pending)?.status).toBe('synced');
    await expect(a.store.allEvents()).rejects.toThrow();
  });
});
