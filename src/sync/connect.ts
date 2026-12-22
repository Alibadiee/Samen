/** Connecting another computer: one-time links, and the token each computer uses afterwards. */

export interface ConnectInvite {
  /** Supabase project URL. */
  url: string;
  /** Publishable key: public by design, it can read nothing on its own. */
  key: string;
  /** The link's one-time secret, or the short code typed by hand. */
  invite: string;
}

const TOKEN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 160 random bits: 32 characters from an alphabet of 32, so `byte % 32` is unbiased. */
export function newDeviceToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => TOKEN_CHARS[b % 32]).join('');
}

/** "Edge on Windows": enough to tell two computers apart in a list. */
export function deviceLabel(ua = globalThis.navigator?.userAgent ?? ''): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'computer';
  return `${browser} on ${os}`;
}

const PREFIX = '#connect=';

/**
 * The details travel after "#", which browsers never send to the web host. The page removes them from the address
 * bar as soon as it opens, and the secret works once, for 15 minutes.
 */
export function connectLink(appUrl: string, i: ConnectInvite): string {
  const data = btoa(JSON.stringify([1, i.url, i.key, i.invite])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${appUrl.replace(/#.*$/, '')}${PREFIX}${data}`;
}

/** The invitation in a link's hash; null when there is none, 'broken' when it was cut off or changed. */
export function readConnectHash(hash: string): ConnectInvite | 'broken' | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const parts: unknown = JSON.parse(atob(hash.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')));
    if (Array.isArray(parts) && parts[0] === 1 && parts.length === 4 && parts.slice(1).every((x) => typeof x === 'string' && x)) {
      const [, url, key, invite] = parts as [number, string, string, string];
      if (new URL(url).protocol === 'https:') return { url, key, invite };
    }
  } catch {
    // Falls through.
  }
  return 'broken';
}

/** Project details built into a hosted copy (docs/SETUP.md). With them, the short code alone is enough. */
export function builtInProject(env: Record<string, unknown> = import.meta.env): { url: string; key: string } | null {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_KEY;
  return typeof url === 'string' && url && typeof key === 'string' && key ? { url, key } : null;
}
