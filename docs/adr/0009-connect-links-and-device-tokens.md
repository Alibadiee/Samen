# 0009: Connect links and a token for each computer

Date: 2026-12-22. Status: accepted. Builds on 0008.

## Context
Pairing meant typing a project URL, a key and a 32-character code on each computer, and one shared code meant one
computer could not be cut off without re-pairing the other.

## Decision
- A connected computer makes an invitation: a link and a short code (`fiets-tulp-048`). It works once, for 15 minutes,
  and dies after ten wrong guesses. There is at most one at a time.
- The link holds the project URL, the publishable key and the secret after `#`, so they are not sent to the web host.
  The app removes them from the address bar and connects only after the person presses Connect.
- Each computer makes its own 160-bit token; Supabase stores only its hash. Disconnecting deletes that row.
- A computer still on the shared sync code swaps it for its own token on the next sync. The sync code remains for the
  first computer and for recovery; `samen_rotate_code()` disconnects every computer.
- `samen_redeem` answers `ok: false` instead of raising, because raising would roll back the failure count.

## Consequences
- `setup.sql` has to be run again in existing projects. Until then the old code keeps working and only inviting fails,
  with a message that says what to do.
- The short code needs the project URL and key built into the hosted app (`VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`).
  Both are public by design. The link works without them.
- Someone who knows the publishable key can use up an open invitation's ten guesses. The cost is making a new link.
- Any connected computer can disconnect another, which suits two people who trust each other.
