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

- **Private address (chosen by Ali, 2026-12-22).** The sync code after `#home=` makes an address that connects any
  computer at any time, without a button, and then asks "Who are you?". It connects by itself only where no learners exist
  yet; otherwise it asks first. A computer keeps the sync code for showing this address after it moves to its own token.
- "Who are you?" is asked each time Samen is opened, but not after a reload.

## Consequences
- Anyone with the private address can read and change the progress, and a disconnected computer that still has it can come
  back. `samen_rotate_code()` ends the old address. The bare web address gives access to nothing.
- `setup.sql` has to be run again in existing projects. Until then the old code keeps working and only inviting fails,
  with a message that says what to do.
- The short code needs the project URL and key built into the hosted app (`VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`).
  Both are public by design. The link works without them.
- Someone who knows the publishable key can use up an open invitation's ten guesses. The cost is making a new link.
- Any connected computer can disconnect another, which suits two people who trust each other.
