/** What the server's own errors mean for the person using Samen. */
const MESSAGES: Record<string, string> = {
  'samen:too-large': 'A sync file is too large.',
  'samen:account-full': 'Your online storage is full. Your progress is still saved on this device.',
  'samen:invalid-path': 'Invalid sync file name.',
  'samen:not-member': 'This account is not in Samen any more.',
  'samen:profile-taken': 'That learner already belongs to another account.',
  'samen:profile-set': 'This account already has a learner.',
  'samen:not-friends': 'You are not connected any more.',
  'samen:has-partner': 'One of you already has a partner.',
  'samen:no-game': 'That game is over or was taken back.',
  'samen:username-form': 'A username has 3 to 30 English letters, numbers, dots or dashes, and starts with a letter or number.',
  'samen:username-taken': 'That username is already taken.',
  'samen:password-form': 'A password needs at least 8 characters, and not more than about 70.',
  'samen:wrong-password': 'Your current password is not right.',
  'samen:not-admin': 'Only the person who manages Samen can do that.',
  'samen:no-account': 'That account is not there any more.',
  'samen:too-many-games': 'There are already ten open games between you. Finish one first.',
};

export function knownMessage(serverText: string): string | undefined {
  return Object.entries(MESSAGES).find(([k]) => serverText.includes(k))?.[1];
}

/** The project's SQL is older than the app. */
export const OLD_SETUP = 'The Supabase project needs the newest setup. Run supabase/accounts.sql in its SQL Editor.';
