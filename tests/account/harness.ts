import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { Auth } from '../../src/account/auth';
import { AccountClient } from '../../src/account/client';
import type { ListableStorage } from '../../src/account/places';
import { TEST_KEY } from '../sync/supabaseHarness';

export const PROJECT = 'https://e2etest.supabase.co';
export const CONFIG = { url: PROJECT, key: TEST_KEY, googleClientId: 'e2e.apps.googleusercontent.com' };
const file = (name: string) => readFileSync(new URL(`../../supabase/${name}`, import.meta.url), 'utf8');

export function memory(): ListableStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), keys: () => [...m.keys()] };
}

/** What Google would send back. Only this emulation accepts it. */
export const fakeIdToken = (email: string, name: string, nonceHash: string) => Buffer.from(JSON.stringify({ email, name, nonce: nonceHash })).toString('base64url');

/**
 * The real setup.sql and accounts.sql in Postgres (PGlite), behind a stand-in for Supabase Auth and its REST layer.
 * Every call runs with the role and claims its token gives it, so permissions are the real ones.
 */
export async function startProject({ older = true }: { older?: boolean } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  let code = '';
  if (older) {
    const r = await db.exec(file('setup.sql'));
    code = /SYNC CODE: (\w+)/.exec(String((r.at(-1)?.rows[0] as { result: string }).result))![1]!;
  }
  await db.exec(file('accounts.sql'));

  const access = new Map<string, { sub: string; until: number }>();
  const refresh = new Map<string, string>();
  const state = { offline: false, now: () => Date.now(), calls: [] as string[] };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const issue = async (sub: string) => {
    const user = (await db.query<{ id: string; email: string; raw_user_meta_data: object }>('select * from auth.users where id = $1', [sub])).rows[0]!;
    const a = `at-${randomUUID()}`;
    const r = `rt-${randomUUID()}`;
    access.set(a, { sub, until: state.now() + 3_600_000 });
    refresh.set(r, sub);
    return json({ access_token: a, refresh_token: r, expires_in: 3600, user: { id: user.id, email: user.email, user_metadata: user.raw_user_meta_data } });
  };

  let busy: Promise<unknown> = Promise.resolve();
  const rpc = (role: 'anon' | 'authenticated', sub: string | null, fn: string, body: Record<string, unknown>): Promise<{ status: number; body: unknown }> => {
    const run = busy.then(async () => {
      const sig = (
        await db.query<{ names: string[] | null; types: string[] }>(
          `select p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes) t) as types from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1`,
          [fn],
        )
      ).rows[0];
      const names = sig?.names ?? [];
      if (!sig || Object.keys(body).some((k) => !names.includes(k))) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${fn}` } };
      const used = names.map((n, i) => [n, sig.types[i]!] as const).filter(([n]) => n in body);
      await db.exec('begin');
      try {
        await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role } : { role })]);
        await db.exec(`set local role ${role}`);
        const args = used.map(([n, t], i) => `${n} => $${i + 1}::text::${t}`).join(', ');
        const lit = (v: unknown, t: string) => (v == null ? null : t === 'jsonb' ? JSON.stringify(v) : Array.isArray(v) ? `{${v.map((x) => JSON.stringify(x)).join(',')}}` : String(v));
        const r = await db.query<{ r: unknown }>(`select public.${fn}(${args}) as r`, used.map(([n, t]) => lit(body[n], t)));
        await db.exec('commit');
        return { status: 200, body: r.rows[0]!.r };
      } catch (e) {
        await db.exec('rollback');
        const err = e as { code?: string; message: string };
        return { status: err.code === '42501' ? (role === 'anon' ? 401 : 403) : 400, body: { code: err.code, message: err.message } };
      }
    });
    busy = run.catch(() => {});
    return run;
  };

  const fetchShim = async (url: string, init: RequestInit): Promise<Response> => {
    if (state.offline) throw new TypeError('Failed to fetch');
    const u = new URL(url);
    const headers = new Headers(init.headers);
    const body = JSON.parse(String(init.body ?? '{}')) as Record<string, string>;
    const bearer = (headers.get('authorization') ?? '').replace('Bearer ', '');
    state.calls.push(u.pathname);
    if (headers.get('apikey') !== TEST_KEY) return json({ message: 'Invalid API key' }, 401);
    if (u.pathname === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'refresh_token') {
        const sub = refresh.get(body.refresh_token!);
        if (!sub) return json({ msg: 'Invalid Refresh Token: Refresh Token Not Found' }, 400);
        refresh.delete(body.refresh_token!);
        return issue(sub);
      }
      const t = JSON.parse(Buffer.from(body.id_token!, 'base64url').toString()) as { email: string; name: string; nonce: string };
      if (createHash('sha256').update(body.nonce!).digest('hex') !== t.nonce) return json({ error_description: 'Nonces mismatch' }, 400);
      await db.query('insert into auth.users (email, raw_user_meta_data) values ($1, $2) on conflict (email) do nothing', [t.email, JSON.stringify({ full_name: t.name })]);
      return issue((await db.query<{ id: string }>('select id from auth.users where email = $1', [t.email])).rows[0]!.id);
    }
    const who = access.get(bearer);
    if (u.pathname === '/auth/v1/logout') {
      if (u.searchParams.get('scope') === 'global') for (const [r, sub] of refresh) if (sub === who?.sub) refresh.delete(r);
      return new Response(null, { status: 204 });
    }
    const fn = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname)?.[1] ?? '';
    // The publishable key as bearer is the anonymous role, as with the older sync code.
    if (bearer !== TEST_KEY && (!who || who.until <= state.now())) return json({ message: 'JWT expired', code: 'PGRST303' }, 401);
    const r = await rpc(who ? 'authenticated' : 'anon', who?.sub ?? null, fn, body);
    return json(r.body, r.status);
  };

  /** Someone signed in with Google on one device. */
  const signIn = async (email: string, name: string, storage = memory()) => {
    const auth = new Auth(CONFIG, storage, fetchShim);
    const q = new URL(await auth.googleUrl('http://localhost/')).searchParams;
    await auth.finishGoogle({ idToken: fakeIdToken(email, name, q.get('nonce')!), state: q.get('state')! });
    return { auth, storage, client: new AccountClient(auth, fetchShim, async () => {}) };
  };

  return { db, code, state, fetchShim, signIn, rpc, access, refresh };
}
