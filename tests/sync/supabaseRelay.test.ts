import 'fake-indexeddb/auto';
import { SamenService } from '../../src/app/service';
import { RelayAuthError, RelayError } from '../../src/sync/relay';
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
    const p = await a.createProfile('Sara', 'tulip');
    await a.syncNow();
    await b.syncNow();
    expect((await b.profiles()).map((x) => x.displayName)).toEqual(['Sara']);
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
});
