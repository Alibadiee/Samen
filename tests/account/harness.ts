import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { Auth } from '../../src/account/auth';
import { AccountClient } from '../../src/account/client';
import type { ListableStorage } from '../../src/account/places';
import { TEST_KEY } from '../sync/supabaseHarness';

export const PROJECT = 'https://e2etest.supabase.co';
export const CONFIG = { url: PROJECT, key: TEST_KEY };
const file = (name: string) => readFileSync(new URL(`../../supabase/${name}`, import.meta.url), 'utf8');

export function memory(): ListableStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), keys: () => [...m.keys()] };
}

export const PASSWORD = 'fiets-en-regen';

/**
 * The real setup.sql and accounts.sql in Postgres (PGlite), behind a stand-in for Supabase Auth and its REST layer.
 * Every call runs with the role and claims its token gives it, so permissions are the real ones.
 */
export async function startProject({ older = true }: { older?: boolean } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text unique, encrypted_password text,
      email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
      confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
    create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text not null, user_id uuid not null references auth.users (id) on delete cascade,
      identity_data jsonb not null, provider text not null, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz, unique (provider_id, provider));
    create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  let code = '';
  if (older) {
    const r = await db.exec(file('setup.sql'));
    code = /SYNC CODE: (\w+)/.exec(String((r.at(-1)?.rows[0] as { result: string }).result))![1]!;
  }
  const said = String(((await db.exec(file('accounts.sql'))).at(-1)!.rows[0] as { result: string }).result);
  /** The one-time link that makes the first account. */
  const owner = /#join=([0-9a-f]{32})$/.exec(said)![1]!;

  const access = new Map<string, { sub: string; until: number; session: string }>();
  /** Refresh token to session. A session that is gone from auth.sessions no longer renews. */
  const refresh = new Map<string, string>();
  const state = { offline: false, now: () => Date.now(), calls: [] as string[] };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const issue = async (session: string) => {
    const user = (await db.query<{ id: string; email: string; raw_user_meta_data: object }>('select u.* from auth.users u join auth.sessions s on s.user_id = u.id where s.id = $1', [session])).rows[0];
    if (!user) return json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }, 400);
    const a = `at-${randomUUID()}`;
    const r = `rt-${randomUUID()}`;
    access.set(a, { sub: user.id, until: state.now() + 3_600_000, session });
    refresh.set(r, session);
    return json({ access_token: a, refresh_token: r, expires_in: 3600, user: { id: user.id, email: user.email, user_metadata: user.raw_user_meta_data } });
  };

  let busy: Promise<unknown> = Promise.resolve();
  const rpc = (role: 'anon' | 'authenticated', sub: string | null, fn: string, body: Record<string, unknown>, session?: string): Promise<{ status: number; body: unknown }> => {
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
        await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role, session_id: session } : { role })]);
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
        const session = refresh.get(body.refresh_token!) ?? randomUUID();
        refresh.delete(body.refresh_token!);
        return issue(session);
      }
      // What Supabase Auth asks of a password sign-in: a confirmed address, a matching bcrypt hash and an email identity.
      const user = (
        await db.query<{ id: string }>(
          `select id from auth.users u where email = $1 and aud = 'authenticated' and email_confirmed_at is not null and encrypted_password = extensions.crypt($2, encrypted_password)
            and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email')`,
          [body.email, body.password],
        )
      ).rows[0];
      if (!user) return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      return issue((await db.query<{ id: string }>('insert into auth.sessions (user_id) values ($1) returning id', [user.id])).rows[0]!.id);
    }
    const who = access.get(bearer);
    if (u.pathname === '/auth/v1/logout') {
      if (u.searchParams.get('scope') === 'global') await db.query('delete from auth.sessions where user_id = $1', [who?.sub]);
      return new Response(null, { status: 204 });
    }
    const fn = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname)?.[1] ?? '';
    // The publishable key as bearer is the anonymous role, as with the older sync code.
    if (bearer !== TEST_KEY && (!who || who.until <= state.now())) return json({ message: 'JWT expired', code: 'PGRST303' }, 401);
    const r = await rpc(who ? 'authenticated' : 'anon', who?.sub ?? null, fn, body, who?.session);
    return json(r.body, r.status);
  };

  /** One device, signed out. */
  const visitor = (storage = memory()) => {
    const auth = new Auth(CONFIG, storage, fetchShim);
    return { auth, storage, client: new AccountClient(auth, fetchShim, async () => {}) };
  };

  /** One more device of someone who has an account. */
  const signIn = async (username: string, password = PASSWORD) => {
    const d = visitor();
    await d.auth.signIn(username, password);
    return d;
  };

  /** Someone new makes an account and is signed in on one device. */
  const register = async (username: string, by: { invite?: string; code?: string }) => {
    const d = visitor();
    const joined = await d.auth.register(username, PASSWORD, by);
    if (!joined.ok) throw new Error(joined.reason);
    await d.auth.signIn(username, PASSWORD);
    return { ...d, joined };
  };

  return { db, code, owner, state, fetchShim, visitor, signIn, register, rpc, access, refresh };
}
