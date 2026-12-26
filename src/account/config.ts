export interface AccountConfig {
  /** Supabase project address. */
  url: string;
  /** Publishable key: public by design. */
  key: string;
}

/** Accounts are on when the build knows both public values (docs/ACCOUNTS.md). Otherwise Samen works as before. */
export function accountConfig(env: Record<string, unknown> = import.meta.env): AccountConfig | null {
  const s = (k: string) => (typeof env[k] === 'string' ? (env[k] as string).trim() : '');
  const url = s('VITE_SUPABASE_URL');
  const key = s('VITE_SUPABASE_KEY');
  return url && key ? { url: new URL(url).origin, key } : null;
}
