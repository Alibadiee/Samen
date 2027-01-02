import type { CoopAnswer, CoopMode } from '../learn/coop';
import { assertPath, RelayAuthError, RelayError, type Relay, type RelayFile } from '../sync/relay';
import type { Auth, FetchLike } from './auth';
import { knownMessage, OLD_SETUP } from './messages';
import type { StreetCard } from './street';

export interface Me {
  member: boolean;
  profileId?: string | null;
  name?: string;
  /** May manage everyone's accounts. */
  admin?: boolean;
  /** Learners on a shared laptop that belong to someone else's account. */
  taken?: string[];
}

export type JoinResult = { ok: true; friend?: string } | { ok: false; reason: 'invite' | 'own-invite' | 'code' | 'uninvited' };

/** One account, as the person who manages Samen sees it. */
export interface AccountRow {
  id: string;
  username: string | null;
  name: string;
  admin: boolean;
  me: boolean;
  created: number;
  /** Has opened Samen and chosen a learner. */
  started: boolean;
  lastSeen: number;
}

export interface Person {
  id: string;
  profileId: string;
  name: string;
  partner: boolean;
  askedByMe: boolean;
  askedByThem: boolean;
  online: boolean;
  /** Furthest unit reached, so games use only lessons both know. */
  unit: number;
  /** Only for a partner. */
  street: StreetCard | null;
}

export interface GameMeta {
  v: 1;
  mode: CoopMode;
  seed: string;
  upToUnit: number;
  count: number;
  items?: string[];
}

export interface GameSide {
  answers: CoopAnswer[];
  done: boolean;
}

export interface Game {
  id: string;
  meta: GameMeta;
  created: number;
  hosting: boolean;
  friendId: string;
  friendProfileId: string;
  friendName: string;
  mine: GameSide | null;
  theirs: GameSide | null;
  /** This person has collected the result. */
  seen: boolean;
}

/** Everything the app asks of the server for a signed-in person (supabase/accounts.sql). Also the sync engine's storage. */
export class AccountClient implements Relay {
  constructor(
    readonly auth: Auth,
    private readonly fetchFn: FetchLike = (u, i) => fetch(u, i),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private async call<T>(fn: string, args: Record<string, unknown> = {}, retries = 2): Promise<T> {
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.once<T>(fn, args);
      } catch (e) {
        if (e instanceof ExpiredError) {
          // The device's clock can be off, so believe the server and renew once.
          if (renewed) throw new RelayError('The server did not accept your sign-in. Check this device’s date and time.', false);
          renewed = true;
          await this.auth.accessToken(true);
          continue;
        }
        if (e instanceof RelayAuthError || !(e instanceof RelayError) || !e.retryable || attempt >= retries) throw e;
        await this.sleep(500 * 2 ** attempt);
      }
    }
  }

  private async once<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const token = await this.auth.accessToken();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    let res: Response;
    let text: string;
    try {
      res = await this.fetchFn(`${this.auth.config.url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.auth.config.key, Authorization: `Bearer ${token}` },
        body: JSON.stringify(args),
        signal: ctrl.signal,
      });
      text = await res.text();
    } catch (e) {
      throw new RelayError(ctrl.signal.aborted ? 'The server did not answer in time.' : `Network error: ${(e as Error).message}`, true);
    } finally {
      clearTimeout(timer);
    }
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      throw new RelayError(`The server answered HTTP ${res.status} with something that is not data.`, res.status >= 500);
    }
    if (res.ok) return body as T;
    const message = String((body as { message?: string } | null)?.message ?? '');
    const known = knownMessage(message);
    if (known) throw new RelayError(known, false);
    if (res.status === 401 || message.includes('samen:signed-out') || /JWT/i.test(message)) throw new ExpiredError();
    if (res.status === 404 || text.includes('PGRST202')) throw new RelayError(OLD_SETUP, false);
    throw new RelayError(`Server error (HTTP ${res.status})${message ? `: ${message}` : ''}`, res.status >= 500 || res.status === 429);
  }

  // Joining
  me = () => this.call<Me>('acct_me');
  join = (name: string, by: { invite?: string; code?: string } = {}) => this.call<JoinResult>('acct_join', { p_name: name, p_invite: by.invite ?? null, p_code: by.code ?? null });
  setProfile = async (profileId: string) => void (await this.call('acct_set_profile', { p_profile: profileId }));
  deleteMe = async () => void (await this.call('acct_delete_me'));

  changeLogin = async (current: string, username: string, password?: string) =>
    void (await this.call('acct_change_login', { p_current: current, p_username: username, p_password: password || null }, 0));

  // Managing accounts (admins only)
  accounts = () => this.call<AccountRow[]>('acct_admin_people');
  addAccount = async (name: string, username: string, password: string) =>
    void (await this.call('acct_admin_add', { p_name: name, p_username: username, p_password: password }, 0));
  editAccount = async (id: string, username: string, password?: string) =>
    void (await this.call('acct_admin_edit', { p_id: id, p_username: username, p_password: password || null }, 0));
  deleteAccount = async (id: string) => void (await this.call('acct_admin_delete', { p_id: id }, 0));

  // Storage for the sync engine
  async ping() {
    await this.me();
    return { folderName: 'Your account', serverTime: Date.now() };
  }
  list = (prefix: string) => this.call<RelayFile[]>('acct_list', { p_prefix: prefix });
  async readMany(paths: string[]): Promise<Record<string, string | null>> {
    const out: Record<string, string | null> = {};
    for (let i = 0; i < paths.length; i += 50) {
      const batch = paths.slice(i, i + 50);
      batch.forEach(assertPath);
      Object.assign(out, await this.call<Record<string, string | null>>('acct_read_many', { p_paths: batch }));
    }
    return out;
  }
  async write(path: string, content: string) {
    assertPath(path);
    return this.call<RelayFile>('acct_write', { p_path: path, p_content: content });
  }
  async trash(path: string) {
    assertPath(path);
    await this.call('acct_trash', { p_path: path });
  }

  // Friends
  publish = async (name: string, card: { unit: number }, street: StreetCard) => void (await this.call('acct_publish', { p_name: name, p_card: card, p_street: street }));
  people = () => this.call<Person[]>('acct_people');
  invite = () => this.call<{ secret: string; expires: number }>('acct_invite', {}, 0);
  partner = async (friend: string, yes: boolean) => void (await this.call('acct_partner', { p_friend: friend, p_yes: yes }));
  unfriend = async (friend: string) => void (await this.call('acct_unfriend', { p_friend: friend }));

  // Games. Starting is not retried, so a lost answer never starts two.
  startGame = (friend: string, meta: GameMeta, mine: GameSide | null = null, theirs: GameSide | null = null) =>
    this.call<Game>('acct_game_start', { p_friend: friend, p_meta: meta, p_mine: mine, p_theirs: theirs }, 0);
  games = () => this.call<Game[]>('acct_games');
  game = (id: string) => this.call<Game>('acct_game', { p_id: id });
  putGame = (id: string, state: GameSide) => this.call<Game>('acct_game_put', { p_id: id, p_state: state });
  /** Not retried: after a lost answer a retry would say "already collected". */
  collectGame = (id: string) => this.call<boolean>('acct_game_seen', { p_id: id }, 0);
  cancelGame = async (id: string) => void (await this.call('acct_game_cancel', { p_id: id }));
}

class ExpiredError extends Error {}
