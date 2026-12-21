import { RelayClient } from '../../src/sync/relayClient';
import { RelayAuthError, RelayError } from '../../src/sync/relay';
import { loadRelayScript } from './appsScriptHarness';

describe('Apps Script relay (relay/Code.gs) through the real client', () => {
  function setup() {
    const h = loadRelayScript();
    const code = h.g.setup();
    const client = new RelayClient({ url: 'https://script.google.com/macros/s/x/exec', code, fetch: h.fetchShim, sleep: async () => {} });
    return { h, code, client };
  }

  it('setup creates the folder once and logs the code', () => {
    const { h, code } = setup();
    expect(code).toMatch(/^[A-Z2-9]{32}$/);
    expect(h.g.setup()).toBe(code);
    expect(h.myDrive.folders.filter((f) => f.name === 'Samen')).toHaveLength(1);
    expect(h.logs.join('\n')).toContain(code);
  });

  it('writes, lists, reads and trashes nested files', async () => {
    const { client } = setup();
    expect((await client.ping()).folderName).toBe('Samen');
    const f = await client.write('profiles/p1/events/d1/000000.jsonl', '{"a":1}\n');
    expect(f.size).toBe(8);
    await client.write('profiles/p1/events/d1/000000.jsonl', '{"a":1}\n{"a":2}\n');
    await client.write('backups/b1.samen.json', '{}');
    const list = await client.list('profiles');
    expect(list.map((x) => x.path)).toEqual(['profiles/p1/events/d1/000000.jsonl']);
    expect(list[0]!.size).toBe(16);
    const r = await client.readMany(['profiles/p1/events/d1/000000.jsonl', 'profiles/missing.jsonl']);
    expect(r['profiles/p1/events/d1/000000.jsonl']).toBe('{"a":1}\n{"a":2}\n');
    expect(r['profiles/missing.jsonl']).toBeNull();
    await client.trash('backups/b1.samen.json');
    expect(await client.list('backups')).toEqual([]);
  });

  it('treats a trashed file as gone: reads miss it, a new write is visible again', async () => {
    const { client } = setup();
    await client.write('coop/ABCDE/meta.json', 'old');
    await client.trash('coop/ABCDE/meta.json');
    expect((await client.readMany(['coop/ABCDE/meta.json']))['coop/ABCDE/meta.json']).toBeNull();
    await client.write('coop/ABCDE/meta.json', 'new');
    expect((await client.list('coop')).map((f) => f.path)).toEqual(['coop/ABCDE/meta.json']);
    expect((await client.readMany(['coop/ABCDE/meta.json']))['coop/ABCDE/meta.json']).toBe('new');
  });

  it('rejects a wrong code, and a rotated code locks out old devices', async () => {
    const { h, client } = setup();
    const bad = new RelayClient({ url: 'https://script.google.com/x', code: 'WRONG', fetch: h.fetchShim });
    await expect(bad.ping()).rejects.toBeInstanceOf(RelayAuthError);
    h.g.rotateCode();
    await expect(client.ping()).rejects.toBeInstanceOf(RelayAuthError);
  });

  it('refuses paths that try to leave the folder', async () => {
    const { client, h, code } = setup();
    await expect(client.write('../evil', 'x')).rejects.toBeInstanceOf(RelayError);
    // Even if a client skipped its own check, the script refuses.
    const raw = h.g.doPost({ postData: { contents: JSON.stringify({ code, op: 'write', path: 'a/../../b', content: 'x' }) } });
    expect(JSON.parse(raw.text).ok).toBe(false);
  });

  it('reports busy as retryable and the client retries', async () => {
    const { h, client } = setup();
    h.setLocked(true);
    let calls = 0;
    const flaky = new RelayClient({
      url: 'https://script.google.com/x',
      code: (client as unknown as { opts: { code: string } }).opts.code,
      sleep: async () => {
        calls++;
        h.setLocked(false);
      },
      fetch: h.fetchShim,
    });
    await flaky.write('a.txt', 'x');
    expect(calls).toBe(1);
  });

  it('explains an HTML answer (wrong deployment access)', async () => {
    const c = new RelayClient({ url: 'https://script.google.com/x', code: 'x', fetch: async () => new Response('<html>Sign in</html>'), sleep: async () => {} });
    await expect(c.ping()).rejects.toThrow(/Anyone/);
  });

  it('refuses a non-Google relay address', () => {
    expect(() => new RelayClient({ url: 'https://evil.example.com/exec', code: 'x' })).toThrow();
  });
});

describe('full sync through the Apps Script relay', () => {
  it('two computers converge through the real script', async () => {
    await import('fake-indexeddb/auto');
    const { LocalStore } = await import('../../src/store/localStore');
    const { SyncEngine } = await import('../../src/sync/engine');
    const { foldProfile } = await import('../../src/core/fold');
    const { uuidv7 } = await import('../../src/core/ids');
    const h = loadRelayScript();
    const code = h.g.setup();
    const mk = async (name: string) => {
      const store = await LocalStore.open(name);
      const relay = new RelayClient({ url: 'https://script.google.com/x', code, fetch: h.fetchShim });
      return { store, engine: new SyncEngine(store, relay, { backupEveryMs: Number.MAX_SAFE_INTEGER }) };
    };
    const a = await mk(`gs-a-${Math.random()}`);
    const b = await mk(`gs-b-${Math.random()}`);
    const p = uuidv7();
    await a.store.record((f) => [
      f.create(p, 'profileCreated', { displayName: 'Ali', avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 45 }),
      f.create(p, 'xpAwarded', { amount: 12, reason: 'lesson' }),
    ]);
    expect((await a.engine.sync()).status).toBe('synced');
    expect((await b.engine.sync()).status).toBe('synced');
    await b.store.record((f) => [f.create(p, 'xpAwarded', { amount: 8, reason: 'lesson' })]);
    await b.engine.sync();
    await a.engine.sync();
    expect(foldProfile(p, await a.store.allEvents()).xpTotal).toBe(20);
  });
});
