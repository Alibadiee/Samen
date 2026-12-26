import 'fake-indexeddb/auto';
import { SamenService } from '../../src/app/service';
import { RelayAuthError, RelayError } from '../../src/sync/relay';
import { connectLink, deviceLabel, newDeviceToken, readConnectHash, type ConnectInvite } from '../../src/sync/connect';
import { normaliseSupabaseUrl, SupabaseRelay } from '../../src/sync/supabaseRelay';
import { startSupabase, TEST_KEY } from './supabaseHarness';

const URL_ = 'https://abcd1234.supabase.co';

async function setup() {
  const sb = await startSupabase();
  const client = new SupabaseRelay({ url: URL_, key: TEST_KEY, code: sb.code, fetch: sb.fetchShim, sleep: async () => {} });
  return { sb, client };
}

describe('Supabase storage (supabase/setup.sql) through the real client', () => {
  it('setup prints a 32-character code, stores only its hash, and a second run keeps it', async () => {
    const { sb } = await setup();
    expect(sb.code).toMatch(/^[A-Z2-9]{32}$/);
    const row = (await sb.db.query<{ code_hash: string }>('select code_hash from samen_config')).rows[0]!;
    expect(row.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.code_hash).not.toContain(sb.code);
    const again = await sb.db.exec((await import('node:fs')).readFileSync(new URL('../../supabase/setup.sql', import.meta.url), 'utf8'));
    expect(String((again.at(-1)!.rows[0] as { result: string }).result)).toContain('Already set up');
  });

  it('writes, lists, reads and deletes nested files', async () => {
    const { client } = await setup();
    expect((await client.ping()).folderName).toBe('Supabase');
    const f = await client.write('profiles/p1/events/d1/000000.jsonl', '{"a":1}\n');
    expect(f.size).toBe(8);
    const f2 = await client.write('profiles/p1/events/d1/000000.jsonl', '{"a":1}\n{"a":2}\n');
    expect(f2.modified).toBeGreaterThanOrEqual(f.modified);
    await client.write('backups/b1.samen.json', '{}');
    await client.write('profilesX/other.json', 'not under profiles/');
    const list = await client.list('profiles');
    expect(list.map((x) => x.path)).toEqual(['profiles/p1/events/d1/000000.jsonl']);
    expect(list[0]!.size).toBe(16);
    expect((await client.list('')).length).toBe(3);
    const r = await client.readMany(['profiles/p1/events/d1/000000.jsonl', 'profiles/missing.jsonl']);
    expect(r['profiles/p1/events/d1/000000.jsonl']).toBe('{"a":1}\n{"a":2}\n');
    expect(r['profiles/missing.jsonl']).toBeNull();
    await client.trash('backups/b1.samen.json');
    expect(await client.list('backups')).toEqual([]);
    await client.write('backups/b1.samen.json', 'again');
    expect((await client.readMany(['backups/b1.samen.json']))['backups/b1.samen.json']).toBe('again');
  });

  it('keeps non-ASCII text intact and sizes it in bytes', async () => {
    const { client } = await setup();
    const f = await client.write('t/fa.json', '{"fa":"فارسی","nl":"één"}');
    expect(f.size).toBe(new TextEncoder().encode('{"fa":"فارسی","nl":"één"}').length);
    expect((await client.readMany(['t/fa.json']))['t/fa.json']).toBe('{"fa":"فارسی","nl":"één"}');
  });

  it('a wrong code is an auth error; a rotated code locks out old computers', async () => {
    const { sb, client } = await setup();
    const wrong = new SupabaseRelay({ url: URL_, key: TEST_KEY, code: 'NOPE', fetch: sb.fetchShim });
    await expect(wrong.ping()).rejects.toBeInstanceOf(RelayAuthError);
    await sb.db.query('select samen_rotate_code()');
    await expect(client.ping()).rejects.toBeInstanceOf(RelayAuthError);
  });

  it('the public key alone can read nothing: tables are closed and helper functions are not callable', async () => {
    const { sb, client } = await setup();
    await client.write('profiles/p1/x.json', 'secret');
    await expect(sb.asAnon(() => sb.db.query('select * from samen_files'))).rejects.toThrow(/permission denied/);
    await expect(sb.asAnon(() => sb.db.query('select * from samen_config'))).rejects.toThrow(/permission denied/);
    await expect(sb.asAnon(() => sb.db.query('select samen_rotate_code()'))).rejects.toThrow(/permission denied/);
    await expect(sb.asAnon(() => sb.db.query(`select samen_check_('x')`))).rejects.toThrow(/permission denied/);
  });

  it('refuses paths that try to escape or look odd, before and after the network', async () => {
    const { sb, client } = await setup();
    await expect(client.write('../x', 'a')).rejects.toBeInstanceOf(RelayError);
    for (const bad of ['../x', '/abs', 'a/../b', 'a//b', 'a/b/c/d/e/f/g/h/i']) {
      const r = await sb.rpc('samen_write', { p_code: sb.code, p_path: bad, p_content: 'x' });
      expect(r.status).toBe(400);
    }
    // LIKE wildcards in a prefix are taken literally.
    await client.write('a_b/1.json', '1');
    await client.write('axb/1.json', '2');
    expect((await client.list('a_b')).map((f) => f.path)).toEqual(['a_b/1.json']);
  });

  it('explains a wrong key, a missing setup, and retries server errors', async () => {
    const { sb } = await setup();
    const badKey = new SupabaseRelay({ url: URL_, key: 'wrong', code: sb.code, fetch: sb.fetchShim });
    await expect(badKey.ping()).rejects.toThrow(/refused the key/);
    const notSetUp = new SupabaseRelay({ url: URL_, key: TEST_KEY, code: sb.code, fetch: async () => new Response(JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.samen_ping' }), { status: 404 }) });
    await expect(notSetUp.ping()).rejects.toThrow(/Run supabase\/setup.sql/);
    let calls = 0;
    const flaky = new SupabaseRelay({
      url: URL_,
      key: TEST_KEY,
      code: sb.code,
      sleep: async () => {},
      fetch: async (u, i) => (++calls < 3 ? new Response('{"message":"upstream"}', { status: 503 }) : sb.fetchShim(u, i)),
    });
    expect((await flaky.ping()).folderName).toBe('Supabase');
    expect(calls).toBe(3);
  });

  it('normalises the project URL and refuses non-https', () => {
    expect(normaliseSupabaseUrl(' https://abcd1234.supabase.co/rest/v1/ ')).toBe('https://abcd1234.supabase.co');
    expect(() => normaliseSupabaseUrl('http://abcd.supabase.co')).toThrow(/https/);
    expect(() => normaliseSupabaseUrl('abcd')).toThrow(/Project URL/);
  });

  it('two computers converge through the real SQL, and a conflict is still a choice', async () => {
    const sb = await startSupabase();
    const opts = { relayFactory: (cfg: { url: string; key: string; code: string }) => new SupabaseRelay({ ...cfg, fetch: sb.fetchShim }), autoSyncMs: 0 };
    const a = await SamenService.start(`sb-a-${Math.random()}`, opts);
    const b = await SamenService.start(`sb-b-${Math.random()}`, opts);
    await a.pair({ url: URL_, key: TEST_KEY, code: sb.code.toLowerCase() });
    await b.pair({ url: URL_, key: TEST_KEY, code: sb.code });
    const p = await a.createProfile('Negar', 'tulip');
    await a.syncNow();
    await b.syncNow();
    expect((await b.profiles()).map((x) => x.displayName)).toEqual(['Negar']);
    await a.changeSetting(p, 'dailyGoalMinutes', 30);
    await b.changeSetting(p, 'dailyGoalMinutes', 60);
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    const st = await a.profileState(p);
    expect(st.conflicts.map((c) => c.field)).toEqual(['dailyGoalMinutes']);
    const backups = await sb.rpc('samen_list', { p_code: sb.code, p_prefix: 'backups' });
    expect((backups.body as unknown[]).length).toBeGreaterThan(0);
  });

  it('an invitation works once, for the link or the short code, and gives a token of its own', async () => {
    const { sb, client } = await setup();
    const fresh = () => new SupabaseRelay({ url: URL_, key: TEST_KEY, code: '', fetch: sb.fetchShim, sleep: async () => {} });
    const i = await client.invite();
    expect(i.words).toMatch(/^[a-z]+-[a-z]+-\d{3}$/);
    const t1 = newDeviceToken();
    expect(await fresh().redeem(i.link, t1, 'Edge on Windows')).toBe(true);
    // The same computer may repeat it (lost answer); another one may not.
    expect(await fresh().redeem(i.link, t1, 'Edge on Windows')).toBe(true);
    expect(await fresh().redeem(i.link, newDeviceToken(), 'x')).toBe(false);
    const other = new SupabaseRelay({ url: URL_, key: TEST_KEY, code: t1, fetch: sb.fetchShim });
    await other.write('t/a.json', '1');
    expect((await other.devices()).map((d) => [d.label, d.current])).toEqual([['Edge on Windows', true]]);
    const j = await client.invite();
    expect(await fresh().redeem(` ${j.words.toUpperCase().replace(/-/g, ' ')} `, newDeviceToken(), 'Mac')).toBe(true);
    const stored = JSON.stringify((await sb.db.query('select * from samen_devices')).rows);
    expect(stored).not.toContain(t1);
    // Disconnecting one leaves the others alone.
    await client.disconnect((await other.devices())[0]!.id);
    await expect(other.ping()).rejects.toBeInstanceOf(RelayAuthError);
    expect((await client.ping()).device).toBeNull();
    await sb.db.query('select samen_rotate_code()');
    expect((await sb.db.query('select * from samen_devices')).rows).toEqual([]);
  });

  it('an invitation dies after ten wrong guesses or fifteen minutes', async () => {
    const { sb, client } = await setup();
    const guess = (invite: string) => client.redeem(invite, newDeviceToken(), 'x');
    const i = await client.invite();
    for (let n = 0; n < 10; n++) expect(await guess('fiets-fiets-xxx')).toBe(false);
    expect(await guess(i.words)).toBe(false);
    const j = await client.invite();
    await sb.db.query(`update samen_invites set expires = clock_timestamp() - interval '1 second'`);
    expect(await guess(j.link)).toBe(false);
    expect((await sb.rpc('samen_invite', { p_code: 'WRONG' })).status).toBe(400);
    await expect(sb.asAnon(() => sb.db.query('select * from samen_invites'))).rejects.toThrow(/permission denied/);
    await expect(sb.asAnon(() => sb.db.query('select * from samen_devices'))).rejects.toThrow(/permission denied/);
    await expect(sb.asAnon(() => sb.db.query(`select samen_add_device_('${newDeviceToken()}', 'x')`))).rejects.toThrow(/permission denied/);
  });

  it('a computer paired with the shared code moves to its own token by itself, and invites the other', async () => {
    const sb = await startSupabase();
    const opts = { relayFactory: (cfg: { url: string; key: string; code: string }) => new SupabaseRelay({ ...cfg, fetch: sb.fetchShim }), autoSyncMs: 0 };
    const a = await SamenService.start(`sb-c-${Math.random()}`, opts);
    const b = await SamenService.start(`sb-d-${Math.random()}`, opts);
    await a.pair({ url: URL_, key: TEST_KEY, code: sb.code });
    expect((await a.store.getMeta('relay'))!.code).not.toBe(sb.code);
    await a.createProfile('Ali', 'tulip');
    await a.syncNow();
    const { url } = await a.inviteComputer('https://samen.example/');
    await b.acceptInvite(readConnectHash(new URL(url).hash) as ConnectInvite);
    expect((await b.profiles()).map((p) => p.displayName)).toEqual(['Ali']);
    expect(await a.connectedComputers()).toHaveLength(2);
    await b.unpair();
    expect(await a.connectedComputers()).toHaveLength(1);
  });

  it('keeps working with a Supabase project that still has the older setup', async () => {
    const sb = await startSupabase();
    const old = async (u: string, i: RequestInit) => {
      if (/register|invite|redeem|devices|disconnect/.test(u)) return new Response(JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }), { status: 404 });
      const r = await sb.fetchShim(u, i);
      if (!u.endsWith('samen_ping') || !r.ok) return r;
      const body = (await r.json()) as Record<string, unknown>;
      delete body.device;
      return new Response(JSON.stringify(body), { status: 200 });
    };
    const a = await SamenService.start(`sb-e-${Math.random()}`, { relayFactory: (cfg) => new SupabaseRelay({ ...cfg, fetch: old }), autoSyncMs: 0 });
    await a.pair({ url: URL_, key: TEST_KEY, code: sb.code });
    expect((await a.syncNow())!.status).toBe('synced');
    expect((await a.store.getMeta('relay'))!.code).toBe(sb.code);
    await expect(a.inviteComputer('https://samen.example/')).rejects.toThrow(/keeps your progress/);
  });
});

describe('connect links', () => {
  it('carry the invitation after the #, and damaged ones are recognised', () => {
    const i = { url: URL_, key: TEST_KEY, invite: 'ABC' };
    const link = connectLink('https://samen.example/#old', i);
    expect(link.startsWith('https://samen.example/#connect=')).toBe(true);
    expect(readConnectHash(new URL(link).hash)).toEqual(i);
    expect(readConnectHash('')).toBeNull();
    expect(readConnectHash(new URL(link).hash.slice(0, -6))).toBe('broken');
    expect(readConnectHash(new URL(connectLink('https://x.example/', { ...i, url: 'http://evil.example' })).hash)).toBe('broken');
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140')).toBe('Edge on Windows');
    expect(newDeviceToken()).toMatch(/^[A-Z2-9]{32}$/);
  });
});
