import { createContext, useContext } from 'react';

export interface AccountActions {
  email: string;
  /** Go to Google again after the sign-in ended elsewhere. */
  signInAgain: () => Promise<void>;
  /** Leave this device ready for someone else. Resolves to false when something here has not been sent yet. */
  signOut: (opts?: { everywhere?: boolean; evenIfUnsent?: boolean }) => Promise<boolean>;
  /** Remove the account and everything in it. */
  deleteAccount: () => Promise<void>;
}

export const AccountContext = createContext<AccountActions | null>(null);

export function useAccount(): AccountActions {
  const c = useContext(AccountContext);
  if (!c) throw new Error('AccountContext missing');
  return c;
}
