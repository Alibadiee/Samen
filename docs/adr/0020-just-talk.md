# 0020. Just talk: conversations that understand what you mean

Date: 2027-01-01. Status: accepted (round one of the 24-hour upgrade).

## Context
Speaking was the weakest part. Spoken answers were compared word for word with a list, so a good answer in other words was
wrong, and an answer about yourself ("Where do you live?") almost always was. Acting out a part is repeating, not talking.
A free conversation needed an AI key, which most evenings do not have.

## Decision
- Twelve conversations from A1.2 to B1 (`content/talks.json`): a terrace, a neighbour, the GP on the phone, a job interview.
  Each thing that is said lists what would be understood, as groups of words that matter. What is understood decides how the
  conversation goes on. Nothing is sent anywhere and no key is needed.
- `src/learn/talk.ts` is forgiving: a letter off in a longer word, digits as words, clock times, and every guess the speech
  recognition has. "Kunt u dat herhalen?" always works and costs nothing. When it does not understand, the character says so
  and asks again, the way people do.
- The natural way to say it is shown beside the learner's own words while the conversation goes on, and once more at the end.
  Help comes in steps: the first words, then a whole sentence.
- One conversation an evening, in turn with acting out a part from a lesson, whichever was longest ago.
- Spoken exercises in lessons count as right when they say the same thing (the words that carry the meaning, and the same
  yes or no). A question about yourself that matches no example is judged by the learner beside an example.

## Consequences
- What the learner said is not stored, only that the talk was done and how much help it took.
- A wrong "understood" is possible: word groups cannot read a sentence. That is better here than a wrong "wrong".
- The new lines sound in the browser's voice until they are recorded (part `talks` of `audio:record`).
