# 0022. The sentence gym: one sentence, built step by step

Date: 2027-01-01. Status: accepted (round three of the 24-hour upgrade).

## Context
Word order is the hardest part of Dutch for the learners: where the verb goes, and what moves when something else comes first.
The lessons ask for it in loose sentences, each with other words, so the pattern is hard to see.

## Decision
- 22 ladders (`content/gym.json`), A1.2 to B1. Each is six steps with the same few easy words: *Ik werk*, *Ik werk vandaag
  thuis*, *Vandaag werk ik thuis*, *Vandaag wil ik thuis werken*. Finished steps stay under each other with the verbs marked,
  so the eye sees the pattern, and one short line says what changed.
- Tiles first, or say or type it. After a miss the right start stays and the rest goes back; after the second the answer is shown.
- A cue ("Start with vandaag") is part of the task. Good Dutch that leaves it out is called good Dutch, and asked again.
- One ladder an evening, in the "fix" block, unless the evening is a quick one: a weak point first (not within a week of the
  last time), then one not done yet, never above the lessons. "Not now" leaves it out. All of them are on the home page.
- Recorded as attempts on `gym/<id>` with the real grammar tags, so they count for the weak points. No change in the database.

## Consequences
- The sentences sound in the browser's voice until part `gym` of `audio:record` is recorded.
- On a phone the cards on the home page are now short, with a small picture beside the text.
