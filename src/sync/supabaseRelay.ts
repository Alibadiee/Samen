import { assertPath, RelayAuthError, RelayError, type AccessRelay, type ConnectedDevice, type Invite, type RelayFile } from './relay';

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface SupabaseConfig {
  /** Project URL, e.g. https://abcd1234.supabase.co */
  url: string;
  /** The project's publishable (or legacy anon) key. Safe to keep in the browser: on its own it can read nothing. */
  key: string;
  /** The sync code from supabase/setup.sql. */
  code: string;
  /** The sync code, kept for the private address after `code` became this computer's own token. */
  home?: string;
}

export interface SupabaseRelayOptions extends SupabaseConfig {
  fetch?: FetchLike;
  timeoutMs?: number;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Accepts https://<ref>.supabase.co (with or without a trailing slash or path) and self-hosted https URLs. */
export function normaliseSupabaseUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new RelayError('Paste the Project URL from Supabase (Project Settings > API), like https://abcd1234.supabase.co', false);
  }
  if (u.protocol !== 'https:') throw new RelayError('The Supabase address must start with https://', false);
  return u.origin;
}

/**
 * Stores the sync files in Supabase through the functions in supabase/setup.sql (PostgREST RPC).
 * Same contract as before: list, readMany, write, trash. The sync engine, conflict handling and backups are unchanged.
 */
export class SupabaseRelay implements AccessRelay {
  private readonly fetchFn: FetchLike;
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: SupabaseRelayOptions) {
    this.base = normaliseSupabaseUrl(opts.url);
    if (!opts.key.trim()) throw new RelayError('Paste the publishable key from Supabase (Project Settings > API keys).', false);
    this.fetchFn = opts.fetch ?? ((u, i) => fetch(u, i));
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.retries = opts.retries ?? 2;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (attempt > 0) await this.sleep(500 * 2 ** (attempt - 1));
      try {
        return await this.once<T>(fn, args);
      } catch (err) {
        lastErr = err;
        if (err instanceof RelayAuthError) throw err;
        if (err instanceof RelayError && !err.retryable) throw err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new RelayError(String(lastErr), true);
  }

  private async once<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchFn(`${this.base}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.opts.key.trim(), Authorization: `Bearer ${this.opts.key.trim()}` },
        body: JSON.stringify(fn === 'samen_redeem' ? args : { p_code: this.opts.code, ...args }),
        signal: ctrl.signal,
      });
    } catch (err) {
      throw new RelayError(ctrl.signal.aborted ? 'Supabase did not answer in time.' : `Network error: ${(err as Error).message}`, true);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      throw new RelayError(`Supabase answered HTTP ${res.status} with something that is not data. Check the Project URL.`, res.status >= 500);
    }
    if (res.ok) return body as T;
    const message = String((body as { message?: string } | null)?.message ?? '');
    if (message.includes('samen:unauthorized')) throw new RelayAuthError();
    if (message.includes('samen:not-set-up')) throw new RelayError('The Supabase project is not set up yet. Run supabase/setup.sql in its SQL Editor.', false);
    if (res.status === 404 || /Could not find the function|PGRST202/.test(text)) {
      throw new RelayError('This Supabase project needs the newest setup. Run supabase/setup.sql in its SQL Editor again; it keeps your progress.', false);
    }
    if (res.status === 401 || /Invalid API key|No API key/i.test(text)) throw new RelayError('Supabase refused the key. Copy the publishable key again.', false);
    if (message.includes('samen:too-large')) throw new RelayError('A sync file is too large for Supabase.', false);
    if (message.includes('samen:invalid-path')) throw new RelayError('Invalid sync file name.', false);
    throw new RelayError(`Supabase error (HTTP ${res.status})${message ? `: ${message}` : ''}`, res.status >= 500 || res.status === 429);
  }

  async ping() {
    const r = await this.call<{ folderName: string; serverTime: number; device?: string | null }>('samen_ping', {});
    return { folderName: r.folderName, serverTime: Number(r.serverTime), device: r.device };
  }

  async register(token: string, label: string): Promise<void> {
    await this.call('samen_register', { p_token: token, p_label: label });
  }

  async invite(): Promise<Invite> {
    const r = await this.call<Invite>('samen_invite', {});
    return { link: r.link, words: r.words, expires: Number(r.expires) };
  }

  /** False when the invitation is wrong, used or too old. */
  async redeem(invite: string, token: string, label: string): Promise<boolean> {
    return (await this.call<{ ok: boolean }>('samen_redeem', { p_invite: invite, p_token: token, p_label: label })).ok;
  }

  async devices(): Promise<ConnectedDevice[]> {
    return (await this.call<ConnectedDevice[]>('samen_devices_list', {})).map((d) => ({ ...d, lastSeen: Number(d.lastSeen) }));
  }

  async disconnect(id: string): Promise<void> {
    await this.call('samen_disconnect', { p_id: id });
  }

  async list(prefix: string): Promise<RelayFile[]> {
    const files = await this.call<RelayFile[]>('samen_list', { p_prefix: prefix });
    return files.map((f) => ({ path: f.path, size: Number(f.size), modified: Number(f.modified) }));
  }

  async readMany(paths: string[]): Promise<Record<string, string | null>> {
    const out: Record<string, string | null> = {};
    for (let i = 0; i < paths.length; i += 50) {
      const batch = paths.slice(i, i + 50);
      batch.forEach(assertPath);
      Object.assign(out, await this.call<Record<string, string | null>>('samen_read_many', { p_paths: batch }));
    }
    return out;
  }

  async write(path: string, content: string): Promise<RelayFile> {
    assertPath(path);
    const f = await this.call<RelayFile>('samen_write', { p_path: path, p_content: content });
    return { path: f.path, size: Number(f.size), modified: Number(f.modified) };
  }

  async trash(path: string): Promise<void> {
    assertPath(path);
    await this.call('samen_trash', { p_path: path });
  }
}
