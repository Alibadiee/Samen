# 0008: Sync through Supabase instead of a Google Apps Script relay

Date: 2026-12-21 · Status: accepted · Supersedes the transport in 0003

## Context
Ali asked to replace the Google Drive / Apps Script storage with an online database that is easy to set up.
The sync design (each computer writes only its own append-only files; merge by union; conflicts become choices;
snapshots and weekly backups) does not depend on where the files live.

## Decision
- Keep the `Relay` contract (`ping`, `list`, `readMany`, `write`, `trash`) and the sync engine unchanged.
- Store the files in one Postgres table in Ali's free Supabase project, reached through five `security definer`
  functions over Supabase's REST RPC endpoint (`SupabaseRelay`, plain `fetch`, no SDK).
- Tables have RLS on, no policies and no grants; the publishable key can only call the five functions, and each call
  must carry the sync code (stored as a SHA-256 hash, set by `supabase/setup.sql`, rotated with `samen_rotate_code()`).
- No Supabase Auth: pairing stays "address + key + code", so Negar never signs in anywhere.
- Old Apps Script pairings are dropped on start; the computer pairs again.
- Tests run the real `setup.sql` in PGlite (Postgres in WebAssembly) as the `anon` role, in unit tests and E2E.

## Consequences
- Setup is a sign-up, one SQL paste and three values to copy; no Google permissions screens or deployments.
- Free projects pause after about a week of no use; Samen keeps working offline and resumes once restored.
- Anyone holding both the publishable key and the sync code could read and write the files, same as before with the
  relay URL and code. Keep the code private; rotate it if it leaks.
