# 0031. Looking over a text of your own

Date: 2027-01-02. Status: accepted.

## Context
Without a key for Claude a written text got marks for vocabulary, grammar and coherence that were guesses: they came from
how many words it shared with the model text. A learner could write "Morgen ik ga" and hear nothing about it. Writing is the
only place in a lesson where the learner makes sentences of their own, so this is where a correction helps most.

## Decision
- `src/learn/proofread.ts` has some forty rules for the mistakes English and Persian speakers make most: verb second,
  verb last, agreement, de and het, adjective endings, hebben and zijn, u and je, om and op, te, capitals.
- It speaks only when nearly sure. A test keeps it silent on all right Dutch of the course, more than 7,000 texts. Of the
  172 wrong sentences that the course has, it finds 72 and puts 69 of them right exactly.
- A word that may be misspelled is a question, never a correction.
- The screen shows the changes in the text, each reason once, and offers to put them right yourself. Then the learner ticks
  what is in the text and reads one way to write it. No marks are made up, and it says that it does not find everything.
- The first version decides which grammar comes back for practice.
- The same rules look at a typed or spoken answer at the end of a talk, and at a note for the fridge before it is hung up.
- With a key for Claude nothing changes.

## Consequences
- The rules were tuned on the same sentences they are measured on, so on a real text they will miss more and may be wrong now
  and then. They were not checked by a teacher.
- A mission that is left alone makes way for another after three days.
