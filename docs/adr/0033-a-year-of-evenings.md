# 0033. Quick after a year of evenings

Date: 2027-01-02. Status: accepted.

## Context
Everything a learner sees is worked out from the events, and every screen read all of them from disk and worked it out again
after every answer. With six evenings nobody notices. With a year of evenings (27,000 events) on a phone-like processor it
took 7 seconds to open, 7 more for the home page and 7 to start an evening.

## Decision
- `LocalStore` reads the events of a profile once and keeps them in order. New ones are added to a new list; a list is never
  changed, so what was worked out from it stays right. Only one tab works with the data, so nobody else writes.
- The state of a list is worked out once (`SamenService.profileState`). Nothing may change a state.
- A flashcard is built on from its last review instead of from its first.

## Consequences
- The same year now takes 2.3 seconds to open, 1.4 for the home page and 0.4 to start. Nothing on disk or online changed.
