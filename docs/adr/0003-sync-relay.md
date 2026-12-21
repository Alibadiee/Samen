# ADR 0003: Sync through an Apps Script relay in Ali's Google Drive

> Superseded for the transport by [0008](0008-supabase-sync.md): the same file-based sync now runs on Supabase.

Date: 2026-12-21 · Status: accepted (replaces the browser OAuth design in the original plan)

## Decision
All data is stored in a `Samen` folder in Ali's Google Drive. A Google Apps Script web app (`relay/Code.gs`), deployed once by Ali
and running as Ali, reads and writes that folder. Both computers talk to it with a shared sync code. Nobody signs into Google in the app.

## Why
Ali asked that his wife's computer sync into his Drive without her signing in. A relay running as Ali is the only free way to do that
without a server. It also removes the Google Cloud project, OAuth consent screen and hourly token refresh.

## How conflicts are avoided and handled
- Each device writes only its own files: `profiles/<profile>/events/<device>/<chunk>.jsonl`. No file ever has two writers.
- Editable settings are multi-value registers: a change names the event it replaced. Two changes from the same base are a conflict,
  shown in the conflict center until the person picks one (`conflictResolved` event). Never silently overwritten.
- Damaged files are reported and re-read; the owning device rewrites its own files when their size doesn't match (self-repair).
- Snapshots (`profiles/<p>/snapshots/`) let a fresh computer skip old chunks. Weekly full backups go to `backups/`, newest 12 kept.

## Security
- The relay rejects requests without the code (constant-time compare) and only touches paths inside its folder (`PATH_RE`).
- Anyone with both the URL and the code can read or write the Samen folder. Keep the code private; `rotateCode()` revokes it.

## Consequences
- Apps Script adds about 1 to 2 seconds per request. Sync runs in the background, so this is invisible except in two-laptop co-op
  (Milestone C), which is turn-based by design.
