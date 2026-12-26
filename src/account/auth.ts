import type { KeyValueStorage } from '../adapters/keys';
import { RelayAuthError, RelayError } from '../sync/relay';
import type { JoinResult } from './client';
import type { AccountConfig } from './config';
import { knownMessage, OLD_SETUP } from './messages';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface Session {
  access: string;
  refresh: string;
  /** When the access token stops working, ms. */
  expiresAt: number;
  user: { id: string; username: string; name: string };
  /** The learner this account owns, remembered so Samen opens offline. */
  profileId?: string;
  /** The sign-in was ended elsewhere. Progress on this device stays usable until the person signs in again. */
  ended?: boolean;
}

export class SignedOutError extends RelayAuthError {
  constructor() {
    super('You were signed out. Sign in again to keep your progress in step.');
  }
}

const SESSION = 'samen.session';
/** Supabase Auth wants an email address; this ending can never receive mail (supabase/accounts.sql). */
const DOMAIN = '@samen.invalid';

interface TokenAnswer {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string; user_metadata?: { name?: string } };
}

/** Sign-in with a username and password, kept by Supabase Auth. The password itself is never stored on the device. */
export class Auth {
  private refreshing: Promise<string> | null = null;

  constructor(
    readonly config: AccountConfig,
    private readonly storage: KeyValueStorage,
    private readonly fetchFn: FetchLike = (u, i) => fetch(u, i),
    private readonly now: () => number = Date.now,
  ) {}

  get session(): Session | null {
    try {
      const s = JSON.parse(this.storage.getItem(SESSION) ?? 'null') as Session | null;
      // Without a username it is a sign-in from before usernames, which no longer opens anything.
      return s?.user?.id && s.user.username && s.refresh ? s : null;
    } catch {
      return null;
    }
  }

  private save(s: Session | null) {
    if (s) this.storage.setItem(SESSION, JSON.stringify(s));
    else this.storage.removeItem(SESSION);
  }

  rememberProfile(profileId: string) {
    const s = this.session;
    if (s) this.save({ ...s, profileId });
  }

  async signIn(username: string, password: string): Promise<Session> {
    const s = this.toSession(await this.token('password', { email: username.trim().toLowerCase() + DOMAIN, password }));
    // The same person signing in again keeps their learner.
    const before = this.session;
    if (before?.user.id === s.user.id && before.profileId) s.profileId = before.profileId;
    this.save(s);
    return s;
  }

  /** Make an account with an invite link or the older sync code. Signing in to it is a separate step. */
  async register(username: string, password: string, by: { invite?: string; code?: string }): Promise<JoinResult> {
    const res = await this.post('rest/v1/rpc/acct_register', { p_username: username, p_password: password, p_invite: by.invite ?? null, p_code: by.code ?? null }, this.config.key);
    const data = (await res.json().catch(() => null)) as (JoinResult & { message?: string }) | null;
    if (!res.ok || !data) {
      const known = knownMessage(data?.message ?? '');
      throw new RelayError(known ?? (res.status === 404 ? OLD_SETUP : `Making the account did not work (HTTP ${res.status}).`), res.status >= 500);
    }
    return data;
  }

  /** After changing it on the server. */
  rememberUsername(username: string) {
    const s = this.session;
    if (s) this.save({ ...s, user: { ...s.user, username: username.trim().toLowerCase() } });
  }

  private toSession(t: TokenAnswer): Session {
    const username = (t.user.email ?? '').replace(DOMAIN, '');
    return {
      access: t.access_token,
      refresh: t.refresh_token,
      expiresAt: this.now() + t.expires_in * 1000,
      user: { id: t.user.id, username, name: t.user.user_metadata?.name ?? username.charAt(0).toUpperCase() + username.slice(1) },
    };
  }

  private async post(path: string, body: unknown, token: string): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try {
      return await this.fetchFn(`${this.config.url}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.config.key, Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new RelayError(ctrl.signal.aborted ? 'The sign-in service did not answer in time.' : `Network error: ${(e as Error).message}`, true);
    } finally {
      clearTimeout(timer);
    }
  }

  private async token(grant: 'password' | 'refresh_token', body: unknown): Promise<TokenAnswer> {
    const res = await this.post(`auth/v1/token?grant_type=${grant}`, body, this.config.key);
    const data = (await res.json().catch(() => null)) as (TokenAnswer & { msg?: string; error_code?: string; error_description?: string; message?: string }) | null;
    if (res.ok && data?.access_token) return data;
    if (grant === 'refresh_token' && res.status >= 400 && res.status < 500 && res.status !== 429) throw new SignedOutError();
    if (data?.error_code === 'invalid_credentials') throw new RelayError('That username or password is not right.', false);
    if (res.status === 429) throw new RelayError('Too many tries. Wait a few minutes and try again.', true);
    const why = data?.msg ?? data?.error_description ?? data?.message;
    throw new RelayError(`Signing in did not work (HTTP ${res.status}${why ? `: ${why}` : ''}).`, res.status >= 500);
  }

  /** A working access token, renewed when it is about to run out. Callers at the same time share one renewal. */
  accessToken(force = false): Promise<string> {
    const s = this.session;
    if (!s || s.ended) return Promise.reject(new SignedOutError());
    if (!force && s.expiresAt - this.now() > 60_000) return Promise.resolve(s.access);
    this.refreshing ??= (async () => {
      try {
        const fresh = this.toSession(await this.token('refresh_token', { refresh_token: s.refresh }));
        this.save({ ...fresh, ...(s.profileId && { profileId: s.profileId }) });
        return fresh.access;
      } catch (e) {
        if (e instanceof SignedOutError) this.save({ ...s, ended: true });
        throw e;
      }
    })().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** Forget the sign-in here; with `everywhere`, on all devices. */
  async signOut(everywhere = false): Promise<void> {
    if (everywhere) {
      const res = await this.post('auth/v1/logout?scope=global', {}, await this.accessToken());
      if (!res.ok) throw new RelayError(`Could not sign out everywhere (HTTP ${res.status}). Try again.`, true);
    } else {
      await this.accessToken()
        .then((t) => this.post('auth/v1/logout?scope=local', {}, t))
        .catch(() => {});
    }
    this.save(null);
  }

  forget() {
    this.save(null);
  }
}
