# 0017. Reviews in many forms, and an evening of ten minutes

Date: 2027-01-01. Status: accepted (round three of five, see 0015).

## Context
Every review was the same card: look, turn, judge yourself. Thirty of those in a row are dull, and judging yourself is
easy to do too kindly. New words went from a flip card straight to tomorrow. And the shortest evening was 20 minutes, so a
busy night was a night without Dutch.

## Decision
- A review comes in another form each time (`src/learn/forms.ts`). Understanding: pick the meaning, pick the meaning by ear,
  then the plain card from memory. Saying: pick the word missing from a sentence, then the plain card. The form follows from
  the number of earlier reviews, so it is the same after a reload, and nothing extra is saved.
- One tap answers. Right counts as "good", or "hard" when it took longer than 15 seconds; wrong or "I don't know" as "again".
  "I was right" still overrules it. The cards and their schedule are the same as before, so saved progress is untouched.
- Wrong answers are words of the same kind, from the same unit first, and never one that could also be right.
- Without a Dutch voice, a review by ear becomes one by reading.
- After a deck of new words, they are put with their meanings once (`MatchBoard`, shared with the Words page). It is practice
  and is not rated.
- An evening can be 10 minutes: the words that are due, a few new ones, and the mistakes. No lesson, and no new words when
  many are waiting. It counts for the street and the row of days. It is for tonight only and does not become the daily length.
- The end of an evening names the words that moved to a better level.

## Consequences
- Picking is easier than recalling, so every form rotation keeps the plain card.
- A word without an example in its dictionary form has no sentence to fill, and keeps the plain card.
