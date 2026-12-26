# 0011: Usernames and passwords, and an account manager

Date: 2026-12-26. Status: accepted. Replaces the Google sign-in and the "first person" rule of 0010.

## Context
Ali signed in with Google and was stopped at "You need an invite": the project had a sync code, the laptop did not know it,
and nobody was there yet to invite him. He asked for a username and password without Google, staying signed in, and a place
to see, add, change and delete accounts.

## Decision
- **Supabase Auth keeps the passwords.** It needs an email address, so a username is stored as `username@samen.invalid`,
  which can never receive mail. Sessions, renewal and limits on tries stay Supabase's own.
- **Accounts are made in SQL.** `acct_register` (invite or older sync code) and `acct_admin_add` write `auth.users` and
  `auth.identities` in one transaction. The alternative, an edge function with the service key, is one more thing to deploy
  and would need public sign-ups or a second round trip for the rest.
- **One manager.** `samen_members.admin` is checked on the server in every `acct_admin_*` function. The first manager comes
  from a one-time link that only someone with access to the SQL Editor sees.
- **New passwords end other sign-ins** by removing their sessions. An access token already given out lasts at most an hour.

## Consequences
- Without email there is no "forgot password". The manager sets a new one.
- The SQL depends on the columns of Supabase's auth tables. If Supabase changes them, making accounts can break; signing in
  does not.
- `acct_register` is the only function a visitor may call. Without a valid invite or code it changes nothing.
