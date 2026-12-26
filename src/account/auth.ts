import type { KeyValueStorage } from '../adapters/keys';
import { RelayAuthError, RelayError } from '../sync/relay';
import type { AccountConfig } from './config';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface Session {
  access: string;
  refresh: string;
  /** When the access token stops working, ms. */
  expiresAt: number;
  user: { id: string; email: string; name: string };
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
const PENDING = 'samen.signin';
/** Coming back from Google later than this starts again. */
const PENDING_MS = 15 * 60_000;

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(24)));
const sha256 = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

export type GoogleReturn = { idToken: string; state: string } | { error: string; state: string };

/** Google comes back to Samen's own address with the answer after "#", which is never sent to a server. */
export function readGoogleReturn(hash: string): GoogleReturn | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const state = q.get('state');
  if (!state) return null;
  const idToken = q.get('id_token');
  if (idToken) return { idToken, state };
  const error = q.get('error');
  return error ? { error, state } : null;
}

interface TokenAnswer {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string; user_metadata?: { full_name?: string; name?: string } };
}

/**
 * Sign-in with Google, kept by Supabase Auth. The whole page goes to Google and comes back to Samen's own address, with no
 * pop-up and no Google script in the page, because pop-ups are what breaks in an iPhone home-screen app.
 */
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
      return s?.user?.id && s.refresh ? s : null;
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

  /** The Google page to go to. `redirect` must be registered with Google exactly. */
  async googleUrl(redirect: string): Promise<string> {
    const pending = { state: random(), nonce: random(), at: this.now() };
    this.storage.setItem(PENDING, JSON.stringify(pending));
    const q = new URLSearchParams({
      client_id: this.config.googleClientId,
      redirect_uri: redirect,
      response_type: 'id_token',
      scope: 'openid email profile',
      state: pending.state,
      // Supabase compares this hash with the raw nonce, so a stolen answer is useless without this device.
      nonce: await sha256(pending.nonce),
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
  }

  /** Finish signing in with what Google sent back. */
  async finishGoogle(r: GoogleReturn): Promise<Session> {
    const raw = this.storage.getItem(PENDING);
    this.storage.removeItem(PENDING);
    let pending: { state: string; nonce: string; at: number } | null;
    try {
      pending = JSON.parse(raw ?? 'null') as typeof pending;
    } catch {
      pending = null;
    }
    if (!pending || pending.state !== r.state || this.now() - pending.at > PENDING_MS) {
      throw new RelayError('That sign-in was not started here, or took too long. Please try again.', false);
    }
    if ('error' in r) throw new RelayError(r.error === 'access_denied' ? 'Signing in was cancelled.' : `Google could not sign you in (${r.error}).`, false);
    const s = this.toSession(await this.token('id_token', { provider: 'google', id_token: r.idToken, nonce: pending.nonce }));
    // The same person signing in again keeps their learner.
    const before = this.session;
    if (before?.user.id === s.user.id && before.profileId) s.profileId = before.profileId;
    this.save(s);
    return s;
  }

  private toSession(t: TokenAnswer): Session {
    const email = t.user.email ?? '';
    return {
      access: t.access_token,
      refresh: t.refresh_token,
      expiresAt: this.now() + t.expires_in * 1000,
      user: { id: t.user.id, email, name: t.user.user_metadata?.full_name ?? t.user.user_metadata?.name ?? email.split('@')[0] ?? '' },
    };
  }

  private async post(path: string, body: unknown, token: string): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    try {
      return await this.fetchFn(`${this.config.url}/auth/v1/${path}`, {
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

  private async token(grant: 'id_token' | 'refresh_token', body: unknown): Promise<TokenAnswer> {
    const res = await this.post(`token?grant_type=${grant}`, body, this.config.key);
    const data = (await res.json().catch(() => null)) as (TokenAnswer & { msg?: string; error_description?: string; message?: string }) | null;
    if (res.ok && data?.access_token) return data;
    if (grant === 'refresh_token' && res.status >= 400 && res.status < 500 && res.status !== 429) throw new SignedOutError();
    const why = data?.msg ?? data?.error_description ?? data?.message;
    throw new RelayError(`Signing in did not work (HTTP ${res.status}${why ? `: ${why}` : ''}).`, res.status >= 500 || res.status === 429);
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
      const res = await this.post('logout?scope=global', {}, await this.accessToken());
      if (!res.ok) throw new RelayError(`Could not sign out everywhere (HTTP ${res.status}). Try again.`, true);
    } else {
      await this.accessToken()
        .then((t) => this.post('logout?scope=local', {}, t))
        .catch(() => {});
    }
    this.save(null);
  }

  forget() {
    this.save(null);
  }
}
