# 0010: Accounts, friends and games

Date: 2026-12-26. Status: accepted; sign-in changed to usernames on the same day, see 0011. Replaces the sign-in-free access of 0008 and 0009 once accounts are configured.

## Context
Ali asked for an easy sign-in for himself, Negar and others, private data per person, the same account on laptop and phone,
and online play with next to no codes. He chose Google only for now; emailed codes would need a domain of his own.

## Decision
- **Switch.** Accounts are on when the build has the Supabase URL, publishable key and Google client id. Without them the
  app is unchanged, so the code can be merged before the setup is done.
- **Sign-in.** The page goes to Google and back to Samen's own origin with an ID token (`response_type=id_token`, state and
  hashed nonce), which Supabase Auth exchanges for a session. No pop-up, no Google script and no Supabase domain on Google's
  screen. Pop-ups and results returned on another domain are what others report failing in iPhone home-screen apps.
- **Data.** The event log and sync engine stay; `AccountClient` is another `Relay`. Files are keyed by owner, and the owner is
  always `auth.uid()`. Tables have RLS, no policies and no grants. One local database per account. No snapshots and two
  backups online, because the event files already are the whole history.
- **Moving.** The app copies the learner's event files under their original device ids, reads them back and compares.
  Repeating it adds only what is missing.
- **Friends.** A friend gets a small card. A partner gets a street card, folded back into a `ProfileState` for the existing
  screens, with everything private left empty.
- **Games.** One row per game with one side per player. The same seeded item set on both sides makes live and later play the
  same thing. `acct_game_seen` lets each person collect XP once across devices. Live progress is polled every 3 seconds.

## Consequences
- Joining needs an invite, the older sync code, or being first in a project without one.
- Someone with the older sync code can still read the older copy. Removing that storage is a later, separate step.
- Friends could in theory send made-up game answers. The most they gain is a few XP.
