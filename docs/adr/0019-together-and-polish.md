# 0019. What you can do now, and things to do together

Date: 2027-01-01. Status: accepted (round five of five, see 0015).

## Context
The Progress page showed a radar, percentages and a formula, and nothing about what someone can do in Dutch. Play together
asked for a choice out of seven games, three of them nearly the same typing. The week had a goal but nothing at the end of it.
And the app stopped at the edge of the screen, while two people who learn together have dinner together.

## Decision
- Progress begins with "You can now": the goals of the units that are finished (every lesson done, or the test passed), then
  those of the unit that comes, then what is worth some practice. The numbers are still there, folded away. The monthly review
  shows only with an AI key, because without one it repeated the numbers.
- The week has a treat (`src/content/together.ts`): pancakes, a film, a bike ride. It is the same for both, Monday to Sunday, and comes
  with the Dutch sentence to propose it. Every evening has one question to ask each other, with a beginning for the answer.
  Nothing is stored or checked.
- Four games to choose from: flashcards, word duel, quiz, roleplay. Grammar relay, spot the error and dictation swap can no
  longer be started, but games that are open and old results still work, so their code stays.
- Home: the week, the two of you and the question come before the story and *Luister mee*, which share a row. "Today" is a line
  instead of a block. The placement test is no longer suggested once a house is finished.
- The build leaves out Zod's error messages in other languages (`vite.config.ts`): the app's own code is 10% smaller to download.

## Consequences
- The shared game of an evening follows a new order. A game carries its own kind, so two devices on different versions can
  still play together for a while.
- The new sentences sound in the browser's voice until `audio:record` runs.
