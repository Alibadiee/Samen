import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

/**
 * Runs supabase/setup.sql in a real Postgres (PGlite) and answers RPC calls the way Supabase's REST layer does,
 * with every call executed as the `anon` role, so tests exercise the exact SQL Ali pastes into Supabase,
 * including its permissions.
 */
export const TEST_KEY = 'sb_publishable_test';

const ARGS: Record<string, [string, string][]> = {
  samen_ping: [['p_code', 'text']],
  samen_list: [['p_code', 'text'], ['p_prefix', 'text']],
  samen_read_many: [['p_code', 'text'], ['p_paths', 'text[]']],
  samen_write: [['p_code', 'text'], ['p_path', 'text'], ['p_content', 'text']],
  samen_trash: [['p_code', 'text'], ['p_path', 'text']],
  samen_register: [['p_code', 'text'], ['p_token', 'text'], ['p_label', 'text']],
  samen_invite: [['p_code', 'text']],
  samen_redeem: [['p_invite', 'text'], ['p_token', 'text'], ['p_label', 'text']],
  samen_devices_list: [['p_code', 'text']],
  samen_disconnect: [['p_code', 'text'], ['p_id', 'uuid']],
  samen_rotate_code: [],
};

export async function startSupabase() {
  const db = new PGlite();
  await db.exec('create role anon nologin; create role authenticated nologin;');
  const sql = readFileSync(new URL('../../supabase/setup.sql', import.meta.url), 'utf8');
  const results = await db.exec(sql);
  const last = results.at(-1)?.rows[0] as { result: string } | undefined;
  const code = /SYNC CODE: (\w+)/.exec(last?.result ?? '')?.[1];
  if (!code) throw new Error(`setup.sql did not print a sync code: ${last?.result}`);
  let busy: Promise<unknown> = Promise.resolve();

  /** Run SQL as the anon role (what the publishable key gets on Supabase). Calls are serialised like one connection. */
  const asAnon = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = busy.then(async () => {
      await db.exec('begin; set local role anon;');
      try {
        const r = await fn();
        await db.exec('commit;');
        return r;
      } catch (e) {
        await db.exec('rollback;');
        throw e;
      }
    });
    busy = run.catch(() => {});
    return run;
  };

  const rpc = async (fn: string, body: Record<string, unknown>) => {
    const sig = ARGS[fn];
    if (!sig) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${fn}` } };
    // PostgREST only finds a function when the argument names match exactly.
    if (Object.keys(body).some((k) => !sig.some(([name]) => name === k))) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${fn}` } };
    const params = sig.map(([name]) => body[name] ?? null);
    const call = sig.map(([name, type], i) => `${name} => $${i + 1}::${type}`).join(', ');
    try {
      const r = await asAnon(() => db.query<{ r: unknown }>(`select public.${fn}(${call}) as r`, params));
      return { status: 200, body: r.rows[0]!.r };
    } catch (e) {
      const err = e as { code?: string; message: string };
      // PostgREST: permission denied -> 401 for anon, raise exception -> 400.
      return { status: err.code === '42501' ? 401 : 400, body: { code: err.code, message: err.message } };
    }
  };

  /** A fetch that answers like https://<ref>.supabase.co/rest/v1/rpc/<fn>. */
  const fetchShim = async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    if (headers.get('apikey') !== TEST_KEY) return new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 });
    const fn = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(new URL(url).pathname)?.[1] ?? '';
    const r = await rpc(fn, JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };

  return { db, code, rpc, fetchShim, asAnon };
}
