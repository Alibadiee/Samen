# 0024. Words of your own

Date: 2027-01-01. Status: accepted (round six of the 24-hour upgrade).

## Context
The learners live in the Netherlands. The words that matter most to them come from work, letters and the street, and the
course did not let them in.

## Decision
- "Heard a new word today?" on the home page and "Add a word" on the Words page: the Dutch, its meaning in English or Persian,
  and the sentence it was met in, if there is one. Otherwise Samen looks for a sentence of its own with that word.
- A word the course already has is not made twice. It is saved with the star and comes sooner.
- Their own words, and starred words of any house, come first among the ten new words of an evening, five at most. From then on
  they are cards like all others.
- A word in a text that has no meaning in Samen can be added from there.
- New event type `ownWord` (`{id, nl, article?, en, example?, on}`). The database stores events as they are, so nothing changes
  there. An app that is still open in an older version skips such an event and reads it again after its update. Cards have the
  id `w:u99:<id>`; `src/learn/ownWords.ts` makes them known when a learner's state is read.

## Consequences
- Their own words sound in the browser's voice.
- Nobody checks what is typed: a wrong meaning stays wrong until it is taken away.
