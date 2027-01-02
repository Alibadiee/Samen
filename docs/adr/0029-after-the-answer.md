# 0029. The moment after an answer

Date: 2027-01-02. Status: accepted.

## Context
Ali asked to improve what is there before adding more. A whole evening was walked through on a phone and a laptop. The
moment after an answer, which is when something is learned, was the weakest: on a phone the cheering character stood on the
answers, sometimes on the right one; the right sentence was only to be read; after listening nobody saw what was said; the
reason of a mistake was hidden behind the bar; and choices with one right option offered "I was right".

## Decision
- The right sentence is heard after every answer that makes one (`answerLine` in `src/content/spoken.ts`), and after a wrong
  answer to a listening task the line is heard again with its text. Only recordings play by themselves; without one there is
  a button. With the sounds off, nothing plays by itself.
- A right answer goes on when the sentence has been said. *Continue* never waits.
- The reason of a mistake is in the bar. Lists such as "x is missing" are left out where the marked sentence shows it.
- "I was right" is only for answers that were typed or said.
- The character stands beside the answers on a wide screen and in the bar on a phone.

## Consequences
- A new part `answers` for `audio:record`: about 1,300 sentences, 45,000 letters.
- A right answer takes one to three seconds longer, when its sentence is recorded.
