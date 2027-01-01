# 0025. Real Dutch: how people say it

Date: 2027-01-01. Status: accepted (round seven of the 24-hour upgrade).

## Context
Course Dutch is clear and complete. Real people say *Ik heb 't gezien*, *Da's goed*, *Kom maar binnen* and *Geen probleem, hoor*.
Learners know all the words and still don't understand, because words shrink and little words change the tone.

## Decision
- Twelve short lessons (`content/real.json`), A1.2 to A2.2: what the habit is (with a Persian note), six lines heard without
  the text and understood by choosing the meaning, then the line on screen with the same in plain Dutch, then saying them after the
  voice.
- They share the page, the card and the place in the evening with the hard sounds ("Train your ears"): one of the two each long
  evening, by turns, real Dutch only up to the level of the lessons. Done ones are attempts on `sounds/<id>`.

## Consequences
- The lines sound in the browser's voice until part `real` of `audio:record` is recorded (about 1,300 letters).
