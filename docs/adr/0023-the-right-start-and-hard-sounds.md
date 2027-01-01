# 0023. The right start, and the sounds that are hard

Date: 2027-01-01. Status: accepted (round four of the 24-hour upgrade).

## Context
The placement test takes 15 to 20 minutes, and nobody took it: everyone started at the first house, whether it fits or not.
And the learners speak Persian. Some Dutch sounds (ui, eu, uu, short i and u, long against short vowels) do not exist there, so
they are not heard, and what is not heard is not said. The lessons had loose word pairs, but never explained or trained a sound.

## Decision
- *Find my house* has three ways: a quick check of 12 questions (about 4 minutes, one staircase for all skills), choosing the
  house yourself from what each one teaches, and the full test. The result can be moved a house up or down before saving. In a
  simulation of 200 learners the quick check lands within four houses in more than three out of four cases, and rarely too far on.
- A level from the quick check counts at most 60% sure, one you chose yourself 30%.
- Twelve hard sounds (`content/sounds.json`): how to make it, with a Persian explanation; then eight words in different voices and
  you say which sound you hear; then you say six words after the voice, without marks. Hearing one sound in many words and many
  voices is the training that works best for sounds a first language does not have.
- Only words the course has recorded are used, and a test checks it. A browser voice could miss the very difference.
- One sound at the start of the Speak part, in evenings of 45 minutes or more, until all twelve are done. "Not now" leaves it out.
- Recorded as attempts on `sounds/<id>`. No change in the database.

## Consequences
- A clip of a word used here must not disappear when the course changes; `tests/content/sounds.test.ts` fails then.
