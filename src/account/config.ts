export interface AccountConfig {
  /** Supabase project address. */
  url: string;
  /** Publishable key: public by design. */
  key: string;
  /** Google OAuth client id: public by design. */
  googleClientId: string;
}

/** Accounts are on when the build knows all three public values (docs/ACCOUNTS.md). Otherwise Samen works as before. */
export function accountConfig(env: Record<string, unknown> = import.meta.env): AccountConfig | null {
  const s = (k: string) => (typeof env[k] === 'string' ? (env[k] as string).trim() : '');
  const url = s('VITE_SUPABASE_URL');
  const key = s('VITE_SUPABASE_KEY');
  const googleClientId = s('VITE_GOOGLE_CLIENT_ID');
  return url && key && googleClientId ? { url: new URL(url).origin, key, googleClientId } : null;
}
