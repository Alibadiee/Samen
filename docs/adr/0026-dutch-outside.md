# 0026. Dutch outside, and evenings that end on time

Date: 2027-01-01. Status: accepted (rounds eight and nine of the 24-hour upgrade).

## Context
The learners live among Dutch speakers, but the course ended at the screen. And with the sentence ladder in the evening, a slow
evening of an hour took up to 70 minutes: a long task could begin in the last minute.

## Decision
- **One small thing to do outside** (`src/content/missions.ts`, 24 of them, from a goodbye in the shop to a phone call). It stands
  on the home page, and the look back of the evening shows the one for tomorrow. Its sentences are everyday phrases of the
  course, so they are recorded and come back in the reviews.
- The learner ticks it off. "They answered in English" counts too, and gives a sentence to go on in Dutch.
- It is kept as an attempt of the unit `mission`, so the database and older versions need nothing new. It does not count for the
  speaking score, because nobody checked it. Skipped missions are remembered on the device only.
- A task longer than a minute is not begun when it cannot be finished (`fits` in `src/learn/evening.ts`), and in long evenings
  the ladder comes before the mistakes. In short ones the mistakes come first.

## Consequences
- A mission that is ticked off keeps the row of days alive, like any practice.
- In `NIGHTS=14` the bot now puts a word of a sentence in its place in 3 seconds rather than 11. With 11 seconds for each word
  it still took 68 minutes in one evening: a very slow learner goes a few minutes over.
